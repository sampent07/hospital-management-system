"""Xác thực trực tiếp: mã một lần, có hạn, giới hạn thử và ràng buộc phiên."""

import hashlib
import hmac
import re
import secrets
from datetime import UTC, timedelta
from uuid import uuid4

from app.core.config import settings
from app.core.database import get_utc_now
from app.core.exceptions import AppException, ConstraintViolation
from app.core.security import get_password_hash, verify_password
from app.models import (
    Account,
    Company,
    PatientProfileLink,
    SystemLog,
    VerificationChallenge,
)
from app.repositories.notification_repository import NotificationRepository
from app.repositories.verification_repository import VerificationRepository
from app.services.auth_service import AuthService
from app.services.company_account_service import CompanyAccountService


def digest(challenge_id, code):
    return hmac.new(
        settings.SECRET_KEY.encode(), f"{challenge_id}:{code}".encode(), hashlib.sha256
    ).hexdigest()


class VerificationService:
    def __init__(self, db):
        self.db = db
        self.repo = VerificationRepository(db)

    def issue(self, account, purpose, payload=None):
        """Tạo mã demo có hạn; từ chối nếu chưa cấu hình kênh xác thực ngoài demo."""
        if not settings.AUTH_DEMO_VERIFICATION:
            raise AppException(
                "VERIFICATION_CHANNEL_UNAVAILABLE",
                "Chưa cấu hình kênh gửi mã xác thực.",
                503,
            )
        now = get_utc_now()
        latest = self.repo.latest(account.id)
        if (
            latest
            and (
                now - latest.created_at.replace(tzinfo=latest.created_at.tzinfo or UTC)
            ).total_seconds()
            < settings.OTP_RESEND_SECONDS
        ):
            raise AppException(
                "VERIFICATION_RATE_LIMIT", "Vui lòng chờ trước khi yêu cầu mã mới.", 429
            )
        code = f"{secrets.randbelow(1000000):06d}"
        challenge_id = str(uuid4())
        row = VerificationChallenge(
            id=challenge_id,
            account_id=account.id,
            purpose=purpose,
            code_digest=digest(challenge_id, code),
            payload=payload or {},
            session_version=account.session_version,
            expires_at=now + timedelta(seconds=settings.OTP_TTL_SECONDS),
        )
        self.db.add(row)
        self.db.flush()
        return {
            "id": row.id,
            "status": "UNVERIFIED",
            "expires_at": row.expires_at,
            "demo_code": code,
        }

    def register_patient(self, request):
        """Tạo hồ sơ chưa kích hoạt và mã xác thực trong một transaction."""
        try:
            account = AuthService(self.db).register_patient(
                request, activate=False, commit=False
            )
            receipt = self.issue(account, "ACTIVATE")
            self.db.commit()
            return receipt
        except Exception:
            self.db.rollback()
            raise

    def register_company(self, request, actor_id=None):
        """Tạo doanh nghiệp chưa xác thực; cả online/offline đều phải nhập mã trước đăng nhập."""
        try:
            result = CompanyAccountService(self.db).register(
                request, actor_id, activate=False, commit=False
            )
            account = self.repo.get(Account, result["account_id"])
            receipt = self.issue(account, "ACTIVATE")
            self.db.commit()
            return receipt
        except Exception:
            self.db.rollback()
            raise

    def resend(self, request):
        """Cấp lại mã kích hoạt khi biết mật khẩu; không mở lại tài khoản bị khóa."""
        account = self.repo.account_by_username(request.username)
        if (
            not account
            or not verify_password(
                request.password.get_secret_value(), account.hashed_password
            )
            or account.status != "UNVERIFIED"
        ):
            raise AppException(
                "INVALID_VERIFICATION_ACCOUNT",
                "Không thể cấp mã cho thông tin này.",
                400,
            )
        try:
            result = self.issue(account, "ACTIVATE")
            self.db.commit()
            return result
        except Exception:
            self.db.rollback()
            raise

    def request_change(self, account_id, request):
        """Xác thực mật khẩu hiện tại và tạo yêu cầu đổi thông tin, chưa áp dụng thay đổi."""
        account = self.repo.get(Account, account_id)
        if not verify_password(
            request.current_password.get_secret_value(), account.hashed_password
        ):
            raise AppException("INVALID_PASSWORD", "Mật khẩu hiện tại không đúng.", 400)
        value = request.value
        if request.purpose == "PASSWORD":
            if len(value) < 12 or len(value.encode()) > 72:
                raise ConstraintViolation(
                    "Mật khẩu mới cần ít nhất 12 ký tự, không quá 72 byte."
                )
            value = get_password_hash(value)
        elif request.purpose == "EMAIL" and not re.fullmatch(
            r"[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+", value
        ):
            raise ConstraintViolation("Email không hợp lệ.")
        elif request.purpose == "PHONE" and not re.fullmatch(r"\+?\d{9,15}", value):
            raise ConstraintViolation("Số điện thoại không hợp lệ.")
        elif request.purpose == "REPRESENTATIVE" and account.role != "COMPANY":
            raise ConstraintViolation("Chỉ doanh nghiệp được đổi người đại diện.")
        elif request.purpose == "LINK_PATIENT" and account.role != "PATIENT":
            raise ConstraintViolation("Chỉ bệnh nhân được liên kết hồ sơ.")
        try:
            result = self.issue(
                account, request.purpose, {"value": value, "identity": request.identity}
            )
            self.db.commit()
            return result
        except Exception:
            self.db.rollback()
            raise

    def verify(self, request, actor_id=None):
        """Kiểm tra và sử dụng mã đúng một lần; sai mã tăng bộ đếm, mã hết hạn không dùng lại."""
        try:
            challenge = self.repo.get(
                VerificationChallenge, request.challenge_id, lock=True
            )
            account = self.repo.get(Account, challenge.account_id, lock=True)
            if challenge.purpose != "ACTIVATE" and actor_id != account.id:
                raise AppException(
                    "VERIFICATION_OWNER",
                    "Yêu cầu xác thực không thuộc tài khoản này.",
                    403,
                )
            valid_status = "UNVERIFIED" if challenge.purpose == "ACTIVATE" else "ACTIVE"
            if (
                account.status != valid_status
                or account.session_version != challenge.session_version
            ):
                raise ConstraintViolation(
                    "Tài khoản hoặc phiên đã thay đổi. Hãy yêu cầu mã mới."
                )
            correct = hmac.compare_digest(
                challenge.code_digest, digest(challenge.id, request.code)
            )
            if not self.repo.attempt(
                challenge.id, settings.OTP_MAX_ATTEMPTS, get_utc_now(), correct
            ):
                raise ConstraintViolation(
                    "Mã đã dùng, đã hết hạn hoặc đã vượt số lần thử."
                )
            if not correct:
                self.db.commit()
                raise AppException("INVALID_OTP", "Mã xác thực không đúng.", 400)
            self.apply(account, challenge)
            account.session_version += 1
            self.db.add(
                SystemLog(
                    actor_id=account.id,
                    action_type="ACCOUNT_VERIFIED_CHANGE",
                    target_type="accounts",
                    target_id=account.id,
                    details={"purpose": challenge.purpose, "verified": True},
                )
            )
            self.db.commit()
            return {
                "status": "ACTIVE",
                "message": "Xác thực thành công. Vui lòng đăng nhập lại.",
            }
        except Exception:
            self.db.rollback()
            raise

    def apply(self, account, challenge):
        """Áp dụng thay đổi đã xác thực; không sửa giấy phép/chuyên môn cần hậu kiểm nhân viên."""
        purpose, payload = challenge.purpose, challenge.payload
        if purpose == "ACTIVATE":
            account.status = "ACTIVE"
            account.verification_level = "SELF_VERIFIED"
            if account.company_id:
                company = self.repo.get(Company, account.company_id, lock=True)
                company.status = "ACTIVE"
                company.verification_level = "SELF_VERIFIED"
                NotificationRepository(self.db).add_for_admins(
                    "Có tài khoản doanh nghiệp mới xác thực cần hậu kiểm.",
                    "COMPANY_ACCOUNT_REQUEST",
                )
        elif purpose == "PASSWORD":
            account.hashed_password = payload["value"]
        elif purpose == "LINK_PATIENT":
            patient = self.repo.patient_by_code(payload["value"])
            if (
                not patient
                or patient.account_id
                or self.repo.patient_link(patient.id)
                or not payload.get("identity")
                or payload["identity"]
                not in {patient.phone_number, patient.id_card_number}
            ):
                raise ConstraintViolation(
                    "Không thể liên kết: hồ sơ không khớp hoặc tài khoản đã có hồ sơ. Liên hệ bệnh viện để đối chiếu, không ghi đè hồ sơ cũ."
                )
            self.db.add(
                PatientProfileLink(account_id=account.id, patient_id=patient.id)
            )
        else:
            profile = self.repo.contact(account)
            if profile is None:
                raise ConstraintViolation("Không tìm thấy hồ sơ liên hệ.")
            field = {
                "PHONE": "phone_number",
                "EMAIL": "email",
                "REPRESENTATIVE": "contact_person",
            }[purpose]
            setattr(profile, field, payload["value"])
            if purpose == "REPRESENTATIVE":
                account.full_name = payload["value"]
