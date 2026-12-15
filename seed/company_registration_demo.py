"""Dữ liệu mẫu trạng thái đợt khám, không đổi các đăng ký đã có."""

import sys
from datetime import timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from app.core.database import SessionLocal, get_utc_now
from app.models import (
    Account,
    Company,
    CompanyOnlineRequest,
    CompanyPackageRegistration,
    Package,
)
from app.schemas.admin import (
    CompanyOnlineWrite,
    CompanyWrite,
    ProfileReview,
    RegistrationWrite,
)
from app.services.admin_service import AdminService
from app.services.company_online_service import CompanyOnlineService


def load():
    """Nạp một mẫu mỗi trạng thái qua service; chạy lại giữ nguyên dữ liệu trước."""
    with SessionLocal() as db:
        actor = (
            db.query(Account).filter_by(role="SYSTEM_ADMIN", status="ACTIVE").first()
        )
        manager = (
            db.query(Account)
            .filter_by(role="HOSPITAL_MANAGER", status="ACTIVE")
            .first()
        )
        if manager is None:
            raise ValueError("Nạp management_demo.py trước.")
        package = (
            db.query(Package)
            .filter(
                Package.package_type == "ENTERPRISE",
                Package.status == "ACTIVE",
                Package.base_price > 0,
            )
            .order_by(Package.code)
            .first()
        )
        if not actor or not package:
            raise ValueError(
                "Cần Admin và gói doanh nghiệp đang hoạt động trước khi nạp."
            )
        service = AdminService(db)
        company = db.query(Company).filter_by(code="DN-DEMO-PHASE").first()
        if not company:
            result = service.save_catalog(
                "companies",
                CompanyWrite(
                    kind="companies",
                    code="DN-DEMO-PHASE",
                    name="Doanh nghiệp mẫu kiểm thử đợt khám",
                    tax_code="9977886601",
                    contact_person="Đại diện mẫu",
                    phone_number="0900000001",
                    email="demo@example.com",
                ),
                actor.id,
            )
            company = db.get(Company, result["id"])
        now = get_utc_now()
        for phase, starts, ends in [
            ("APPROVED", 7, 8),
            ("ONGOING", -1, 1),
            ("EXPIRED", -8, -7),
            ("DISABLED", 10, 11),
        ]:
            marker = "DEMO-PHASE-" + phase
            if (
                db.query(CompanyPackageRegistration)
                .filter_by(company_id=company.id, target_group=marker)
                .first()
            ):
                continue
            service.save_catalog(
                "registrations",
                RegistrationWrite(
                    kind="registrations",
                    company_id=company.id,
                    package_id=package.id,
                    target_group=marker,
                    quantity_registered=20,
                    valid_from=now + timedelta(days=starts),
                    valid_to=now + timedelta(days=ends),
                    status="DISABLED" if phase == "DISABLED" else "ACTIVE",
                    change_reason="Đợt mẫu ngừng theo yêu cầu kiểm thử"
                    if phase == "DISABLED"
                    else None,
                ),
                manager.id,
            )
            print(marker)
        for phase in ["PENDING", "REJECTED"]:
            marker = "DEMO-PHASE-" + phase
            if (
                db.query(CompanyOnlineRequest)
                .filter_by(company_id=company.id, target_group=marker)
                .first()
            ):
                continue
            online = CompanyOnlineService(db)
            receipt = online.submit(
                CompanyOnlineWrite(
                    name=company.name,
                    tax_code=company.tax_code,
                    contact_person=company.contact_person,
                    phone_number=company.phone_number,
                    email=company.email,
                    package_id=package.id,
                    target_group=marker,
                    quantity_registered=20,
                    valid_from=now + timedelta(days=14),
                    valid_to=now + timedelta(days=15),
                ),
                company.id,
            )
            if phase == "REJECTED":
                online.review(
                    receipt["id"],
                    ProfileReview(
                        decision="REJECTED",
                        review_note="Lịch khám mẫu chưa thống nhất, đề nghị đăng ký lại",
                    ),
                    manager.id,
                )
            print(marker)


if __name__ == "__main__":
    load()
