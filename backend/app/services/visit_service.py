from datetime import timezone
from typing import Optional

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_utc_now
from app.core.exceptions import (
    ConcurrentUpdateError,
    ConstraintViolation,
    InvalidStatusTransition,
    QueueFull,
    ResourceNotFound,
    UndoWindowExpired,
)
from app.core.websocket import ws_manager
from app.models.account import Account, SystemLog
from app.models.customer import Appointment, CompanyBatchPatient, DoctorSchedule, Patient
from app.models.package import PackageServiceItem
from app.models.service import ExamService, ServicePoint
from app.models.visit import Visit, VisitProgress
from app.repositories.admin_repository import AdminRepository
from app.repositories.visit_repository import ProgressRepository, VisitRepository
from app.schemas.visit import StatusTransitionRequest, VisitCreateRequest
from app.schemas.visit import ArrivalConfirmationRequest
from app.core.arrival_codes import verify_arrival_code
from app.services.staffing_service import StaffingService

VALID_TRANSITIONS = {
    "NOT_STARTED": ["WAITING"],
    "WAITING": ["IN_PROGRESS", "NOT_STARTED"],  # Hỗ trợ trả lại
    "IN_PROGRESS": ["COMPLETED", "WAITING"],
    "COMPLETED": [],  # Không chuyển tiếp sau khi đã hoàn thành
}


