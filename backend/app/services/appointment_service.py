from typing import List, Optional

from sqlalchemy.orm import Session

from app.core.exceptions import ConstraintViolation, ResourceNotFound
from app.core.websocket import ws_manager
from app.models.customer import Appointment, Patient
from app.models.package import Package
from app.repositories.appointment_repository import AppointmentRepository
from app.schemas.appointment import AppointmentCreate, AppointmentResponse
from app.schemas.visit import StatusTransitionRequest, VisitCreateRequest
from app.services.notifications_service import NotificationsService
from app.services.visit_service import VisitService


class AppointmentService:
    def __init__(self, db: Session):
        self.db = db

    async def check_in(self, appointment_id: str, actor_id: str) -> AppointmentResponse:
        """Tiếp nhận lịch hẹn và xếp cuối hàng tại điểm được phân công trong một transaction.

        Args: appointment_id: lịch hẹn; actor_id: nhân viên hoặc bác sĩ được đại diện.
        Returns: Lịch hẹn đã tiếp nhận; gửi lại không tạo trùng lượt khám.
        Raises: ResourceNotFound, ConstraintViolation, QueueFull khi không thể tiếp nhận.
        """
        repo = AppointmentRepository(self.db)
        try:
            appt = repo.lock_appointment(appointment_id)
            if not appt:
                raise ResourceNotFound("Appointment", appointment_id)
            if appt.status == "CHECKED_IN":
                self.db.rollback()
                return self.list_appointments(appointment_id=appt.id)[0]
            if appt.status not in {"SCHEDULED", "CONFIRMED"}:
                raise ConstraintViolation("Lịch hẹn đã hủy không thể tiếp nhận.")
            service = repo.receiving_service(actor_id)
            if not service:
                raise ConstraintViolation(
                    "Điểm được phân công chưa có dịch vụ khám đang hoạt động."
                )
            repo.lock_point(service.default_service_point_id)
            if repo.active_visit(appt.patient_id):
                raise ConstraintViolation(
                    "Bệnh nhân đang có lượt khám chưa kết thúc, không thể tiếp nhận trùng."
                )
            visits = VisitService(self.db)
            visit = visits.create_visit(
                VisitCreateRequest(
                    patient_id=appt.patient_id,
                    package_id=appt.package_id,
                    visit_type="PACKAGE" if appt.package_id else "SYMPTOM_ORDER",
                ),
                creator_id=actor_id,
                commit=False,
            )
            progress = repo.initial_progress(visit, service)
            await visits.update_progress_status(
                progress.id,
                StatusTransitionRequest(
                    new_status="WAITING",
                    expected_version=progress.version,
                    is_proxy_action=bool(self.db.info.get("delegation")),
                ),
                actor_id=actor_id,
                commit=False,
            )
            previous_status = appt.status
            appt.status = "CHECKED_IN"
            repo.audit_check_in(
                appt.id,
                visit.id,
                actor_id,
                previous_status,
                self.db.info.get("delegation", {}),
            )
            self.db.commit()
        except Exception:
            self.db.rollback()
            raise
        await ws_manager.broadcast_event(
            "queue.updated", {"service_point_id": progress.service_point_id}
        )
        return self.list_appointments(appointment_id=appt.id)[0]

    def list_appointments(
        self,
        status: Optional[str] = None,
        patient_id: Optional[str] = None,
        limit: int = 100,
        appointment_id: Optional[str] = None,
    ) -> List[AppointmentResponse]:
        q = self.db.query(Appointment)
        if appointment_id:
            q = q.filter(Appointment.id == appointment_id)
        if status:
            q = q.filter(Appointment.status == status)
        if patient_id:
            q = q.filter(Appointment.patient_id == patient_id)

        appointments = q.order_by(Appointment.appointment_time.asc()).limit(limit).all()
        result = []
        for appt in appointments:
            pat = self.db.query(Patient).filter(Patient.id == appt.patient_id).first()
            pkg = (
                self.db.query(Package).filter(Package.id == appt.package_id).first()
                if appt.package_id
                else None
            )
            result.append(
                AppointmentResponse(
                    id=appt.id,
                    patient_id=appt.patient_id,
                    patient_name=pat.full_name if pat else "N/A",
                    patient_phone=pat.phone_number if pat else "N/A",
                    package_id=appt.package_id,
                    package_name=pkg.name if pkg else None,
                    appointment_time=appt.appointment_time,
                    appointment_type=appt.appointment_type,
                    notes=appt.notes,
                    status=appt.status,
                )
            )
        return result

    def create_appointment(self, req: AppointmentCreate) -> AppointmentResponse:
        pat = self.db.query(Patient).filter(Patient.id == req.patient_id).first()
        if not pat:
            raise ResourceNotFound("Patient", req.patient_id)

        pkg_name = None
        if req.package_id:
            pkg = self.db.query(Package).filter(Package.id == req.package_id).first()
            if pkg:
                pkg_name = pkg.name

        appt = Appointment(
            patient_id=req.patient_id,
            package_id=req.package_id,
            appointment_time=req.appointment_time,
            appointment_type=req.appointment_type,
            notes=req.notes,
            status="SCHEDULED",
        )
        self.db.add(appt)
        self.db.commit()
        self.db.refresh(appt)

        notif = NotificationsService(self.db)
        meta = {
            "appointment_id": appt.id,
            "patient_name": pat.full_name,
            "patient_phone": pat.phone_number,
            "package_name": pkg_name,
            "appointment_time": appt.appointment_time.isoformat()
            if appt.appointment_time
            else None,
            "appointment_type": appt.appointment_type,
            "notes": appt.notes,
        }
        if pat.account_id:
            notif.dispatch_notifications(
                recipient_account_ids=[pat.account_id],
                notification_type="APPOINTMENT_CREATED",
                title="Đặt lịch hẹn khám thành công",
                content=f"Lịch hẹn ({appt.appointment_type}) cho {pat.full_name} đã được ghi nhận"
                + (f" - {pkg_name}." if pkg_name else "."),
                severity="SUCCESS",
                related_entity_type="APPOINTMENT",
                related_entity_id=appt.id,
                metadata={**meta, "recommended_tab": "journey"},
            )
        coords = notif.role_recipients(["COORDINATOR"])
        notif.dispatch_notifications(
            recipient_account_ids=coords,
            notification_type="APPOINTMENT_CREATED",
            title=f"Lịch hẹn mới: {pat.full_name}",
            content=f"Bệnh nhân {pat.full_name} ({pat.phone_number}) vừa có lịch hẹn {appt.appointment_type}.",
            severity="INFO",
            related_entity_type="APPOINTMENT",
            related_entity_id=appt.id,
            metadata={**meta, "recommended_tab": "appointments"},
        )

        return AppointmentResponse(
            id=appt.id,
            patient_id=appt.patient_id,
            patient_name=pat.full_name,
            patient_phone=pat.phone_number,
            package_id=appt.package_id,
            package_name=pkg_name,
            appointment_time=appt.appointment_time,
            appointment_type=appt.appointment_type,
            notes=appt.notes,
            status=appt.status,
        )

    def update_appointment_status(
        self, appointment_id: str, new_status: str
    ) -> AppointmentResponse:
        appt = (
            self.db.query(Appointment).filter(Appointment.id == appointment_id).first()
        )
        if not appt:
            raise ResourceNotFound("Appointment", appointment_id)

        if new_status == "CHECKED_IN" or appt.status == "CHECKED_IN":
            raise ConstraintViolation(
                "Lịch đã tiếp nhận không được đổi lại trạng thái; tiếp nhận phải qua luồng xếp hàng."
            )
        appt.status = new_status
        self.db.commit()
        self.db.refresh(appt)

        pat = self.db.query(Patient).filter(Patient.id == appt.patient_id).first()
        pkg = (
            self.db.query(Package).filter(Package.id == appt.package_id).first()
            if appt.package_id
            else None
        )

        if pat and pat.account_id:
            NotificationsService(self.db).dispatch_notifications(
                recipient_account_ids=[pat.account_id],
                notification_type="APPOINTMENT_STATUS_CHANGED",
                title=f"Cập nhật trạng thái lịch hẹn: {new_status}",
                content=f"Lịch hẹn của {pat.full_name} đã chuyển sang trạng thái {new_status}.",
                severity="WARNING" if new_status == "CANCELLED" else "INFO",
                related_entity_type="APPOINTMENT",
                related_entity_id=appt.id,
                metadata={
                    "appointment_id": appt.id,
                    "patient_name": pat.full_name,
                    "package_name": pkg.name if pkg else None,
                    "appointment_time": appt.appointment_time.isoformat()
                    if appt.appointment_time
                    else None,
                    "new_status": new_status,
                    "notes": appt.notes,
                    "recommended_tab": "journey",
                },
            )

        return AppointmentResponse(
            id=appt.id,
            patient_id=appt.patient_id,
            patient_name=pat.full_name if pat else "N/A",
            patient_phone=pat.phone_number if pat else "N/A",
            package_id=appt.package_id,
            package_name=pkg.name if pkg else None,
            appointment_time=appt.appointment_time,
            appointment_type=appt.appointment_type,
            notes=appt.notes,
            status=appt.status,
        )
