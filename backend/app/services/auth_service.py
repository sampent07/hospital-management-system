from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.database import get_utc_now
from app.core.exceptions import AppException, ResourceNotFound
from app.core.security import create_access_token, get_password_hash, verify_password
from app.models import Patient
from app.models.account import Account, Doctor, StaffMember, SystemLog
from app.repositories.account_repository import AccountRepository
from app.schemas.auth import (
    LoginRequest,
    RegisterPatientRequest,
    RegisterStaffRequest,
    TokenResponse,
)


class AuthService:
    def __init__(self, db: Session):
        self.db = db
        self.repo = AccountRepository(db)

    def authenticate_user(self, req: LoginRequest) -> TokenResponse:
        """Xác thực thông tin đăng nhập, trả token; từ chối sai mật khẩu hoặc tài khoản không hoạt động."""
        account = self.repo.get_by_username(req.username)
        if not account or not verify_password(req.password, account.hashed_password):
            raise AppException(
                code="INVALID_CREDENTIALS",
                message="Tên đăng nhập hoặc mật khẩu không chính xác.",
                status_code=401,
            )

        if account.role == "COMPANY" and account.status == "PENDING_VERIFICATION":
            raise AppException(
                "COMPANY_VERIFICATION_REQUIRED",
                "Tài khoản doanh nghiệp cần xác nhận mã đăng ký trước khi đăng nhập.",
                403,
            )
        if account.role == "COMPANY" and account.status in {"PENDING", "REJECTED"}:
            raise AppException(
                "COMPANY_ACCOUNT_PENDING"
                if account.status == "PENDING"
                else "COMPANY_ACCOUNT_REJECTED",
                "Tài khoản doanh nghiệp đang chờ Admin duyệt, chưa thể đăng nhập."
                if account.status == "PENDING"
                else "Đăng ký tài khoản doanh nghiệp đã bị từ chối. Vui lòng liên hệ bệnh viện.",
                403,
            )
        if account.status != "ACTIVE":
            if account.status == "PENDING_COMPANY":
                raise AppException(code="ACCOUNT_PENDING_APPROVAL", message="Tài khoản doanh nghiệp đang chờ Quản trị viên duyệt.", status_code=403)
            if account.status == "REJECTED":
                raise AppException(code="ACCOUNT_REJECTED", message="Tài khoản đã bị từ chối. Vui lòng liên hệ Quản trị viên.", status_code=403)
            if account.status == "DISABLED":
                raise AppException(code="ACCOUNT_INACTIVE", message="Không đăng nhập được: tài khoản đã bị vô hiệu hóa. Vui lòng liên hệ quản trị viên.", status_code=403)
            raise AppException(code="ACCOUNT_INACTIVE", message=f"Tài khoản đang ở trạng thái '{account.status}'.", status_code=403)

        # Cập nhật lần đăng nhập cuối
        account.last_login_at = get_utc_now()
        self.db.add(
            SystemLog(
                actor_id=account.id,
                action_type="LOGIN",
                target_type="accounts",
                target_id=account.id,
                details={},
            )
        )
        self.db.commit()

        token = create_access_token(
            subject=account.id,
            role=account.role,
            session_version=account.session_version,
        )
        return TokenResponse(
            access_token=token,
            role=account.role,
            username=account.username,
            full_name=account.full_name,
            account_id=account.id,
        )

    def register_staff(self, req: RegisterStaffRequest) -> Account:
        if self.repo.get_by_username(req.username):
            raise AppException(
                code="USERNAME_EXISTS",
                message="Tên đăng nhập đã tồn tại.",
                status_code=400,
            )

        if req.staff_type not in ["DOCTOR", "COORDINATOR"]:
            raise AppException(
                code="INVALID_ROLE",
                message="Nhân viên chỉ có thể đăng ký vai trò DOCTOR hoặc COORDINATOR.",
                status_code=400,
            )

        new_acc = Account(
            username=req.username,
            hashed_password=get_password_hash(req.password),
            full_name=req.full_name,
            employee_code=req.employee_code,
            role=req.staff_type,
            status="ACTIVE",
        )
        self.db.add(new_acc)
        self.db.flush()

        staff_profile = StaffMember(
            id=new_acc.id,
            staff_type=req.staff_type,
            phone_number=req.phone_number,
            email=req.email,
        )
        self.db.add(staff_profile)
        self.db.flush()

        if req.staff_type == "DOCTOR":
            doc = Doctor(
                id=new_acc.id,
                specialty=req.specialty or "Đa khoa",
                license_number=req.license_number or "CCHN-DEFAULT",
            )
            self.db.add(doc)

        self.db.add(
            SystemLog(
                actor_id=new_acc.id,
                action_type="ACCOUNT_CREATE",
                target_type="accounts",
                target_id=new_acc.id,
                details={
                    "source": "staff_registration",
                    "role": new_acc.role,
                    "status": "ACTIVE",
                },
            )
        )
        self.db.commit()
        return new_acc

    def register_patient(self, req: RegisterPatientRequest) -> Account:
        """Bệnh nhân tự đăng ký; trả tài khoản, lỗi nếu trùng hoặc mật khẩu vượt giới hạn."""
        if len(req.password.encode("utf-8")) > 72:
            raise AppException("INVALID_PASSWORD", "Mật khẩu vượt 72 byte UTF-8.", 400)
        if req.date_of_birth > get_utc_now().date():
            raise AppException(
                "INVALID_BIRTH_DATE", "Ngày sinh không được ở tương lai.", 400
            )
        try:
            account = Account(
                username=req.username,
                full_name=req.full_name,
                hashed_password=get_password_hash(req.password),
                role="PATIENT",
                status="ACTIVE",
            )
            self.db.add(account)
            self.db.flush()
            self.db.add(
                Patient(
                    account_id=account.id,
                    full_name=req.full_name,
                    date_of_birth=req.date_of_birth,
                    gender=req.gender,
                    phone_number=req.phone_number,
                )
            )
            self.db.flush()
            self.db.add(
                SystemLog(
                    actor_id=account.id,
                    action_type="ACCOUNT_CREATE",
                    target_type="accounts",
                    target_id=account.id,
                    details={"source": "patient_registration"},
                )
            )
            self.db.commit()
            self.db.refresh(account)
            return account
        except IntegrityError as exc:
            self.db.rollback()
            raise AppException(
                "USERNAME_EXISTS", "Tên đăng nhập đã tồn tại.", 409
            ) from exc

    def logout(self, account_id: str) -> None:
        """Nhận ID tài khoản, thu hồi phiên và ghi audit; ném lỗi nếu không tồn tại."""
        account = self.repo.get_by_id(account_id)
        if not account:
            raise ResourceNotFound("Account", account_id)
        account.session_version += 1
        self.db.add(
            SystemLog(
                actor_id=account.id,
                action_type="LOGOUT",
                target_type="accounts",
                target_id=account.id,
                details={},
            )
        )
        self.db.commit()
