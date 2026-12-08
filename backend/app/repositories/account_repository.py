from sqlalchemy.orm import Session

from app.models.account import Account, SystemLog
from app.models.service import ServicePoint
from app.repositories.base import BaseRepository


class AccountRepository(BaseRepository[Account]):
    def __init__(self, db: Session):
        super().__init__(Account, db)

    def get_by_username(self, username: str) -> Account | None:
        return self.db.query(Account).filter(Account.username == username).first()

    def get_by_employee_code(self, code: str) -> Account | None:
        return self.db.query(Account).filter(Account.employee_code == code).first()

    def get_active_staff(self) -> list[Account]:
        return (
            self.db.query(Account)
            .filter(
                Account.role.in_(["ADMIN", "COORDINATOR", "DOCTOR"]),
                Account.status == "ACTIVE",
            )
            .all()
        )

    def profile_requests(self):
        return (
            self.db.query(SystemLog)
            .filter(SystemLog.action_type == "PROFILE_REQUEST")
            .order_by(SystemLog.created_at.desc())
            .all()
        )

    def profile_decision(self, request_id):
        return (
            self.db.query(SystemLog)
            .filter(
                SystemLog.target_id == request_id,
                SystemLog.action_type.in_(["PROFILE_APPROVED", "PROFILE_REJECTED"]),
            )
            .first()
        )

    def profile_request(self, request_id):
        return (
            self.db.query(SystemLog)
            .filter_by(id=request_id, action_type="PROFILE_REQUEST")
            .with_for_update()
            .first()
        )

    def log(self, actor_id, action, target_id, details):
        entry = SystemLog(
            actor_id=actor_id,
            action_type=action,
            target_type="ACCOUNT",
            target_id=target_id,
            details=details,
        )
        self.db.add(entry)
        self.db.flush()
        return entry

    def active_service_point(self, point_id):
        return (
            self.db.query(ServicePoint).filter_by(id=point_id, status="ACTIVE").first()
        )
