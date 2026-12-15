"""Truy vấn quản trị, phân trang và thống kê tổng hợp tại CSDL."""

from datetime import UTC, datetime
from typing import Any

from app.core.exceptions import ResourceNotFound
from app.models import (
    Account,
    Company,
    CompanyAccountRequest,
    CompanyOnlineRequest,
    CompanyPackageRegistration,
    Constraint,
    Doctor,
    DoctorQualification,
    ExamService,
    Notification,
    Package,
    PackageConstraint,
    PackageServiceItem,
    PackageTier,
    PackageTierConstraint,
    Patient,
    ProfileChangeRequest,
    Route,
    RouteDecision,
    RouteStep,
    ServicePoint,
    StaffMember,
    StepConstraint,
    StepPackageConstraint,
    SystemLog,
    SystemLogCode,
    SystemSetting,
    Visit,
    VisitProgress,
)
from fastapi.encoders import jsonable_encoder
from sqlalchemy import and_, case, func, inspect, or_
from sqlalchemy.orm import Query, Session, selectinload
from sqlalchemy.sql import ColumnElement

CATALOG_MODELS: dict[str, Any] = {
    "service-points": ServicePoint,
    "exam-services": ExamService,
    "package-tiers": PackageTier,
    "packages": Package,
    "companies": Company,
    "registrations": CompanyPackageRegistration,
    "constraints": Constraint,
}
READ_MODELS: dict[str, Any] = {
    **CATALOG_MODELS,
    "accounts": Account,
    "staff-accounts": Account,
    "eligible-doctors": Account,
    "patient-accounts": Account,
    "profile-requests": ProfileChangeRequest,
    "company-requests": CompanyOnlineRequest,
    "company-account-requests": CompanyAccountRequest,
    "company-accounts": Account,
    "logs": SystemLog,
    "decisions": RouteDecision,
    "visits": Visit,
}
RULE_MODELS: dict[str, Any] = {
    "PACKAGE": PackageConstraint,
    "TIER": PackageTierConstraint,
    "STEP": StepConstraint,
    "STEP_PACKAGE": StepPackageConstraint,
}
RULE_COLUMNS = {
    "PACKAGE": ("source_package_id", "target_package_id"),
    "TIER": ("package_id", "package_tier_id"),
    "STEP": ("prior_service_id", "later_service_id"),
    "STEP_PACKAGE": ("exam_service_id", "package_id"),
}


def record_dict(record: Any) -> dict:
    """Đổi ORM thành dữ liệu API; bỏ thông tin xác thực khỏi kết quả."""
    excluded = {"hashed_password", "session_version"}
    result = {
        column.key: getattr(record, column.key)
        for column in inspect(record).mapper.column_attrs
        if column.key not in excluded
    }
    for key, value in result.items():
        if isinstance(value, datetime):
            result[key] = (
                value.replace(tzinfo=value.tzinfo or UTC)
                .astimezone(UTC)
                .isoformat()
                .replace("+00:00", "Z")
            )
    return jsonable_encoder(result)


