"""Bộ seed dùng chung cho Docker; không đổi mật khẩu hoặc hồ sơ hiện có."""

import json
import os
import secrets
import sys
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

from app.core.database import SessionLocal, get_utc_now
from app.core.security import get_password_hash
from app.models import (
    Account,
    Company,
    CompanyBatchPatient,
    CompanyExamBatch,
    CompanyMember,
    CompanyOnlineRequest,
    CompanyPackageRegistration,
    Constraint,
    Doctor,
    EnterpriseBookingSlot,
    ExamService,
    Package,
    Patient,
    PatientProfileLink,
    ServicePoint,
    StaffMember,
    StepConstraint,
    SystemLog,
)

from seed.management_demo import load as load_management


def credentials():
    """Đọc mật khẩu demo từ môi trường hoặc file cục bộ, không in ra log."""
    path = Path(os.environ.get("SEED_CREDENTIAL_FILE", "/seed-output/accounts.json"))
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))["password"]
    password = os.environ.get("OPD_DEMO_PASSWORD") or secrets.token_urlsafe(24)
    if len(password) < 12 or len(password.encode()) > 72:
        raise ValueError("Mật khẩu seed cần ít nhất 12 ký tự và tối đa 72 byte.")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(
            {
                "password": password,
                "usernames": [
                    "sysadmin",
                    "manager",
                    "coordinator",
                    "doctor",
                    "patient",
                    "fpt_enterprise",
                ],
            },
            indent=2,
        ),
        encoding="utf-8",
    )
    return password


def catalog(db):
    """Bổ sung danh mục dùng chung theo mã; không đổi dữ liệu người dùng đã sửa."""
    data = json.loads(
        Path(__file__).with_name("admin_hospital_data.json").read_text(encoding="utf-8")
    )
    stages = {
        row["code"]: row
        for row in json.loads(
            Path(__file__)
            .with_name("services_and_flow.json")
            .read_text(encoding="utf-8")
        )["exam_services"]
    }
    for raw in data["service_points"]:
        if not db.query(ServicePoint).filter_by(code=raw["code"]).first():
            db.add(ServicePoint(**raw))
    db.flush()
    points = {row.code: row.id for row in db.query(ServicePoint)}
    for raw in data["exam_services"]:
        if not db.query(ExamService).filter_by(code=raw["code"]).first():
            values = dict(raw)
            values["default_service_point_id"] = points[values.pop("point_code")]
            values.update(
                {
                    key: value
                    for key, value in stages.get(raw["code"], {}).items()
                    if key in {"stage_level", "parallel_group"}
                }
            )
            db.add(ExamService(**values))
    for service in db.query(ExamService):
        stage = stages.get(service.code)
        if stage and service.stage_level is None:
            service.stage_level = stage["stage_level"]
        if stage and stage.get("parallel_group") and service.parallel_group is None:
            service.parallel_group = stage["parallel_group"]
    for point in db.query(ServicePoint):
        if not point.room_verify_code:
            point.room_verify_code = secrets.token_urlsafe(24)
    db.flush()


