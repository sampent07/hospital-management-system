"""Nạp dữ liệu mẫu Admin sau migration, không ghi hoặc in mật khẩu."""

import getpass
import json
import os
import sys
from datetime import UTC, date, datetime, time, timedelta
from pathlib import Path
from typing import Any
from uuid import uuid4

from sqlalchemy import func

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from seed.account_names import find_seed_account

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

from app.core.database import SessionLocal, get_facility_tz
from app.core.security import get_password_hash
from app.models import (
    Account,
    Appointment,
    Company,
    CompanyPackageInvoice,
    CompanyPackageRegistration,
    DoctorSchedule,
    Constraint,
    Doctor,
    DoctorQualification,
    ExamService,
    Package,
    PackageConstraint,
    PackageServiceItem,
    PackageTier,
    PackageTierConstraint,
    Patient,
    PatientPackageRegistration,
    Route,
    RouteDecision,
    RouteStep,
    ServicePoint,
    StaffMember,
    StepConstraint,
    StepPackageConstraint,
    SystemLog,
    Visit,
    VisitProgress,
    Invoice,
)

MIN_PASSWORD_CHARACTERS = 12
MAX_PASSWORD_BYTES = 72
PASSWORD_MESSAGES = {
    "prompt": "Đặt mật khẩu cho admin-demo (ít nhất 12 ký tự): ",
    "confirm": "Nhập lại mật khẩu để xác nhận: ",
    "hint": "Khi nhập, terminal không hiện ký tự. Nhập xong hãy nhấn Enter.",
    "empty": "Bạn chưa nhập mật khẩu. Vui lòng nhập trước khi nhấn Enter.",
    "short": "Mật khẩu quá ngắn. Vui lòng dùng ít nhất 12 ký tự.",
    "long": "Mật khẩu vượt 72 byte UTF-8. Hãy dùng mật khẩu ngắn hơn; chữ có dấu và emoji có thể chiếm nhiều byte.",
    "mismatch": "Hai lần nhập chưa khớp. Vui lòng đặt lại mật khẩu.",
    "cancelled": "Đã hủy. Chưa nạp dữ liệu hoặc tạo tài khoản.",
    "environment": "OPD_DEMO_PASSWORD không hợp lệ: ",
    "existing": "Đã có tài khoản Admin hoạt động. Giữ nguyên mật khẩu; bạn chỉ cần đăng nhập trên web.",
}


def validate_demo_password(password: str) -> None:
    """Kiểm tra mật khẩu đầu vào; không trả dữ liệu, ném ValueError khi không hợp lệ."""
    if not password:
        raise ValueError(PASSWORD_MESSAGES["empty"])
    if len(password) < MIN_PASSWORD_CHARACTERS:
        raise ValueError(PASSWORD_MESSAGES["short"])
    if len(password.encode("utf-8")) > MAX_PASSWORD_BYTES:
        raise ValueError(PASSWORD_MESSAGES["long"])


def read_demo_password() -> str:
    """Đọc mật khẩu ẩn và cho nhập lại; ném ValueError nếu biến môi trường sai."""
    configured_password = os.environ.get("OPD_DEMO_PASSWORD")
    if configured_password is not None:
        try:
            validate_demo_password(configured_password)
        except ValueError as exc:
            raise ValueError(PASSWORD_MESSAGES["environment"] + str(exc)) from None
        return configured_password
    print(PASSWORD_MESSAGES["hint"])
    while True:
        password = getpass.getpass(PASSWORD_MESSAGES["prompt"])
        try:
            validate_demo_password(password)
        except ValueError as exc:
            print(str(exc))
            continue
        if password != getpass.getpass(PASSWORD_MESSAGES["confirm"]):
            print(PASSWORD_MESSAGES["mismatch"])
            continue
        return password


def _existing_admin(db):
    return (
        db.query(Account)
        .filter(Account.role == "ADMIN", Account.status == "ACTIVE")
        .order_by(Account.created_at, Account.id)
        .first()
    )


def demo_account_exists() -> bool:
    """Trả trạng thái có Admin hoạt động; lỗi CSDL được truyền lên."""
    with SessionLocal() as db:
        return _existing_admin(db) is not None


