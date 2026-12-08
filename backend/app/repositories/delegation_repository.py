from sqlalchemy.orm import aliased

from app.core.database import get_utc_now
from app.models.account import Account, Authorization


class DelegationRepository:
    def __init__(self, db):
        self.db = db

    def active_coordinators(self):
        return (
            self.db.query(Account)
            .filter_by(role="COORDINATOR", status="ACTIVE")
            .order_by(Account.full_name, Account.id)
            .limit(100)
            .all()
        )

    def active_for_coordinator(self, coordinator_id):
        doctor = aliased(Account)
        now = get_utc_now()
        return (
            self.db.query(Authorization)
            .join(doctor, doctor.id == Authorization.doctor_id)
            .filter(
                Authorization.coordinator_id == coordinator_id,
                Authorization.status == "ACTIVE",
                Authorization.accepted_at.is_not(None),
                Authorization.started_at <= now,
                (Authorization.ended_at.is_(None) | (Authorization.ended_at > now)),
                doctor.role == "DOCTOR",
                doctor.status == "ACTIVE",
            )
            .order_by(Authorization.accepted_at.desc(), Authorization.id.asc())
            .first()
        )

    def account(self, account_id):
        return self.db.query(Account).filter_by(id=account_id).first()

    def other_active(self, coordinator_id, except_id):
        now = get_utc_now()
        return (
            self.db.query(Authorization)
            .filter(
                Authorization.coordinator_id == coordinator_id,
                Authorization.id != except_id,
                Authorization.status == "ACTIVE",
                (Authorization.ended_at.is_(None) | (Authorization.ended_at > now)),
            )
            .all()
        )