def accounts(db, password):
    """Tạo đủ sáu vai trò mẫu; tài khoản đã tồn tại giữ trạng thái và mật khẩu."""
    company = db.query(Company).filter_by(code="DEMO-FPT").first()
    if company is None:
        company = Company(
            code="DEMO-FPT",
            name="Doanh nghiệp FPT · Dữ liệu mẫu",
            tax_code="9988776655",
            contact_person="Đại diện mẫu",
            phone_number="0900000088",
            email="demo@example.com",
            verification_level="SELF_VERIFIED",
        )
        db.add(company)
        db.flush()
    users = {}
    for username, role in [
        ("sysadmin", "SYSTEM_ADMIN"),
        ("manager", "HOSPITAL_MANAGER"),
        ("coordinator", "COORDINATOR"),
        ("doctor", "DOCTOR"),
        ("patient", "PATIENT"),
        ("fpt_enterprise", "COMPANY"),
    ]:
        account = db.query(Account).filter_by(username=username).first()
        if account is None:
            account = Account(
                username=username,
                full_name=f"Tài khoản mẫu {username}",
                role=role,
                status="ACTIVE",
                verification_level="SELF_VERIFIED"
                if role in {"PATIENT", "COMPANY"}
                else "UNVERIFIED",
                assigned_service_point_id=(
                    db.query(ServicePoint)
                    .filter_by(code="SP-INT" if role == "DOCTOR" else "SP-REC")
                    .first()
                    .id
                    if role in {"DOCTOR", "COORDINATOR"}
                    else None
                ),
                company_id=company.id if role == "COMPANY" else None,
                hashed_password=get_password_hash(password),
            )
            db.add(account)
            db.flush()
            if role in {"SYSTEM_ADMIN", "HOSPITAL_MANAGER", "DOCTOR", "COORDINATOR"}:
                db.add(StaffMember(id=account.id, staff_type=role))
                db.flush()
                if role == "DOCTOR":
                    db.add(
                        Doctor(
                            id=account.id,
                            specialty="Nội tổng quát",
                            license_number="DEMO-SHARED-DOCTOR",
                        )
                    )
            db.add(
                SystemLog(
                    actor_id=account.id,
                    action_type="ACCOUNT_CREATE",
                    target_type="accounts",
                    target_id=account.id,
                    details={"source": "shared_demo", "role": role},
                )
            )
        if account.role != role:
            raise ValueError(
                f"Tài khoản {username} tồn tại nhưng vai trò không khớp; không ghi đè."
            )
        users[username] = account
    db.flush()
    return users, company


def constraints(db, actor):
    """Nạp quan hệ thứ tự mẫu từ JSON nếu chưa có; giữ chỉnh sửa hiện hữu."""
    data = json.loads(
        Path(__file__).with_name("services_and_flow.json").read_text(encoding="utf-8")
    )
    services = {row.code: row.id for row in db.query(ExamService)}
    for item in data["service_constraints"]:
        if db.query(Constraint).filter_by(code=item["code"]).first():
            continue
        header = Constraint(
            code=item["code"],
            name=item["name"],
            description=item["description"],
            constraint_level="STRICT",
            status="ACTIVE",
            updated_by_id=actor.id,
            updated_at=get_utc_now(),
        )
        db.add(header)
        db.flush()
        db.add(
            StepConstraint(
                constraint_id=header.id,
                prior_service_id=services[item["source_code"]],
                later_service_id=services[item["target_code"]],
                relation_type=item["type"],
            )
        )
        db.add(
            SystemLog(
                actor_id=actor.id,
                action_type="CREATE",
                target_type="constraints",
                target_id=header.id,
                details={"source": "shared_demo", "relation_type": item["type"]},
            )
        )


