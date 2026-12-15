"""Truy vấn và cập nhật có điều kiện cho mã xác thực một lần."""

from typing import Any, cast

from sqlalchemy import update
from sqlalchemy.engine import CursorResult

from app.models import (
    Account,
    Company,
    Patient,
    PatientProfileLink,
    StaffMember,
    VerificationChallenge,
)
from app.repositories.admin_repository import AdminRepository


class VerificationRepository(AdminRepository):
    def account_by_username(self, username):
        return self.db.query(Account).filter_by(username=username).first()

    def latest(self, account_id):
        return (
            self.db.query(VerificationChallenge)
            .filter_by(account_id=account_id)
            .order_by(VerificationChallenge.created_at.desc())
            .first()
        )

    def attempt(self, challenge_id, limit, now, correct):
        values = {"attempts": VerificationChallenge.attempts + 1}
        if correct:
            values["consumed_at"] = now
        return (
            cast(
                CursorResult[Any],
                self.db.execute(
                    update(VerificationChallenge)
                    .where(
                        VerificationChallenge.id == challenge_id,
                        VerificationChallenge.consumed_at.is_(None),
                        VerificationChallenge.expires_at > now,
                        VerificationChallenge.attempts < limit,
                    )
                    .values(**values)
                    .execution_options(synchronize_session=False)
                ),
            ).rowcount
            == 1
        )

    def contact(self, account):
        if account.role == "COMPANY":
            return self.db.get(Company, account.company_id)
        if account.role == "PATIENT":
            return self.db.query(Patient).filter_by(account_id=account.id).first()
        return self.db.get(StaffMember, account.id)

    def patient_by_code(self, code):
        return (
            self.db.query(Patient).filter_by(public_code=code).with_for_update().first()
        )

    def has_patient(self, account_id):
        return (
            self.db.query(Patient).filter_by(account_id=account_id).first() is not None
        )

    def patient_link(self, patient_id):
        return (
            self.db.query(PatientProfileLink).filter_by(patient_id=patient_id).first()
        )
