"""Xác thực trước kích hoạt và chống dùng lại mã, khóa tài khoản hoặc đổi phiên."""

from datetime import UTC, date, datetime, timedelta
from secrets import token_urlsafe

import pytest

from app.core.exceptions import AppException
from app.models import Account, VerificationChallenge
from app.schemas.auth import RegisterPatientRequest
from app.schemas.verification import VerifyWrite
from app.services.verification_service import VerificationService


def pending(db):
    return VerificationService(db).register_patient(
        RegisterPatientRequest(
            username="verify-patient",
            password=token_urlsafe(20),
            full_name="Bệnh nhân mẫu",
            date_of_birth=date(1990, 1, 1),
            gender="MALE",
            phone_number="0900000001",
        )
    )


def test_verification_required_and_one_use(db_session):
    receipt = pending(db_session)
    account = db_session.query(Account).filter_by(username="verify-patient").one()
    assert account.status == "UNVERIFIED"
    challenge = db_session.get(VerificationChallenge, receipt["id"])
    assert challenge.code_digest != receipt["demo_code"]
    request = VerifyWrite(challenge_id=receipt["id"], code=receipt["demo_code"])
    VerificationService(db_session).verify(request)
    assert account.status == "ACTIVE" and account.verification_level == "SELF_VERIFIED"
    with pytest.raises(AppException):
        VerificationService(db_session).verify(request)


def test_wrong_code_attempts_persist_and_expired_code_rejected(db_session):
    receipt = pending(db_session)
    wrong = "000000" if receipt["demo_code"] != "000000" else "111111"
    with pytest.raises(AppException):
        VerificationService(db_session).verify(
            VerifyWrite(challenge_id=receipt["id"], code=wrong)
        )
    db_session.expire_all()
    row = db_session.get(VerificationChallenge, receipt["id"])
    assert row.attempts == 1 and row.consumed_at is None
    row.expires_at = datetime.now(UTC) - timedelta(seconds=1)
    db_session.commit()
    with pytest.raises(AppException):
        VerificationService(db_session).verify(
            VerifyWrite(challenge_id=receipt["id"], code=receipt["demo_code"])
        )


def test_verification_cannot_unlock_disabled_account(db_session):
    receipt = pending(db_session)
    account = db_session.query(Account).filter_by(username="verify-patient").one()
    account.status = "DISABLED"
    db_session.commit()
    with pytest.raises(AppException):
        VerificationService(db_session).verify(
            VerifyWrite(challenge_id=receipt["id"], code=receipt["demo_code"])
        )
    assert account.status == "DISABLED"
