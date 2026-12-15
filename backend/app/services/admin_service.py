"""Nghiệp vụ Admin: ghi nhật ký trong cùng transaction và kiểm tra ràng buộc."""

import csv
import io
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from app.core.config import settings
from app.core.database import get_utc_now
from app.core.exceptions import (
    AppException,
    ConstraintViolation,
    InvalidStatusTransition,
    PermissionDenied,
)
from app.core.permissions import ROLE_PERMISSIONS
from app.core.security import get_password_hash
from app.models import (
    Account,
    Company,
    Doctor,
    ExamService,
    Package,
    PackageTier,
    Patient,
    ServicePoint,
    StaffMember,
    SystemLog,
    SystemSetting,
)
from app.repositories.admin_repository import (
    CATALOG_MODELS,
    AdminRepository,
    record_dict,
)
from app.schemas.admin import AccountCreate, AccountUpdate, CatalogWrite, ConstraintWrite, RecordFilters
from app.services.queue_service import QueueService
from app.services.staffing_service import StaffingService
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

SETTING_LIMITS = {
    "AI_INFERENCE_TIMEOUT_MS": (1, 60000),
    "REALTIME_PROPAGATION_SECONDS": (1, 60),
    "WAIT_RETRY_SECONDS": (1, 86400),
    "STATUS_UNDO_WINDOW_SECONDS": (1, 3600),
    "OVERDUE_FACTOR": (1, 100),
}
PENDING_SETTINGS = (
    "ROUTE_COMPUTE_TIMEOUT_MS",
    "ROUTE_MIN_IMPROVEMENT_MINUTES",
    "ROUTE_RECALC_COOLDOWN_SECONDS",
)
ACCOUNT_TRANSITIONS = {
    "PENDING": {"PENDING", "ACTIVE", "REJECTED"},
    "ACTIVE": {"ACTIVE", "DISABLED", "DELETED"},
    "DISABLED": {"DISABLED", "ACTIVE", "DELETED"},
    "REJECTED": {"REJECTED", "DELETED"},
    "DELETED": {"DELETED"},
}
RULE_REFERENCES = {
    "PACKAGE": (Package, Package, {"MUTEX", "REQUIRED", "INCLUDES"}),
    "TIER": (Package, PackageTier, {"ALLOWED", "EXCLUDED"}),
    "STEP": (ExamService, ExamService, {"PRECEDES", "REQUIRED", "MUTEX"}),
    "STEP_PACKAGE": (ExamService, Package, {"REQUIRED", "EXCLUDED"}),
}


