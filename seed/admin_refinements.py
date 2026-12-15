"""Chuẩn hóa riêng dữ liệu mẫu và bổ sung lượt đã hủy, không sửa lượt khám cũ."""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.database import SessionLocal, get_utc_now
from app.models import Account, Company, ExamService, SystemLog, Visit, VisitProgress

from seed.account_names import find_seed_account


def refine_admin_demo(db, actor_id):
    """Sửa đúng giá trị seed cũ, thêm lượt hủy idempotent; caller quản lý transaction."""
    actor = db.get(Account, actor_id)
    if not actor or actor.role != "SYSTEM_ADMIN" or actor.status != "ACTIVE":
        raise ValueError("Cần Admin hoạt động để cập nhật dữ liệu mẫu.")
    data = json.loads(
        Path(__file__).with_name("admin_hospital_data.json").read_text(encoding="utf-8")
    )
    staffing = json.loads(
        Path(__file__).with_name("staffing_catalog.json").read_text(encoding="utf-8")
    )
    changed = 0

    def audit(row, resource, fields, **extra):
        nonlocal changed
        db.flush()
        db.add(
            SystemLog(
                actor_id=actor_id,
                action_type="DEMO_SEED",
                target_type=resource,
                target_id=row.id,
                details={"fields": fields, "source": "admin_refinements", **extra},
            )
        )
        changed += 1

    for raw in data["companies"]:
        company = db.query(Company).filter_by(code=raw["code"]).first()
        if not company:
            continue
        fields = []
        if company.tax_code.startswith("DEMO-TAX-"):
            company.tax_code = raw["tax_code"]
            fields.append("tax_code")
        if company.email and company.email.endswith("@example.invalid"):
            company.email = raw["email"]
            fields.append("email")
        if fields:
            audit(company, "companies", fields)
    for code, roles in staffing["sample_staff_names"].items():
        for role, name in roles.items():
            account = find_seed_account(
                db,
                f"staffing-demo-{'bs' if role == 'DOCTOR' else 'dps'}-{code.lower()}",
            )
            if account and account.full_name.startswith(
                ("Bác sĩ mẫu · ", "Điều phối mẫu · ")
            ):
                account.full_name = name
                audit(account, "accounts", ["full_name"])
    for raw in data["exam_services"]:
        service = db.query(ExamService).filter_by(code=raw["code"]).first()
        if service and not service.description:
            service.description = raw["description"]
            audit(service, "exam-services", ["description"])
    # Thêm mẫu hủy độc lập; tuyệt đối không chuyển trạng thái lượt người dùng đang xử lý.
    sources = (
        db.query(Visit)
        .filter(Visit.visit_code.like("HOSP-DEMO-%"))
        .order_by(Visit.check_in_at.desc())
        .all()
    )
    groups = {}
    for source in sources:
        groups.setdefault(source.company_registration_id or "individual", source)
    for group, source in groups.items():
        code = "DEMO-CANCEL-" + group
        if db.query(Visit.id).filter_by(visit_code=code).first():
            continue
        visit = Visit(
            visit_code=code,
            patient_id=source.patient_id,
            package_id=source.package_id,
            company_registration_id=source.company_registration_id,
            visit_type=source.visit_type,
            queue_number=0,
            status="CANCELLED",
            check_in_at=get_utc_now(),
            created_by_id=actor_id,
        )
        db.add(visit)
        db.flush()
        for part in source.progress_items:
            db.add(
                VisitProgress(
                    visit_id=visit.id,
                    exam_service_id=part.exam_service_id,
                    service_point_id=part.service_point_id,
                    status="NOT_STARTED",
                    responsible_doctor_id=part.responsible_doctor_id,
                )
            )
        audit(
            visit,
            "visits",
            ["status"],
            status="CANCELLED",
            reason="Dữ liệu mẫu: bệnh nhân hủy trước khi bắt đầu dịch vụ.",
        )
    db.flush()
    return changed


if __name__ == "__main__":
    with SessionLocal.begin() as db:
        actor = (
            db.query(Account).filter_by(role="SYSTEM_ADMIN", status="ACTIVE").first()
        )
        if actor is None:
            raise ValueError("Chưa có Admin hoạt động.")
        changed = refine_admin_demo(db, actor.id)
    print(f"Updated sample records: {changed}")