def _catalog(db, data):
    maps: dict[str, dict[str, Any]] = {}
    for key, model in (
        ("service_points", ServicePoint),
        ("package_tiers", PackageTier),
        ("exam_services", ExamService),
        ("packages", Package),
    ):
        maps[key] = {}
        for raw in data[key]:
            record = dict(raw)
            code = record["code"]
            row = db.query(model).filter(model.code == code).first()
            if row is None:
                if key == "exam_services":
                    record["default_service_point_id"] = maps["service_points"][
                        record.pop("point_code")
                    ].id
                if key == "packages":
                    record["package_tier_id"] = maps["package_tiers"][
                        record.pop("tier_code")
                    ].id
                    services = record.pop("service_codes")
                row = model(**record)
                db.add(row)
                db.flush()
                if key == "packages":
                    assert isinstance(row, Package)
                    row.service_items = [
                        PackageServiceItem(
                            exam_service_id=maps["exam_services"][code].id
                        )
                        for code in services
                    ]
            if key == "packages" and row.name != raw["name"]:
                row.name = raw["name"]
            maps[key][code] = row
        db.flush()
    return maps


def _staff(db, data, maps, staff_password_hash):
    result = []
    profiles_added = 0
    for raw in data["staff"]:
        row = find_seed_account(db, raw["username"])
        if row is None:
            fields = dict(raw)
            if fields.get("status") == "PENDING":
                fields["status"] = "ACTIVE"
            fields["assigned_service_point_id"] = maps["service_points"][
                fields.pop("point_code")
            ].id
            row = Account(**fields, hashed_password=staff_password_hash)
            db.add(row)
            db.flush()
            db.add(StaffMember(id=row.id, staff_type=row.role))
            db.flush()
        if row.role == "DOCTOR" and db.get(Doctor, row.id) is None:
            db.add(
                Doctor(
                    id=row.id,
                    specialty=maps["service_points"][raw["point_code"]].name,
                    license_number=f"DEMO-LICENSE-{raw['employee_code']}",
                )
            )
            profiles_added += 1
        db.flush()
        if row.role == "DOCTOR":
            doctor = db.get(Doctor, row.id)
            if not doctor.degree_name:
                doctor.degree_name = "Bằng chuyên khoa mẫu: " + doctor.specialty
            point_id = maps["service_points"][raw["point_code"]].id
            if db.get(DoctorQualification, (row.id, point_id)) is None:
                db.add(DoctorQualification(doctor_id=row.id, service_point_id=point_id))
        result.append(row)
    return result, profiles_added


