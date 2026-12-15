"""Nhận đăng ký online và duyệt nguyên tử cùng doanh nghiệp/đợt khám."""

from datetime import UTC
from uuid import uuid4

from sqlalchemy.exc import IntegrityError

from app.core.database import get_utc_now
from app.core.exceptions import AppException, ConstraintViolation, PermissionDenied
from app.models import (
    Company,
    CompanyOnlineRequest,
    CompanyPackageInvoice,
    CompanyPackageRegistration,
    Package,
    SystemLog,
)
from app.repositories.admin_repository import record_dict
from app.repositories.company_online_repository import CompanyOnlineRepository
from app.repositories.notification_repository import NotificationRepository


class CompanyOnlineService:
    def __init__(self, db):
        self.db = db
        self.repo = CompanyOnlineRepository(db)

    def _validate_package(self, package_id):
        package = self.repo.get(Package, package_id, lock=True)
        if (
            package.status != "ACTIVE"
            or package.package_type != "ENTERPRISE"
            or package.base_price <= 0
        ):
            raise ConstraintViolation(
                "Gói doanh nghiệp phải đang hoạt động và có giá lớn hơn 0."
            )

    def submit(self, request, company_id=None):
        """Lưu yêu cầu chưa duyệt và báo Admin; không tạo đợt khám, lỗi sẽ rollback."""
        try:
            self._validate_package(request.package_id)
            if request.valid_from <= get_utc_now():
                raise ConstraintViolation("Thời gian bắt đầu khám phải ở tương lai.")
            row = CompanyOnlineRequest(**request.model_dump(), company_id=company_id)
            self.db.add(row)
            self.db.flush()
            NotificationRepository(self.db).add_for_admins(
                "Có đăng ký gói khám doanh nghiệp online mới cần duyệt.",
                "COMPANY_REQUEST",
            )
            self.db.add(
                SystemLog(
                    actor_id=None,
                    action_type="COMPANY_REQUEST_SUBMIT",
                    target_type="company-requests",
                    target_id=row.id,
                    details={"status": "PENDING"},
                )
            )
            self.db.commit()
            return {"id": row.id, "status": "PENDING"}
        except Exception:
            self.db.rollback()
            raise

    def review(self, request_id, request, actor_id):
        """Duyệt/từ chối một lần; tạo pháp nhân/đợt khám và nhật ký trong cùng transaction."""
        try:
            if not any(a.id == actor_id for a in self.repo.active_admins()):
                raise PermissionDenied("Tài khoản quản trị không còn hoạt động.")
            row = self.repo.get(CompanyOnlineRequest, request_id, lock=True)
            now = get_utc_now()
            if not self.repo.claim_review(
                row.id, request.decision, actor_id, request.review_note, now
            ):
                raise AppException(
                    "ALREADY_REVIEWED",
                    "Yêu cầu đã được xử lý. Hãy tải lại danh sách.",
                    409,
                )
            if request.decision == "APPROVED":
                self._approve(row, now, actor_id)
            self.db.add(
                SystemLog(
                    actor_id=actor_id,
                    action_type="COMPANY_REQUEST_REVIEW",
                    target_type="company-requests",
                    target_id=row.id,
                    details={
                        "before": {"status": "PENDING"},
                        "after": {"status": request.decision},
                        "review_note": request.review_note,
                        "registration_id": row.registration_id,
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
                "Doanh nghiệp vừa được cập nhật. Hãy tải lại và kiểm tra trước khi duyệt.",
                409,
            ) from exc
        except Exception:
            self.db.rollback()
            raise

    def _approve(self, row, now, actor_id):
        self._validate_package(row.package_id)
        if row.valid_from.replace(tzinfo=row.valid_from.tzinfo or UTC) <= now:
            raise ConstraintViolation(
                "Thời gian khám đã bắt đầu. Từ chối yêu cầu và đề nghị doanh nghiệp gửi lịch mới."
            )
        company = (
            self.repo.get(Company, row.company_id, lock=True)
            if row.company_id
            else self.repo.company_by_tax(row.tax_code)
        )
        if company and (
            company.status != "ACTIVE"
            or company.name.casefold().strip() != row.name.casefold().strip()
        ):
            raise ConstraintViolation(
                "Mã số thuế thuộc doanh nghiệp ngừng hoạt động hoặc tên pháp nhân không khớp. Cần đối chiếu trước khi duyệt."
            )
        if company is None:
            company = Company(
                code="DN-" + uuid4().hex[:12].upper(),
                **{
                    key: getattr(row, key)
                    for key in (
                        "name",
                        "tax_code",
                        "contact_person",
                        "phone_number",
                        "email",
                        "address",
                    )
                },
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
                        "source": "COMPANY_REQUEST",
                        "request_id": row.id,
                        "fields": [
                            "name",
                            "tax_code",
                            "contact_person",
                            "phone_number",
                            "email",
                            "address",
                        ],
                    },
                )
            )
        registration = CompanyPackageRegistration(
            company_id=company.id,
            **{
                key: getattr(row, key)
                for key in (
                    "package_id",
                    "target_group",
                    "quantity_registered",
                    "valid_from",
                    "valid_to",
                )
            },
        )
        self.db.add(registration)
        self.db.flush()
        package = self.repo.get(Package, row.package_id, lock=True)
        self.db.add(
            CompanyPackageInvoice(
                id=registration.id,
                invoice_code=f"HD-DN-{registration.id.replace('-', '').upper()}",
                company_id=company.id,
                company_package_registration_id=registration.id,
                company_name_snapshot=company.name,
                company_tax_code_snapshot=company.tax_code,
                package_name_snapshot=package.name,
                target_group=registration.target_group,
                quantity=registration.quantity_registered,
                unit_price=package.base_price,
                total_amount=package.base_price * registration.quantity_registered,
                registered_at=registration.registered_at,
                valid_from=registration.valid_from,
                valid_to=registration.valid_to,
                price_is_estimated=False,
            )
        )
        row.registration_id = registration.id
        self.db.add(
            SystemLog(
                actor_id=actor_id,
                action_type="CREATE",
                target_type="registrations",
                target_id=registration.id,
                details={
                    "source": "COMPANY_REQUEST",
                    "request_id": row.id,
                    "after": record_dict(registration),
                },
            )
        )
