"""Nạp cấp độ/gói mẫu và tài khoản Ban điều hành, không ghi đè dữ liệu có sẵn."""

import getpass
import json
import os
import sys
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from app.core.database import SessionLocal, get_utc_now
from app.models import (
    Account,
    Company,
    CompanyPackageRegistration,
    ExamService,
    Package,
    PackageTier,
    Patient,
    SystemLog,
    Visit,
    VisitProgress,
)
from app.schemas.admin import (
    AccountCreate,
    CompanyWrite,
    PackageWrite,
    RegistrationWrite,
    TierWrite,
)
from app.services.admin_service import AdminService


def load(password=None):
    """Tạo tài khoản demo nếu thiếu; mật khẩu nhận từ người chạy, không ghi vào mã nguồn."""
    data = json.loads(
        Path(__file__).with_name("packages_and_tiers.json").read_text(encoding="utf8")
    )
    with SessionLocal() as db:
        admin = (
            db.query(Account).filter_by(role="SYSTEM_ADMIN", status="ACTIVE").first()
        )
        if not admin:
            raise ValueError("Cần áp migration và có Quản trị hệ thống trước khi nạp.")
        service = AdminService(db)
        manager = (
            db.query(Account).filter_by(username="ban.dieu.hanh").first()
            or db.query(Account).filter_by(username="manager").first()
        )
        if manager is None:
            password = password or getpass.getpass(
                "Mật khẩu demo Ban điều hành (ít nhất 12 ký tự): "
            )
            manager = service.create_account(
                AccountCreate(
                    username="ban.dieu.hanh",
                    full_name="Ban điều hành mẫu",
                    password=password,
                    role="HOSPITAL_MANAGER",
                ),
                admin.id,
            )
        if manager.role != "HOSPITAL_MANAGER" or manager.status != "ACTIVE":
            raise ValueError(
                "Tài khoản Ban điều hành đã có nhưng không phải Ban điều hành hoạt động."
            )
        services = {
            row.code: row.id for row in db.query(ExamService).filter_by(status="ACTIVE")
        }
        needed = {
            code for row in data["packages"] for code in row["required_service_codes"]
        }
        if needed - set(services):
            raise ValueError(
                "Chưa có dịch vụ: " + ", ".join(sorted(needed - set(services)))
            )
        previous_sample_limits = {"STANDARD": 10, "ADVANCED": 14, "VIP": 18}
        for index, row in enumerate(data["package_tiers"], 1):
            existing = db.query(PackageTier).filter_by(code=row["tier_code"]).first()
            if existing is None or (
                row["tier_code"] in previous_sample_limits
                and existing.max_services == previous_sample_limits[row["tier_code"]]
                and existing.description == row["description"]
            ):
                service.save_catalog(
                    "package-tiers",
                    TierWrite(
                        kind="package-tiers",
                        code=row["tier_code"],
                        name=row["name"],
                        description=row["description"],
                        tier_order=index,
                        max_services=row["max_services"],
                        required_service_ids=[
                            services[c] for c in row["required_service_codes"]
                        ],
                        excluded_service_ids=[
                            services[c] for c in row["excluded_service_codes"]
                        ],
                    ),
                    manager.id,
                    existing.id if existing else None,
                )
        tiers = {row.code: row.id for row in db.query(PackageTier)}
        for row in data["packages"]:
            if not db.query(Package).filter_by(code=row["code"]).first():
                service.save_catalog(
                    "packages",
                    PackageWrite(
                        kind="packages",
                        code=row["code"],
                        name=row["name"],
                        description=row["description"],
                        package_type="ENTERPRISE"
                        if row["package_type"] == "COMPANY"
                        else "INDIVIDUAL",
                        base_price=row["base_price"],
                        package_tier_id=tiers[row["tier_code"]],
                        service_ids=[
                            services[c] for c in row["required_service_codes"]
                        ],
                    ),
                    manager.id,
                )
        load_business_examples(db, admin.id, manager.id)
        print(f"Đã nạp gói mẫu. Tên đăng nhập Ban điều hành: {manager.username}")


def load_business_examples(db, admin_id, manager_id):
    """Thêm số liệu minh họa có giá chốt, không sửa giá hoặc tiến độ của dữ liệu cũ."""
    now = get_utc_now()
    service = AdminService(db)
    company = db.query(Company).filter_by(code="DEMO-MANAGEMENT").first()
    if company is None:
        result = service.save_catalog(
            "companies",
            CompanyWrite(
                kind="companies",
                code="DEMO-MANAGEMENT",
                name="Doanh nghiệp mẫu báo cáo điều hành",
                tax_code="9977553311",
                email="management@example.com",
            ),
            admin_id,
        )
        company = db.get(Company, result["id"])
    package = db.query(Package).filter_by(code="DEMO-COM-STANDARD").one()
    for marker, starts, ends in [
        ("DEMO-ECON-ONGOING", -1, 2),
        ("DEMO-ECON-FUTURE", 7, 8),
        ("DEMO-ECON-EXPIRED", -7, -6),
    ]:
        if (
            not db.query(CompanyPackageRegistration)
            .filter_by(company_id=company.id, target_group=marker)
            .first()
        ):
            service.save_catalog(
                "registrations",
                RegistrationWrite(
                    kind="registrations",
                    company_id=company.id,
                    package_id=package.id,
                    target_group=marker,
                    quantity_registered=10,
                    valid_from=now + timedelta(days=starts),
                    valid_to=now + timedelta(days=ends),
                ),
                manager_id,
            )
    patient = db.query(Patient).filter_by(phone_number="DEMO-MANAGEMENT").first()
    if patient is None:
        patient = Patient(
            full_name="Người khám mẫu báo cáo điều hành",
            date_of_birth=date(1995, 1, 1),
            gender="OTHER",
            phone_number="DEMO-MANAGEMENT",
        )
        db.add(patient)
        db.flush()
    for index, code in enumerate(
        ["DEMO-IND-BASIC", "DEMO-IND-STANDARD", "DEMO-IND-ADVANCED"]
    ):
        marker = "DEMO-ECON-VISIT-" + str(index + 1)
        if db.query(Visit).filter_by(visit_code=marker).first():
            continue
        package = db.query(Package).filter_by(code=code).one()
        at = now - timedelta(days=index, hours=3)
        visit = Visit(
            visit_code=marker,
            patient_id=patient.id,
            package_id=package.id,
            package_price=package.base_price,
            queue_number=index + 1,
            status="COMPLETED",
            check_in_at=at,
            completed_at=at + timedelta(minutes=len(package.service_items) * 5),
            created_by_id=None,
        )
        db.add(visit)
        db.flush()
        for order, item in enumerate(package.service_items):
            exam = db.get(ExamService, item.exam_service_id)
            start = at + timedelta(minutes=order * 5)
            db.add(
                VisitProgress(
                    visit_id=visit.id,
                    exam_service_id=exam.id,
                    service_point_id=exam.default_service_point_id,
                    service_source="PACKAGE",
                    status="COMPLETED",
                    assigned_at=at,
                    queued_at=start,
                    started_at=start,
                    completed_at=start + timedelta(minutes=5),
                )
            )
        db.add(
            SystemLog(
                actor_id=manager_id,
                action_type="DEMO_SEED",
                target_type="visits",
                target_id=visit.id,
                details={"source": "management_demo", "sample_data_only": True},
            )
        )
    db.commit()


if __name__ == "__main__":
    load(os.environ.get("OPD_MANAGEMENT_DEMO_PASSWORD"))
