"""Đăng ký tài khoản doanh nghiệp, duyệt và giới hạn dữ liệu theo chủ sở hữu."""

from uuid import uuid4

from sqlalchemy.exc import IntegrityError

from app.core.database import get_utc_now
from app.core.exceptions import AppException, ConstraintViolation, PermissionDenied
from app.core.security import get_password_hash
from app.models import Account, Company, CompanyAccountRequest, SystemLog
from app.repositories.admin_repository import record_dict
from app.repositories.company_online_repository import CompanyOnlineRepository
from app.repositories.notification_repository import NotificationRepository
from app.services.company_online_service import CompanyOnlineService

CONTACT_FIELDS = (
    "name",
    "tax_code",
    "contact_person",
    "phone_number",
    "email",
    "address",
)


class CompanyAccountService:
    def __init__(self, db):
        self.db = db
        self.repo = CompanyOnlineRepository(db)

    def register(self, request, actor_id=None, *, activate=True, commit=True):
        """Kích hoạt pháp nhân mới và tài khoản; đưa hồ sơ vào hậu kiểm, không tạo đợt khám."""
        try:
            if actor_id and not any(
                a.id == actor_id for a in self.repo.active_admins()
            ):
                raise PermissionDenied("Chỉ Admin được tiếp nhận hồ sơ offline.")
            if self.repo.company_by_tax(request.tax_code):
                raise ConstraintViolation(
                    "Mã số thuế đã có hồ sơ. Liên hệ bệnh viện để xác minh người đại diện; không tự liên kết tài khoản mới."
                )
            company = Company(
                code="DN-" + uuid4().hex[:12].upper(),
                status="ACTIVE" if activate else "UNVERIFIED",
                **request.model_dump(include=set(CONTACT_FIELDS)),
            )
            self.db.add(company)
            self.db.flush()
            account = Account(
                username=request.username,
                hashed_password=get_password_hash(request.password.get_secret_value()),
                full_name=request.contact_person,
                role="COMPANY",
                status="ACTIVE" if activate else "UNVERIFIED",
                company_id=company.id,
            )
            self.db.add(account)
            self.db.flush()
            row = CompanyAccountRequest(
                source="OFFLINE" if actor_id else "ONLINE",
                account_id=account.id,
                **request.model_dump(include=set(CONTACT_FIELDS)),
            )
            self.db.add(row)
            self.db.flush()
            self.db.add(
                SystemLog(
                    actor_id=actor_id or account.id,
                    action_type="CREATE",
                    target_type="companies",
                    target_id=company.id,
                    details={
                        "source": "COMPANY_ACCOUNT_REGISTER",
                        "status": account.status,
                    },
                )
            )
            if activate:
                NotificationRepository(self.db).add_for_admins(
                    "Có tài khoản doanh nghiệp mới kích hoạt cần hậu kiểm.",
                    "COMPANY_ACCOUNT_REQUEST",
                )
            self.db.add(
                SystemLog(
                    actor_id=actor_id or account.id,
                    action_type="COMPANY_ACCOUNT_REGISTER",
                    target_type="company-account-requests",
                    target_id=row.id,
                    details={
                        "status": account.status,
                        "role": "COMPANY",
                        "source": row.source,
                    },
                )
            )
            if commit:
                self.db.commit()
            return {"id": row.id, "status": account.status, "account_id": account.id}
        except IntegrityError as exc:
            self.db.rollback()
            raise AppException(
                "USERNAME_EXISTS", "Tên đăng nhập đã tồn tại. Hãy chọn tên khác.", 409
            ) from exc
        except Exception:
            self.db.rollback()
            raise

    def review(self, request_id, request, actor_id):
        """Hậu kiểm một lần sau xác thực; từ chối sẽ khóa tài khoản và thu hồi phiên."""
        try:
            if not any(a.id == actor_id for a in self.repo.active_admins()):
                raise PermissionDenied("Tài khoản quản trị không còn hoạt động.")
            row = self.repo.get(CompanyAccountRequest, request_id, lock=True)
            account = self.repo.get(Account, row.account_id, lock=True)
            if account.status == "UNVERIFIED":
                raise ConstraintViolation(
                    "Tài khoản doanh nghiệp chưa nhập mã xác thực; chưa thể hậu kiểm."
                )
            if account.status not in {
                "PENDING",
                "ACTIVE",
            } or not self.repo.claim_account_review(
                row.id, request.decision, actor_id, request.review_note, get_utc_now()
            ):
                raise AppException(
                    "ALREADY_REVIEWED", "Yêu cầu tài khoản đã được xử lý.", 409
                )
            previous_status = account.status
            if request.decision == "APPROVED":
                company = self.repo.company_by_tax(row.tax_code)
                if company and (
                    company.status != "ACTIVE"
                    or company.name.casefold().strip() != row.name.casefold().strip()
                ):
                    raise ConstraintViolation(
                        "Tên pháp nhân không khớp mã số thuế hoặc doanh nghiệp đã ngừng hoạt động. Cần đối chiếu trước khi duyệt."
                    )
                if company is None:
                    company = Company(
                        code="DN-" + uuid4().hex[:12].upper(),
                        **{key: getattr(row, key) for key in CONTACT_FIELDS},
                    )
                    self.db.add(company)
                    self.db.flush()
                    self.db.add(
                        SystemLog(
                            actor_id=actor_id,
                            action_type="CREATE",
                            target_type="companies",
                            target_id=company.id,
                            details={
                                "source": "COMPANY_ACCOUNT_REQUEST",
                                "request_id": row.id,
                            },
                        )
                    )
                account.company_id = company.id
                account.status = "ACTIVE"
            else:
                account.status = "DISABLED" if account.company_id else "REJECTED"
            account.session_version += 1
            self.db.add(
                SystemLog(
                    actor_id=actor_id,
                    action_type="COMPANY_ACCOUNT_REVIEW",
                    target_type="company-account-requests",
                    target_id=row.id,
                    details={
                        "before": {"status": previous_status},
                        "after": {"status": account.status},
                        "decision": request.decision,
                        "review_note": request.review_note,
                        "account_id": account.id,
                        "company_id": account.company_id,
                    },
                )
            )
            self.db.commit()
            self.db.refresh(row)
            return record_dict(row)
        except IntegrityError as exc:
            self.db.rollback()
            raise AppException(
                "COMPANY_CONFLICT",
                "Dữ liệu doanh nghiệp vừa thay đổi. Hãy tải lại và đối chiếu.",
                409,
            ) from exc
        except Exception:
            self.db.rollback()
            raise

    def owner(self, actor_id):
        """Lấy tài khoản và công ty của chính người đăng nhập; không nhận ID công ty từ client."""
        account = self.repo.get(Account, actor_id)
        if (
            account.role != "COMPANY"
            or account.status != "ACTIVE"
            or not account.company_id
        ):
            raise PermissionDenied(
                "Tài khoản doanh nghiệp chưa được duyệt hoặc đã bị khóa."
            )
        return account, self.repo.get(Company, account.company_id)

    def profile(self, actor_id):
        """Trả thông tin chính tài khoản và pháp nhân đã liên kết."""
        account, company = self.owner(actor_id)
        return {
            "account": {
                key: getattr(account, key)
                for key in ("username", "full_name", "public_code", "status")
            },
            "company": record_dict(company),
        }

    def list_owned(self, actor_id, page, size, requests=False):
        """Trả danh sách phân trang theo công ty của người gọi, không truy cập chéo."""
        _, company = self.owner(actor_id)
        return self.repo.own_rows(company.id, page, size, requests)

    def request_package(self, actor_id, request):
        """Gửi đăng ký gói chỉ cho công ty của tài khoản, dùng thông tin pháp nhân đã duyệt."""
        _, company = self.owner(actor_id)
        if company.status != "ACTIVE":
            raise ConstraintViolation(
                "Doanh nghiệp đã ngừng hoạt động, không thể đăng ký gói mới."
            )
        trusted = request.model_copy(
            update={key: getattr(company, key) for key in CONTACT_FIELDS}
        )
        return CompanyOnlineService(self.db).submit(trusted, company.id)
