from sqlalchemy.orm import Session

from app.models.account import Account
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
                Account.role.in_(["COORDINATOR", "DOCTOR"]), Account.status == "ACTIVE"
            )
            .all()
        )