class AdminRepository:
    def __init__(self, db: Session):
        self.db = db

    def database_alive(self) -> bool:
        """Trả trạng thái kết nối cơ sở dữ liệu hiện tại."""
        from sqlalchemy import select

        return self.db.execute(select(1)).scalar_one() == 1

    def company_duplicate(self, field: str, value: str, record_id: str | None):
        """Kiểm tra mã doanh nghiệp/mã số thuế trùng, loại trừ chính bản ghi sửa."""
        column: Any = {"code": Company.code, "tax_code": Company.tax_code}[field]
        query: Query = self.db.query(Company.id).filter(column == value)
        if record_id:
            query = query.filter(Company.id != record_id)
        return query.first() is not None

    def get(self, model: Any, record_id: str, lock: bool = False):
        """Lấy bản ghi theo ID, có thể khóa; ném ResourceNotFound nếu thiếu."""
        query = self.db.query(model).filter(model.id == record_id)
        row = query.with_for_update().first() if lock else query.first()
        if row is None:
            raise ResourceNotFound(model.__name__, record_id)
        return row

    def list_records(
        self,
        resource: str,
        page: int,
        size: int,
        search: str,
        status: str,
        filters: dict | None = None,
    ):
        """Tìm kiếm và phân trang tại CSDL; trả bản ghi và tổng số."""
        model = READ_MODELS.get(resource)
        if model is None:
            raise ResourceNotFound("Danh mục", resource)
        query = self.db.query(model)
        if resource == "eligible-doctors":
            query = query.filter(
                Account.role == "DOCTOR",
                Account.status == "ACTIVE",
                Account.id.in_(
                    self.db.query(DoctorQualification.doctor_id).filter(
                        DoctorQualification.service_point_id
                        == (filters or {}).get("service_point_id")
                    )
                ),
            )
        if resource == "company-accounts":
            query = query.filter(Account.role == "COMPANY")
        if resource == "staff-accounts":
            query = query.filter(Account.role.in_(["DOCTOR", "COORDINATOR"]))
        if resource == "patient-accounts":
            query = query.filter(Account.role == "PATIENT")
        if resource == "constraints" and (filters or {}).get("scope"):
            scope = filters["scope"]
            scopes = ("PACKAGE", "TIER", "STEP_PACKAGE") if scope == "PACKAGE_RULES" else (scope,)
            query = query.filter(or_(*[Constraint.id.in_(self.db.query(RULE_MODELS[item].constraint_id)) for item in scopes]))
        if resource in {"accounts", "staff-accounts", "patient-accounts"}:
            query = query.filter(Account.role != "ADMIN")
        columns = [
            getattr(model, name)
            for name in (
                "name",
                "code",
                "full_name",
                "username",
                "employee_code",
                "public_code",
                "visit_code",
                "display_code",
                "action_type",
                "target_type",
                "target_id",
                "actor_id",
            )
            if hasattr(model, name)
        ]
        if search:
            matches = [col.ilike(f"%{search}%") for col in columns]
            if resource == "companies":
                matches.append(
                    Company.id.in_(
                        self.db.query(Account.company_id).filter(
                            Account.role == "COMPANY",
                            or_(
                                Account.username.ilike(f"%{search}%"),
                                Account.public_code.ilike(f"%{search}%"),
                            ),
                        )
                    )
                )
            if resource == "logs":
                matches.append(
                    SystemLog.id.in_(
                        self.db.query(SystemLogCode.log_id).filter(
                            SystemLogCode.code.ilike(f"%{search}%")
                        )
                    )
                )

            if resource == "decisions":
                matches.extend(
                    [
                        RouteDecision.visit_id.in_(
                            self.db.query(Visit.id).filter(
                                or_(
                                    Visit.visit_code.ilike(f"%{search}%"),
                                    Visit.display_code.ilike(f"%{search}%"),
                                    Visit.patient_id.in_(
                                        self.db.query(Patient.id).filter(
                                            or_(
                                                Patient.full_name.ilike(f"%{search}%"),
                                                Patient.public_code.ilike(
                                                    f"%{search}%"
                                                ),
                                            )
                                        )
                                    ),
                                )
                            )
                        ),
                        RouteDecision.decided_by_id.in_(
                            self.db.query(Account.id).filter(
                                or_(
                                    Account.full_name.ilike(f"%{search}%"),
                                    Account.public_code.ilike(f"%{search}%"),
                                    Account.username.ilike(f"%{search}%"),
                                )
                            )
                        ),
                    ]
                )
            if resource in {"accounts", "staff-accounts", "patient-accounts"}:
                matches.append(Account.id.ilike(f"%{search}%"))
            if resource == "visits":
                matches.append(
                    Visit.patient_id.in_(
                        self.db.query(Patient.id).filter(
                            Patient.full_name.ilike(f"%{search}%")
                        )
                    )
                )
            if resource == "registrations":
                matches.extend(
                    [
                        CompanyPackageRegistration.company_id.in_(
                            self.db.query(Company.id).filter(
                                Company.name.ilike(f"%{search}%")
                            )
                        ),
                        CompanyPackageRegistration.target_group.ilike(f"%{search}%"),
                    ]
                )
            if matches:
                query = query.filter(or_(*matches))
        filters = filters or {}
        if resource == "registrations" and status in {"APPROVED", "ONGOING", "EXPIRED"}:
            now = filters["as_of"]
            lifecycle = case(
                (model.status == "DISABLED", "DISABLED"),
                (model.valid_to <= now, "EXPIRED"),
                (model.valid_from <= now, "ONGOING"),
                else_="APPROVED",
            )
            query = query.filter(lifecycle == status)
        elif status and hasattr(model, "status"):
            query = query.filter(model.status == status)
        if resource == "visits":
            query = query.filter(
                *self.visit_scope(
                    company_id=filters.get("company_id"),
                    visit_kind=filters.get("visit_kind"),
                )
            )
        for key in ("role", "actor_id", "action_type", "package_id", "source"):
            if filters.get(key) and hasattr(model, key):
                query = query.filter(getattr(model, key) == filters[key])
        if filters.get("service_point_id"):
            point_id = filters["service_point_id"]
            if resource in {"accounts", "staff-accounts", "patient-accounts"}:
                query = query.filter(Account.assigned_service_point_id == point_id)
                if not status:
                    query = query.filter(Account.status == "ACTIVE")
            elif resource == "visits":
                query = query.filter(
                    Visit.id.in_(
                        self.db.query(VisitProgress.visit_id).filter(
                            VisitProgress.service_point_id == point_id
                        )
                    )
                )
        timestamp = getattr(
            model,
            "check_in_at",
            getattr(model, "created_at", getattr(model, "registered_at", None)),
        )
        if timestamp is not None:
            if filters.get("start"):
                query = query.filter(timestamp >= filters["start"])
            if filters.get("end"):
                query = query.filter(timestamp < filters["end"])
        if resource == "packages":
            query = query.options(selectinload(Package.service_items))
        total = query.count()
        sort: Any = getattr(
            model,
            "check_in_at",
            getattr(
                model,
                "decided_at",
                getattr(model, "created_at", getattr(model, "registered_at", model.id)),
            ),
        )
        rows = (
            query.order_by(sort.desc(), model.id)
            .offset((page - 1) * size)
            .limit(size)
            .all()
        )
        items = [record_dict(row) for row in rows]
        if resource == "service-points":
            staff_counts = dict(
                self.db.query(Account.assigned_service_point_id, func.count(Account.id))
                .filter(
                    Account.status == "ACTIVE",
                    Account.role.in_(["DOCTOR", "COORDINATOR"]),
                )
                .group_by(Account.assigned_service_point_id)
                .all()
            )
            for item in items:
                item["active_staff_count"] = staff_counts.get(item["id"], 0)
        if resource == "packages":
            for item, row in zip(items, rows):
                item["service_ids"] = [
                    part.exam_service_id for part in row.service_items
                ]
        if resource == "constraints":
            rules = {rule["constraint_id"]: rule for rule in self.rules()}
            for item in items:
                item.update(rules.get(item["id"], {}))
        if resource == "registrations":
            counts = self.registration_counts([row.id for row in rows])
            for item in items:
                item["quantity_used"] = counts.get(item["id"], 0)
        if resource in {"accounts", "staff-accounts", "patient-accounts"}:
            doctors = {
                row.id: row
                for row in self.db.query(Doctor)
                .filter(Doctor.id.in_([r.id for r in rows]))
                .all()
            }
            qualifications = (
                self.db.query(DoctorQualification)
                .filter(DoctorQualification.doctor_id.in_([r.id for r in rows]))
                .all()
            )
            for item in items:
                doc = doctors.get(item["id"])
                if doc:
                    item.update(
                        specialty=doc.specialty,
                        license_number=doc.license_number,
                        degree_name=doc.degree_name,
                        qualified_service_point_ids=[
                            q.service_point_id
                            for q in qualifications
                            if q.doctor_id == doc.id
                        ],
                    )
        if resource == "packages":
            ids = {sid for item in items for sid in item["service_ids"]}
            services = {
                row.id: {"service_name": row.name, "department_name": point.name}
                for row, point in self.db.query(ExamService, ServicePoint)
                .join(
                    ServicePoint,
                    ExamService.default_service_point_id == ServicePoint.id,
                )
                .filter(ExamService.id.in_(ids))
                .all()
            }
            for item in items:
                item["services"] = [
                    services[sid] for sid in item["service_ids"] if sid in services
                ]
        if resource == "companies":
            linked = (
                self.db.query(Account)
                .filter(
                    Account.company_id.in_([row.id for row in rows]),
                    Account.role == "COMPANY",
                )
                .order_by(Account.public_code)
                .all()
            )
            for item in items:
                item["linked_accounts"] = [
                    {
                        key: getattr(account, key)
                        for key in (
                            "id",
                            "public_code",
                            "username",
                            "full_name",
                            "role",
                            "status",
                        )
                    }
                    for account in linked
                    if account.company_id == item["id"]
                ]
        if resource == "visits":
            self.add_visit_labels(items)
        if resource == "logs":
            self._add_log_targets(items)
        self._add_reference_labels(items)
        return {"items": items, "total": total, "page": page, "page_size": size}

    def _add_log_targets(self, items):
        codes = dict(
            self.db.query(SystemLogCode.log_id, SystemLogCode.code)
            .filter(SystemLogCode.log_id.in_([r["id"] for r in items]))
            .all()
        )
        for item in items:
            item["log_code"] = codes.get(item["id"])
            item["target_code"] = None
        models = {**READ_MODELS, "notifications": Notification}
        for resource in {r["target_type"] for r in items}:
            scoped = [r for r in items if r["target_type"] == resource]
            model = models.get(resource)
            if not model:
                for row in scoped:
                    row["target_record"] = (
                        "Cấu hình hệ thống"
                        if resource in {"system", "settings"}
                        else "Danh mục chuyên môn"
                        if resource == "staffing"
                        else "Bản ghi " + resource
                    )
                continue
            records = {
                r.id: r
                for r in self.db.query(model)
                .filter(
                    model.id.in_({r["target_id"] for r in scoped if r.get("target_id")})
                )
                .all()
            }
            account_ids = {
                getattr(r, "account_id", None)
                or getattr(r, "recipient_account_id", None)
                for r in records.values()
            }
            people = (
                {
                    a.id: a
                    for a in self.db.query(Account)
                    .filter(Account.id.in_(account_ids - {None}))
                    .all()
                }
                if account_ids - {None}
                else {}
            )
            for row in scoped:
                record = records.get(row.get("target_id"))
                if record is None:
                    row["target_record"] = "Bản ghi không còn tồn tại"
                    continue
                person = people.get(
                    getattr(record, "account_id", None)
                    or getattr(record, "recipient_account_id", None)
                )
                code = (
                    getattr(record, "public_code", None)
                    or getattr(record, "display_code", None)
                    or getattr(record, "visit_code", None)
                    or getattr(record, "code", None)
                )
                name = getattr(record, "full_name", None) or getattr(
                    record, "name", None
                )
                if person:
                    code, name = person.public_code, person.full_name
                row["target_code"] = code
                row["target_record"] = (
                    " · ".join(str(v) for v in (code, name) if v)
                    or "Bản ghi " + resource
                )

    def _add_reference_labels(self, items: list[dict]):
        references: dict[str, tuple[Any, Any]] = {
            "account_id": (Account, Account.full_name),
            "reviewed_by_id": (Account, Account.full_name),
            "service_point_id": (ServicePoint, ServicePoint.name),
            "performed_by_id": (Account, Account.full_name),
            "assigned_service_point_id": (ServicePoint, ServicePoint.name),
            "default_service_point_id": (ServicePoint, ServicePoint.name),
            "company_id": (Company, Company.name),
            "package_id": (Package, Package.name),
            "package_tier_id": (PackageTier, PackageTier.name),
            "patient_id": (Patient, Patient.full_name),
            "visit_id": (Visit, Visit.display_code),
            "actor_id": (Account, Account.full_name),
            "decided_by_id": (Account, Account.full_name),
        }
        for key, (model, label) in references.items():
            ids = [row[key] for row in items if row.get(key)]
            if not ids:
                continue
            has_code = hasattr(model, "public_code")
            columns = [model.id, label] + ([model.public_code] if has_code else [])
            labels = {
                r[0]: r
                for r in self.db.query(*columns).filter(model.id.in_(set(ids))).all()
            }
            for row in items:
                if row.get(key):
                    reference = labels.get(row[key])
                    row[f"{key}_label"] = reference[1] if reference else row[key]
                    if has_code:
                        row[f"{key}_code"] = reference[2] if reference else None
        rule_models: dict[str, tuple[Any, Any]] = {
            "PACKAGE": (Package, Package),
            "TIER": (Package, PackageTier),
            "STEP": (ExamService, ExamService),
            "STEP_PACKAGE": (ExamService, Package),
        }
        for scope, models in rule_models.items():
            scoped = [row for row in items if row.get("scope") == scope]
            for key, model in zip(("source_id", "target_id"), models):
                ids = [row[key] for row in scoped if row.get(key)]
                if ids:
                    names = dict(
                        self.db.query(model.id, model.name)
                        .filter(model.id.in_(ids))
                        .all()
                    )
                    for row in scoped:
                        row[f"{key}_label"] = names.get(
                            str(row.get(key)), str(row.get(key))
                        )

    def rules(self) -> list[dict]:
        """Đọc bốn loại ràng buộc và chuẩn hóa các khóa tham chiếu."""
        result = []
        for scope, model in RULE_MODELS.items():
            source, target = RULE_COLUMNS[scope]
            for rule, header in (
                self.db.query(model, Constraint)
                .join(Constraint, model.constraint_id == Constraint.id)
                .all()
            ):
                result.append(
                    {
                        "constraint_id": header.id,
                        "scope": scope,
                        "source_id": getattr(rule, source),
                        "target_id": getattr(rule, target),
                        "relation_type": rule.relation_type,
                        "status": header.status,
                        "constraint_level": header.constraint_level,
                        "name": header.name,
                        "package_tier_id": getattr(rule, "package_tier_id", None),
                    }
                )
        return result

    def replace_rule(self, constraint_id: str, values: dict):
        """Thay nội dung ràng buộc trong transaction do service quản lý."""
        for model in RULE_MODELS.values():
            self.db.query(model).filter(model.constraint_id == constraint_id).delete()
        scope = values["scope"]
        source, target = RULE_COLUMNS[scope]
        data = {
            "constraint_id": constraint_id,
            source: values["source_id"],
            target: values["target_id"],
            "relation_type": values["relation_type"],
        }
        if scope == "STEP_PACKAGE":
            data["package_tier_id"] = values.get("package_tier_id")
        self.db.add(RULE_MODELS[scope](**data))

    def replace_services(self, package: Package, service_ids: list[str]):
        """Thay thành phần gói; service đã kiểm tra ràng buộc trước khi commit."""
        package.service_items = [
            PackageServiceItem(exam_service_id=sid) for sid in service_ids
        ]

    def registration_counts(self, ids: list[str]) -> dict[str, int]:
        """Đếm lượt sử dụng hợp đồng bằng một truy vấn tổng hợp."""
        return dict(
            self.db.query(Visit.company_registration_id, func.count(Visit.id))
            .filter(Visit.company_registration_id.in_(ids), Visit.status != "CANCELLED")
            .group_by(Visit.company_registration_id)
            .all()
        )

    def active_admins(self):
        """Khóa các Admin đang hoạt động để bảo vệ quản trị viên cuối cùng."""
        return (
            self.db.query(Account)
            .filter(Account.role.in_(["ADMIN", "HOSPITAL_MANAGER"]), Account.status == "ACTIVE")
            .order_by(Account.id)
            .with_for_update()
            .all()
        )

    def log_actors(self, page: int, size: int):
        """Trả ID/tên người có nhật ký để lọc audit; không cấp chức năng quản lý Admin."""
        query = self.db.query(Account).filter(
            Account.id.in_(self.db.query(SystemLog.actor_id))
        )
        total = query.count()
        rows = (
            query.order_by(Account.full_name, Account.id)
            .offset((page - 1) * size)
            .limit(size)
            .all()
        )
        return {
            "items": [{"id": row.id, "full_name": row.full_name} for row in rows],
            "total": total,
            "page": page,
            "page_size": size,
        }

    def staff_profile(self, account_id: str):
        """Trả hồ sơ nhân viên liên quan để đồng bộ vai trò."""
        return self.db.get(StaffMember, account_id)

    def unfinished_work(self, account_id: str) -> bool:
        """Nhận ID nhân viên; trả việc đang thực hiện để tránh xóa người phụ trách."""
        return (
            self.db.query(VisitProgress.id)
            .filter(
                or_(
                    VisitProgress.performed_by_id == account_id,
                    VisitProgress.responsible_doctor_id == account_id,
                ),
                VisitProgress.status == "IN_PROGRESS",
            )
            .first()
            is not None
        )

    def patient_profile(self, account_id: str):
        """Nhận ID tài khoản; trả hồ sơ bệnh nhân để đồng bộ thông tin hiển thị."""
        return self.db.query(Patient).filter(Patient.account_id == account_id).first()

    def doctor_profile(self, account_id: str):
        """Nhận ID nhân viên; trả hồ sơ bác sĩ để giữ nguyên dữ liệu chuyên môn."""
        return self.db.get(Doctor, account_id)

    def package_has_visits(self, package_id: str) -> bool:
        """Nhận ID gói; trả việc đã phát sinh đăng ký để giữ nguyên cấu hình lịch sử."""
        return (
            self.db.query(Visit.id).filter(Visit.package_id == package_id).first()
            is not None
        )

    def packages(self):
        """Lấy gói và thành phần bằng eager loading phục vụ kiểm tra nhất quán."""
        return self.db.query(Package).options(selectinload(Package.service_items)).all()

    def visit_scope(
        self,
        start=None,
        end=None,
        point_id=None,
        status="",
        company_id="",
        visit_kind="",
    ):
        """Trả điều kiện chung theo ngày tiếp nhận, khoa, trạng thái và doanh nghiệp."""
        conditions = []
        if start is not None:
            conditions.append(Visit.check_in_at >= start)
        if end is not None:
            conditions.append(Visit.check_in_at < end)
        if point_id:
            conditions.append(
                Visit.id.in_(
                    self.db.query(VisitProgress.visit_id).filter(
                        VisitProgress.service_point_id == point_id
                    )
                )
            )
        if status:
            conditions.append(Visit.status == status)
        if company_id:
            conditions.append(
                Visit.company_registration_id.in_(
                    self.db.query(CompanyPackageRegistration.id).filter_by(
                        company_id=company_id
                    )
                )
            )
        if visit_kind == "ENTERPRISE":
            conditions.append(Visit.company_registration_id.isnot(None))
        elif visit_kind == "INDIVIDUAL":
            conditions.append(Visit.company_registration_id.is_(None))
        return conditions

    def add_visit_labels(self, items):
        """Gắn doanh nghiệp theo hợp đồng của lượt khám, không suy đoán từ tên gói."""
        ids = [
            r.get("company_registration_id")
            for r in items
            if r.get("company_registration_id")
        ]
        companies = {
            reg.id: company
            for reg, company in self.db.query(CompanyPackageRegistration, Company)
            .join(Company, Company.id == CompanyPackageRegistration.company_id)
            .filter(CompanyPackageRegistration.id.in_(ids))
        }
        for row in items:
            company = companies.get(row.get("company_registration_id"))
            row.update(
                visit_kind="ENTERPRISE"
                if row.get("company_registration_id")
                else "INDIVIDUAL",
                company_name=company.name if company else None,
                company_code=company.code if company else None,
                company_id=company.id if company else None,
            )

    def report_progress(self, visit_ids):
        """Trả chi tiết dịch vụ cho một trang báo cáo bằng một truy vấn chung."""
        result = {}
        rows: Any = (
            self.db.query(VisitProgress, ExamService.name, ServicePoint.name)
            .join(ExamService, VisitProgress.exam_service_id == ExamService.id)
            .join(ServicePoint, VisitProgress.service_point_id == ServicePoint.id)
            .filter(VisitProgress.visit_id.in_(visit_ids))
            .order_by(VisitProgress.visit_id, ExamService.code)
        )
        for progress, service_name, department_name in rows:
            result.setdefault(progress.visit_id, []).append(
                {
                    "service_name": service_name,
                    "department_name": department_name,
                    "status": progress.status,
                    "completed_at": record_dict(progress)["completed_at"],
                }
            )
        return result

    def queues(
        self,
        point_id: str | None = None,
        start: datetime | None = None,
        end: datetime | None = None,
        status: str = "",
    ) -> list[dict]:
        """Tổng hợp hàng đợi mọi điểm bằng một truy vấn, không tải bệnh nhân."""
        period = self.visit_scope(start, end, status=status)
        waiting = func.sum(
            case((and_(VisitProgress.status == "WAITING", *period), 1), else_=0)
        )
        running = func.sum(
            case((and_(VisitProgress.status == "IN_PROGRESS", *period), 1), else_=0)
        )
        progress = VisitProgress.__table__.c
        completed_conditions: list[ColumnElement[bool]] = [
            progress.status == "COMPLETED"
        ]
        completed_conditions.extend(period)

        completed = func.sum(case((and_(*completed_conditions), 1), else_=0))
        query = (
            self.db.query(ServicePoint, waiting, running, completed)
            .outerjoin(VisitProgress, VisitProgress.service_point_id == ServicePoint.id)
            .outerjoin(Visit, Visit.id == VisitProgress.visit_id)
            .filter(ServicePoint.status == "ACTIVE")
            .group_by(ServicePoint.id)
            .order_by(ServicePoint.code)
        )
        if point_id:
            query = query.filter(ServicePoint.id == point_id)
        return [
            {
                **record_dict(point),
                "waiting_count": int(w or 0),
                "in_progress_count": int(r or 0),
                "completed_count": int(c or 0),
            }
            for point, w, r, c in query.all()
        ]

    def dashboard_counts(
        self,
        start: datetime,
        end: datetime,
        point_id: str | None = None,
        status: str = "",
    ):
        """Đếm lượt khám theo khoảng UTC và nhân sự tại CSDL."""
        query = self.db.query(Visit).filter(
            *self.visit_scope(start, end, status=status)
        )
        if point_id:
            query = query.filter(
                Visit.id.in_(
                    self.db.query(VisitProgress.visit_id).filter(
                        VisitProgress.service_point_id == point_id
                    )
                )
            )
        counts: list[Any] = (
            query.with_entities(Visit.status, func.count(Visit.id))
            .group_by(Visit.status)
            .all()
        )

        return (
            dict(counts),
            self.db.query(ProfileChangeRequest)
            .filter(ProfileChangeRequest.status == "PENDING")
            .count(),
            self.db.query(Account)
            .filter(
                Account.status == "ACTIVE",
                Account.role.in_(["DOCTOR", "COORDINATOR"]),
            )
            .count(),
        )

    def package_registration_count(
        self,
        start: datetime,
        end: datetime,
        point_id: str | None = None,
        status: str = "",
    ) -> int:
        """Đếm lượt đăng ký gói trong kỳ, lọc điểm khám mà không nhân đôi lượt."""
        check_in = Visit.__table__.c.check_in_at
        query = self.db.query(Visit).filter(
            check_in >= start,
            check_in < end,
            Visit.package_id.isnot(None),
            Visit.status != "CANCELLED",
        )
        if point_id:
            query = query.filter(
                Visit.id.in_(
                    self.db.query(VisitProgress.visit_id).filter(
                        VisitProgress.service_point_id == point_id
                    )
                )
            )
        if status:
            query = query.filter(Visit.status == status)
        return query.count()

    def duration_metrics(
        self,
        start: datetime,
        end: datetime,
        point_id: str | None = None,
        status: str = "",
    ):
        """Tính trung bình thời gian tại CSDL cho SQLite và PostgreSQL."""

        def seconds(later, earlier):
            if self.db.get_bind().dialect.name == "sqlite":
                return (func.julianday(later) - func.julianday(earlier)) * 86400
            return func.extract("epoch", later - earlier)

        stay_query = self.db.query(
            func.avg(seconds(Visit.completed_at, Visit.check_in_at))
        ).filter(
            Visit.check_in_at >= start,
            Visit.check_in_at < end,
            Visit.status == "COMPLETED",
            Visit.completed_at.isnot(None),
        )
        wait_query = (
            self.db.query(
                func.avg(seconds(VisitProgress.started_at, VisitProgress.queued_at))
            )
            .join(Visit, Visit.id == VisitProgress.visit_id)
            .filter(
                *self.visit_scope(start, end, status=status),
                VisitProgress.started_at.isnot(None),
                VisitProgress.queued_at.isnot(None),
            )
        )
        if status:
            stay_query = stay_query.filter(Visit.status == status)
        if point_id:
            stay_query = stay_query.filter(
                Visit.id.in_(
                    self.db.query(VisitProgress.visit_id).filter(
                        VisitProgress.service_point_id == point_id
                    )
                )
            )
            wait_query = wait_query.filter(VisitProgress.service_point_id == point_id)
        return stay_query.scalar(), wait_query.scalar()

    def daily_trend(
        self,
        start: datetime,
        end: datetime,
        timezone_name: str,
        point_id: str | None = None,
        status: str = "",
    ):
        """Nhóm lượt khám theo ngày của cơ sở ngay tại CSDL."""
        if self.db.get_bind().dialect.name == "sqlite":
            # SQLite dùng cho dữ liệu demo; múi giờ cơ sở hiện là Việt Nam (UTC+7).
            from zoneinfo import ZoneInfo

            delta = start.astimezone(ZoneInfo(timezone_name)).utcoffset()
            offset = int(delta.total_seconds()) if delta else 0
            day = func.date(Visit.check_in_at, f"{offset:+d} seconds")
        else:
            day = func.date(func.timezone(timezone_name, Visit.check_in_at))
        query = (
            self.db.query(
                day,
                func.count(Visit.id),
                func.sum(case((Visit.status == "COMPLETED", 1), else_=0)),
                func.sum(case((Visit.company_registration_id.isnot(None), 1), else_=0)),
            )
            .filter(*self.visit_scope(start, end, status=status))
            .group_by(day)
            .order_by(day)
        )
        if point_id:
            query = query.filter(
                Visit.id.in_(
                    self.db.query(VisitProgress.visit_id).filter(
                        VisitProgress.service_point_id == point_id
                    )
                )
            )
        return query.all()

    def qualified_points(self, doctor_id):
        """Trả các khoa/phòng được xác nhận trong phạm vi hành nghề của bác sĩ."""
        return [
            row.service_point_id
            for row in self.db.query(DoctorQualification)
            .filter_by(doctor_id=doctor_id)
            .all()
        ]

    def replace_qualifications(self, doctor_id, point_ids):
        """Thay danh sách phạm vi đã xác nhận; transaction do service quản lý."""
        self.db.query(DoctorQualification).filter_by(doctor_id=doctor_id).delete()
        self.db.add_all(
            [
                DoctorQualification(doctor_id=doctor_id, service_point_id=pid)
                for pid in set(point_ids)
            ]
        )

    def staff_details(self, account_id):
        """Trả hồ sơ nhân viên an toàn; không trả mật khẩu hoặc phiên."""
        account = self.get(Account, account_id)
        row = record_dict(account)
        staff = self.staff_profile(account_id)
        row.update(
            phone_number=staff.phone_number if staff else None,
            email=staff.email if staff else None,
        )
        doc = self.doctor_profile(account_id)
        if doc:
            row.update(
                specialty=doc.specialty,
                license_number=doc.license_number,
                degree_name=doc.degree_name,
            )
        return row

    def own_requests(self, account_id):
        """Trả các yêu cầu của đúng chủ tài khoản, mới nhất trước."""
        return [
            record_dict(row)
            for row in self.db.query(ProfileChangeRequest)
            .filter_by(account_id=account_id)
            .order_by(ProfileChangeRequest.created_at.desc())
            .limit(100)
            .all()
        ]

    def visit_detail(self, visit_id):
        """Trả bệnh nhân, bác sĩ thực hiện và đầy đủ bước của từng lộ trình."""
        visit = self.get(Visit, visit_id)
        patient = self.get(Patient, visit.patient_id)
        progress: list[Any] = (
            self.db.query(VisitProgress)
            .filter_by(visit_id=visit_id)
            .options(
                selectinload(VisitProgress.exam_service),
                selectinload(VisitProgress.service_point),
            )
            .all()
        )
        actor_ids = [
            value
            for p in progress
            for value in (p.performed_by_id, p.responsible_doctor_id)
            if value
        ]
        actors = {
            a.id: a
            for a in self.db.query(Account).filter(Account.id.in_(actor_ids)).all()
        }
        items = []
        for item in progress:
            actor = actors.get(item.performed_by_id)
            doctor = actors.get(item.responsible_doctor_id)
            items.append(
                {
                    **record_dict(item),
                    "service_name": item.exam_service.name,
                    "department_name": item.service_point.name,
                    "doctor_name": doctor.full_name if doctor else None,
                    "doctor_code": doctor.public_code if doctor else None,
                    "performed_by_name": actor.full_name if actor else None,
                }
            )
        routes = (
            self.db.query(Route)
            .filter_by(visit_id=visit_id)
            .options(
                selectinload(Route.steps)
                .selectinload(RouteStep.visit_progress)
                .selectinload(VisitProgress.exam_service),
                selectinload(Route.steps)
                .selectinload(RouteStep.visit_progress)
                .selectinload(VisitProgress.service_point),
            )
            .order_by(Route.version.desc())
            .all()
        )
        labeled_visit = record_dict(visit)
        self.add_visit_labels([labeled_visit])
        return {
            "visit": {
                **labeled_visit,
                "patient_name": patient.full_name,
                "patient_code": patient.public_code,
            },
            "progress": items,
            "routes": [self.route_details(route) for route in routes],
        }

    def route_details(self, route):
        """Trả lộ trình theo thứ tự 1 đến cuối, kèm khoa và dịch vụ khám."""
        return {
            **record_dict(route),
            "steps": [
                {
                    "step_order": step.step_order,
                    "service_name": step.visit_progress.exam_service.name,
                    "department_name": step.visit_progress.service_point.name,
                    "status": step.visit_progress.status,
                    "queued_at": record_dict(step.visit_progress)["queued_at"],
                    "started_at": record_dict(step.visit_progress)["started_at"],
                    "completed_at": record_dict(step.visit_progress)["completed_at"],
                    "estimated_wait_seconds": step.estimated_wait_seconds,
                    "estimated_service_seconds": step.estimated_service_seconds,
                }
                for step in route.steps
            ],
        }

    def decision_detail(self, decision_id):
        """Trả quyết định bất biến và lộ trình liên quan; lỗi nếu không tìm thấy."""
        decision = self.get(RouteDecision, decision_id)
        actor = self.get(Account, decision.decided_by_id)
        visit = self.get(Visit, decision.visit_id)
        patient = self.get(Patient, visit.patient_id)
        return {
            **record_dict(decision),
            "visit_code": visit.visit_code,
            "display_code": visit.display_code,
            "decided_by_name": actor.full_name,
            "decided_by_code": actor.public_code or actor.id,
            "patient_name": patient.full_name,
            "patient_code": patient.public_code,
            "route": self.route_details(decision.route),
        }

    def setting(self, key: str):
        """Trả cấu hình đã lưu hoặc None để service dùng mặc định."""
        return self.db.get(SystemSetting, key)

    def active_references(self, resource: str, record_id: str) -> bool:
        """Kiểm tra dữ liệu đang được sử dụng trước khi ngừng hoạt động danh mục."""
        if resource == "exam-services":
            return (
                self.db.query(PackageServiceItem)
                .join(Package)
                .filter(
                    PackageServiceItem.exam_service_id == record_id,
                    Package.status == "ACTIVE",
                )
                .first()
                is not None
            )
        if resource == "service-points":
            return (
                self.db.query(ExamService)
                .filter(
                    ExamService.default_service_point_id == record_id,
                    ExamService.status == "ACTIVE",
                )
                .first()
                is not None
            )
        return False
