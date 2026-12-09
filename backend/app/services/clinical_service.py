from sqlalchemy.orm import Session

from app.core.database import get_utc_now
from app.core.exceptions import AppException, ResourceNotFound
from app.models.account import Account, Doctor
from app.models.clinical import (
    Conclusion,
    Diagnosis,
    ExamResult,
    Prescription,
    PrescriptionItem,
    TreatmentPlan,
)
from app.models.visit import Visit, VisitProgress
from app.schemas.clinical import (
    ConclusionCreate,
    ConclusionResponse,
    DiagnosisCreate,
    DiagnosisResponse,
    ExamResultCreate,
    PrescriptionCreate,
    PrescriptionResponse,
    TreatmentPlanCreate,
    TreatmentPlanResponse,
    VisitSummaryResponse,
    VisitSummaryServiceItem,
)
from app.services.notifications_service import NotificationsService


class ClinicalService:
    def __init__(self, db: Session):
        self.db = db

    def require_current_consultation(self, visit_id: str, doctor_id: str):
        """Xác thực lượt khám thuộc ca đang khám của bác sĩ trước khi ghi hồ sơ."""
        from app.services.visit_service import VisitService

        visits = VisitService(self.db)
        visit = visits.require_current_visit(doctor_id, visit_id)
        if self.db.info.get("delegation"):
            self.db.info["delegation"]["visit_id"] = visit.id
        return visits.current_consultation(doctor_id)

    def _audit_proxy(self):
        delegation = self.db.info.get("delegation")
        if delegation:
            from app.models.account import SystemLog

            self.db.add(
                SystemLog(
                    actor_id=delegation["actor_id"],
                    action_type="PROXY_CLINICAL_WRITE",
                    target_type="VISIT",
                    target_id=delegation.get("visit_id"),
                    details=dict(delegation),
                )
            )

    def _get_or_ensure_doctor_id(self, account_id: str) -> str:
        """Đảm bảo ID bác sĩ tồn tại trong bảng doctors."""
        doc = self.db.query(Doctor).filter(Doctor.id == account_id).first()
        if doc:
            return doc.id
        # Nếu chưa có profile Doctor (ví dụ trong test hoặc admin thao tác), tự động tạo profile
        acc = self.db.query(Account).filter(Account.id == account_id).first()
        if acc:
            new_doc = Doctor(
                id=account_id, specialty="Đa khoa", license_number="CCHN-AUTO"
            )
            self.db.add(new_doc)
            self.db.flush()
            return account_id
        return account_id

    # 1. Ghi nhận kết quả cận lâm sàng
    def record_exam_result(self, req: ExamResultCreate, actor_id: str) -> ExamResult:
        progress = (
            self.db.query(VisitProgress)
            .filter(VisitProgress.id == req.visit_progress_id)
            .first()
        )
        if not progress:
            raise ResourceNotFound("VisitProgress", req.visit_progress_id)

        # Kiểm tra xem đã có kết quả trước đó chưa
        existing = (
            self.db.query(ExamResult)
            .filter(ExamResult.visit_progress_id == req.visit_progress_id)
            .first()
        )
        if existing:
            existing.result_content = req.result_content
            existing.attachment_url = req.attachment_url
            existing.recorded_by_id = actor_id
            existing.recorded_at = get_utc_now()
            self._audit_proxy()
            self.db.commit()
            self.db.refresh(existing)
            self._notify_exam_result(progress, existing, actor_id)
            return existing

        exam_res = ExamResult(
            visit_progress_id=req.visit_progress_id,
            result_content=req.result_content,
            attachment_url=req.attachment_url,
            recorded_by_id=actor_id,
        )
        self.db.add(exam_res)
        self._audit_proxy()
        self.db.commit()
        self.db.refresh(exam_res)
        self._notify_exam_result(progress, exam_res, actor_id)
        return exam_res

    def _notify_exam_result(
        self, progress: VisitProgress, exam_res: ExamResult, actor_id: str
    ) -> None:
        """Gửi thông báo có kết quả cận lâm sàng tới bệnh nhân và bác sĩ."""
        visit = progress.visit
        if not visit:
            return
        patient = visit.patient
        service_name = (
            progress.exam_service.name
            if progress.exam_service
            else "Dịch vụ cận lâm sàng"
        )
        recorder = self.db.query(Account).filter(Account.id == actor_id).first()
        preview = (
            (exam_res.result_content[:120] + "...")
            if len(exam_res.result_content) > 120
            else exam_res.result_content
        )
        notif = NotificationsService(self.db)
        meta = {
            "visit_id": visit.id,
            "visit_code": visit.visit_code,
            "progress_id": progress.id,
            "exam_result_id": exam_res.id,
            "patient_name": patient.full_name if patient else None,
            "service_name": service_name,
            "result_preview": preview,
            "recorded_by_name": recorder.full_name
            if recorder
            else "Nhân viên chuyên môn",
        }
        if patient and patient.account_id:
            notif.dispatch_notifications(
                recipient_account_ids=[patient.account_id],
                notification_type="RESULT_READY",
                title=f"Đã có kết quả: {service_name}",
                content=f"Kết quả {service_name} của lượt khám {visit.visit_code} đã sẵn sàng. Vui lòng quay lại phòng bác sĩ theo lộ trình.",
                severity="SUCCESS",
                related_entity_type="EXAM_RESULT",
                related_entity_id=exam_res.id,
                metadata={**meta, "recommended_tab": "journey"},
            )
        doctors = notif.role_recipients(["DOCTOR"], exclude_ids=[actor_id])
        notif.dispatch_notifications(
            recipient_account_ids=doctors,
            notification_type="RESULT_READY",
            title=f"Có kết quả CLS mới: {patient.full_name if patient else visit.visit_code}",
            content=f"{service_name} ({visit.visit_code}): {preview}",
            severity="INFO",
            related_entity_type="EXAM_RESULT",
            related_entity_id=exam_res.id,
            metadata={**meta, "recommended_tab": "doctor-consultation"},
        )

    def get_exam_result(self, progress_id: str) -> ExamResult | None:
        return (
            self.db.query(ExamResult)
            .filter(ExamResult.visit_progress_id == progress_id)
            .first()
        )

    def _find_visit(self, visit_id_or_code: str) -> Visit | None:
        """Tìm lượt khám bằng cả ID nội bộ hoặc mã hiển thị tiếp nhận (VK-xxxx)."""
        return (
            self.db.query(Visit)
            .filter(
                (Visit.id == visit_id_or_code) | (Visit.visit_code == visit_id_or_code)
            )
            .first()
        )

    # 2. Chẩn đoán bệnh
    def record_diagnosis(
        self, req: DiagnosisCreate, doctor_account_id: str
    ) -> Diagnosis:
        visit = self._find_visit(req.visit_id)
        if not visit:
            raise ResourceNotFound("Visit", req.visit_id)

        doc_id = self._get_or_ensure_doctor_id(doctor_account_id)
        diagnosis = Diagnosis(
            visit_id=visit.id,
            doctor_id=doc_id,
            icd10_code=req.icd10_code,
            diagnosis_description=req.diagnosis_description,
        )
        self.db.add(diagnosis)
        self._audit_proxy()
        self.db.commit()
        self.db.refresh(diagnosis)
        self._notify_patient_clinical(
            visit=visit,
            doctor_account_id=doctor_account_id,
            notification_type="CLINICAL_UPDATED",
            title=f"Cập nhật chẩn đoán bệnh ({visit.visit_code})",
            content=f"Bác sĩ đã ghi nhận chẩn đoán: {req.diagnosis_description}"
            + (f" (ICD-10: {req.icd10_code})" if req.icd10_code else ""),
            entity_type="DIAGNOSIS",
            entity_id=diagnosis.id,
            extra={
                "icd10_code": req.icd10_code,
                "diagnosis_description": req.diagnosis_description,
            },
        )
        return diagnosis

    def get_diagnoses_by_visit(self, visit_id: str) -> list[Diagnosis]:
        visit = self._find_visit(visit_id)
        target_id = visit.id if visit else visit_id
        return (
            self.db.query(Diagnosis)
            .filter(Diagnosis.visit_id == target_id)
            .order_by(Diagnosis.diagnosed_at.asc())
            .all()
        )

    # 3. Kê đơn thuốc
    def create_prescription(
        self, req: PrescriptionCreate, doctor_account_id: str
    ) -> Prescription:
        visit = self._find_visit(req.visit_id)
        if not visit:
            raise ResourceNotFound("Visit", req.visit_id)

        doc_id = self._get_or_ensure_doctor_id(doctor_account_id)
        presc = Prescription(
            visit_id=visit.id, doctor_id=doc_id, doctor_advice=req.doctor_advice
        )
        self.db.add(presc)
        self.db.flush()

        for it in req.items:
            p_item = PrescriptionItem(
                prescription_id=presc.id,
                drug_name=it.drug_name,
                dosage=it.dosage,
                unit=it.unit,
                quantity=it.quantity,
                usage_instructions=it.usage_instructions,
            )
            self.db.add(p_item)

        self._audit_proxy()
        self.db.commit()
        self.db.refresh(presc)
        self._notify_patient_clinical(
            visit=visit,
            doctor_account_id=doctor_account_id,
            notification_type="PRESCRIPTION_CREATED",
            title=f"Đơn thuốc mới cho lượt khám {visit.visit_code}",
            content=f"Bác sĩ đã kê đơn gồm {len(req.items)} loại thuốc."
            + (f" Lời dặn: {req.doctor_advice}" if req.doctor_advice else ""),
            entity_type="PRESCRIPTION",
            entity_id=presc.id,
            extra={"drug_count": len(req.items), "doctor_advice": req.doctor_advice},
        )
        return presc

    def get_prescriptions_by_visit(self, visit_id: str) -> list[Prescription]:
        visit = self._find_visit(visit_id)
        target_id = visit.id if visit else visit_id
        return (
            self.db.query(Prescription)
            .filter(Prescription.visit_id == target_id)
            .order_by(Prescription.prescribed_at.desc())
            .all()
        )

    # 4. Kế hoạch điều trị
    def create_treatment_plan(
        self, req: TreatmentPlanCreate, doctor_account_id: str
    ) -> TreatmentPlan:
        visit = self._find_visit(req.visit_id)
        if not visit:
            raise ResourceNotFound("Visit", req.visit_id)

        doc_id = self._get_or_ensure_doctor_id(doctor_account_id)
        plan = TreatmentPlan(
            visit_id=visit.id,
            doctor_id=doc_id,
            plan_content=req.plan_content,
            estimated_duration_days=req.estimated_duration_days,
        )
        self.db.add(plan)
        self._audit_proxy()
        self.db.commit()
        self.db.refresh(plan)
        self._notify_patient_clinical(
            visit=visit,
            doctor_account_id=doctor_account_id,
            notification_type="CLINICAL_UPDATED",
            title=f"Cập nhật kế hoạch điều trị ({visit.visit_code})",
            content=f"Bác sĩ đã lập kế hoạch điều trị: {req.plan_content}",
            entity_type="TREATMENT_PLAN",
            entity_id=plan.id,
            extra={
                "estimated_duration_days": req.estimated_duration_days,
                "plan_content": req.plan_content,
            },
        )
        return plan

    def get_treatment_plans_by_visit(self, visit_id: str) -> list[TreatmentPlan]:
        visit = self._find_visit(visit_id)
        target_id = visit.id if visit else visit_id
        return (
            self.db.query(TreatmentPlan)
            .filter(TreatmentPlan.visit_id == target_id)
            .order_by(TreatmentPlan.started_at.desc())
            .all()
        )

    # 5. Kết luận lượt khám
    def create_conclusion(
        self, req: ConclusionCreate, doctor_account_id: str, current_progress=None
    ) -> Conclusion:
        visit = self._find_visit(req.visit_id)
        if not visit:
            raise ResourceNotFound("Visit", req.visit_id)

        if any(
            item.status != "COMPLETED"
            and (not current_progress or item.id != current_progress.id)
            for item in visit.progress_items
        ):
            raise AppException(
                code="SERVICES_NOT_COMPLETED",
                message="Chưa thể kết luận: còn dịch vụ chưa hoàn thành.",
                status_code=409,
            )
        if not req.conclusion_text.strip():
            raise AppException(
                code="EMPTY_CONCLUSION", message="Vui lòng nhập kết luận."
            )

        doc_id = self._get_or_ensure_doctor_id(doctor_account_id)
        if current_progress:
            from app.models.account import SystemLog

            current_progress.status = "COMPLETED"
            current_progress.completed_at = get_utc_now()
            current_progress.performed_by_id = doctor_account_id
            current_progress.version += 1
            current_progress.is_proxy_action = bool(self.db.info.get("delegation"))
            self.db.add(
                SystemLog(
                    actor_id=self.db.info.get("delegation", {}).get(
                        "actor_id", doctor_account_id
                    ),
                    action_type="UPDATE_STATUS",
                    target_type="VISIT_PROGRESS",
                    target_id=current_progress.id,
                    details={
                        "from_status": "IN_PROGRESS",
                        "to_status": "COMPLETED",
                        "version": current_progress.version,
                        **self.db.info.get("delegation", {}),
                    },
                )
            )
        # Nếu đã có kết luận, cập nhật lại
        conclusion = (
            self.db.query(Conclusion).filter(Conclusion.visit_id == visit.id).first()
        )
        if conclusion:
            conclusion.conclusion_text = req.conclusion_text
            conclusion.doctor_recommendation = req.doctor_recommendation
            conclusion.doctor_id = doc_id
            conclusion.concluded_at = get_utc_now()
        else:
            conclusion = Conclusion(
                visit_id=visit.id,
                doctor_id=doc_id,
                conclusion_text=req.conclusion_text,
                doctor_recommendation=req.doctor_recommendation,
            )
            self.db.add(conclusion)

        # Đánh dấu lượt khám là COMPLETED nếu bác sĩ đã kết luận
        if visit.status != "COMPLETED":
            visit.status = "COMPLETED"
            visit.completed_at = get_utc_now()

        self._audit_proxy()
        self.db.commit()
        self.db.refresh(conclusion)
        self._notify_visit_concluded(visit, conclusion, doctor_account_id)
        return conclusion

    def _notify_patient_clinical(
        self,
        visit: Visit,
        doctor_account_id: str,
        notification_type: str,
        title: str,
        content: str,
        entity_type: str,
        entity_id: str,
        extra: dict,
    ) -> None:
        """Thông báo cập nhật hồ sơ lâm sàng tới bệnh nhân."""
        if not visit.patient or not visit.patient.account_id:
            return
        doctor = self.db.query(Account).filter(Account.id == doctor_account_id).first()
        NotificationsService(self.db).dispatch_notifications(
            recipient_account_ids=[visit.patient.account_id],
            notification_type=notification_type,
            title=title,
            content=content,
            severity="SUCCESS"
            if notification_type == "PRESCRIPTION_CREATED"
            else "INFO",
            related_entity_type=entity_type,
            related_entity_id=entity_id,
            metadata={
                "visit_id": visit.id,
                "visit_code": visit.visit_code,
                "patient_name": visit.patient.full_name,
                "doctor_name": doctor.full_name if doctor else "Bác sĩ",
                "recommended_tab": "journey",
                **extra,
            },
        )

    def _notify_visit_concluded(
        self, visit: Visit, conclusion: Conclusion, doctor_account_id: str
    ) -> None:
        """Thông báo hoàn tất kết luận khám tới bệnh nhân và thư ký."""
        doctor = self.db.query(Account).filter(Account.id == doctor_account_id).first()
        preview = (
            (conclusion.conclusion_text[:120] + "...")
            if len(conclusion.conclusion_text) > 120
            else conclusion.conclusion_text
        )
        notif = NotificationsService(self.db)
        meta = {
            "visit_id": visit.id,
            "visit_code": visit.visit_code,
            "conclusion_id": conclusion.id,
            "patient_name": visit.patient.full_name if visit.patient else None,
            "doctor_name": doctor.full_name if doctor else "Bác sĩ",
            "conclusion_preview": preview,
        }
        if visit.patient and visit.patient.account_id:
            notif.dispatch_notifications(
                recipient_account_ids=[visit.patient.account_id],
                notification_type="VISIT_CONCLUDED",
                title=f"Hoàn tất kết luận khám ({visit.visit_code})",
                content=f"{meta['doctor_name']} đã hoàn tất kết luận lượt khám. Bạn có thể xem và in phiếu khám tại quầy hoặc trên ứng dụng.",
                severity="SUCCESS",
                related_entity_type="VISIT",
                related_entity_id=visit.id,
                metadata={**meta, "recommended_tab": "journey"},
            )
        coords = notif.role_recipients(["COORDINATOR"])
        notif.dispatch_notifications(
            recipient_account_ids=coords,
            notification_type="VISIT_CONCLUDED",
            title=f"Lượt khám {visit.visit_code} đã kết luận xong",
            content=f"{meta['patient_name'] or visit.visit_code} đã được {meta['doctor_name']} kết luận. Sẵn sàng hỗ trợ in phiếu khám.",
            severity="SUCCESS",
            related_entity_type="VISIT",
            related_entity_id=visit.id,
            metadata={**meta, "recommended_tab": "reception"},
        )

    def get_conclusion_by_visit(self, visit_id: str) -> Conclusion | None:
        visit = self._find_visit(visit_id)
        target_id = visit.id if visit else visit_id
        return (
            self.db.query(Conclusion).filter(Conclusion.visit_id == target_id).first()
        )

    # 6. Tóm tắt toàn bộ hồ sơ lượt khám phục vụ In Phiếu Khám
    def get_visit_summary(self, visit_id: str) -> VisitSummaryResponse:
        visit = self._find_visit(visit_id)
        if not visit:
            raise ResourceNotFound("Visit", visit_id)

        patient = visit.patient
        package_name = visit.package.name if visit.package else "Khám theo chỉ định"

        # Lấy danh sách dịch vụ và kết quả tương ứng
        services_summary = []
        for p in visit.progress_items:
            exam_res = self.get_exam_result(p.id)
            services_summary.append(
                VisitSummaryServiceItem(
                    progress_id=p.id,
                    service_code=p.exam_service.code,
                    service_name=p.exam_service.name,
                    category=p.exam_service.category,
                    status=p.status,
                    result_content=exam_res.result_content if exam_res else None,
                    attachment_url=exam_res.attachment_url if exam_res else None,
                )
            )

        diagnoses = self.get_diagnoses_by_visit(visit.id)
        prescriptions = self.get_prescriptions_by_visit(visit.id)
        plans = self.get_treatment_plans_by_visit(visit.id)
        conclusion = self.get_conclusion_by_visit(visit.id)

        # Lấy tên bác sĩ kết luận hoặc bác sĩ phụ trách
        doctor_name = None
        if conclusion:
            doc_account = (
                self.db.query(Account)
                .filter(Account.id == conclusion.doctor_id)
                .first()
            )
            if doc_account:
                doctor_name = doc_account.full_name

        return VisitSummaryResponse(
            visit_id=visit.id,
            visit_code=visit.visit_code,
            check_in_at=visit.check_in_at,
            completed_at=visit.completed_at,
            patient_name=patient.full_name if patient else "N/A",
            patient_dob=patient.date_of_birth if patient else get_utc_now().date(),
            patient_gender=patient.gender if patient else "OTHER",
            patient_phone=patient.phone_number if patient else "N/A",
            patient_address=patient.address if patient else None,
            package_name=package_name,
            doctor_name=doctor_name,
            services=services_summary,
            diagnoses=[DiagnosisResponse.model_validate(d) for d in diagnoses],
            prescriptions=[
                PrescriptionResponse.model_validate(p) for p in prescriptions
            ],
            treatment_plans=[TreatmentPlanResponse.model_validate(tp) for tp in plans],
            conclusion=ConclusionResponse.model_validate(conclusion)
            if conclusion
            else None,
        )
