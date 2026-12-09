import hashlib

from app.core.database import get_utc_now
from app.core.exceptions import AppException, ConcurrentUpdateError, ConstraintViolation
from app.models.account import SystemLog
from app.repositories.consultation_repository import ConsultationRepository
from app.schemas.clinical import (
    ConclusionResponse,
    DiagnosisResponse,
    PrescriptionItemResponse,
    PrescriptionResponse,
    TreatmentPlanResponse,
    VisitSummaryServiceItem,
)
from app.schemas.consultation import ConsultationSheet
from app.services.clinical_service import ClinicalService
from app.services.order_service import OrderService
from app.services.visit_service import VisitService


class ConsultationService:
    def __init__(self, db):
        self.db = db
        self.repo = ConsultationRepository(db)
        self.visits = VisitService(db)
        self.clinical = ClinicalService(db)

    def _validate(self, visit_id, draft, doctor_id):
        visit = self.visits.require_current_visit(doctor_id, visit_id)
        if visit.status in {"COMPLETED", "CANCELLED"}:
            raise ConstraintViolation("Lượt khám đã đóng, không thể lưu phiếu mới.")
        if draft.icd10_code and not draft.diagnosis.strip():
            raise ConstraintViolation(
                "Vui lòng nhập nhận định tương ứng với mã ICD-10."
            )
        current = self.visits.current_consultation(doctor_id)
        if current.id != draft.progress_id or current.version != draft.expected_version:
            raise ConcurrentUpdateError()
        requested = set(draft.service_ids)
        if draft.package_id:
            package = self.repo.package(draft.package_id)
            if not package or package.status != "ACTIVE" or not package.service_items:
                raise ConstraintViolation(
                    "Gói khám không hợp lệ hoặc không có dịch vụ."
                )
            requested |= {item.exam_service_id for item in package.service_items}
        services = self.repo.services(requested)
        if {s.id for s in services} != requested or any(
            s.status != "ACTIVE" or s.default_service_point.status != "ACTIVE"
            for s in services
        ):
            raise ConstraintViolation("Dịch vụ hoặc phòng khám không hoạt động.")
        existing = {item.exam_service_id for item in visit.progress_items}
        for rule in OrderService(self.db).repo.exclusions():
            if {rule.prior_service_id, rule.later_service_id} <= existing | requested:
                raise ConstraintViolation("Chỉ định vi phạm ràng buộc loại trừ.")
        now = get_utc_now()
        if draft.follow_up:
            if (
                draft.follow_up.appointment_time.tzinfo is None
                or draft.follow_up.appointment_time <= now
            ):
                raise ConstraintViolation(
                    "Lịch hẹn phải là thời điểm tương lai có múi giờ."
                )
            if draft.follow_up.package_id:
                package = self.repo.package(draft.follow_up.package_id)
                if not package or package.status != "ACTIVE":
                    raise ConstraintViolation("Gói của lịch tái khám không hoạt động.")
        if any(
            not all(
                (
                    d.drug_name.strip(),
                    d.dosage.strip(),
                    d.unit.strip(),
                    d.usage_instructions.strip(),
                )
            )
            for d in draft.drugs
        ):
            raise ConstraintViolation("Vui lòng nhập đủ thông tin thuốc.")
        final = bool(draft.conclusion.strip())
        if final and (
            (requested - existing)
            or any(
                p.id != current.id and p.status != "COMPLETED"
                for p in visit.progress_items
            )
        ):
            raise ConstraintViolation(
                "Còn dịch vụ chưa hoàn thành: chỉ được in phiếu chỉ định, chưa thể kết luận cuối cùng."
            )
        if final and any(
            p.id != current.id
            and p.exam_service.has_result_waiting
            and not self.clinical.get_exam_result(p.id)
            for p in visit.progress_items
        ):
            raise ConstraintViolation(
                "Chưa đủ kết quả của các dịch vụ yêu cầu chờ kết quả."
            )
        return visit, current, services, final

    def preview(self, visit_id, draft, doctor_id):
        """Dựng phiếu từ dữ liệu đã lưu và bản nháp, không ghi CSDL hay đóng ca.

        Args: visit_id: lượt khám; draft: nội dung; doctor_id: bác sĩ hoặc người được đại diện.
        Returns: Phiếu xem trước và lịch hẹn.
        Raises: ConstraintViolation, PermissionDenied, ConcurrentUpdateError khi bản nháp không hợp lệ.
        """
        visit, current, services, final = self._validate(visit_id, draft, doctor_id)
        summary = self.clinical.get_visit_summary(visit.id).model_copy(deep=True)
        now = get_utc_now()
        summary.doctor_name = self.visits.progress_repo.actor_account(
            doctor_id
        ).full_name
        if draft.package_id:
            summary.package_name = self.repo.package(draft.package_id).name
        for step in summary.services:
            if step.progress_id == current.id:
                step.status = "COMPLETED"
        for service in services:
            if not any(s.service_code == service.code for s in summary.services):
                summary.services.append(
                    VisitSummaryServiceItem(
                        progress_id=f"draft-{service.id}",
                        service_code=service.code,
                        service_name=service.name,
                        category=service.category,
                        status="NOT_STARTED",
                    )
                )
        if draft.diagnosis.strip():
            summary.diagnoses.append(
                DiagnosisResponse(
                    id="draft",
                    visit_id=visit.id,
                    doctor_id=doctor_id,
                    icd10_code=draft.icd10_code,
                    diagnosis_description=draft.diagnosis.strip(),
                    diagnosed_at=now,
                )
            )
        if draft.treatment_plan.strip() or (
            draft.advice.strip() and not draft.drugs and not final
        ):
            summary.treatment_plans.append(
                TreatmentPlanResponse(
                    id="draft",
                    visit_id=visit.id,
                    doctor_id=doctor_id,
                    plan_content=self._plan_text(draft, final),
                    started_at=now,
                    status="ACTIVE",
                )
            )
        if draft.drugs:
            summary.prescriptions.append(
                PrescriptionResponse(
                    id="draft",
                    visit_id=visit.id,
                    doctor_id=doctor_id,
                    doctor_advice=draft.advice,
                    prescribed_at=now,
                    items=[
                        PrescriptionItemResponse(
                            id=f"draft-{i}",
                            prescription_id="draft",
                            **drug.model_dump(),
                        )
                        for i, drug in enumerate(draft.drugs)
                    ],
                )
            )
        if final:
            summary.completed_at = now
            summary.conclusion = ConclusionResponse(
                id="draft",
                visit_id=visit.id,
                doctor_id=doctor_id,
                conclusion_text=draft.conclusion.strip(),
                doctor_recommendation=draft.advice,
                concluded_at=now,
            )
        return ConsultationSheet(
            summary=summary,
            follow_up=draft.follow_up,
            sheet_type="RESULT" if final else "ORDER",
        )

    @staticmethod
    def _plan_text(draft, final):
        return "\n".join(
            value
            for value in (
                draft.treatment_plan.strip(),
                draft.advice.strip() if not draft.drugs and not final else "",
            )
            if value
        )

    def finalize(self, visit_id, draft, doctor_id):
        """Lưu toàn bộ phiếu trong một transaction và kết thúc ca; gửi lại không tạo trùng.

        Args: visit_id, draft, doctor_id: như preview.
        Returns: Phiếu đã lưu để in; chỉ hoàn tất lượt khám khi có kết luận hợp lệ.
        Raises: AppException khi request trùng nhưng khác dữ liệu, hoặc lỗi kiểm tra nghiệp vụ.
        """
        digest = hashlib.sha256(draft.model_dump_json().encode()).hexdigest()
        try:
            self.visits.progress_repo.lock_doctor(doctor_id)
            receipt = self.repo.receipt(draft.request_id)
            if receipt:
                if (
                    receipt.details["doctor_id"] != doctor_id
                    or receipt.details["digest"] != digest
                    or receipt.details["requested_visit_id"] != visit_id
                ):
                    raise AppException(
                        code="PRINT_REQUEST_CONFLICT",
                        message="Yêu cầu in không khớp bản đã lưu.",
                        status_code=409,
                    )
                summary = self.clinical.get_visit_summary(receipt.target_id)
                summary.doctor_name = self.visits.progress_repo.actor_account(
                    doctor_id
                ).full_name
                if draft.package_id:
                    summary.package_name = self.repo.package(draft.package_id).name
                return ConsultationSheet(
                    summary=summary,
                    follow_up=draft.follow_up,
                    sheet_type=receipt.details["sheet_type"],
                )
            visit, current, _services, final = self._validate(
                visit_id, draft, doctor_id
            )
            if draft.service_ids or draft.package_id:
                OrderService(self.db).order_services(
                    visit_id,
                    draft.service_ids,
                    draft.package_id,
                    doctor_id,
                    commit=False,
                )
            now = get_utc_now()
            content = draft.model_copy(
                update={"treatment_plan": self._plan_text(draft, final)}
            )
            self.repo.store_content(visit, doctor_id, content, now, final)
            current.status = "COMPLETED"
            current.completed_at = now
            current.completion_source = "DOCTOR"
            current.version += 1
            current.is_proxy_action = bool(self.db.info.get("delegation"))
            if final:
                visit.status = "COMPLETED"
                visit.completed_at = now
            else:
                visit.status = "IN_PROGRESS"
            delegation = self.db.info.get("delegation", {})
            actual_actor = delegation.get("actor_id", doctor_id)
            self.repo.add(
                SystemLog(
                    actor_id=actual_actor,
                    action_type="UPDATE_STATUS",
                    target_type="VISIT_PROGRESS",
                    target_id=current.id,
                    details={
                        "from_status": "IN_PROGRESS",
                        "to_status": "COMPLETED",
                        "version": current.version,
                        **delegation,
                    },
                )
            )
            self.repo.add(
                SystemLog(
                    id=str(draft.request_id),
                    actor_id=actual_actor,
                    action_type="CONSULTATION_PRINT_SAVED",
                    target_type="VISIT",
                    target_id=visit.id,
                    details={
                        "doctor_id": doctor_id,
                        "digest": digest,
                        "requested_visit_id": visit_id,
                        "sheet_type": "RESULT" if final else "ORDER",
                        **delegation,
                    },
                )
            )
            self.db.commit()
            summary = self.clinical.get_visit_summary(visit.id)
            summary.doctor_name = self.visits.progress_repo.actor_account(
                doctor_id
            ).full_name
            if draft.package_id:
                summary.package_name = self.repo.package(draft.package_id).name
            return ConsultationSheet(
                summary=summary,
                follow_up=draft.follow_up,
                sheet_type="RESULT" if final else "ORDER",
            )
        except Exception:
            self.db.rollback()
            raise