class AdminService:
    def __init__(self, db: Session):
        self.db = db
        self.repo = AdminRepository(db)

    def create_account(self, request: AccountCreate, actor_id: str):
        """Tạo tài khoản từ dữ liệu và Admin; trả tài khoản, ném lỗi trùng hoặc phân công."""
        try:
            self._lock_actor(actor_id, "staff:manage")
            if request.role == "PATIENT":
                raise PermissionDenied(
                    "Bệnh nhân tự đăng ký; Admin không tạo tài khoản bệnh nhân."
                )
            self._validate_assignment(request.role, request.assigned_service_point_id)
            if request.qualified_service_point_ids:
                raise ConstraintViolation(
                    "Không được cấp danh sách phòng thủ công; hãy nhập bằng cấp và phạm vi đã xác minh."
                )
            if request.role != "DOCTOR" and request.professional_profile is not None:
                raise ConstraintViolation("Hồ sơ bằng cấp chỉ dành cho bác sĩ.")
            account = Account(
                **request.model_dump(
                    exclude={
                        "password",
                        "professional_profile",
                        "transfer_reason",
                        "date_of_birth",
                        "gender",
                        "phone_number",
                        "specialty",
                        "license_number",
                        "degree_name",
                        "qualified_service_point_ids",
                    }
                ),
                hashed_password=get_password_hash(request.password.get_secret_value()),
            )
            self.db.add(account)
            self.db.flush()
            if account.role == "PATIENT":
                self.db.add(
                    Patient(
                        account_id=account.id,
                        full_name=account.full_name,
                        date_of_birth=request.date_of_birth,
                        gender=request.gender,
                        phone_number=request.phone_number,
                    )
                )
            else:
                self.db.add(StaffMember(id=account.id, staff_type=account.role))
                self.db.flush()
                if account.role == "DOCTOR":
                    self.db.add(
                        Doctor(
                            id=account.id,
                            specialty=request.specialty or "Chưa đối chiếu hồ sơ cũ",
                            license_number=request.license_number,
                            degree_name=request.degree_name,
                        )
                    )
            self.db.flush()
            if account.role == "DOCTOR":
                staffing = StaffingService(self.db)
                if request.professional_profile:
                    staffing.save_profile(
                        account.id, request.professional_profile, actor_id
                    )
                target = account.assigned_service_point_id
                account.assigned_service_point_id = None
                staffing.validate_transfer(
                    account, target, request.transfer_reason, actor_id
                )
                account.assigned_service_point_id = target
            self._audit(
                actor_id,
                "ACCOUNT_CREATE",
                "accounts",
                account.id,
                {"role": account.role, "status": account.status},
            )
            self.db.commit()
            return account
        except IntegrityError as exc:
            self.db.rollback()
            raise AppException(
                "DUPLICATE_ACCOUNT", "Tên đăng nhập hoặc mã nhân viên đã tồn tại.", 409
            ) from exc
        except Exception:
            self.db.rollback()
            raise

    def _validate_assignment(self, role: str, point_id: str | None):
        if not point_id:
            return
        if role not in {"DOCTOR", "COORDINATOR"}:
            raise ConstraintViolation(
                "Chỉ bác sĩ hoặc điều phối viên được phân công điểm dịch vụ."
            )
        if self.repo.get(ServicePoint, point_id).status != "ACTIVE":
            raise ConstraintViolation("Điểm phụ trách phải đang hoạt động.")

    def list_records(self, resource: str, filters: RecordFilters):
        """Lọc danh sách theo ngày cơ sở; trả phân trang, ném lỗi nếu ngày không hợp lệ."""
        if (
            filters.start_date
            and filters.end_date
            and filters.end_date < filters.start_date
        ):
            raise ConstraintViolation("Ngày kết thúc phải từ ngày bắt đầu trở đi.")
        if resource == "eligible-doctors":
            return StaffingService(self.db).eligible_doctors(
                filters.service_point_id,
                filters.page,
                filters.page_size,
                filters.search,
            )
        values = filters.model_dump()
        now = get_utc_now()
        values["as_of"] = now
        zone = ZoneInfo(settings.FACILITY_TIMEZONE)
        if filters.start_date:
            values["start"] = datetime.combine(
                filters.start_date, time.min, zone
            ).astimezone(UTC)
        if filters.end_date:
            values["end"] = datetime.combine(
                filters.end_date + timedelta(days=1), time.min, zone
            ).astimezone(UTC)
        result = self.repo.list_records(
            resource,
            filters.page,
            filters.page_size,
            filters.search,
            filters.status,
            values,
        )
        if resource == "service-points":
            coverage = {
                row["service_point_id"]: row
                for row in StaffingService(self.db).room_coverage(
                    [item["id"] for item in result["items"]]
                )
            }
            for item in result["items"]:
                item.update(coverage.get(item["id"], {}))
        if resource == "registrations":
            for item in result["items"]:
                starts = datetime.fromisoformat(item["valid_from"])
                ends = datetime.fromisoformat(item["valid_to"])
                starts = starts.replace(tzinfo=starts.tzinfo or UTC)
                ends = ends.replace(tzinfo=ends.tzinfo or UTC)
                item["can_edit"] = now < starts
                item["lifecycle_status"] = (
                    "DISABLED"
                    if item["status"] == "DISABLED"
                    else "EXPIRED"
                    if now >= ends
                    else "ONGOING"
                    if now >= starts
                    else "APPROVED"
                )
        return result

    def update_account(self, account_id: str, request: AccountUpdate, actor_id: str):
        """Cập nhật tài khoản và thu hồi phiên; trả tài khoản, ném lỗi quyền/trạng thái."""
        try:
            account = self.repo.get(Account, account_id, lock=True)
            actor = self.repo.get(Account, actor_id, lock=True)
            if account.role == "PATIENT":
                permission = "account:manage"
            elif account.role == "COMPANY":
                permission = "company:audit" if actor.role == "SYSTEM_ADMIN" else "company:manage"
            else:
                permission = "staff:manage"
            self._lock_actor(actor_id, permission)
            if actor.role == "SYSTEM_ADMIN" and account.role == "COMPANY":
                if request.model_fields_set - {"role", "status", "disable_note"} or request.status == "DELETED":
                    raise PermissionDenied("Hậu kiểm chỉ được khóa hoặc mở tài khoản doanh nghiệp.")
            if account.role == "ADMIN":
                raise PermissionDenied(
                    "Tài khoản Admin không thuộc phạm vi kiểm soát tài khoản nhân sự."
                )
            if (
                account.role == "COMPANY"
                and not account.company_id
                and request.status == "ACTIVE"
            ):
                raise ConstraintViolation(
                    "Cần duyệt yêu cầu đăng ký doanh nghiệp trước khi kích hoạt tài khoản."
                )
            if account_id == actor_id:
                raise PermissionDenied(
                    "Không được thay đổi vai trò hoặc trạng thái tài khoản của chính mình."
                )
            if request.status not in ACCOUNT_TRANSITIONS[account.status]:
                raise InvalidStatusTransition(
                    "Chuyển trạng thái tài khoản không hợp lệ."
                )
            if account.status == "DELETED":
                raise InvalidStatusTransition("Tài khoản đã xóa không thể chỉnh sửa.")
            if account.role != request.role:
                raise ConstraintViolation("Vai trò được cố định khi tạo tài khoản.")
            if (
                request.status in {"DISABLED", "DELETED"}
                and request.status != account.status
                and not request.disable_note
            ):
                raise ConstraintViolation(
                    "Phải nhập lý do vô hiệu hóa hoặc xóa mềm tài khoản.",
                    {"disable_note": "Vui lòng nhập lý do."},
                )
            point_id = (
                request.assigned_service_point_id
                if "assigned_service_point_id" in request.model_fields_set
                else account.assigned_service_point_id
            )
            if "assigned_service_point_id" in request.model_fields_set:
                if (
                    point_id != account.assigned_service_point_id
                    and account.status != "ACTIVE"
                ):
                    raise ConstraintViolation(
                        "Chỉ phân công nhân sự đang hoạt động. Mở lại tài khoản trước khi phân công."
                    )
                self._validate_assignment(account.role, point_id)
            previous_point = account.assigned_service_point_id
            coverage_before = (
                {
                    r["service_point_id"]: r["missing_doctors"]
                    for r in StaffingService(self.db).room_coverage([previous_point])
                }
                if account.role == "DOCTOR" and previous_point
                else {}
            )
            doctor = self.repo.doctor_profile(account.id)
            if request.qualified_service_point_ids is not None:
                raise ConstraintViolation(
                    "Danh sách phòng đủ điều kiện do hệ thống tính, không nhận cấp quyền thủ công."
                )
            if account.role != "DOCTOR" and request.professional_profile is not None:
                raise ConstraintViolation("Hồ sơ bằng cấp chỉ dành cho bác sĩ.")
            if account.role == "DOCTOR":
                if doctor is None and (
                    request.professional_profile is not None or request.license_number
                ):
                    if not request.license_number:
                        raise ConstraintViolation("Cần bổ sung số giấy phép hành nghề.")
                    if self.repo.staff_profile(account.id) is None:
                        self.db.add(StaffMember(id=account.id, staff_type="DOCTOR"))
                        self.db.flush()
                    doctor = Doctor(
                        id=account.id,
                        specialty=request.specialty or "Chưa đối chiếu hồ sơ cũ",
                        license_number=request.license_number,
                    )
                    self.db.add(doctor)
                    self.db.flush()
                if doctor:
                    license_changed = (
                        request.license_number is not None
                        and request.license_number != doctor.license_number
                    )
                    for key in ("specialty", "license_number", "degree_name"):
                        if key in request.model_fields_set and getattr(request, key):
                            setattr(doctor, key, getattr(request, key))
                    if license_changed and request.professional_profile is None:
                        StaffingService(self.db).invalidate_license(
                            account.id, actor_id
                        )
                staffing = StaffingService(self.db)
                if request.professional_profile is not None:
                    staffing.save_profile(
                        account.id, request.professional_profile, actor_id
                    )
                if "assigned_service_point_id" in request.model_fields_set:
                    if (
                        request.status != "ACTIVE"
                        and point_id != account.assigned_service_point_id
                    ):
                        raise ConstraintViolation(
                            "Không điều chuyển đồng thời khóa tài khoản."
                        )
                    staffing.validate_transfer(
                        account, point_id, request.transfer_reason, actor_id
                    )
            if request.status == "DELETED" and self.repo.unfinished_work(account.id):
                raise ConstraintViolation(
                    "Nhân viên đang phục vụ lượt khám; hãy xử lý công việc trước khi xóa."
                )
            changes = request.model_dump(
                exclude_unset=True,
                exclude={
                    "specialty",
                    "license_number",
                    "degree_name",
                    "qualified_service_point_ids",
                    "professional_profile",
                    "transfer_reason",
                    "disable_note",
                },
            )
            if changes.get("full_name", "") is None:
                raise ConstraintViolation("Họ và tên không được để trống.")
            before = {key: getattr(account, key) for key in changes}
            account.session_version += 1
            for key, value in changes.items():
                setattr(account, key, value)
            profile = self.repo.staff_profile(account.id)
            if profile:
                profile.staff_type = request.role
            if account.role == "PATIENT" and "full_name" in changes:
                patient = self.repo.patient_profile(account.id)
                if patient:
                    patient.full_name = account.full_name
            self._audit(
                actor_id,
                "ACCOUNT_UPDATE",
                "accounts",
                account.id,
                {
                    "before": {
                        key: value
                        for key, value in before.items()
                        if key not in {"full_name", "employee_code"}
                    },
                    "after": {
                        key: value
                        for key, value in changes.items()
                        if key not in {"full_name", "employee_code"}
                    },
                    "operation": (
                        "DISABLE"
                        if request.status == "DISABLED"
                        else "SOFT_DELETE"
                        if request.status == "DELETED"
                        else "ENABLE"
                    )
                    if before.get("status", request.status) != request.status
                    else "UPDATE",
                    "fields": sorted(
                        key
                        for key in request.model_fields_set
                        if key not in changes or before.get(key) != changes[key]
                    ),
                    "transfer_reason": request.transfer_reason,
                    "disable_note": request.disable_note
                    if request.status in {"DISABLED", "DELETED"}
                    else None,
                },
            )
            self.db.flush()
            warnings = []
            if account.role == "DOCTOR":
                from app.repositories.notification_repository import (
                    NotificationRepository,
                )

                affected = {
                    p for p in (previous_point, account.assigned_service_point_id) if p
                }
                for coverage in StaffingService(self.db).room_coverage(affected):
                    if coverage["staffing_warning"]:
                        warnings.append(coverage["staffing_warning"])
                        if coverage["missing_doctors"] > coverage_before.get(
                            coverage["service_point_id"], 0
                        ):
                            NotificationRepository(self.db).add_for_admins(
                                coverage["staffing_warning"], "STAFFING_SHORTAGE"
                            )
            self.db.commit()
            account.staffing_warnings = warnings
            return account
        except IntegrityError as exc:
            self.db.rollback()
            raise AppException(
                "DUPLICATE_ACCOUNT", "Mã nhân viên đã tồn tại.", 409
            ) from exc
        except Exception:
            self.db.rollback()
            raise

    def save_catalog(
        self,
        resource: str,
        request: CatalogWrite,
        actor_id: str,
        record_id: str | None = None,
    ):
        """Nhận danh mục đã validate; trả bản ghi và rollback nếu vi phạm ràng buộc."""
        if resource != request.kind:
            raise ConstraintViolation("Loại dữ liệu không khớp danh mục.")
        try:
            permission = {
                "service-points": "service:manage",
                "exam-services": "service:manage",
                "packages": "package:manage",
                "package-tiers": "package:manage",
                "companies": "company:manage",
                "registrations": "company:manage",
                "constraints": "constraint:package_manage",
            }[resource]
            if isinstance(request, ConstraintWrite) and request.scope == "STEP":
                permission = "constraint:tech_manage"
            self._lock_actor(actor_id, permission)
            if resource == "constraints" and record_id:
                previous_rule = next((rule for rule in self.repo.rules() if rule["constraint_id"] == record_id), None)
                if previous_rule:
                    previous_permission = "constraint:tech_manage" if previous_rule["scope"] == "STEP" else "constraint:package_manage"
                    self._lock_actor(actor_id, previous_permission)
            data = request.model_dump(exclude={"kind"})
            if (
                resource == "service-points"
                and data.get("avg_service_duration_seconds") is None
            ):
                data["avg_service_duration_seconds"] = (
                    self.repo.get(ServicePoint, record_id).avg_service_duration_seconds
                    if record_id
                    else ServicePoint.__table__.c.avg_service_duration_seconds.default.arg
                )

            self._validate_references(resource, data, record_id)
            model = CATALOG_MODELS[resource]
            row = self.repo.get(model, record_id, lock=True) if record_id else model()
            if resource == "registrations" and record_id:
                starts = row.valid_from.replace(tzinfo=row.valid_from.tzinfo or UTC)
                if get_utc_now() >= starts:
                    raise ConstraintViolation(
                        "Đợt khám đã bắt đầu hoặc hết hạn, không thể chỉnh sửa."
                    )
            if (
                data.get("status") == "DISABLED"
                and (not record_id or row.status != "DISABLED")
                and not data.get("change_reason")
            ):
                raise ConstraintViolation(
                    "Phải nhập lý do ngừng hoạt động.",
                    {"change_reason": "Vui lòng nhập lý do."},
                )
            before_catalog = record_dict(row) if record_id else {}
            if resource == "packages" and record_id:
                before_catalog["service_ids"] = [
                    item.exam_service_id for item in row.service_items
                ]
            if resource == "constraints" and record_id:
                before_catalog.update(
                    next(
                        (
                            rule
                            for rule in self.repo.rules()
                            if rule["constraint_id"] == record_id
                        ),
                        {},
                    )
                )
            company_before = None
            if resource == "companies":
                company_before = self._validate_company(row, data, record_id)
            special = {
                "service_ids",
                "scope",
                "relation_type",
                "source_id",
                "target_id",
                "change_reason",
                "tax_correction_confirmed",
                "expected_tax_code",
            }
            if resource == "constraints":
                special.add("package_tier_id")
            for key, value in data.items():
                if key not in special:
                    setattr(row, key, value)
            if resource == "constraints":
                row.updated_by_id = actor_id
                row.updated_at = get_utc_now()
            self.db.add(row)
            self.db.flush()
            if resource == "packages":
                self.repo.replace_services(row, data["service_ids"])
            if resource == "constraints":
                self.repo.replace_rule(row.id, data)
            self.db.flush()
            if resource in {"packages", "package-tiers", "constraints"}:
                issues = self.validate_constraints()["issues"]
                if issues:
                    raise ConstraintViolation(
                        "Không thể lưu dữ liệu vi phạm ràng buộc.", {"issues": issues}
                    )
            self._audit(
                actor_id,
                "UPDATE" if record_id else "CREATE",
                resource,
                row.id,
                self._catalog_audit_details(
                    resource, row, data, before_catalog, record_id
                ),
            )
            if company_before and company_before["status"] != row.status:
                self._audit(
                    actor_id,
                    "COMPANY_STATUS_CHANGE",
                    resource,
                    row.id,
                    {
                        "before": company_before["status"],
                        "after": row.status,
                        "reason": data["change_reason"],
                    },
                )
            if company_before and company_before["tax_code"] != row.tax_code:
                self._audit(
                    actor_id,
                    "COMPANY_TAX_CORRECTION",
                    resource,
                    row.id,
                    {
                        "before": company_before["tax_code"],
                        "after": row.tax_code,
                        "reason": data["change_reason"],
                        "same_legal_entity_confirmed": True,
                    },
                )
            result = record_dict(row)
            if resource == "service-points":
                coverage = StaffingService(self.db).room_coverage([row.id])[0]
                result.update(coverage)
                result["staffing_warnings"] = (
                    [coverage["staffing_warning"]]
                    if coverage["staffing_warning"]
                    else []
                )
            self.db.commit()
            return result
        except IntegrityError as exc:
            self.db.rollback()
            if resource == "companies":
                raise AppException(
                    "DUPLICATE_COMPANY",
                    "Mã doanh nghiệp hoặc mã số thuế đã tồn tại.",
                    409,
                    {
                        "fields": {
                            "code": "Kiểm tra mã doanh nghiệp.",
                            "tax_code": "Kiểm tra mã số thuế trùng.",
                        }
                    },
                ) from exc
            raise AppException(
                "DUPLICATE_OR_REFERENCED",
                "Mã đã tồn tại hoặc dữ liệu tham chiếu không hợp lệ.",
                409,
            ) from exc
        except Exception:
            self.db.rollback()
            raise

    def _validate_company(self, row, data, record_id):
        def reject(field, message):
            raise ConstraintViolation(message, {"fields": {field: message}})

        if self.repo.company_duplicate("code", data["code"], record_id):
            reject("code", "Mã doanh nghiệp đã tồn tại.")
        if self.repo.company_duplicate("tax_code", data["tax_code"], record_id):
            reject(
                "tax_code",
                "Mã số thuế đã thuộc doanh nghiệp khác; không được chuyển pháp nhân.",
            )
        if not record_id:
            return None
        if row.code != data["code"]:
            reject("code", "Mã doanh nghiệp cố định sau khi tạo.")
        tax_changed = row.tax_code != data["tax_code"]
        if tax_changed:
            if data["expected_tax_code"] != row.tax_code:
                reject(
                    "tax_code",
                    "Mã số thuế đã thay đổi; đóng và mở lại biểu mẫu để đối chiếu.",
                )
            if not data["tax_correction_confirmed"]:
                reject(
                    "tax_code", "Xác nhận đây là sửa sai mã số thuế của cùng pháp nhân."
                )
        if (tax_changed or row.status != data["status"]) and not data["change_reason"]:
            reject(
                "change_reason",
                "Nhập lý do thay đổi trạng thái hoặc điều chỉnh mã số thuế.",
            )
        return {"status": row.status, "tax_code": row.tax_code}

    def _validate_references(self, resource: str, data: dict, record_id: str | None):
        if (
            record_id
            and resource != "service-points"
            and data.get("status") == "DISABLED"
            and self.repo.active_references(resource, record_id)
        ):
            raise ConstraintViolation(
                "Danh mục đang được dữ liệu hoạt động tham chiếu. Hãy xử lý dữ liệu liên quan trước."
            )
        references = {
            "default_service_point_id": ServicePoint,
            "package_tier_id": PackageTier,
            "company_id": Company,
            "package_id": Package,
        }
        for key, model in references.items():
            if data.get(key):
                row = self.repo.get(model, data[key])
                if getattr(row, "status", "ACTIVE") != "ACTIVE":
                    if (
                        resource == "registrations"
                        and record_id
                        and key == "company_id"
                    ):
                        from app.models import CompanyPackageRegistration

                        if (
                            self.repo.get(
                                CompanyPackageRegistration, record_id
                            ).company_id
                            == row.id
                        ):
                            continue
                    raise ConstraintViolation("Dữ liệu tham chiếu phải đang hoạt động.")
        if resource == "packages":
            if record_id and self.repo.package_has_visits(record_id):
                existing = self.repo.get(Package, record_id)
                if (
                    set(data["service_ids"])
                    != {item.exam_service_id for item in existing.service_items}
                    or data["package_tier_id"] != existing.package_tier_id
                    or data["package_type"] != existing.package_type
                ):
                    raise ConstraintViolation(
                        "Gói đã có lượt đăng ký. Hãy tạo gói mới khi đổi thành phần, cấp độ hoặc loại gói để giữ nguyên lịch sử."
                    )
            if len(set(data["service_ids"])) != len(data["service_ids"]):
                raise ConstraintViolation(
                    "Một dịch vụ chỉ được xuất hiện một lần trong gói."
                )
            for sid in data["service_ids"]:
                if self.repo.get(ExamService, sid).status != "ACTIVE":
                    raise ConstraintViolation(
                        "Gói không được chứa dịch vụ đã ngừng hoạt động."
                    )
        if resource == "package-tiers":
            required = set(data["required_service_ids"])
            excluded = set(data["excluded_service_ids"])
            if required & excluded:
                raise ConstraintViolation("Dịch vụ không thể vừa bắt buộc vừa bị loại trừ.")
            if len(required) != len(data["required_service_ids"]) or len(excluded) != len(data["excluded_service_ids"]):
                raise ConstraintViolation("Mỗi dịch vụ chỉ được khai báo một lần trong cấp độ.")
            if data["max_services"] is not None and len(required) > data["max_services"]:
                raise ConstraintViolation("Số dịch vụ bắt buộc vượt giới hạn cấp độ.")
            for service_id in required | excluded:
                self.repo.get(ExamService, service_id)
        if resource == "constraints":
            self._validate_rule(data)
        if resource == "registrations":
            if self.repo.get(Package, data["package_id"]).package_type != "ENTERPRISE":
                raise ConstraintViolation(
                    "Hợp đồng phải sử dụng gói dành cho doanh nghiệp."
                )
            used = (
                self.repo.registration_counts([record_id]).get(record_id, 0)
                if record_id
                else 0
            )
            if data["quantity_registered"] < used:
                raise ConstraintViolation(
                    "Số đăng ký không được nhỏ hơn số lượt đã sử dụng."
                )
            if used and record_id:
                from app.models import CompanyPackageRegistration

                old = self.repo.get(CompanyPackageRegistration, record_id)
                if (
                    old.package_id != data["package_id"]
                    or old.company_id != data["company_id"]
                ):
                    raise ConstraintViolation(
                        "Hợp đồng đã sử dụng không được đổi doanh nghiệp hoặc gói."
                    )
        if resource == "service-points" and record_id:
            point = next((p for p in self.repo.queues() if p["id"] == record_id), None)
            if point and (
                data["resource_count"] < point["in_progress_count"]
                or data["queue_capacity"] < point["waiting_count"]
            ):
                raise ConstraintViolation(
                    "Số bàn hoặc sức chứa không được thấp hơn số đang phục vụ/chờ."
                )
            if (
                point
                and data["status"] != "ACTIVE"
                and (point["waiting_count"] or point["in_progress_count"])
            ):
                raise ConstraintViolation(
                    "Điểm khám đang có bệnh nhân, chưa thể ngừng hoạt động."
                )

    def _validate_rule(self, data: dict):
        source_model, target_model, relations = RULE_REFERENCES[data["scope"]]
        if data["relation_type"] not in relations:
            raise ConstraintViolation("Quan hệ không phù hợp loại ràng buộc.")
        self.repo.get(source_model, data["source_id"])
        self.repo.get(target_model, data["target_id"])
        if source_model == target_model and data["source_id"] == data["target_id"]:
            raise ConstraintViolation("Không tạo ràng buộc với chính đối tượng.")

    def validate_constraints(self):
        """Kiểm tra chu trình, loại trừ và thành phần gói; trả valid cùng danh sách lỗi."""
        rules = [
            r
            for r in self.repo.rules()
            if r["status"] == "ACTIVE" and r["constraint_level"] == "STRICT"
        ]
        issues = []
        for scope in ("STEP", "PACKAGE"):
            edges: dict[str, list[str]] = {}
            for rule in rules:
                if rule["scope"] == scope and rule["relation_type"] in {
                    "PRECEDES",
                    "REQUIRED",
                    "INCLUDES",
                }:
                    edges.setdefault(rule["source_id"], []).append(rule["target_id"])
            if self._has_cycle(edges):
                issues.append(f"Ràng buộc {scope} tạo thành chu trình phụ thuộc.")
            for rule in rules:
                if (
                    rule["scope"] == scope
                    and rule["relation_type"] == "MUTEX"
                    and (
                        self._reachable(edges, rule["source_id"], rule["target_id"])
                        or self._reachable(edges, rule["target_id"], rule["source_id"])
                    )
                ):
                    issues.append(
                        f"{rule['name']}: hai đối tượng vừa phụ thuộc vừa loại trừ."
                    )
        for package in self.repo.packages():
            if package.status == "ACTIVE":
                issues.extend(self._package_issues(package, rules))
        packages = {p.id: p for p in self.repo.packages()}
        for rule in rules:
            if rule["scope"] == "PACKAGE" and rule["relation_type"] == "INCLUDES":
                source, target = (
                    packages.get(rule["source_id"]),
                    packages.get(rule["target_id"]),
                )
                if (
                    source
                    and target
                    and not {i.exam_service_id for i in target.service_items}.issubset(
                        {i.exam_service_id for i in source.service_items}
                    )
                ):
                    issues.append(
                        f"{source.name}: chưa bao gồm đầy đủ dịch vụ của {target.name}."
                    )
        return {"valid": not issues, "issues": sorted(set(issues))}

    @staticmethod
    def _reachable(edges: dict, source: str, target: str):
        pending, seen = list(edges.get(source, [])), set()
        while pending:
            node = pending.pop()
            if node == target:
                return True
            if node not in seen:
                seen.add(node)
                pending.extend(edges.get(node, []))
        return False

    @classmethod
    def _has_cycle(cls, edges: dict):
        return any(cls._reachable(edges, node, node) for node in edges)

    @staticmethod
    def _package_issues(package, rules: list[dict]):
        ids = {part.exam_service_id for part in package.service_items}
        issues = []
        tier = package.tier
        if tier:
            if tier.max_services and len(ids) > tier.max_services:
                issues.append(f"{package.name}: vượt số dịch vụ tối đa của cấp độ.")
            if not set(tier.required_service_ids or []).issubset(ids):
                issues.append(f"{package.name}: thiếu dịch vụ bắt buộc của cấp độ.")
            if set(tier.excluded_service_ids or []) & ids:
                issues.append(f"{package.name}: chứa dịch vụ bị cấp độ loại trừ.")
        allowed_tiers = {
            r["target_id"]
            for r in rules
            if r["scope"] == "TIER"
            and r["source_id"] == package.id
            and r["relation_type"] == "ALLOWED"
        }
        if allowed_tiers and package.package_tier_id not in allowed_tiers:
            issues.append(f"{package.name}: cấp độ không nằm trong danh sách cho phép.")
        for rule in rules:
            source, target, relation = (
                rule["source_id"],
                rule["target_id"],
                rule["relation_type"],
            )
            invalid = False
            if rule["scope"] == "STEP":
                invalid = (relation == "MUTEX" and source in ids and target in ids) or (
                    relation == "REQUIRED" and source in ids and target not in ids
                )
            elif rule["scope"] == "TIER" and source == package.id:
                invalid = relation == "EXCLUDED" and target == package.package_tier_id
            elif rule["scope"] == "STEP_PACKAGE" and target == package.id:
                if (
                    rule.get("package_tier_id")
                    and rule["package_tier_id"] != package.package_tier_id
                ):
                    continue
                invalid = (relation == "REQUIRED" and source not in ids) or (
                    relation == "EXCLUDED" and source in ids
                )
            if invalid:
                issues.append(f"{package.name}: vi phạm {rule['name']}.")
        return issues

    def dashboard(
        self,
        start_date: date | None,
        end_date: date | None,
        days: int = 1,
        service_point_id: str | None = None,
        selected_date: date | None = None,
        status: str = "",
        page: int = 1,
        page_size: int = 12,
    ):
        """Tổng hợp số liệu theo ngày cơ sở; trả dữ liệu thật, ném lỗi khi khoảng ngày sai."""
        zone = ZoneInfo(settings.FACILITY_TIMEZONE)
        today = get_utc_now().astimezone(zone).date()
        end_date = end_date or today
        start_date = start_date or end_date - timedelta(days=days - 1)
        if end_date < start_date or (end_date - start_date).days > 366:
            raise ConstraintViolation("Khoảng báo cáo phải từ 1 đến 367 ngày.")
        start = datetime.combine(start_date, time.min, zone).astimezone(UTC)
        end = datetime.combine(end_date + timedelta(days=1), time.min, zone).astimezone(
            UTC
        )
        range_start, range_end = start, end
        if selected_date:
            if not start_date <= selected_date <= end_date:
                raise ConstraintViolation(
                    "Ngày được chọn phải nằm trong khoảng báo cáo."
                )
            start = datetime.combine(selected_date, time.min, zone).astimezone(UTC)
            end = datetime.combine(
                selected_date + timedelta(days=1), time.min, zone
            ).astimezone(UTC)
        if service_point_id:
            self.repo.get(ServicePoint, service_point_id)
        counts, pending, staff = self.repo.dashboard_counts(
            start, end, service_point_id, status
        )
        stay, wait = self.repo.duration_metrics(start, end, service_point_id, status)
        trend = {
            str(day): (total, complete, enterprise)
            for day, total, complete, enterprise in self.repo.daily_trend(
                range_start,
                range_end,
                settings.FACILITY_TIMEZONE,
                service_point_id,
                status,
            )
        }
        report_days = [
            start_date + timedelta(days=i)
            for i in range((end_date - start_date).days + 1)
        ]
        queues = self.repo.queues(service_point_id, start, end, status)
        for point in queues:
            point["estimated_wait_seconds"] = (
                QueueService.calculate_estimated_wait_seconds(
                    point["waiting_count"],
                    point["avg_service_duration_seconds"],
                    point["resource_count"],
                )
            )
            point["is_full"] = point["waiting_count"] >= point["queue_capacity"]
            point["occupancy_percent"] = (
                round(point["waiting_count"] / point["queue_capacity"] * 100, 1)
                if point["queue_capacity"]
                else 0
            )
        total_visits = sum(counts.values())
        return {
            "selected_date": selected_date,
            "visits": self.repo.list_records(
                "visits",
                page,
                page_size,
                "",
                status,
                {"start": start, "end": end, "service_point_id": service_point_id},
            ),
            "start_date": start_date,
            "end_date": end_date,
            "timezone": settings.FACILITY_TIMEZONE,
            "generated_at": get_utc_now(),
            "total_visits": total_visits,
            "completion_rate": round(counts.get("COMPLETED", 0) / total_visits * 100, 1)
            if total_visits
            else 0,
            "waiting_patients": sum(point["waiting_count"] for point in queues),
            "serving_patients": sum(point["in_progress_count"] for point in queues),
            "full_points": sum(bool(point["is_full"]) for point in queues),
            "visit_statuses": [
                {
                    "status": status,
                    "count": counts.get(status, 0),
                    "percentage": round(counts.get(status, 0) / total_visits * 100, 1)
                    if total_visits
                    else 0,
                }
                for status in ("COMPLETED", "IN_PROGRESS", "REGISTERED", "CANCELLED")
            ],
            "completed_visits": counts.get("COMPLETED", 0),
            "active_visits": counts.get("REGISTERED", 0) + counts.get("IN_PROGRESS", 0),
            "pending_profile_changes": pending,
            "active_staff": staff,
            "package_registrations": self.repo.package_registration_count(
                start, end, service_point_id, status
            ),
            "service_point_id": service_point_id,
            "avg_stay_minutes": round(stay / 60, 1) if stay is not None else None,
            "avg_wait_minutes": round(wait / 60, 1) if wait is not None else None,
            "trend": [
                {
                    "date": str(day),
                    "total": trend.get(str(day), (0, 0))[0],
                    "completed": trend.get(str(day), (0, 0, 0))[1],
                    "enterprise": trend.get(str(day), (0, 0, 0))[2],
                    "individual": trend.get(str(day), (0, 0, 0))[0]
                    - trend.get(str(day), (0, 0, 0))[2],
                }
                for day in report_days
            ],
            "queues": queues,
        }

    def export_report(
        self,
        start_date: date | None,
        end_date: date | None,
        days: int = 1,
        service_point_id: str | None = None,
        selected_date: date | None = None,
        status: str = "",
        page: int = 1,
        page_size: int = 12,
    ):
        """Xuất báo cáo CSV từ thống kê theo ngày; không xuất dữ liệu cá nhân."""
        data = self.dashboard(
            start_date,
            end_date,
            days,
            service_point_id,
            selected_date,
            status,
            page,
            page_size,
        )
        if not data["total_visits"]:
            raise ConstraintViolation(
                "Không có dữ liệu trong kỳ đã chọn để xuất báo cáo."
            )
        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow(["Ngày", "Tổng lượt khám", "Hoàn thành"])
        for row in data["trend"]:
            if selected_date and row["date"] != str(selected_date):
                continue
            writer.writerow([row["date"], row["total"], row["completed"]])
        writer.writerow([])
        writer.writerow(["Điểm dịch vụ", service_point_id or "Toàn viện"])
        writer.writerow(["Lượt đăng ký gói", data["package_registrations"]])
        writer.writerow(["Thời gian chờ trung bình (phút)", data["avg_wait_minutes"]])
        writer.writerow(
            ["Thời gian lưu viện trung bình (phút)", data["avg_stay_minutes"]]
        )
        return "\ufeffsep=,\r\n" + output.getvalue()

    def export_company_visits(self, filters: RecordFilters):
        """Xuất đầy đủ lượt khám thuộc một doanh nghiệp; lỗi nếu chưa chọn doanh nghiệp."""
        if not filters.company_id:
            raise ConstraintViolation("Chọn doanh nghiệp trước khi xuất báo cáo.")
        company = self.repo.get(Company, filters.company_id)
        output = io.StringIO()
        writer = csv.writer(output)

        def safe(value):
            text = str(value or "")
            return (
                "'" + text if text.lstrip().startswith(("=", "+", "-", "@")) else text
            )

        writer.writerow(
            [
                "Mã lượt",
                "Mã bệnh nhân",
                "Họ tên",
                "Gói khám",
                "Ngày tiếp nhận (Asia/Ho_Chi_Minh)",
                "Trạng thái",
                "Thời điểm hoàn thành (Asia/Ho_Chi_Minh)",
                "Dịch vụ đã xong / tổng số",
                "Chi tiết dịch vụ, khoa/phòng, trạng thái, thời điểm hoàn thành",
            ]
        )
        page = 1
        statuses = {
            "REGISTERED": "Đã tiếp nhận",
            "IN_PROGRESS": "Đang thực hiện",
            "COMPLETED": "Hoàn thành",
            "CANCELLED": "Đã hủy",
        }
        counts = dict.fromkeys(statuses, 0)
        patients = set()
        zone = ZoneInfo(settings.FACILITY_TIMEZONE)
        while True:
            result = self.list_records(
                "visits",
                filters.model_copy(
                    update={"page": page, "page_size": 100, "visit_kind": "ENTERPRISE"}
                ),
            )
            parts = self.repo.report_progress([r["id"] for r in result["items"]])
            for row in result["items"]:
                counts[row["status"]] = counts.get(row["status"], 0) + 1
                patients.add(row["patient_id"])

                def local(value):
                    return (
                        datetime.fromisoformat(value)
                        .astimezone(zone)
                        .strftime("%d/%m/%Y %H:%M")
                        if value
                        else ""
                    )

                writer.writerow(
                    [
                        safe(
                            row.get("display_code") if k == "visit_code" else row.get(k)
                        )
                        for k in (
                            "visit_code",
                            "patient_id_code",
                            "patient_id_label",
                            "package_id_label",
                        )
                    ]
                    + [
                        local(row.get("check_in_at")),
                        statuses.get(row["status"], row["status"]),
                        local(row.get("completed_at")),
                        f"{sum(p['status'] == 'COMPLETED' for p in parts.get(row['id'], []))}/{len(parts.get(row['id'], []))}",
                        safe(
                            "; ".join(
                                f"{p['service_name']} / {p['department_name']} / { {'NOT_STARTED': 'Chưa bắt đầu', 'WAITING': 'Đang chờ', 'IN_PROGRESS': 'Đang thực hiện', 'COMPLETED': 'Hoàn thành'}.get(p['status'], p['status']) } / {local(p['completed_at'])}"
                                for p in parts.get(row["id"], [])
                            )
                        ),
                    ]
                )
            if page * 100 >= result["total"]:
                break
            page += 1
        # Một bảng có cùng số cột ở mọi dòng để Excel và trình nhập CSV đọc thống nhất.
        rows = csv.reader(io.StringIO(output.getvalue()))
        result = io.StringIO(newline="")
        export = csv.writer(result, lineterminator="\r\n")
        export.writerow(
            next(rows)
            + [
                "Doanh nghiệp",
                "Tổng lượt khám",
                "Số người khám (không trùng)",
                *statuses.values(),
                "Phạm vi báo cáo",
            ]
        )
        for row in rows:
            export.writerow(
                row
                + [
                    safe(company.name),
                    sum(counts.values()),
                    len(patients),
                    *counts.values(),
                    "Tiếp nhận và tiến độ; không phải kết luận sức khỏe",
                ]
            )
        return "\ufeff" + result.getvalue()

    def list_settings(self):
        """Trả cấu hình công khai; các tham số chờ chốt chỉ cho phép đọc."""
        result = []
        for key in (*SETTING_LIMITS, *PENDING_SETTINGS):
            row = self.repo.setting(key)
            result.append(
                {
                    "key": key,
                    "value": row.value if row else getattr(settings, key),
                    "editable": key in SETTING_LIMITS,
                    "pending": key in PENDING_SETTINGS,
                }
            )
        return result

    def update_setting(self, key: str, value: float, actor_id: str):
        """Lưu cấu hình được phép và audit; ném ConstraintViolation nếu vượt giới hạn."""
        if key not in SETTING_LIMITS:
            raise ConstraintViolation(
                "Tham số này đang chờ nhóm chốt, chưa cho phép thay đổi."
            )
        low, high = SETTING_LIMITS[key]
        if not low <= value <= high or (
            key != "OVERDUE_FACTOR" and value != int(value)
        ):
            raise ConstraintViolation(
                f"Giá trị phải nằm trong {low}–{high}; thời gian phải là số nguyên."
            )
        try:
            self._lock_actor(actor_id, "system:config")
            row = self.repo.setting(key)
            old = row.value if row else getattr(settings, key)
            if row is None:
                row = SystemSetting(key=key)
            row.value = value if key == "OVERDUE_FACTOR" else int(value)
            row.updated_by_id, row.updated_at = actor_id, get_utc_now()
            self.db.add(row)
            self._audit(
                actor_id,
                "CONFIG_UPDATE",
                "settings",
                key,
                {"before": old, "after": row.value},
            )
            self.db.commit()
            return {"key": key, "value": row.value}
        except Exception:
            self.db.rollback()
            raise

    def _catalog_audit_details(self, resource, row, data, before, record_id):
        after = record_dict(row)
        if resource == "packages":
            after["service_ids"] = data["service_ids"]
        if resource == "constraints":
            after.update(
                {
                    key: data[key]
                    for key in (
                        "scope",
                        "relation_type",
                        "source_id",
                        "target_id",
                        "package_tier_id",
                    )
                }
            )
        excluded = {"change_reason", "tax_correction_confirmed", "expected_tax_code"}
        fields = sorted(
            key
            for key in data
            if key not in excluded and before.get(key) != after.get(key)
        )
        # Chỉ ghi tên trường liên hệ thay đổi, không sao chép dữ liệu cá nhân vào log.
        private = {"contact_person", "phone_number", "email", "address"}
        visible = [key for key in fields if key not in private]
        operation = "UPDATE" if record_id else "CREATE"
        if record_id and before.get("status") != after.get("status"):
            operation = "DISABLE" if after.get("status") == "DISABLED" else "ENABLE"
        return {
            "operation": operation,
            "fields": fields,
            "reason": data.get("change_reason"),
            "before": {key: before.get(key) for key in visible},
            "after": {key: after.get(key) for key in visible},
            **(
                {
                    "services_added": sorted(
                        set(data["service_ids"]) - set(before.get("service_ids", []))
                    ),
                    "services_removed": sorted(
                        set(before.get("service_ids", [])) - set(data["service_ids"])
                    ),
                }
                if resource == "packages"
                else {}
            ),
        }

    def _audit(
        self, actor: str, action: str, target: str, target_id: str, details: dict
    ):
        self.db.add(
            SystemLog(
                actor_id=actor,
                action_type=action,
                target_type=target,
                target_id=target_id,
                details=details,
            )
        )

    def system_health(self):
        """Trả trạng thái kỹ thuật đọc trực tiếp từ DB, AI và WebSocket."""
        from app.core.websocket import ws_manager
        from app.integrations.ai_client import AIClient

        return {
            "database": "HEALTHY" if self.repo.database_alive() else "UNAVAILABLE",
            "ai_service": "HEALTHY" if AIClient().check_health() else "UNAVAILABLE",
            "admin_websocket_connections": len(ws_manager.admin_connections),
            "checked_at": get_utc_now(),
        }

    def _lock_actor(self, actor_id: str, permission: str):
        """Khóa tài khoản quản trị và kiểm tra quyền trước khi ghi dữ liệu."""
        actor = self.repo.get(Account, actor_id, lock=True)
        if actor.status != "ACTIVE" or permission not in ROLE_PERMISSIONS.get(actor.role, set()):
            raise PermissionDenied("Tài khoản không còn hoạt động hoặc không có quyền quản lý.")
