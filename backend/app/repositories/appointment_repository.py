from app.models.account import Account, SystemLog
from app.models.customer import Appointment
from app.models.service import ExamService, ServicePoint
from app.models.visit import Visit, VisitProgress


class AppointmentRepository:
    def __init__(self, db):
        self.db = db

    def lock_appointment(self, appointment_id):
        # Khóa ghi cả trên SQLite để hai lần tiếp nhận không tạo hai lượt khám.
        self.db.query(Appointment).filter_by(id=appointment_id).update(
            {Appointment.status: Appointment.status}, synchronize_session=False
        )
        return (
            self.db.query(Appointment)
            .filter_by(id=appointment_id)
            .populate_existing()
            .first()
        )

    def receiving_service(self, actor_id):
        actor = self.db.query(Account).filter_by(id=actor_id, status="ACTIVE").first()
        if not actor or actor.role not in {"DOCTOR", "COORDINATOR"}:
            return None
        return (
            self.db.query(ExamService)
            .join(ServicePoint, ExamService.default_service_point_id == ServicePoint.id)
            .filter(
                ServicePoint.id == actor.assigned_service_point_id,
                ServicePoint.status == "ACTIVE",
                ExamService.status == "ACTIVE",
            )
            .order_by(ExamService.code.asc())
            .first()
        )

    def lock_point(self, point_id):
        self.db.query(ServicePoint).filter_by(id=point_id).update(
            {ServicePoint.status: ServicePoint.status}, synchronize_session=False
        )

    def active_visit(self, patient_id):
        return (
            self.db.query(Visit)
            .filter(
                Visit.patient_id == patient_id,
                Visit.status.notin_(["COMPLETED", "CANCELLED"]),
            )
            .first()
        )

    def initial_progress(self, visit, service):
        progress = (
            self.db.query(VisitProgress)
            .filter_by(visit_id=visit.id, exam_service_id=service.id)
            .first()
        )
        if not progress:
            progress = VisitProgress(
                visit_id=visit.id,
                exam_service_id=service.id,
                service_point_id=service.default_service_point_id,
                service_source="INITIAL_CONSULTATION",
                status="NOT_STARTED",
                version=1,
            )
            self.db.add(progress)
            self.db.flush()
        return progress

    def audit_check_in(
        self, appointment_id, visit_id, actor_id, previous_status, delegation
    ):
        self.db.add(
            SystemLog(
                actor_id=delegation.get("actor_id", actor_id),
                action_type="APPOINTMENT_CHECKED_IN",
                target_type="APPOINTMENT",
                target_id=appointment_id,
                details={
                    "visit_id": visit_id,
                    "from_status": previous_status,
                    "to_status": "CHECKED_IN",
                    **delegation,
                },
            )
        )
