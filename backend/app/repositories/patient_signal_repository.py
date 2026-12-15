"""Truy vấn hồ sơ bệnh nhân và cập nhật tín hiệu có điều kiện."""

from sqlalchemy import or_, update
from sqlalchemy.orm import joinedload, selectinload

from app.models import (
    Account,
    Patient,
    PatientProfileLink,
    ServicePoint,
    Visit,
    VisitProgress,
)


class PatientSignalRepository:
    def __init__(self, db):
        self.db = db

    def owned_visits(self, account_id):
        linked = self.db.query(PatientProfileLink.patient_id).filter_by(
            account_id=account_id
        )
        return (
            self.db.query(Visit)
            .join(Patient, Visit.patient_id == Patient.id)
            .options(
                selectinload(Visit.progress_items).joinedload(
                    VisitProgress.exam_service
                ),
                selectinload(Visit.progress_items).joinedload(
                    VisitProgress.service_point
                ),
            )
            .filter(or_(Patient.account_id == account_id, Patient.id.in_(linked)))
        )

    def owned_progress(self, account_id, visit_id, progress_id):
        return (
            self.db.query(VisitProgress)
            .join(Visit, VisitProgress.visit_id == Visit.id)
            .join(Patient, Visit.patient_id == Patient.id)
            .options(
                joinedload(VisitProgress.exam_service),
                joinedload(VisitProgress.service_point),
            )
            .filter(Visit.id == visit_id, VisitProgress.id == progress_id)
            .filter(
                or_(
                    Patient.account_id == account_id,
                    Patient.id.in_(
                        self.db.query(PatientProfileLink.patient_id).filter_by(
                            account_id=account_id
                        )
                    ),
                )
            )
            .first()
        )

    def room(self, service_point_id):
        return self.db.get(ServicePoint, service_point_id)

    def staff_room(self, account_id, service_point_id):
        return (
            self.db.query(Account)
            .filter_by(
                id=account_id,
                assigned_service_point_id=service_point_id,
                status="ACTIVE",
            )
            .first()
        )

    def mark(self, progress, field, now):
        allowed = (
            (VisitProgress.status == "WAITING")
            if field == "patient_arrived_at"
            else (
                (VisitProgress.status == "IN_PROGRESS")
                | (
                    (VisitProgress.status == "WAITING")
                    & VisitProgress.patient_arrived_at.is_not(None)
                )
            )
        )
        return (
            self.db.execute(
                update(VisitProgress)
                .where(
                    VisitProgress.id == progress.id,
                    getattr(VisitProgress, field).is_(None),
                    allowed,
                )
                .values({field: now})
                .execution_options(synchronize_session=False)
            ).rowcount
            == 1
        )