def examples(db, users, company):
    """Tạo bốn suất khả dụng/đã đặt/đã dùng/hết hạn và thân nhân mẫu, giữ nguyên khi nạp lại."""
    from app.models import Appointment, Visit

    now = get_utc_now()
    package = db.query(Package).filter_by(code="DEMO-BASIC-COMPANY").first()
    if package is None:
        package = (
            db.query(Package)
            .filter_by(package_type="ENTERPRISE", status="ACTIVE")
            .first()
        )
    patient = db.query(Patient).filter_by(account_id=users["patient"].id).first()
    if patient is None:
        patient = Patient(
            account_id=users["patient"].id,
            full_name="Bệnh nhân mẫu",
            date_of_birth=date(1990, 1, 1),
            gender="MALE",
            phone_number="0900000081",
        )
        db.add(patient)
        db.flush()
    if (
        not db.query(CompanyMember)
        .filter_by(company_id=company.id, patient_id=patient.id)
        .first()
    ):
        db.add(
            CompanyMember(
                company_id=company.id,
                patient_id=patient.id,
                employee_code="NV-DEMO-01",
                department="Phòng mẫu",
            )
        )
    for index in range(1, 4):
        identity = f"9000000000{index:02d}"
        relative = db.query(Patient).filter_by(id_card_number=identity).first()
        if relative is None:
            relative = Patient(
                full_name=f"Người thân mẫu {index}",
                date_of_birth=date(1990 + index, 1, 1),
                gender="OTHER",
                phone_number=f"090000008{index + 1}",
                id_card_number=identity,
            )
            db.add(relative)
            db.flush()
            db.add(
                PatientProfileLink(
                    account_id=users["patient"].id,
                    patient_id=relative.id,
                    relationship_label="Người thân mẫu",
                )
            )
    if (
        not db.query(CompanyOnlineRequest)
        .filter_by(company_id=company.id, target_group="SHARED-DEMO-PENDING")
        .first()
    ):
        db.add(
            CompanyOnlineRequest(
                company_id=company.id,
                name=company.name,
                tax_code=company.tax_code,
                contact_person=company.contact_person,
                phone_number=company.phone_number,
                email=company.email,
                package_id=package.id,
                target_group="SHARED-DEMO-PENDING",
                quantity_registered=10,
                valid_from=now + timedelta(days=7),
                valid_to=now + timedelta(days=8),
            )
        )
    for index, status in enumerate(["AVAILABLE", "BOOKED", "USED", "EXPIRED"]):
        marker = f"SHARED-DEMO-{status}"
        if (
            db.query(CompanyPackageRegistration)
            .filter_by(company_id=company.id, target_group=marker)
            .first()
        ):
            continue
        start = now - timedelta(days=4 if status == "EXPIRED" else 1)
        end = now + timedelta(days=-2 if status == "EXPIRED" else 14)
        reg = CompanyPackageRegistration(
            company_id=company.id,
            package_id=package.id,
            target_group=marker,
            quantity_registered=1,
            agreed_unit_price=package.base_price,
            valid_from=start,
            valid_to=end,
        )
        db.add(reg)
        db.flush()
        batch = CompanyExamBatch(
            registration_id=reg.id,
            name=f"Đợt mẫu {status}",
            valid_from=start,
            valid_to=end,
        )
        db.add(batch)
        db.flush()
        assignment = CompanyBatchPatient(
            batch_id=batch.id,
            registration_id=reg.id,
            patient_id=patient.id,
            status=status,
        )
        db.add(assignment)
        if status in {"BOOKED", "USED"}:
            slot = EnterpriseBookingSlot(
                starts_at=now + timedelta(days=1, hours=index),
                ends_at=now + timedelta(days=1, hours=index, minutes=30),
                capacity=10,
                booked_count=1,
            )
            appointment = Appointment(
                patient_id=patient.id,
                package_id=package.id,
                appointment_time=slot.starts_at,
                appointment_type="ENTERPRISE",
                status="CHECKED_IN" if status == "USED" else "SCHEDULED",
            )
            db.add_all([slot, appointment])
            db.flush()
            assignment.slot_id = slot.id
            assignment.appointment_id = appointment.id
            if status == "BOOKED":
                assignment.checkin_token = secrets.token_urlsafe(24)
            else:
                visit = Visit(
                    visit_code=marker,
                    patient_id=patient.id,
                    package_id=package.id,
                    company_registration_id=reg.id,
                    package_price=package.base_price,
                    visit_type="PACKAGE",
                    reception_channel="COUNTER",
                    queue_number=0,
                    status="COMPLETED",
                    check_in_at=now - timedelta(hours=2),
                    completed_at=now - timedelta(hours=1),
                    created_by_id=users["coordinator"].id,
                )
                db.add(visit)
                db.flush()
                assignment.visit_id = visit.id
        db.add(
            SystemLog(
                actor_id=users["sysadmin"].id,
                action_type="DEMO_SEED",
                target_type="enterprise",
                target_id=batch.id,
                details={"source": "shared_demo", "status": status},
            )
        )


def load():
    """Nạp bộ dữ liệu chung sau migration; từng bước chạy lại được, không reset DB."""
    password = credentials()
    with SessionLocal.begin() as db:
        catalog(db)
        accounts(db, password)
    load_management(password)
    with SessionLocal.begin() as db:
        users, company = accounts(db, password)
        constraints(db, users["sysadmin"])
        examples(db, users, company)
    print("Đã nạp seed chung. Mật khẩu nằm trong file credentials cục bộ đã cấu hình.")


if __name__ == "__main__":
    load()