def _companies(db, data, maps, today, zone):
    registrations = []
    for raw in data["companies"]:
        fields = dict(raw)
        package = maps["packages"][fields.pop("package_code")]
        target, quantity = fields.pop("target_group"), fields.pop("quantity_registered")
        company = db.query(Company).filter(Company.code == fields["code"]).first()
        if company is None:
            company = Company(**fields)
            db.add(company)
            db.flush()
        registration = (
            db.query(CompanyPackageRegistration)
            .filter(
                CompanyPackageRegistration.company_id == company.id,
                CompanyPackageRegistration.package_id == package.id,
            )
            .first()
        )
        if registration is None:
            registration = CompanyPackageRegistration(
                company_id=company.id,
                package_id=package.id,
                target_group=target,
                quantity_registered=quantity,
                valid_from=datetime.combine(
                    today - timedelta(days=data["days"]), time.min, zone
                ).astimezone(UTC),
                valid_to=datetime.combine(
                    today + timedelta(days=90), time.min, zone
                ).astimezone(UTC),
            )
            db.add(registration)
            db.flush()
        invoice = (
            db.query(CompanyPackageInvoice)
            .filter_by(company_package_registration_id=registration.id)
            .first()
        )
        if invoice is None:
            invoice = CompanyPackageInvoice(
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
            db.add(invoice)
        registrations.append(registration)
    return registrations


def _rules(db, data, maps):
    kinds = {
        "STEP": (
            StepConstraint,
            "exam_services",
            "exam_services",
            "prior_service_id",
            "later_service_id",
        ),
        "PACKAGE": (
            PackageConstraint,
            "packages",
            "packages",
            "source_package_id",
            "target_package_id",
        ),
        "TIER": (
            PackageTierConstraint,
            "packages",
            "package_tiers",
            "package_id",
            "package_tier_id",
        ),
        "STEP_PACKAGE": (
            StepPackageConstraint,
            "exam_services",
            "packages",
            "exam_service_id",
            "package_id",
        ),
    }
    for raw in data["constraints"]:
        if db.query(Constraint.id).filter(Constraint.code == raw["code"]).first():
            continue
        model, source_kind, target_kind, source_field, target_field = kinds[
            raw["scope"]
        ]
        header = Constraint(
            code=raw["code"],
            name=raw["name"],
            description="Ràng buộc minh họa của dữ liệu mẫu bệnh viện.",
        )
        db.add(header)
        db.flush()
        db.add(
            model(
                constraint_id=header.id,
                relation_type=raw["relation_type"],
                **{
                    source_field: maps[source_kind][raw["source"]].id,
                    target_field: maps[target_kind][raw["target"]].id,
                },
            )
        )


def _patients(db, data, patient_password_hash=None):
    if not patient_password_hash:
        patient_password_hash = get_password_hash(uuid4().hex)
    result = []
    created = 0
    for index in range(data["patient_count"]):
        marker = f"DEMO-P{index + 1:04}"
        patient = db.query(Patient).filter(Patient.phone_number == marker).first()
        if patient is None:
            patient = Patient(
                full_name=f"{data['patient_names'][index % len(data['patient_names'])]} · Mẫu {index + 1:03}",
                date_of_birth=date(1952 + index % 52, index % 12 + 1, index % 28 + 1),
                gender="FEMALE" if index % 2 else "MALE",
                phone_number=marker,
                email=f"patient-{index + 1:03}@example.invalid",
                address=f"Khu dân cư mẫu {index % 8 + 1}, địa chỉ minh họa",
            )
            db.add(patient)
            db.flush()
        created += _patient_account(
            db,
            patient,
            f"hospital-patient-{index + 1:03}",
            patient_password_hash,
        )
        result.append(patient)
    # Liên kết hồ sơ từ đợt seed cũ để bộ lọc PATIENT cũng tìm thấy các bệnh nhân đó.
    legacy = (
        db.query(Patient)
        .join(Visit, Visit.patient_id == Patient.id)
        .filter(Visit.visit_code.like("HOSP-DEMO-%"), Patient.account_id.is_(None))
        .distinct()
        .all()
    )
    for patient in legacy:
        created += _patient_account(
            db,
            patient,
            f"patient-demo-{patient.id}",
            patient_password_hash,
        )
    return result, created


def _patient_account(db, patient, username, password_hash):
    if patient.account_id:
        return 0
    if db.query(Account.id).filter(Account.username == username).first():
        raise ValueError(
            "Tên tài khoản mẫu bị trùng; dừng để tránh liên kết sai hồ sơ."
        )
    account = Account(
        username=username,
        full_name=patient.full_name,
        role="PATIENT",
        public_code=patient.public_code,
        status="ACTIVE",
        hashed_password=password_hash,
    )
    db.add(account)
    db.flush()
    patient.account_id = account.id
    patient.is_account_owner = True
    return 1


def _progress(db, visit, package, staff, mode, active_index, now, loads):
    cursor = visit.check_in_at
    duration = min(
        720, (now - cursor).total_seconds() / (len(package.service_items) + 1)
    )
    result = []
    for index, member in enumerate(package.service_items):
        service = db.get(ExamService, member.exam_service_id)
        status = (
            "COMPLETED"
            if mode == "COMPLETED"
            or (index < active_index and mode in {"WAITING", "IN_PROGRESS"})
            else mode
            if index == active_index and mode in {"WAITING", "IN_PROGRESS"}
            else "NOT_STARTED"
        )
        point = db.get(ServicePoint, service.default_service_point_id)
        point_load = loads.setdefault(point.id, {"WAITING": 0, "IN_PROGRESS": 0})
        if status == "IN_PROGRESS" and point_load[status] >= point.resource_count:
            status = "WAITING"
        if status == "WAITING" and point_load[status] >= point.queue_capacity:
            status = "NOT_STARTED"
        if status in point_load:
            point_load[status] += 1
        queued = (
            cursor + timedelta(seconds=duration * 0.15)
            if status != "NOT_STARTED"
            else None
        )
        started = (
            cursor + timedelta(seconds=duration * 0.4)
            if status in {"IN_PROGRESS", "COMPLETED"}
            else None
        )
        completed = (
            cursor + timedelta(seconds=duration) if status == "COMPLETED" else None
        )
        actor = next(
            (
                person
                for person in staff
                if person.status == "ACTIVE"
                and person.assigned_service_point_id == service.default_service_point_id
            ),
            staff[0],
        )
        progress = VisitProgress(
            visit_id=visit.id,
            exam_service_id=service.id,
            service_point_id=service.default_service_point_id,
            status=status,
            assigned_at=visit.check_in_at,
            queued_at=queued,
            patient_arrived_at=queued if status != "NOT_STARTED" else None,
            started_at=started,
            completed_at=completed,
            completion_source="DOCTOR" if status == "COMPLETED" else None,
            performed_by_id=actor.id if status != "NOT_STARTED" else None,
            responsible_doctor_id=actor.id
            if actor.role == "DOCTOR" and status in {"IN_PROGRESS", "COMPLETED"}
            else None,
            is_proxy_action=actor.assigned_service_point_id
            != service.default_service_point_id,
        )
        db.add(progress)
        result.append(progress)
        cursor = completed or cursor
    if mode == "COMPLETED":
        visit.completed_at = cursor
    db.flush()
    return result


def _clinic_check_in_times(day, count, zone):
    """Place sample check-ins inside actual published schedule slots."""
    slots = (
        [(time(6, 30), time(7, 30)), (time(7, 30), time(8, 30)),
         (time(8, 30), time(9, 30)), (time(9, 30), time(10, 30)),
         (time(10, 30), time(11, 0))]
        if day.weekday() == 5
        else [(time(6, 30), time(7, 30)), (time(7, 30), time(8, 30)),
              (time(8, 30), time(9, 30)), (time(9, 30), time(10, 30)),
              (time(10, 30), time(11, 0)), (time(13, 30), time(14, 30)),
              (time(14, 30), time(15, 30))]
    )
    result = []
    for start, end in slots:
        duration_minutes = int((datetime.combine(day, end) - datetime.combine(day, start)).total_seconds() // 60)
        capacity = min(10, duration_minutes // 6)
        for position in range(capacity):
            if len(result) >= count:
                return result
            result.append(datetime.combine(day, start, zone) + timedelta(minutes=position * 6))
    return result


def _sample_visit(
    db, maps, staff, registrations, patients, day, index, check_in, now, loads, mode
):
    # SQLite drops timezone metadata, so persist every appointment/visit timestamp
    # in UTC and only convert back to facility time when selecting the schedule.
    check_in = check_in.astimezone(UTC)
    code = f"HOSP-DEMO-{day:%Y%m%d}-{index + 1:03}"
    if db.query(Visit.id).filter(Visit.visit_code == code).first():
        return False
    patient = patients[(day.toordinal() * 17 + index) % len(patients)]
    packages = [row for row in maps["packages"].values() if row.status == "ACTIVE"]
    package = packages[index % len(packages)]
    company_registration = None
    if package.package_type == "ENTERPRISE":
        company_registration = next((row for row in registrations
            if row.package_id == package.id and row.status == "ACTIVE"
            and row.valid_from.date() <= check_in.date() <= row.valid_to.date()), None)
        if company_registration is not None:
            employee = next((row for row in patients
                if row.company_id == company_registration.company_id
                and row.company_join_status == "DA_THAM_GIA"), None)
            if employee is not None:
                patient = employee
            else:
                company_registration = None
    if company_registration:
        used = (
            db.query(Visit.id)
            .filter(
                Visit.company_registration_id == company_registration.id,
                Visit.status != "CANCELLED",
            )
            .count()
        )
        begins = company_registration.valid_from.replace(
            tzinfo=company_registration.valid_from.tzinfo or UTC
        )
        ends = company_registration.valid_to.replace(tzinfo=company_registration.valid_to.tzinfo or UTC)
        if (
            company_registration.status != "ACTIVE"
            or used >= company_registration.quantity_registered
            or not begins <= check_in <= ends
        ):
            company_registration = None
    if package.package_type == "ENTERPRISE" and company_registration is None:
        # Không tăng hạn mức hợp đồng đã có hoặc sinh lượt doanh nghiệp vượt số đăng ký.
        package = next(row for row in packages if row.package_type == "INDIVIDUAL")
    # Synthetic outpatient history must always be backed by a patient's own paid
    # registration and an appointment on the doctor's published schedule.
    registration_id = f"PR-{code}"
    patient_registration = db.query(PatientPackageRegistration).filter_by(id=registration_id).first()
    if patient_registration is None:
        patient_registration = PatientPackageRegistration(
            id=registration_id, patient_id=patient.id, package_id=package.id,
            price_snapshot=package.base_price, status="PAID",
            requested_at=check_in - timedelta(days=2),
            reviewed_by_id=staff[0].id, reviewed_at=check_in - timedelta(days=1, minutes=5),
            paid_at=check_in - timedelta(days=1), payment_method="DEMO",
        )
        db.add(patient_registration)
        db.flush()
    local_check_in = check_in.astimezone(get_facility_tz())
    slot_start = next((time.fromisoformat(start) for start, end in (
        [("06:30", "07:30"), ("07:30", "08:30"), ("08:30", "09:30"),
         ("09:30", "10:30"), ("10:30", "11:00")]
        if local_check_in.weekday() == 5 else
        [("06:30", "07:30"), ("07:30", "08:30"), ("08:30", "09:30"),
         ("09:30", "10:30"), ("10:30", "11:00"), ("13:30", "14:30"),
         ("14:30", "15:30")]
    ) if time.fromisoformat(start) <= local_check_in.time().replace(tzinfo=None) < time.fromisoformat(end)), None)
    if slot_start is None:
        raise ValueError(f"Lượt mẫu nằm ngoài giờ khám: {code} {local_check_in}.")
    internal_point_id = maps["service_points"]["SP-INT"].id
    doctor = next((row for row in staff
        if row.role == "DOCTOR" and row.assigned_service_point_id == internal_point_id), None)
    if doctor is None:
        raise ValueError("Thiếu bác sĩ demo được phân công tại điểm khám Nội tổng quát.")
    schedule = db.query(DoctorSchedule).filter_by(
        doctor_id=doctor.id, service_point_id=internal_point_id,
        work_date=local_check_in.date(), start_time=slot_start.strftime("%H:%M")
    ).first()
    if schedule is None:
        end_time = (
            "11:00" if slot_start == time(10, 30)
            else "14:30" if slot_start == time(13, 30)
            else "15:30" if slot_start == time(14, 30)
            else (datetime.combine(local_check_in.date(), slot_start) + timedelta(hours=1)).time().strftime("%H:%M")
        )
        schedule = DoctorSchedule(
            doctor_id=doctor.id,
            service_point_id=internal_point_id,
            work_date=local_check_in.date(),
            start_time=slot_start.strftime("%H:%M"),
            end_time=end_time,
            max_slots=10,
            current_booked=0,
            status="AVAILABLE",
        )
        db.add(schedule)
        db.flush()
    appointment_id = f"APT-{code}"
    appointment = db.query(Appointment).filter_by(id=appointment_id).first()
    if appointment is None:
        appointment = Appointment(
            id=appointment_id, appointment_code=appointment_id, patient_id=patient.id,
            package_id=package.id, package_registration_id=patient_registration.id,
            doctor_schedule_id=schedule.id, doctor_id=schedule.doctor_id,
            appointment_time=check_in, appointment_type="PACKAGE", status="CHECKED_IN",
        )
        db.add(appointment)
        db.flush()
    visit: Any = Visit(
        visit_code=code,
        appointment_id=appointment.id,
        patient_id=patient.id,
        package_id=package.id,
        company_registration_id=company_registration.id if company_registration else None,
        queue_number=index + 1,
        check_in_at=check_in,
        created_by_id=staff[0].id,
        status="COMPLETED"
        if mode == "COMPLETED"
        else "REGISTERED"
        if mode == "NOT_STARTED"
        else "IN_PROGRESS",
        is_priority=index == 4,
        reception_channel=("COUNTER", "APP", "KIOSK")[index % 3],
    )
    db.add(visit)
    db.flush()
    active_index = index % len(package.service_items)
    progress = _progress(db, visit, package, staff, mode, active_index, now, loads)
    if mode != "COMPLETED":
        visit.status = (
            "IN_PROGRESS"
            if any(item.status != "NOT_STARTED" for item in progress)
            else "REGISTERED"
        )
    # Lịch sử mẫu có quyết định của điều phối viên; không gọi AI hay áp dụng cho lượt khám có sẵn.
    route = Route(
        visit_id=visit.id,
        version=1,
        status="ACTIVE",
        suggestion_source="MANUAL",
        estimated_total_duration_seconds=len(progress) * 12 * 60,
        created_at=check_in,
    )
    db.add(route)
    db.flush()
    for order, item in enumerate(progress, 1):
        db.add(
            RouteStep(
                route_id=route.id,
                visit_progress_id=item.id,
                step_order=order,
                estimated_wait_seconds=300,
                estimated_service_seconds=420,
            )
        )
    db.add(
        RouteDecision(
            route_id=route.id,
            visit_id=visit.id,
            decision_type="ACCEPTED_NEW",
            decided_by_id=staff[0].id,
            is_proxy_action=True,
            decided_at=check_in,
        )
    )
    invoice_id = f"INV-{code}"
    invoice = db.query(Invoice).filter_by(id=invoice_id).first()
    if invoice is None:
        db.add(Invoice(
            id=invoice_id, invoice_code=f"HD-{code}", visit_id=visit.id,
            patient_id=patient.id, payer_name=patient.full_name,
            payer_phone=patient.phone_number, total_amount=package.base_price,
            payment_status="PAID", payment_method="DEMO",
            issued_at=patient_registration.paid_at,
            description=f"Thanh toán gói {package.name} cho lượt khám {code}",
        ))
    return True


def load_admin_demo(password: str | None = None) -> None:
    """Nạp dữ liệu bệnh viện mẫu; giữ Admin hiện có, rollback nếu dữ liệu không nhất quán."""
    data = json.loads(
        (Path(__file__).parent / "admin_hospital_data.json").read_text(encoding="utf-8")
    )
    zone = get_facility_tz()
    now = datetime.now(UTC)
    today = now.astimezone(zone).date()
    with SessionLocal.begin() as db:
        admin = _existing_admin(db)
        if admin is None:
            validate_demo_password(password or "")
            patient_password_hash = get_password_hash(password)
            admin = Account(
                username="admin-demo",
                full_name="Quản trị viên mẫu",
                role="ADMIN",
                status="ACTIVE",
                hashed_password=patient_password_hash,
            )
            db.add(admin)
            db.flush()
            db.add(StaffMember(id=admin.id, staff_type="ADMIN"))
        elif password:
            validate_demo_password(password)
            patient_password_hash = get_password_hash(password)
        else:
            patient_password_hash = admin.hashed_password
        maps = _catalog(db, data)
        staff, profiles_added = _staff(db, data, maps, patient_password_hash)
        registrations = _companies(db, data, maps, today, zone)
        _rules(db, data, maps)
        patients, patient_accounts_created = _patients(
            db, data, patient_password_hash
        )
        # Keep the majority of hospital patients independent while retaining
        # one real, account-linked employee per seeded company package.
        for employee_index, registration in enumerate(registrations):
            employee = patients[employee_index]
            employee.company_id = registration.company_id
            employee.company_join_status = "DA_THAM_GIA"
            employee.company_joined_at = now - timedelta(days=120)
            employee.is_health_share_consented = True
            employee.creator_type = "COMPANY"
            employee.employee_code = f"DEMO-EMP-{employee_index + 1:03}"
        loads: dict[str, dict[str, int]] = {}
        current_loads: list[Any] = (
            db.query(
                VisitProgress.service_point_id,
                VisitProgress.status,
                func.count(VisitProgress.id),
            )
            .filter(VisitProgress.status.in_(["WAITING", "IN_PROGRESS"]))
            .group_by(VisitProgress.service_point_id, VisitProgress.status)
        ).all()
        for point_id, status, count in current_loads:
            loads.setdefault(point_id, {"WAITING": 0, "IN_PROGRESS": 0})[status] = count

        # Historical demo visits are complete; only today's live clinic window may
        # contribute to current queue or doctor workload counts.
        local_day_start = datetime.combine(today, time.min, zone).astimezone(UTC)
        old_demo_progress = (
            db.query(VisitProgress)
            .join(Visit, VisitProgress.visit_id == Visit.id)
            .filter(
                Visit.visit_code.like("HOSP-DEMO-%"),
                Visit.check_in_at < local_day_start,
                Visit.status != "CANCELLED",
                VisitProgress.status != "CANCELLED",
            )
            .all()
        )
        for progress in old_demo_progress:
            progress.status = "COMPLETED"
            progress.patient_arrived_at = progress.patient_arrived_at or progress.queued_at
            progress.started_at = progress.started_at or progress.queued_at or progress.assigned_at
            progress.completed_at = progress.completed_at or progress.started_at + timedelta(minutes=10)
            progress.completion_source = progress.completion_source or "DOCTOR"
        old_demo_visits = (
            db.query(Visit)
            .filter(
                Visit.visit_code.like("HOSP-DEMO-%"),
                Visit.check_in_at < local_day_start,
                Visit.status != "CANCELLED",
            )
            .all()
        )
        for visit in old_demo_visits:
            visit.status = "COMPLETED"
            visit.completed_at = max(
                (item.completed_at for item in visit.progress_items if item.completed_at),
                default=visit.check_in_at + timedelta(minutes=60),
            )

        created = 0
        business_days_loaded = 0
        calendar_days_back = 0
        while business_days_loaded < data["days"]:
            day = today - timedelta(days=calendar_days_back)
            calendar_days_back += 1
            if day.weekday() == 6:
                continue
            daily_counts = data.get("daily_visit_counts", [data["visits_per_day"]])
            daily_count = daily_counts[business_days_loaded % len(daily_counts)]
            check_ins = _clinic_check_in_times(day, daily_count, zone)
            if day == today:
                local_now = now.astimezone(zone)
                is_open = time(6, 30) <= local_now.time() < time(11) or time(13, 30) <= local_now.time() < time(15, 30)
                elapsed = [item for item in check_ins if item <= local_now]
                if not elapsed:
                    continue
                check_ins = elapsed
                modes = ["COMPLETED"] * len(check_ins)
                if is_open:
                    modes[-1] = "IN_PROGRESS"
                    if len(modes) > 1:
                        modes[-2] = "WAITING"
            else:
                modes = ["COMPLETED"] * len(check_ins)
            for index, (check_in, mode) in enumerate(zip(check_ins, modes)):
                created += _sample_visit(
                    db,
                    maps,
                    staff,
                    registrations,
                    patients,
                    day,
                    index,
                    check_in,
                    now,
                    loads,
                    mode,
                )
            business_days_loaded += 1
        db.flush()
        from app.services.admin_service import AdminService

        result = AdminService(db).validate_constraints()
        if not result["valid"]:
            raise ValueError(
                "Dữ liệu mẫu vi phạm ràng buộc: " + "; ".join(result["issues"])
            )
        if created or profiles_added or patient_accounts_created:
            db.add(
                SystemLog(
                    actor_id=admin.id,
                    action_type="DEMO_SEED",
                    target_type="system",
                    details={
                        "sample_data_only": True,
                        "visits_created": created,
                        "patient_accounts_created": patient_accounts_created,
                    },
                )
            )
    print(
        f"Đã nạp dữ liệu mẫu bệnh viện: thêm {created} lượt khám, {patient_accounts_created} tài khoản bệnh nhân. Giữ nguyên tài khoản và mật khẩu hiện có."
    )


def main() -> int:
    """Run seed CLI; reuse existing account or obtain a password for a new demo DB."""
    if demo_account_exists():
        print(PASSWORD_MESSAGES["existing"])
        load_admin_demo()
        return 0
    """Chạy CLI; trả mã thoát, không nạp dữ liệu khi nhập mật khẩu lỗi hoặc bị hủy."""
    try:
        password = read_demo_password()
    except (KeyboardInterrupt, EOFError):
        print("\n" + PASSWORD_MESSAGES["cancelled"])
        return 130
    except ValueError as exc:
        print(str(exc))
        return 1
    load_admin_demo(password)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