class VisitService:
    def __init__(self, db: Session):
        self.db = db
        self.visit_repo = VisitRepository(db)
        self.progress_repo = ProgressRepository(db)

    def current_consultation(self, actor_id: str) -> VisitProgress | None:
        """Return the unfinished consultation currently owned by this doctor."""
        return (
            self.db.query(VisitProgress)
            .filter(
                VisitProgress.status == "IN_PROGRESS",
                (VisitProgress.performed_by_id == actor_id)
                | (VisitProgress.responsible_doctor_id == actor_id),
            )
            .order_by(VisitProgress.started_at.desc())
            .first()
        )

    def require_current_visit(self, actor_id: str, visit_id: str) -> Visit:
        current = self.current_consultation(actor_id)
        if not current or current.visit_id != visit_id:
            raise ConstraintViolation("Bác sĩ chỉ được cập nhật lượt khám đang thực hiện.")
        visit = self.visit_repo.get_visit_with_details(visit_id)
        if not visit:
            raise ResourceNotFound("Visit", visit_id)
        return visit

    def create_visit(
        self,
        req: VisitCreateRequest,
        creator_id: Optional[str] = None,
        appointment_id: Optional[str] = None,
        company_registration_id: Optional[str] = None,
        commit: bool = True,
    ) -> Visit:
        """Tiếp nhận bệnh nhân, tạo lượt khám và sinh các dịch vụ khởi tạo."""
        patient = self.db.query(Patient).filter(Patient.id == req.patient_id).first()
        if not patient:
            raise ResourceNotFound("Patient", req.patient_id)

        queue_number = self.visit_repo.get_next_queue_number_for_today()
        now = get_utc_now()
        visit_code = f"VK-{now.strftime('%Y%m%d')}-{queue_number:03d}"

        new_visit = Visit(
            visit_code=visit_code,
            patient_id=req.patient_id,
            appointment_id=appointment_id,
            package_id=req.package_id,
            company_registration_id=company_registration_id,
            visit_type=req.visit_type,
            reception_channel=req.reception_channel,
            is_priority=req.is_priority,
            queue_number=queue_number,
            status="REGISTERED",
            check_in_at=now,
            created_by_id=creator_id,
        )
        self.db.add(new_visit)
        self.db.flush()

        # Nếu khám theo gói, tự động thêm các dịch vụ của gói
        if req.package_id:
            pkg_items = (
                self.db.query(PackageServiceItem)
                .filter(PackageServiceItem.package_id == req.package_id)
                .all()
            )
            for item in pkg_items:
                exam_serv = (
                    self.db.query(ExamService)
                    .filter(ExamService.id == item.exam_service_id)
                    .first()
                )
                if exam_serv:
                    progress = VisitProgress(
                        visit_id=new_visit.id,
                        exam_service_id=exam_serv.id,
                        service_point_id=exam_serv.default_service_point_id,
                        service_source="PACKAGE",
                        status="WAITING",
                        assigned_at=now,
                        queued_at=None,
                        patient_arrived_at=None,
                        version=1,
                    )
                    self.db.add(progress)

        if commit:
            self.db.commit()
        else:
            self.db.flush()
        return self.visit_repo.get_visit_with_details(new_visit.id)

    async def confirm_patient_arrival(
        self,
        progress_id: str,
        account_id: str,
        req: ArrivalConfirmationRequest,
        expected_visit_id: str | None = None,
    ) -> VisitProgress:
        """Ghi nhận bệnh nhân đã đến đúng phòng bằng PIN hoặc QR còn hiệu lực."""
        progress = self.progress_repo.lock_progress(progress_id)
        if not progress:
            raise ResourceNotFound("VisitProgress", progress_id)
        if expected_visit_id and progress.visit_id != expected_visit_id:
            raise ResourceNotFound("VisitProgress", progress_id)
        owner = self.db.query(Patient.id).join(Visit, Visit.patient_id == Patient.id).filter(
            Visit.id == progress.visit_id, Patient.account_id == account_id
        ).first()
        if not owner:
            raise ResourceNotFound("VisitProgress", progress_id)
        if progress.status != "WAITING":
            raise ConstraintViolation("Chỉ có thể xác nhận đã đến khi dịch vụ đang chờ.")
        point = self.db.query(ServicePoint).filter(ServicePoint.id == progress.service_point_id).first()
        if req.demo_confirm:
            # Khi chưa có mã QR vật lý dán tại phòng, chỉ cho phép xác nhận trực tiếp ở môi trường DEMO_MODE
            if not settings.DEMO_MODE or not point:
                raise ConstraintViolation("Môi trường hiện tại yêu cầu quét mã QR phòng để xác nhận đã đến.")
        elif not point or not verify_arrival_code(point.code, req.room_code, req.qr_payload):
            raise ConstraintViolation("Mã QR hoặc mã phòng không đúng, đã hết hạn hoặc không thuộc điểm dịch vụ này.")
        if progress.patient_arrived_at is not None:
            return progress
        progress.patient_arrived_at = get_utc_now()
        progress.version += 1
        self.db.add(SystemLog(
            actor_id=account_id,
            action_type="PATIENT_CONFIRMED_ARRIVAL",
            target_type="VISIT_PROGRESS",
            target_id=progress.id,
            details={"visit_id": progress.visit_id, "service_point_id": progress.service_point_id},
        ))
        self.db.commit()
        await ws_manager.broadcast_event("visit_progress.patient_signal", {
            "progress_id": progress.id, "visit_id": progress.visit_id,
            "service_point_id": progress.service_point_id, "patient_arrived_at": progress.patient_arrived_at.isoformat(),
            "signal": "ARRIVAL_CONFIRMED",
            "version": progress.version,
        })
        await ws_manager.broadcast_event("queue.updated", {
            "visit_id": progress.visit_id, "service_point_id": progress.service_point_id,
        })
        return progress

    async def update_progress_status(
        self,
        progress_id: str,
        req: StatusTransitionRequest,
        actor_id: str | None = None,
    ) -> VisitProgress:
        """Cập nhật trạng thái dịch vụ (Vòng đời: NOT_STARTED -> WAITING -> IN_PROGRESS -> COMPLETED).

        Kiểm tra khóa lạc quan (Optimistic Locking) và phát sự kiện realtime.
        """
        delegation = self.db.info.get("delegation", {})
        acting_doctor_id = delegation.get("doctor_id")
        if actor_id and req.new_status in {"IN_PROGRESS", "COMPLETED"}:
            self.progress_repo.lock_doctor(acting_doctor_id or actor_id)
        progress = self.progress_repo.lock_progress(progress_id)
        if not progress:
            raise ResourceNotFound("VisitProgress", progress_id)

        # 1. Kiểm tra khóa lạc quan (Optimistic Lock)
        if progress.version != req.expected_version:
            raise ConcurrentUpdateError(
                f"Dữ liệu đã thay đổi (Phiên bản hiện tại: {progress.version}, Bạn gửi: {req.expected_version})."
            )

        # 2. Kiểm tra tính hợp lệ của bước chuyển trạng thái
        allowed_next = VALID_TRANSITIONS.get(progress.status, [])
        if req.new_status not in allowed_next:
            raise InvalidStatusTransition(
                f"Không thể chuyển trạng thái từ '{progress.status}' sang '{req.new_status}'."
            )

        if actor_id:
            actor = AdminRepository(self.db).get(Account, actor_id)
            responsible_actor_id = acting_doctor_id or actor.id
            if req.new_status in {"IN_PROGRESS", "COMPLETED"} and actor.role != "DOCTOR" and not acting_doctor_id:
                raise ConstraintViolation("Chỉ bác sĩ phụ trách mới được bắt đầu hoặc hoàn tất lượt khám.")
            if (actor.role == "DOCTOR" or acting_doctor_id) and not any(
                room["id"] == progress.service_point_id and room["state"] == "ELIGIBLE"
                for room in StaffingService(self.db).eligibility(responsible_actor_id)
            ):
                raise ConstraintViolation(
                    "Bác sĩ không có phạm vi hành nghề tại khoa/phòng này."
                )
            if (actor.role == "DOCTOR" or acting_doctor_id) and req.new_status in {
                "IN_PROGRESS",
                "COMPLETED",
            }:
                if req.new_status == "IN_PROGRESS":
                    active = self.current_consultation(responsible_actor_id)
                    if active and active.id != progress.id:
                        raise ConstraintViolation(
                            "Bác sĩ cần hoàn tất hoặc hủy lượt đang khám trước khi nhận bệnh nhân tiếp theo."
                        )
                elif progress.status != "IN_PROGRESS" or (
                    progress.performed_by_id != actor_id
                    and progress.responsible_doctor_id != responsible_actor_id
                ):
                    raise ConstraintViolation(
                        "Bác sĩ chỉ được hoàn tất lượt khám do mình đang thực hiện."
                    )
                progress.responsible_doctor_id = responsible_actor_id
        now = get_utc_now()
        previous_status = progress.status

        # 3. Áp dụng chuyển trạng thái
        if req.new_status == "WAITING":
            # Kiểm tra sức chứa hàng đợi
            sp = self.progress_repo.lock_service_point(progress.service_point_id)
            if sp:
                waiting_count = self.progress_repo.count_at_point(sp.id, "WAITING", arrived_only=True)
                if waiting_count >= sp.queue_capacity:
                    raise QueueFull(
                        f"Hàng đợi tại điểm '{sp.name}' đã đầy ({sp.queue_capacity} người)."
                    )
            progress.queued_at = now

        elif req.new_status == "IN_PROGRESS":
            if not progress.patient_arrived_at:
                raise ConstraintViolation("Bệnh nhân cần quét QR check-in tại phòng trước khi bác sĩ bắt đầu khám.")
            prerequisite = self.progress_repo.unfinished_prerequisite(progress)
            if prerequisite:
                raise ConstraintViolation(prerequisite.description or prerequisite.name)
            sp = self.progress_repo.lock_service_point(progress.service_point_id)
            if sp and self.progress_repo.count_at_point(sp.id, "IN_PROGRESS") >= sp.resource_count:
                raise QueueFull(f"Điểm dịch vụ '{sp.name}' đã hết chỗ khám.")
            progress.started_at = now

        elif req.new_status == "COMPLETED":
            progress.completed_at = now
            progress.completion_source = "DOCTOR" if actor_id else "STAFF"

        progress.status = req.new_status
        progress.performed_by_id = actor_id or req.performed_by_id
        progress.is_proxy_action = req.is_proxy_action or bool(delegation)
        progress.version += 1  # Tăng phiên bản
        visit = self.visit_repo.get_by_id(progress.visit_id)
        if visit and req.new_status == "IN_PROGRESS":
            visit.status = "IN_PROGRESS"
        elif visit and req.new_status == "COMPLETED":
            unfinished = self.db.query(VisitProgress.id).filter(
                VisitProgress.visit_id == visit.id,
                VisitProgress.id != progress.id,
                VisitProgress.status.notin_(["COMPLETED", "CANCELLED"]),
            ).first()
            if not unfinished:
                visit.status = "COMPLETED"
                visit.completed_at = now

        # Ghi nhật ký hệ thống bất biến
        log_entry = SystemLog(
            actor_id=actor_id or req.performed_by_id,
            action_type="UPDATE_STATUS",
            target_type="VISIT_PROGRESS",
            target_id=progress.id,
            details={
                "from_status": previous_status,
                "to_status": req.new_status,
                "version": progress.version,
            },
        )
        self.db.add(log_entry)
        self.db.commit()

        # Phát sự kiện Realtime qua WebSocket sau khi commit thành công
        await ws_manager.broadcast_event(
            "visit_progress.status_changed",
            {
                "progress_id": progress.id,
                "visit_id": progress.visit_id,
                "service_point_id": progress.service_point_id,
                "status": progress.status,
                "version": progress.version,
            },
        )
        await ws_manager.broadcast_event(
            "queue.updated", {"service_point_id": progress.service_point_id}
        )

        return progress

    async def cancel_in_progress(self, progress_id: str, actor_id: str, reason: str) -> VisitProgress:
        progress = self.progress_repo.lock_progress(progress_id)
        if not progress:
            raise ResourceNotFound("VisitProgress", progress_id)
        actor = self.db.query(Account).filter(Account.id == actor_id).first()
        delegation = self.db.info.get("delegation", {})
        responsible_doctor_id = delegation.get("doctor_id") or actor_id
        if not actor or (actor.role != "DOCTOR" and not delegation):
            raise ConstraintViolation("Chỉ bác sĩ phụ trách mới được hủy lượt đang khám.")
        if progress.status != "IN_PROGRESS" or (
            progress.performed_by_id != actor_id
            and progress.responsible_doctor_id != responsible_doctor_id
        ):
            raise ConstraintViolation("Lượt khám không còn do bác sĩ này thực hiện.")
        if not reason.strip():
            raise ConstraintViolation("Cần ghi lý do hủy lượt khám.")
        progress.status = "CANCELLED"
        progress.cancelled_at = get_utc_now()
        progress.cancellation_reason = reason.strip()
        progress.is_proxy_action = bool(delegation)
        progress.version += 1
        visit = self.visit_repo.get_by_id(progress.visit_id)
        if visit:
            visit.status = "CANCELLED"
            appointment = self.db.query(Appointment).filter(
                Appointment.id == visit.appointment_id
            ).with_for_update().first() if visit.appointment_id else None
            if appointment:
                assignment = self.db.query(CompanyBatchPatient).filter(
                    CompanyBatchPatient.appointment_id == appointment.id
                ).with_for_update().first()
                if assignment:
                    assignment.status = "AVAILABLE"
                if appointment.doctor_schedule_id:
                    schedule = self.db.query(DoctorSchedule).filter(
                        DoctorSchedule.id == appointment.doctor_schedule_id
                    ).with_for_update().first()
                    if schedule:
                        schedule.current_booked = max(0, schedule.current_booked - 1)
                        if schedule.status == "FULL" and schedule.current_booked < schedule.max_slots:
                            schedule.status = "AVAILABLE"
                appointment.status = "CANCELLED"
        self.db.add(SystemLog(
            actor_id=actor_id,
            action_type="CANCEL_VISIT_PROGRESS",
            target_type="VISIT_PROGRESS",
            target_id=progress.id,
            details={"visit_id": progress.visit_id, "reason": reason.strip(), "requeued": False},
        ))
        self.db.commit()
        await ws_manager.broadcast_event("visit_progress.status_changed", {
            "progress_id": progress.id,
            "visit_id": progress.visit_id,
            "service_point_id": progress.service_point_id,
            "status": progress.status,
            "version": progress.version,
        })
        await ws_manager.broadcast_event("queue.updated", {"service_point_id": progress.service_point_id})
        return progress

    async def undo_status_transition(
        self, progress_id: str, actor_id: str | None = None
    ) -> VisitProgress:
        """Hoàn tác trạng thái trong cửa sổ STATUS_UNDO_WINDOW_SECONDS (60 giây)."""
        delegation = self.db.info.get("delegation", {})
        doctor_id = delegation.get("doctor_id") or actor_id
        if doctor_id:
            self.progress_repo.lock_doctor(doctor_id)
        progress = self.progress_repo.lock_progress(progress_id)
        if not progress:
            raise ResourceNotFound("VisitProgress", progress_id)

        previous_status = progress.status
        if previous_status not in {"WAITING", "IN_PROGRESS", "COMPLETED"} or progress.completion_source == "AUTO_TIMEOUT":
            raise InvalidStatusTransition("Không thể hoàn tác trạng thái hiện tại.")
        if actor_id and previous_status in {"IN_PROGRESS", "COMPLETED"}:
            actor = self.progress_repo.actor_account(actor_id)
            if not actor or (actor.role != "DOCTOR" and not delegation.get("doctor_id")) or doctor_id not in {
                progress.performed_by_id, progress.responsible_doctor_id
            }:
                raise ConstraintViolation("Chỉ bác sĩ phụ trách mới được hoàn tác thao tác khám.")
        now = get_utc_now()
        # Kiểm tra mốc thời gian hoàn tác
        last_change_time = (
            progress.completed_at or progress.started_at or progress.queued_at
        )
        setting = AdminRepository(self.db).setting("STATUS_UNDO_WINDOW_SECONDS")
        undo_window = int(setting.value) if setting else settings.STATUS_UNDO_WINDOW_SECONDS
        if last_change_time and not last_change_time.tzinfo:
            last_change_time = last_change_time.replace(tzinfo=timezone.utc)
        if (
            not last_change_time
            or (now - last_change_time).total_seconds() > undo_window
        ):
            raise UndoWindowExpired()

        # Lùi lại một bước
        if previous_status == "COMPLETED":
            if doctor_id and self.current_consultation(doctor_id):
                raise ConstraintViolation("Bác sĩ cần xử lý lượt đang khám trước khi hoàn tác.")
            point = self.progress_repo.lock_service_point(progress.service_point_id)
            if point and self.progress_repo.count_at_point(point.id, "IN_PROGRESS") >= point.resource_count:
                raise QueueFull(f"Điểm dịch vụ '{point.name}' đã hết chỗ khám.")
            progress.status = "IN_PROGRESS"
            progress.completed_at = None
            progress.completion_source = None
            visit = self.visit_repo.get_by_id(progress.visit_id)
            if visit and visit.status == "COMPLETED":
                visit.status = "IN_PROGRESS"
                visit.completed_at = None
        elif previous_status == "IN_PROGRESS":
            progress.status = "WAITING"
            progress.started_at = None
        else:
            progress.status = "NOT_STARTED"
            progress.queued_at = None
            progress.patient_arrived_at = None

        progress.version += 1
        self.db.add(SystemLog(
            actor_id=actor_id, action_type="UNDO_STATUS", target_type="VISIT_PROGRESS",
            target_id=progress.id, details={"from_status": previous_status, "to_status": progress.status},
        ))
        self.db.commit()

        await ws_manager.broadcast_event(
            "visit_progress.status_changed",
            {"progress_id": progress.id, "visit_id": progress.visit_id, "status": progress.status,
             "version": progress.version, "service_point_id": progress.service_point_id},
        )
        await ws_manager.broadcast_event(
            "queue.updated", {"service_point_id": progress.service_point_id}
        )
        return progress
