import csv
import os
import json
import sys
import uuid
from datetime import date, datetime, timedelta, time as clock_time, timezone
from sqlalchemy import func

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

# Thêm đường dẫn backend vào sys.path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "backend")))
sys.path.insert(0, "/app")

from app.core.database import SessionLocal, get_facility_tz, get_utc_now
from app.core.security import get_password_hash
from app.models import (
    Account,
    StaffMember,
    Doctor,
    ServicePoint,
    ExamService,
    PackageTier,
    Package,
    PackageServiceItem,
    Patient,
    PatientPackageRegistration,
    Appointment,
    Visit,
    VisitProgress,
    Route,
    RouteStep,
    Constraint,
    Company,
    CompanyOnlineRequest,
    CompanyPackageRegistration,
    CompanyPackageInvoice,
    CompanyExamBatch,
    CompanyBatchPatient,
    HealthSummary,
    Invoice,
    DoctorSchedule,
)


WEEKDAY_CLINIC_SLOTS = (
    ("06:30", "07:30"),
    ("07:30", "08:30"),
    ("08:30", "09:30"),
    ("09:30", "10:30"),
    ("10:30", "11:00"),
    ("13:30", "14:30"),
    ("14:30", "15:30"),
)
SATURDAY_CLINIC_SLOTS = WEEKDAY_CLINIC_SLOTS[:5]


def _business_date(anchor_date, offset: int):
    """Resolve a relative business-day offset; the clinic is closed Sundays."""
    target = anchor_date
    direction = 1 if offset >= 0 else -1
    remaining = abs(offset)
    while remaining or target.weekday() == 6:
        target += timedelta(days=direction)
        if target.weekday() != 6:
            remaining -= 1
    return target


def _ensure_demo_schedule_horizon(db, doctor_id: str, service_point_id: str, today):
    for offset in range(-90, 36):
        day = today + timedelta(days=offset)
        if day.weekday() == 6:
            continue
        _ensure_doctor_schedule(db, doctor_id, service_point_id, day)


def _ensure_doctor_schedule(db, doctor_id: str, service_point_id: str, day):
    """Create clinic-approved slots and reuse them for every seeded appointment."""
    from app.models import DoctorSchedule

    slots = SATURDAY_CLINIC_SLOTS if day.weekday() == 5 else WEEKDAY_CLINIC_SLOTS
    result = {}
    for start_time, end_time in slots:
        schedule = (
            db.query(DoctorSchedule)
            .filter_by(
                doctor_id=doctor_id,
                service_point_id=service_point_id,
                work_date=day,
                start_time=start_time,
            )
            .first()
        )
        if schedule is None:
            schedule = DoctorSchedule(
                doctor_id=doctor_id,
                service_point_id=service_point_id,
                work_date=day,
                start_time=start_time,
                end_time=end_time,
                max_slots=10,
                current_booked=0,
                status="AVAILABLE",
            )
            db.add(schedule)
            db.flush()
        elif schedule.end_time != end_time:
            raise ValueError(
                f"Lịch bác sĩ bị lệch giờ tại {day} {start_time}: "
                f"đang có {schedule.end_time}, cấu hình chuẩn là {end_time}."
            )
        result[start_time] = schedule
    return result


def _ensure_company_package_invoice(
    db, registration, company, package, *, price_is_estimated=False
):
    invoice = (
        db.query(CompanyPackageInvoice)
        .filter_by(company_package_registration_id=registration.id)
        .first()
    )
    if invoice is None:
        invoice = CompanyPackageInvoice(
            # Use the registration UUID as the invoice UUID. Prefixing it would
            # exceed the column's 36-character limit for UUID registrations.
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
            price_is_estimated=price_is_estimated,
        )
        db.add(invoice)
        # Seed sessions disable autoflush; persist this pending invoice before
        # later idempotency checks query the same registration again.
        db.flush()


def _ensure_employee_account(db, patient, demo_password):
    """Every employee fixture is a real patient account; nonemployees stay unlinked."""
    account = db.query(Account).filter_by(id=patient.account_id).first() if patient.account_id else None
    if account is None:
        username = f"employee-{patient.employee_code.lower()}"
        account = db.query(Account).filter_by(username=username).first()
        if account is None:
            account = Account(
                username=username,
                full_name=patient.full_name,
                role="PATIENT",
                status="ACTIVE",
                hashed_password=get_password_hash(demo_password),
            )
            db.add(account)
            db.flush()
        elif account.role != "PATIENT":
            raise ValueError(f"Tài khoản {username} không có role PATIENT.")
        patient.account_id = account.id
    elif account.role != "PATIENT":
        raise ValueError(
            f"Hồ sơ nhân viên {patient.id} đang liên kết với tài khoản không phải PATIENT."
        )
    patient.is_account_owner = True
    if account.full_name != patient.full_name:
        account.full_name = patient.full_name
    return account


def _ensure_reference_company(db, company_data, demo_password):
    account = db.query(Account).filter_by(id=company_data["account_id"]).first()
    if account is None:
        account = db.query(Account).filter_by(username=company_data["username"]).first()
    if account is None:
        account = Account(
            id=company_data["account_id"],
            username=company_data["username"],
            full_name=company_data["contact_person"],
            role="COMPANY",
            status="ACTIVE",
            hashed_password=get_password_hash(demo_password),
        )
        db.add(account)
        db.flush()
    elif account.role != "COMPANY":
        raise ValueError("The reference company account is already used by another role.")

    company = db.query(Company).filter_by(id=company_data["id"]).first()
    if company is None:
        company = db.query(Company).filter_by(code=company_data["code"]).first()
    if company is None:
        company = Company(
            id=company_data["id"],
            account_id=account.id,
            code=company_data["code"],
            name=company_data["name"],
            tax_code=company_data["tax_code"],
            contact_person=company_data["contact_person"],
            phone_number=company_data["phone_number"],
            email=company_data["email"],
            address=company_data["address"],
            status="ACTIVE",
        )
        db.add(company)
        db.flush()
    else:
        company.account_id = account.id
    account.company_id = company.id
    return company


def _ensure_reference_registration(
    db, registration_data, company, valid_from, valid_to
):
    registration = db.query(CompanyPackageRegistration).filter_by(
        id=registration_data["id"]
    ).first()
    registration_values = {
        "company_id": company.id,
        "package_id": registration_data["package_id"],
        "target_group": registration_data["target_group"],
        "quantity_registered": registration_data["quantity_registered"],
        "valid_from": valid_from,
        "valid_to": valid_to,
        "status": "ACTIVE",
    }
    if registration is None:
        registration = CompanyPackageRegistration(
            id=registration_data["id"], **registration_values
        )
        db.add(registration)
        db.flush()
    else:
        for field, value in registration_values.items():
            setattr(registration, field, value)
    return registration


def _seed_reference_roster(db, fixture, company, now, demo_password):
    seed_dir = os.path.dirname(__file__)
    roster_path = os.path.join(seed_dir, fixture["roster_file"])
    with open(roster_path, encoding="utf-8-sig", newline="") as file:
        roster = list(csv.DictReader(file))
    if len(roster) != fixture["roster_count"]:
        raise ValueError("The employee fixture row count does not match the company rounds.")

    patients = {}
    for index, employee in enumerate(roster, start=1):
        employee_code = employee["employee_code"].strip()
        if not employee_code or not employee["full_name"].strip():
            raise ValueError(f"Employee fixture row {index} is missing a code or name.")
        patient_id = f"pat-company-rounds-{index:03d}"
        patient_values = {
            "account_id": None,
            "patient_code": f"BN-CASE-{index:04d}",
            "employee_code": employee_code,
            "department": employee["department"].strip(),
            "full_name": employee["full_name"].strip(),
            "date_of_birth": date.fromisoformat(employee["date_of_birth"]),
            "gender": employee["gender"].strip(),
            "phone_number": employee["phone_number"].strip(),
            "id_card_number": employee["id_card_number"].strip(),
            "country": "Vietnam",
            "address": "Sample address used for testing",
            "company_id": company.id,
            "company_join_status": "DA_THAM_GIA",
            "company_joined_at": now,
            "is_health_share_consented": False,
            "creator_type": "PATIENT",
        }
        patient = db.query(Patient).filter_by(id=patient_id).first()
        if patient is None:
            patient = Patient(id=patient_id, **patient_values)
            db.add(patient)
            db.flush()
        else:
            for field, value in patient_values.items():
                if field != "account_id":
                    setattr(patient, field, value)
        _ensure_employee_account(db, patient, demo_password)
        patients[employee_code] = patient
    return patients


def _upsert_reference_batches(
    db, fixture, company, registration, patients, registration_start, now
):
    for batch_data in fixture["batches"]:
        batch = db.query(CompanyExamBatch).filter_by(id=batch_data["id"]).first()
        start_date = registration_start + timedelta(
            days=batch_data["demo_day_offset"]
        )
        end_date = start_date
        values = {
            "company_id": company.id,
            "company_package_registration_id": registration.id,
            "batch_code": batch_data["batch_code"],
            "name": batch_data["name"],
            "start_date": start_date,
            "end_date": end_date,
            "max_quantity": batch_data["demo_capacity"],
            "overlap_reason": None,
            "general_notes": (
                f"{batch_data['description']}\n"
                f"Reference location: {batch_data['location']}.\n"
                f"Source period: {batch_data['source_start_date']} to "
                f"{batch_data['source_end_date']}; not used as the demo event date.\n"
                "Demo dates and roster split are synthetic. No attendance or "
                "examination results are represented."
            ),
            "status": "CONFIRMED",
            "is_locked": False,
            "approval_status": "NOT_SUBMITTED",
            "approved_at": None,
            "approved_by_id": None,
            "locked_at": None,
            "created_at": now,
            "confirmed_at": now,
        }
        if batch is None:
            db.add(CompanyExamBatch(id=batch_data["id"], **values))
        else:
            for field, value in values.items():
                setattr(batch, field, value)

        first = batch_data["employee_range_start"]
        last = batch_data["employee_range_end"]
        employee_codes = list(patients)[first - 1 : last]
        if len(employee_codes) != batch_data["demo_capacity"]:
            raise ValueError(
                f"Employee split for {batch_data['id']} does not match its capacity."
            )
        for sequence, employee_code in enumerate(employee_codes, start=first):
            patient = patients[employee_code]
            assignment = (
                db.query(CompanyBatchPatient)
                .filter_by(batch_id=batch_data["id"], patient_id=patient.id)
                .first()
            )
            if assignment is None:
                db.add(
                    CompanyBatchPatient(
                        id=f"round-assignment-{sequence:03d}",
                        batch_id=batch_data["id"],
                        patient_id=patient.id,
                        status="AVAILABLE",
                        assigned_at=now,
                    )
                )

    db.flush()


def _seed_company_rounds_reference(db, demo_password, now):
    """Load the anonymized enterprise screening reference fixture."""
    seed_dir = os.path.dirname(__file__)
    fixture_path = os.path.join(seed_dir, "company_batches.json")
    with open(fixture_path, encoding="utf-8") as file:
        fixture = json.load(file)

    registration_data = fixture["registration"]
    batch_capacity = sum(batch["demo_capacity"] for batch in fixture["batches"])
    assigned_roster_count = sum(
        batch["employee_range_end"] - batch["employee_range_start"] + 1
        for batch in fixture["batches"]
    )
    assigned_employee_indexes = [
        employee_index
        for batch in fixture["batches"]
        for employee_index in range(
            batch["employee_range_start"], batch["employee_range_end"] + 1
        )
    ]
    schedule = fixture["runtime_demo_schedule"]
    if (
        batch_capacity != registration_data["quantity_registered"]
        or assigned_roster_count != fixture["roster_count"]
        or sorted(assigned_employee_indexes)
        != list(range(1, fixture["roster_count"] + 1))
        or len(fixture["batches"]) != len(schedule["round_day_offsets"])
        or len(set(schedule["round_day_offsets"])) != len(schedule["round_day_offsets"])
        or schedule["registration_duration_days"]
        <= max(schedule["round_day_offsets"])
        or any(
            batch["demo_capacity"]
            != batch["employee_range_end"] - batch["employee_range_start"] + 1
            or batch["demo_capacity"]
            != schedule["employees_per_round"]
            or batch["demo_day_offset"]
            not in schedule["round_day_offsets"]
            for batch in fixture["batches"]
        )
    ):
        raise ValueError("Reference demo rounds do not reconcile with package seats and roster.")

    company = _ensure_reference_company(db, fixture["company"], demo_password)
    zone = get_facility_tz()
    existing_registration = db.query(CompanyPackageRegistration).filter_by(
        id=registration_data["id"]
    ).first()
    if existing_registration is not None and existing_registration.valid_to is not None:
        existing_valid_to = existing_registration.valid_to
        if existing_valid_to.tzinfo is None:
            existing_valid_to = existing_valid_to.replace(tzinfo=timezone.utc)
    else:
        existing_valid_to = None
    if existing_registration is not None and existing_valid_to and existing_valid_to > now:
        registration_start = existing_registration.valid_from
        if registration_start.tzinfo is None:
            registration_start = registration_start.replace(tzinfo=timezone.utc)
        registration_start = registration_start.astimezone(zone).date()
    else:
        registration_start = now.astimezone(zone).date() + timedelta(
            days=fixture["runtime_demo_schedule"]["registration_start_offset_days"]
        )
    registration_end = registration_start + timedelta(
        days=fixture["runtime_demo_schedule"]["registration_duration_days"]
    )
    valid_from = datetime.combine(registration_start, clock_time.min, zone).astimezone(
        timezone.utc
    )
    valid_to = datetime.combine(registration_end, clock_time.max, zone).astimezone(
        timezone.utc
    )
    registration = _ensure_reference_registration(
        db, registration_data, company, valid_from, valid_to
    )
    package = db.query(Package).filter_by(id=registration.package_id).one()
    _ensure_company_package_invoice(
        db, registration, company, package, price_is_estimated=True
    )
    invoice = db.query(CompanyPackageInvoice).filter_by(
        company_package_registration_id=registration.id
    ).one()
    if invoice.price_is_estimated:
        invoice.valid_from = registration.valid_from
        invoice.valid_to = registration.valid_to
        invoice.quantity = registration.quantity_registered
        invoice.total_amount = invoice.unit_price * invoice.quantity
    patients = _seed_reference_roster(db, fixture, company, now, demo_password)
    _upsert_reference_batches(
        db, fixture, company, registration, patients, registration_start, now
    )


def _validate_seed_integrity(db):
    """Validate seed-owned workflows without rejecting unrelated live/test records."""
    errors = []
    seed_dir = os.path.dirname(__file__)
    with open(os.path.join(seed_dir, "company_batches.json"), encoding="utf-8") as file:
        reference_fixture = json.load(file)
    seed_batch_ids = {
        "batch-01-fpt",
        "batch-02-fpt-q3",
        "batch-03-fpt-lead",
        "batch-04-demo-pending",
        *(batch["id"] for batch in reference_fixture["batches"]),
    }
    seed_assignment_ids = {
        "bp-01-hung",
        "bp-02-tuan",
        "bp-03-ha",
        "bp-04-bao",
        "bp-05-maianh",
        "bp-06-hung-q3",
        "bp-demo-available",
        "bp-demo-booked",
        "bp-pending-fpt-employee",
        *(
            f"round-assignment-{index:03d}"
            for index in range(1, reference_fixture["roster_count"] + 1)
        ),
    }
    seed_registration_ids = {
        "cpr-01-fpt",
        "cpr-02-fpt",
        reference_fixture["registration"]["id"],
    }
    expected_roles = {"SYSTEM_ADMIN", "HOSPITAL_MANAGER", "DOCTOR", "COORDINATOR", "PATIENT", "COMPANY", "ADMIN"}
    actual_roles = {role for (role,) in db.query(Account.role).distinct().all()}
    if not expected_roles.issubset(actual_roles):
        errors.append(f"missing account roles: {sorted(expected_roles - actual_roles)}")
    for patient in db.query(Patient).filter(Patient.company_id.isnot(None)).all():
        account = db.query(Account).filter_by(id=patient.account_id).first() if patient.account_id else None
        if account is None or account.role != "PATIENT":
            errors.append(f"company patient {patient.id} has no PATIENT account")

    for assignment in db.query(CompanyBatchPatient).all():
        if assignment.id not in seed_assignment_ids:
            continue
        batch = db.query(CompanyExamBatch).filter_by(id=assignment.batch_id).one()
        patient = db.query(Patient).filter_by(id=assignment.patient_id).one()
        if patient.company_id != batch.company_id or patient.account_id is None:
            errors.append(f"batch assignment {assignment.id} is not a real company employee")
        if assignment.status not in {
            "AVAILABLE",
            "ASSIGNED",
            "BOOKED",
            "CHECKED_IN",
            "COMPLETED",
            "USED",
            "ABSENT",
            "EXPIRED",
        }:
            errors.append(f"batch assignment {assignment.id} has invalid status {assignment.status}")
        if assignment.status in {"USED", "BOOKED"}:
            appointment = db.query(Appointment).filter_by(id=assignment.appointment_id).first()
            if appointment is None or appointment.patient_id != patient.id:
                errors.append(f"batch assignment {assignment.id} has no matching appointment")
                continue
            registration = db.query(CompanyPackageRegistration).filter_by(
                id=batch.company_package_registration_id
            ).one()
            if appointment.package_id != registration.package_id:
                errors.append(f"batch assignment {assignment.id} appointment uses the wrong package")
            appointment_at = appointment.appointment_time
            if appointment_at.tzinfo is None:
                appointment_at = appointment_at.replace(tzinfo=timezone.utc)
            appointment_date = appointment_at.astimezone(get_facility_tz()).date()
            if not batch.start_date <= appointment_date <= batch.end_date:
                errors.append(f"batch assignment {assignment.id} appointment is outside its batch dates")
            if assignment.status == "USED":
                visit = db.query(Visit).filter_by(appointment_id=appointment.id).first()
                if (visit is None or visit.status != "COMPLETED" or visit.patient_id != patient.id
                    or visit.company_registration_id != batch.company_package_registration_id):
                    errors.append(f"used assignment {assignment.id} has no completed package history")
            elif appointment.status != "CONFIRMED":
                errors.append(f"booked assignment {assignment.id} is not confirmed")

    batches_by_registration = {}
    for batch in db.query(CompanyExamBatch).all():
        if batch.id not in seed_batch_ids:
            continue
        registration = db.query(CompanyPackageRegistration).filter_by(
            id=batch.company_package_registration_id
        ).first()
        if registration is None or registration.company_id != batch.company_id:
            errors.append(f"batch {batch.id} is not linked to its company's package registration")
            continue
        if batch.max_quantity < 1 or batch.end_date < batch.start_date:
            errors.append(f"batch {batch.id} has invalid capacity or date range")
        if batch.start_date < registration.valid_from.date() or batch.end_date > registration.valid_to.date():
            errors.append(f"batch {batch.id} is outside package registration validity")
        assignments = db.query(CompanyBatchPatient).filter_by(batch_id=batch.id).all()
        if len(assignments) > batch.max_quantity:
            errors.append(f"batch {batch.id} has more assigned employees than its capacity")
        if batch.approval_status in {"PENDING_APPROVAL", "APPROVED"} and not assignments:
            errors.append(f"submitted batch {batch.id} has no assigned employees")
        batches_by_registration.setdefault(registration.id, []).append((batch, assignments))

    for registration_id, entries in batches_by_registration.items():
        registration = db.query(CompanyPackageRegistration).filter_by(
            id=registration_id
        ).one()
        reserved_capacity = sum(
            batch.max_quantity
            for batch, _ in entries
            if batch.status not in {"CANCELLED", "COMPLETED"}
        )
        completed_patients = {
            assignment.patient_id
            for batch, assignments in entries
            if batch.status == "COMPLETED"
            for assignment in assignments
            if assignment.status == "USED"
        }
        if reserved_capacity + len(completed_patients) > registration.quantity_registered:
            errors.append(f"company registration {registration_id} exceeds its package seat limit")
        for index, (left, left_assignments) in enumerate(entries):
            for right, right_assignments in entries[index + 1 :]:
                left_active_patients = {
                    assignment.patient_id for assignment in left_assignments
                    if assignment.status != "EXPIRED"
                }
                right_active_patients = {
                    assignment.patient_id for assignment in right_assignments
                    if assignment.status != "EXPIRED"
                }
                if left.status != "CANCELLED" and right.status != "CANCELLED":
                    if left_active_patients.intersection(right_active_patients):
                        errors.append(f"registration {registration_id} assigns an employee to multiple batches")
                overlaps = left.start_date <= right.end_date and right.start_date <= left.end_date
                if not overlaps or left.status == "CANCELLED" or right.status == "CANCELLED":
                    continue
                if len((left.overlap_reason or "").strip()) < 5 and len((right.overlap_reason or "").strip()) < 5:
                    errors.append(f"overlapping batches {left.id} and {right.id} lack a confirmation reason")

    for registration in db.query(CompanyPackageRegistration).all():
        if registration.id not in seed_registration_ids:
            continue
        package = db.query(Package).filter_by(id=registration.package_id).one()
        invoice = db.query(CompanyPackageInvoice).filter_by(
            company_package_registration_id=registration.id
        ).first()
        if package.package_type == "ENTERPRISE" and invoice is None:
            errors.append(f"company registration {registration.id} lacks enterprise package invoice")
        elif invoice is not None and (invoice.company_id != registration.company_id
            or invoice.quantity != registration.quantity_registered
            or invoice.total_amount != invoice.unit_price * invoice.quantity):
            errors.append(f"company invoice {invoice.id} does not match registration")

    for appointment in db.query(Appointment).all():
        schedule = db.query(DoctorSchedule).filter_by(id=appointment.doctor_schedule_id).first()
        if schedule is None:
            errors.append(f"appointment {appointment.id} has no doctor schedule")
            continue
        at = appointment.appointment_time
        if at.tzinfo is None:
            at = at.replace(tzinfo=timezone.utc)
        local_at = at.astimezone(get_facility_tz())
        if (local_at.date() != schedule.work_date
            or not schedule.start_time <= local_at.strftime("%H:%M") < schedule.end_time):
            errors.append(f"appointment {appointment.id} falls outside its doctor schedule")

    for visit in db.query(Visit).filter(Visit.visit_code.like("HOSP-DEMO-%")).all():
        appointment = db.query(Appointment).filter_by(id=visit.appointment_id).first()
        invoice = db.query(Invoice).filter_by(visit_id=visit.id).first()
        registration = (
            db.query(PatientPackageRegistration).filter_by(id=appointment.package_registration_id).first()
            if appointment and appointment.package_registration_id else None
        )
        if (appointment is None or appointment.patient_id != visit.patient_id
            or appointment.package_id != visit.package_id or registration is None
            or registration.status != "PAID" or invoice is None or invoice.patient_id != visit.patient_id):
            errors.append(f"hospital visit {visit.id} lacks package, appointment, payment, or invoice history")

    if errors:
        raise ValueError("Seed integrity errors: " + "; ".join(errors[:20]))


def _ensure_seed_appointment(
    db, appointment_id, appointment_code, patient_id, package_id, day, start_time, status,
    package_registration_id=None,
):
    from app.models import DoctorSchedule

    schedule = (
        db.query(DoctorSchedule)
        .filter_by(
            doctor_id="acc-03-doctor",
            service_point_id="sp-02-internal",
            work_date=day,
            start_time=start_time,
        )
        .one_or_none()
    )
    if schedule is None:
        raise ValueError(f"Thiếu lịch bác sĩ cho {day} {start_time}.")
    appointment_time = datetime.combine(
        day, clock_time.fromisoformat(start_time), tzinfo=get_facility_tz()
    ).astimezone(timezone.utc)
    appointment = db.query(Appointment).filter_by(id=appointment_id).first()
    values = {
        "patient_id": patient_id,
        "package_id": package_id,
        "package_registration_id": package_registration_id,
        "doctor_schedule_id": schedule.id,
        "doctor_id": schedule.doctor_id,
        "appointment_time": appointment_time,
        "appointment_type": "PACKAGE",
        "appointment_code": appointment_code,
        "status": status,
    }
    if appointment is None:
        appointment = Appointment(id=appointment_id, **values)
        db.add(appointment)
        db.flush()
    else:
        for field, value in values.items():
            setattr(appointment, field, value)
    return appointment


def _ensure_completed_package_visit(
    db, appointment, visit_id, visit_code, company_registration_id=None,
    visit_type="PACKAGE",
):
    from app.models import Route, RouteStep

    package = db.query(Package).filter_by(id=appointment.package_id).one()
    patient = db.query(Patient).filter_by(id=appointment.patient_id).one()
    visit = db.query(Visit).filter_by(id=visit_id).first()
    visit_values = {
        "visit_code": visit_code,
        "patient_id": patient.id,
        "appointment_id": appointment.id,
        "package_id": package.id,
        "company_registration_id": company_registration_id,
        "visit_type": visit_type,
        "reception_channel": "APP",
        "is_priority": False,
        "queue_number": 1,
        "status": "COMPLETED",
        "check_in_at": appointment.appointment_time,
        "created_by_id": patient.account_id,
    }
    if visit is None:
        visit = Visit(id=visit_id, **visit_values)
        db.add(visit)
        db.flush()
    else:
        for field, value in visit_values.items():
            setattr(visit, field, value)

    cursor = appointment.appointment_time
    route_steps = []
    for order, member in enumerate(
        sorted(package.service_items, key=lambda item: item.exam_service.code), 1
    ):
        service = member.exam_service
        point = db.query(ServicePoint).filter_by(
            id=service.default_service_point_id
        ).one()
        performer = (
            db.query(Account)
            .filter_by(
                role="DOCTOR",
                status="ACTIVE",
                assigned_service_point_id=point.id,
            )
            .order_by(Account.username)
            .first()
        ) or (
            db.query(Account)
            .filter_by(
                role="COORDINATOR",
                status="ACTIVE",
                assigned_service_point_id=point.id,
            )
            .order_by(Account.username)
            .first()
        )
        if performer is None:
            raise ValueError(
                f"Không có nhân viên đang hoạt động tại điểm {point.code} "
                f"để ghi lịch sử dịch vụ {service.code}."
            )
        queued_at = cursor + timedelta(minutes=2)
        started_at = queued_at + timedelta(minutes=3)
        duration = max(1, round(point.avg_service_duration_seconds / 60))
        completed_at = started_at + timedelta(minutes=duration)
        progress = (
            db.query(VisitProgress)
            .filter_by(visit_id=visit.id, exam_service_id=service.id)
            .first()
        )
        values = {
            "service_point_id": point.id,
            "service_source": "PACKAGE",
            "status": "COMPLETED",
            "assigned_at": appointment.appointment_time,
            "queued_at": queued_at,
            "patient_arrived_at": queued_at,
            "started_at": started_at,
            "completed_at": completed_at,
            "completion_source": "DOCTOR",
            "performed_by_id": performer.id,
            "responsible_doctor_id": performer.id if performer.role == "DOCTOR" else None,
            "is_proxy_action": False,
            "version": 2,
        }
        if progress is None:
            progress = VisitProgress(
                id=f"{visit.id}-P{order:02}",
                visit_id=visit.id,
                exam_service_id=service.id,
                **values,
            )
            db.add(progress)
            db.flush()
        else:
            for field, value in values.items():
                setattr(progress, field, value)
        route_steps.append((progress, order, duration))
        cursor = completed_at + timedelta(minutes=3)

    visit.completed_at = cursor
    route = db.query(Route).filter_by(visit_id=visit.id, version=1).first()
    if route is None:
        route = Route(
            visit_id=visit.id,
            version=1,
            creation_reason="INITIAL",
            status="ACTIVE",
            suggestion_source="MANUAL",
            estimated_total_duration_seconds=sum(
                (300 + duration * 60) for _, _, duration in route_steps
            ),
            created_at=appointment.appointment_time,
        )
        db.add(route)
        db.flush()
    for progress, order, duration in route_steps:
        step = db.query(RouteStep).filter_by(
            route_id=route.id, visit_progress_id=progress.id
        ).first()
        if step is None:
            db.add(
                RouteStep(
                    route_id=route.id,
                    visit_progress_id=progress.id,
                    step_order=order,
                    estimated_wait_seconds=300,
                    estimated_service_seconds=duration * 60,
                )
            )
    db.flush()
    return visit


def _convert_legacy_demo_company_account(db, account, demo_password):
    """Convert only the known demo enterprise login from a legacy role."""
    if account.role == "COMPANY":
        return
    legacy_role = account.role
    if account.role not in {"ADMIN", "PATIENT"}:
        raise ValueError(
            f"Tài khoản fpt_enterprise có role {account.role!r}; không thể chuyển đổi tự động."
        )

    active_admin = (
        db.query(Account)
        .filter(
            Account.username == "admin",
            Account.role == "ADMIN",
            Account.status == "ACTIVE",
        )
        .first()
    )
    if active_admin is None or active_admin.id == account.id:
        raise ValueError(
            "Không có tài khoản admin đang hoạt động riêng; từ chối chuyển role fpt_enterprise."
        )

    fixture_company = db.query(Company).filter(Company.id == "comp-01-fpt").first()
    is_demo_account = account.id == "acc-comp-fpt"
    if fixture_company is not None:
        # The deterministic fixture company ID and the exact login are the
        # stable identity. Older demo databases may carry different company
        # codes/tax data, which must be preserved rather than overwritten.
        if fixture_company.account_id in (None, account.id):
            is_demo_account = True

    if account.company_id:
        linked_company = db.get(Company, account.company_id)
        if (
            linked_company is None
            or linked_company.id != "comp-01-fpt"
            or linked_company.account_id not in (None, account.id)
        ):
            raise ValueError(
                "Tài khoản fpt_enterprise đang liên kết với công ty khác; từ chối chuyển role."
            )
        is_demo_account = True

    if not is_demo_account:
        raise ValueError(
            "Không xác nhận được fpt_enterprise là tài khoản doanh nghiệp demo; "
            "từ chối chuyển role."
        )

    employee_profiles = db.query(Patient).filter(Patient.account_id == account.id).all()
    if employee_profiles:
        # A company representative may also have a patient employee profile.
        # Keep that profile and its clinical history under a dedicated patient login.
        if len(employee_profiles) != 1:
            raise ValueError(
                "fpt_enterprise liên kết nhiều hồ sơ bệnh nhân; cần xử lý thủ công trước khi nạp seed."
            )
        employee = employee_profiles[0]
        if not employee.is_account_owner:
            raise ValueError(
                "Hồ sơ bệnh nhân gắn với fpt_enterprise không phải hồ sơ chính chủ; cần xử lý thủ công."
            )
        if employee.company_id not in (None, "comp-01-fpt"):
            raise ValueError(
                "Hồ sơ bệnh nhân của fpt_enterprise thuộc công ty khác; từ chối chuyển liên kết."
            )
        if employee.company_join_status not in (None, "DA_THAM_GIA"):
            raise ValueError(
                "Hồ sơ bệnh nhân của fpt_enterprise chưa ở trạng thái nhân viên đã tham gia; cần xử lý thủ công."
            )

        patient_account = db.query(Account).filter(
            Account.username == "fpt_rep_patient"
        ).first()
        account_by_id = db.get(Account, "acc-patient-fpt-rep")
        if patient_account and account_by_id and patient_account.id != account_by_id.id:
            raise ValueError("Tên đăng nhập fpt_rep_patient và ID tài khoản seed bị trùng khác nhau.")
        patient_account = patient_account or account_by_id
        if patient_account is None:
            patient_account = Account(
                id="acc-patient-fpt-rep",
                username="fpt_rep_patient",
                full_name=employee.full_name,
                role="PATIENT",
                hashed_password=get_password_hash(demo_password),
                status="ACTIVE",
            )
            db.add(patient_account)
            db.flush()
        elif patient_account.username != "fpt_rep_patient" or patient_account.role != "PATIENT":
            raise ValueError(
                "Tài khoản fpt_rep_patient đã tồn tại nhưng username hoặc role không khớp seed."
            )

        other_profiles = db.query(Patient).filter(
            Patient.account_id == patient_account.id,
            Patient.id != employee.id,
        ).count()
        if other_profiles:
            raise ValueError("Tài khoản fpt_rep_patient đang gắn với hồ sơ bệnh nhân khác.")
        employee.account_id = patient_account.id
        db.flush()

    from app.models import Authorization

    if db.query(Doctor).filter(Doctor.id == account.id).first() or db.query(
        Authorization
    ).filter(Authorization.coordinator_id == account.id).first():
        raise ValueError(
            "Tài khoản fpt_enterprise còn dữ liệu bác sĩ/ủy quyền; từ chối chuyển role."
        )

    legacy_staff_profile = db.query(StaffMember).filter(StaffMember.id == account.id).first()
    if legacy_staff_profile is not None:
        db.delete(legacy_staff_profile)
        db.flush()

    if account.public_code and account.public_code.startswith(("AD", "ID")):
        from app.core.public_codes import next_code

        account.public_code = next_code(db.connection(), "DN")
    account.role = "COMPANY"
    db.flush()
    print(
        f"Đã chuyển tài khoản demo fpt_enterprise từ {legacy_role} cũ sang COMPANY; "
        "giữ nguyên mật khẩu và trạng thái tài khoản."
    )


def load_seed_data():
    print("=== ĐANG NẠP DỮ LIỆU MẪU (SEED DATA) ===")

    demo_password = os.environ.get("OPD_DEMO_PASSWORD", "")
    if not demo_password:
        raise ValueError(
            "Cần đặt OPD_DEMO_PASSWORD trong .env trước khi nạp dữ liệu mẫu."
        )
    if len(demo_password) < 12 or len(demo_password.encode("utf-8")) > 72:
        raise ValueError("OPD_DEMO_PASSWORD phải dài 12–72 byte UTF-8.")

    db = SessionLocal()

    seed_file = os.path.join(os.path.dirname(__file__), "seed_data.json")
    with open(seed_file, "r", encoding="utf-8") as f:
        data = json.load(f)

    # 1. Điểm dịch vụ
    print("-> Nạp điểm dịch vụ...")
    for sp_data in data["service_points"]:
        sp = db.query(ServicePoint).filter(ServicePoint.id == sp_data["id"]).first()
        if not sp:
            sp = ServicePoint(**sp_data)
            db.add(sp)
    db.commit()

    # 2. Dịch vụ khám
    print("-> Nạp danh mục dịch vụ khám...")
    for es_data in data["exam_services"]:
        es = db.query(ExamService).filter(ExamService.id == es_data["id"]).first()
        if not es:
            es = ExamService(**es_data)
            db.add(es)
        else:
            # Keep stage/parallel settings in sync when reseeding an existing DB.
            if "stage_level" in es_data:
                es.stage_level = es_data["stage_level"]
            if "parallel_group" in es_data:
                es.parallel_group = es_data["parallel_group"]
    db.commit()

    # 3. Cấp độ gói
    print("-> Nạp cấp độ gói...")
    for tier_data in data["package_tiers"]:
        tier = db.query(PackageTier).filter(PackageTier.id == tier_data["id"]).first()
        if not tier:
            tier = PackageTier(**tier_data)
            db.add(tier)
    db.commit()

    # 4. Gói khám và bảng nối dịch vụ
    print("-> Nạp gói khám...")
    for pkg_data in data["packages"]:
        pkg = db.query(Package).filter(Package.id == pkg_data["id"]).first()
        if not pkg:
            services = pkg_data.pop("services", [])
            pkg = Package(**pkg_data)
            db.add(pkg)
            db.flush()
            for s_id in services:
                psi = PackageServiceItem(
                    package_id=pkg.id,
                    exam_service_id=s_id,
                    is_mandatory=True
                )
                db.add(psi)
    db.commit()

    # 5. Tài khoản
    print("-> Nạp tài khoản và nhân viên...")
    for acc_data in data["accounts"]:
        acc = db.query(Account).filter(Account.id == acc_data["id"]).first()
        if acc:
            # Giữ mật khẩu/tài khoản đã chạy nhưng đồng bộ tên hiển thị của fixture.
            acc.full_name = acc_data["full_name"]
        else:
            account_data = dict(acc_data)
            specialty = account_data.pop("specialty", None)
            license_number = account_data.pop("license_number", None)

            acc = Account(
                hashed_password=get_password_hash(demo_password),
                **account_data
            )
            db.add(acc)
            db.flush()

            if acc.role in ["DOCTOR", "COORDINATOR", "ADMIN", "SYSTEM_ADMIN", "HOSPITAL_MANAGER"]:
                staff = StaffMember(
                    id=acc.id,
                    staff_type=acc.role
                )
                db.add(staff)
                db.flush()

                if acc.role == "DOCTOR":
                    doc = Doctor(
                        id=acc.id,
                        specialty=specialty or "Đa khoa",
                        license_number=license_number or "CCHN-001"
                    )
                    db.add(doc)
    db.commit()

    # 6. Bệnh nhân mẫu
    print("-> Nạp thông tin bệnh nhân...")
    for pat_data in data["patients"]:
        pat = db.query(Patient).filter(Patient.id == pat_data["id"]).first()
        if not pat and pat_data.get("patient_code"):
            # Older demo seeds used a different UUID for the same fixed
            # patient code. Reconcile by the natural unique key so a partial
            # prior run is resumed instead of inserting a duplicate patient.
            pat = db.query(Patient).filter(
                Patient.patient_code == pat_data["patient_code"]
            ).first()
        dob_str = pat_data.pop("date_of_birth")
        dob = datetime.strptime(dob_str, "%Y-%m-%d").date()
        if pat:
            for field, value in pat_data.items():
                if field != "id":
                    setattr(pat, field, value)
            pat.date_of_birth = dob
        else:
            pat = Patient(date_of_birth=dob, **pat_data)
            db.add(pat)
    db.commit()

    # 7. Đăng ký gói cá nhân của bệnh nhân
    print("-> Nạp đăng ký gói bệnh nhân...")
    now = get_utc_now()
    for registration_data in data.get("patient_package_registrations", []):
        registration = db.query(PatientPackageRegistration).filter(
            PatientPackageRegistration.id == registration_data["id"]
        ).first()
        if registration:
            continue
        requested_at = now - timedelta(
            days=registration_data.get("days_ago", 0),
            minutes=registration_data.get("minutes_ago", 0),
        )
        paid_days_ago = registration_data.get("paid_days_ago", 0)
        paid_minutes_ago = registration_data.get("paid_minutes_ago", 0)
        registration = PatientPackageRegistration(
            id=registration_data["id"],
            patient_id=registration_data["patient_id"],
            package_id=registration_data["package_id"],
            price_snapshot=db.query(Package).filter(Package.id == registration_data["package_id"]).one().base_price,
            status=registration_data["status"],
            requested_at=requested_at,
            reviewed_by_id=registration_data.get("reviewed_by_id"),
            reviewed_at=(
                now - timedelta(days=paid_days_ago, minutes=paid_minutes_ago + 5)
                if registration_data.get("reviewed_by_id")
                else None
            ),
            paid_at=(
                now - timedelta(days=paid_days_ago, minutes=paid_minutes_ago)
                if registration_data["status"] == "PAID"
                else None
            ),
            payment_method=registration_data.get("payment_method"),
        )
        db.add(registration)
    db.commit()

    # Nạp danh mục, nhân sự và lịch sử bệnh viện trước để các hồ sơ doanh nghiệp
    # phía dưới có thể tham chiếu đúng nhân viên, điểm dịch vụ và lượt khám.
    from admin_demo import load_admin_demo

    # Create the schedule horizon before the hospital demo emits appointments.
    _ensure_demo_schedule_horizon(
        db, "acc-03-doctor", "sp-02-internal",
        get_utc_now().astimezone(get_facility_tz()).date(),
    )
    db.commit()
    load_admin_demo(password=demo_password)

    # 8. Schedule appointments in local clinic hours; the appointment points to its exact slot.
    print("-> Nạp lịch làm việc và lịch hẹn theo ca khám...")
    from app.models import DoctorSchedule

    now = get_utc_now()
    facility_tz = get_facility_tz()
    today = now.astimezone(facility_tz).date()
    _ensure_demo_schedule_horizon(db, "acc-03-doctor", "sp-02-internal", today)
    db.flush()

    for appointment_data in data.get("appointments", []):
        appointment_day = _business_date(
            today, appointment_data["business_day_offset"]
        )
        start_time = appointment_data["start_time"]
        schedule = (
            db.query(DoctorSchedule)
            .filter_by(
                doctor_id="acc-03-doctor",
                service_point_id="sp-02-internal",
                work_date=appointment_day,
                start_time=start_time,
            )
            .one_or_none()
        )
        if schedule is None:
            raise ValueError(
                f"Không tìm thấy ca khám hợp lệ cho {appointment_day} {start_time}."
            )
        appointment_time = datetime.combine(
            appointment_day, clock_time.fromisoformat(start_time), tzinfo=facility_tz
        ).astimezone(timezone.utc)
        appointment = db.query(Appointment).filter_by(id=appointment_data["id"]).first()
        values = {
            "patient_id": appointment_data["patient_id"],
            "package_id": appointment_data.get("package_id"),
            "package_registration_id": appointment_data.get("package_registration_id"),
            "doctor_schedule_id": schedule.id,
            "doctor_id": schedule.doctor_id,
            "appointment_time": appointment_time,
            "appointment_type": "PACKAGE",
            "appointment_code": appointment_data["appointment_code"],
            "status": appointment_data["status"],
        }
        if appointment is None:
            appointment = Appointment(id=appointment_data["id"], **values)
            db.add(appointment)
        else:
            for field, value in values.items():
                setattr(appointment, field, value)
    db.flush()

    for schedule in db.query(DoctorSchedule).filter(
        DoctorSchedule.doctor_id == "acc-03-doctor",
        DoctorSchedule.work_date >= today - timedelta(days=90),
        DoctorSchedule.work_date <= today + timedelta(days=35),
    ):
        schedule.current_booked = (
            db.query(Appointment.id)
            .filter(
                Appointment.doctor_schedule_id == schedule.id,
                Appointment.status != "CANCELLED",
            )
            .count()
        )
        schedule.status = "FULL" if schedule.current_booked >= schedule.max_slots else "AVAILABLE"
    db.commit()

    # 9. Historical patient visit from the checked-in appointment.
    print("-> Nạp lượt khám và tiến độ gắn với lịch hẹn...")
    for visit_data in data.get("visits", []):
        appointment = db.query(Appointment).filter_by(
            id=visit_data["appointment_id"]
        ).one()
        check_in_at = appointment.appointment_time
        completed_at = check_in_at + timedelta(
            minutes=visit_data["duration_minutes"]
        )
        visit = db.query(Visit).filter_by(id=visit_data["id"]).first()
        visit_values = {
            "visit_code": visit_data["visit_code"],
            "patient_id": visit_data["patient_id"],
            "appointment_id": appointment.id,
            "package_id": visit_data.get("package_id"),
            "visit_type": visit_data["visit_type"],
            "reception_channel": visit_data["reception_channel"],
            "is_priority": False,
            "queue_number": visit_data["queue_number"],
            "status": "COMPLETED",
            "check_in_at": check_in_at,
            "completed_at": completed_at,
            "created_by_id": visit_data.get("created_by_id"),
        }
        if visit is None:
            visit = Visit(id=visit_data["id"], **visit_values)
            db.add(visit)
        else:
            for field, value in visit_values.items():
                setattr(visit, field, value)
    db.flush()

    progress_by_id = {}
    for progress_data in data.get("visit_progress", []):
        visit = db.query(Visit).filter_by(id=progress_data["visit_id"]).one()
        completed_at = visit.check_in_at + timedelta(
            minutes=progress_data["minutes_after_check_in"]
        )
        queued_at = completed_at - timedelta(minutes=12)
        started_at = completed_at - timedelta(minutes=10)
        progress = db.query(VisitProgress).filter_by(id=progress_data["id"]).first()
        performer = (
            db.query(Account)
            .filter_by(username=progress_data["performed_by_username"])
            .one()
            if progress_data.get("performed_by_username")
            else db.query(Account).filter_by(
                id=progress_data.get("performed_by_id")
            ).one()
        )
        progress_values = {
            "visit_id": visit.id,
            "exam_service_id": progress_data["exam_service_id"],
            "service_point_id": progress_data["service_point_id"],
            "service_source": "PACKAGE",
            "status": "COMPLETED",
            "assigned_at": visit.check_in_at,
            "queued_at": queued_at,
            "patient_arrived_at": queued_at,
            "started_at": started_at,
            "completed_at": completed_at,
            "completion_source": "DOCTOR",
            "performed_by_id": performer.id,
            "responsible_doctor_id": performer.id if performer.role == "DOCTOR" else None,
            "version": 2,
        }
        if progress is None:
            progress = VisitProgress(id=progress_data["id"], **progress_values)
            db.add(progress)
        else:
            for field, value in progress_values.items():
                setattr(progress, field, value)
        progress_by_id[progress_data["id"]] = progress
    db.commit()

    # 10. Route history references the same visit and ordered progress records.
    print("-> Nạp lịch sử lộ trình...")
    for route_data in data.get("routes", []):
        visit = db.query(Visit).filter_by(id=route_data["visit_id"]).one()
        route = db.query(Route).filter_by(id=route_data["id"]).first()
        route_values = {
            "visit_id": visit.id,
            "version": route_data["version"],
            "creation_reason": route_data["creation_reason"],
            "status": route_data["status"],
            "suggestion_source": route_data["suggestion_source"],
            "estimated_total_duration_seconds": route_data["estimated_total_duration_seconds"],
            "created_at": visit.check_in_at + timedelta(
                minutes=route_data["minutes_after_check_in"]
            ),
        }
        if route is None:
            route = Route(id=route_data["id"], **route_values)
            db.add(route)
        else:
            for field, value in route_values.items():
                setattr(route, field, value)
    db.flush()

    for step_data in data.get("route_steps", []):
        step = db.query(RouteStep).filter_by(id=step_data["id"]).first()
        if step is None:
            db.add(RouteStep(**step_data))
    db.commit()

    from app.models.clinical import (
        Diagnosis,
        Prescription,
        PrescriptionItem,
        Conclusion,
        ExamResult,
        TreatmentPlan,
        Invoice,
    )
    from app.models.customer import MedicalRecord

    # 12. Nạp hồ sơ sức khỏe mẫu (Khám bệnh, Nhập viện, Khám sức khỏe, PACS, Kết quả xét nghiệm)
    print("-> Nạp dữ liệu mẫu Hồ sơ sức khỏe (Khám bệnh, Nhập viện, Khám sức khỏe, PACS)...")

    # Hồ sơ người thân của tài khoản patient
    patient_acc = db.query(Account).filter(Account.username == "patient").first()
    pat_acc_id = patient_acc.id if patient_acc else "acc-04-patient"

    # Xác định ID bệnh nhân chính
    main_pat = db.query(Patient).filter(Patient.account_id == pat_acc_id).first()
    main_pat_id = main_pat.id if main_pat else "pat-01-hung"

    grandpa = db.query(Patient).filter(Patient.id == "pat-grandpa-01").first()
    if not grandpa:
        grandpa = Patient(
            id="pat-grandpa-01",
            account_id=pat_acc_id,
            patient_code="BN-ONGHUNG",
            full_name="Nguyễn Văn Hùng (Ông)",
            date_of_birth=datetime(1950, 3, 12).date(),
            gender="MALE",
            phone_number="0987111222",
            id_card_number="079050012345",
            country="Việt Nam",
            address="215 Hồng Bàng, P.11, Q.5, TP.HCM",
        )
        db.add(grandpa)

    grandma = db.query(Patient).filter(Patient.id == "pat-grandma-01").first()
    if not grandma:
        grandma = Patient(
            id="pat-grandma-01",
            account_id=pat_acc_id,
            patient_code="BN-BAMAI",
            full_name="Lê Thị Mai (Bà)",
            date_of_birth=datetime(1955, 8, 20).date(),
            gender="FEMALE",
            phone_number="0987333444",
            id_card_number="079055012346",
            country="Việt Nam",
            address="215 Hồng Bàng, P.11, Q.5, TP.HCM",
        )
        db.add(grandma)
    db.commit()

    grandma_checkup_day = _business_date(today, -20)
    grandma_checkup_time = datetime.combine(
        grandma_checkup_day, clock_time(9, 30), tzinfo=facility_tz
    ).astimezone(timezone.utc)
    grandma_registration = db.query(PatientPackageRegistration).filter_by(
        id="patient-reg-grandma-checkup"
    ).first()
    if grandma_registration is None:
        grandma_registration = PatientPackageRegistration(
            id="patient-reg-grandma-checkup",
            patient_id="pat-grandma-01",
            package_id="pkg-01-basic",
            price_snapshot=db.query(Package).filter_by(id="pkg-01-basic").one().base_price,
            status="PAID",
            requested_at=grandma_checkup_time - timedelta(days=2),
            reviewed_by_id="acc-02-coord",
            reviewed_at=grandma_checkup_time - timedelta(days=1, minutes=5),
            paid_at=grandma_checkup_time - timedelta(days=1),
            payment_method="DEMO",
        )
        db.add(grandma_registration)
    else:
        grandma_registration.status = "PAID"
        grandma_registration.paid_at = grandma_checkup_time - timedelta(days=1)
        grandma_registration.reviewed_by_id = "acc-02-coord"
        grandma_registration.reviewed_at = grandma_checkup_time - timedelta(days=1, minutes=5)
    # The appointment's FK points to this registration. Flush the parent first
    # so a fresh or partially seeded PostgreSQL database never inserts the child
    # before its registration row.
    db.flush()
    grandma_checkup_appointment = _ensure_seed_appointment(
        db,
        "appointment-grandma-checkup-demo",
        "APT-DEMO-GRANDMA-001",
        "pat-grandma-01",
        "pkg-01-basic",
        grandma_checkup_day,
        "09:30",
        "CHECKED_IN",
        grandma_registration.id,
    )
    db.commit()

    # Tiền sử bệnh lý (HOSOBENHAN)
    for p_id, med_hist, fam_hist, alg in [
        (main_pat_id, "Viêm mũi dị ứng mạn tính, trào ngược dạ dày thực quản nhẹ", "Không ghi nhận", "Dị ứng phấn hoa, tôm cua biển"),
        ("pat-grandpa-01", "Tăng huyết áp vô căn 10 năm, Đái tháo đường type 2 (đang kiểm soát)", "Cha có tiền sử đột quỵ", "Chưa phát hiện dị ứng thuốc"),
        ("pat-grandma-01", "Thoái hóa khớp gối nguyên phát độ II, loãng xương", "Không ghi nhận", "Dị ứng Penicillin"),
    ]:
        mr = db.query(MedicalRecord).filter(MedicalRecord.patient_id == p_id).first()
        if not mr:
            db.add(MedicalRecord(
                id=str(uuid.uuid4()),
                patient_id=p_id,
                medical_history=med_hist,
                family_history=fam_hist,
                allergies=alg,
            ))
    db.commit()

    # 12.1. Đợt khám bệnh ngoại trú mẫu cho main_pat_id
    v_out = db.query(Visit).filter(Visit.id == "visit-outpatient-demo").first()
    outpatient_check_in = datetime.combine(
        _business_date(today, -2), clock_time(8, 30), tzinfo=facility_tz
    ).astimezone(timezone.utc)
    if not v_out:
        v_out = Visit(
            id="visit-outpatient-demo",
            visit_code="VK-DEMO-OUTPATIENT-001",
            patient_id=main_pat_id,
            visit_type="OUTPATIENT",
            department_name="Khoa Khám Nội Tổng Quát",
            reception_channel="APP",
            is_priority=False,
            queue_number=18,
            status="COMPLETED",
            check_in_at=outpatient_check_in,
            completed_at=outpatient_check_in + timedelta(minutes=90),
        )
        db.add(v_out)
        db.flush()

        # Chẩn đoán
        db.add(Diagnosis(
            id="diag-demo-01",
            visit_id=v_out.id,
            doctor_id="acc-03-doctor",
            icd10_code="J20.9",
            diagnosis_description="Viêm phế quản cấp thể bội nhiễm / Theo dõi trào ngược dạ dày",
        ))

        # Kết luận & Giấy chứng nhận
        db.add(Conclusion(
            id="conc-demo-01",
            visit_id=v_out.id,
            doctor_id="acc-03-doctor",
            conclusion_text="Viêm đường hô hấp trên và viêm phế quản cấp. Đã kê đơn thuốc kháng sinh kết hợp long đờm điều trị ngoại trú.",
            doctor_recommendation="Nghỉ ngơi, uống nhiều nước ấm, tránh uống nước đá và tiếp xúc máy lạnh nhiệt độ thấp. Tái khám sau 5 ngày nếu còn sốt.",
            certificate_type="GIAY_NGHI_VIEC_BHXH",
            health_rating=None,
        ))

        # Đơn thuốc
        pres = Prescription(
            id="pres-demo-01",
            visit_id=v_out.id,
            doctor_id="acc-03-doctor",
            prescribed_at=v_out.completed_at,
            doctor_advice="Uống thuốc đúng giờ sau ăn, không tự ý ngưng kháng sinh khi chưa đủ 7 ngày.",
        )
        db.add(pres)
        db.flush()

        db.add(PrescriptionItem(
            id="pres-item-01",
            prescription_id=pres.id,
            drug_name="Amoxicillin + Clavulanic Acid (Augmentin)",
            dosage="1000mg",
            unit="Viên",
            quantity=14,
            usage_instructions="Ngày uống 2 lần, mỗi lần 1 viên sau ăn sáng - chiều",
        ))
        db.add(PrescriptionItem(
            id="pres-item-02",
            prescription_id=pres.id,
            drug_name="Paracetamol 500mg (Panadol)",
            dosage="500mg",
            unit="Viên",
            quantity=10,
            usage_instructions="Uống 1 viên khi sốt trên 38.5°C hoặc đau họng nhiều, cách ít nhất 4-6 tiếng",
        ))
        db.add(PrescriptionItem(
            id="pres-item-03",
            prescription_id=pres.id,
            drug_name="Acetylcystein (Fluimucil)",
            dosage="200mg",
            unit="Gói",
            quantity=15,
            usage_instructions="Ngày 2 lần, mỗi lần 1 gói hòa tan trong 100ml nước ấm sau ăn",
        ))

        # Tiến trình khám và cận lâm sàng
        vp_blood = VisitProgress(
            id="vp-blood-demo",
            visit_id=v_out.id,
            exam_service_id="es-05-xn-mau",
            service_point_id="sp-06-lab",
            service_source="DOCTOR_ORDER",
            status="COMPLETED",
            assigned_at=v_out.check_in_at,
            completed_at=v_out.completed_at,
            completion_source="DOCTOR",
        )
        vp_xray = VisitProgress(
            id="vp-xray-demo",
            visit_id=v_out.id,
            exam_service_id="es-04-xq-nguc",
            service_point_id="sp-05-xray",
            service_source="DOCTOR_ORDER",
            status="COMPLETED",
            assigned_at=v_out.check_in_at,
            completed_at=v_out.completed_at,
            completion_source="DOCTOR",
        )
        db.add(vp_blood)
        db.add(vp_xray)
        db.flush()

        # Kết quả xét nghiệm máu (Lab result)
        db.add(ExamResult(
            id="res-lab-01",
            visit_progress_id=vp_blood.id,
            result_content="Tổng phân tích tế bào máu ngoại vi (CBC). Bạch cầu tăng nhẹ, các dòng hồng cầu và tiểu cầu trong giới hạn bình thường.",
            test_value="11.4",
            reference_range="4.0 - 10.0",
            unit="10^9/L",
            is_abnormal=True,
            attachment_url="https://images.unsplash.com/photo-1579154204601-01588f351e67?auto=format&fit=crop&w=800&q=80",
            recorded_by_id="acc-03-doctor",
        ))
        db.add(ExamResult(
            id="res-lab-02",
            visit_progress_id=vp_blood.id,
            result_content="Số lượng hồng cầu (RBC).",
            test_value="4.65",
            reference_range="3.8 - 5.3",
            unit="10^12/L",
            is_abnormal=False,
            recorded_by_id="acc-03-doctor",
        ))
        db.add(ExamResult(
            id="res-lab-03",
            visit_progress_id=vp_blood.id,
            result_content="Huyết sắc tố Hemoglobin (HGB).",
            test_value="138",
            reference_range="120 - 160",
            unit="g/L",
            is_abnormal=False,
            recorded_by_id="acc-03-doctor",
        ))

        # Kết quả X-quang PACS
        db.add(ExamResult(
            id="res-pacs-01",
            visit_progress_id=vp_xray.id,
            result_content="Hình ảnh rốn phổi đậm nhẹ hai bên. Không thấy nốt mờ bất thường hay tổn thương đông đặc nhu mô phổi. Chỉ số tim - lồng ngực bình thường.",
            modality="XR",
            body_part="Ngực thẳng (Chest AP/PA)",
            image_urls="https://images.unsplash.com/photo-1516549655169-df83a0774514?auto=format&fit=crop&w=800&q=80,https://images.unsplash.com/photo-1530497610245-94d3c16cda28?auto=format&fit=crop&w=800&q=80",
            recorded_by_id="acc-03-doctor",
        ))

        # Hóa đơn biên lai viện phí
        db.add(Invoice(
            id="inv-demo-01",
            invoice_code="HD-DEMO-OUT-001",
            visit_id=v_out.id,
            patient_id=main_pat_id,
            payer_name=main_pat.full_name,
            payer_phone=main_pat.phone_number,
            total_amount=450000,
            payment_status="PAID",
            payment_method="VNPAY",
            description="Thanh toán viện phí khám bệnh ngoại trú, tiền công khám và đơn thuốc",
        ))
    v_out.check_in_at = outpatient_check_in
    v_out.completed_at = outpatient_check_in + timedelta(minutes=90)
    v_out_invoice = db.query(Invoice).filter_by(id="inv-demo-01").one_or_none()
    if v_out_invoice is not None:
        v_out_invoice.invoice_code = "HD-DEMO-OUT-001"
        v_out_invoice.payer_name = main_pat.full_name
        v_out_invoice.payer_phone = main_pat.phone_number
        v_out_invoice.issued_at = v_out.completed_at

    # 12.2. Đợt nhập viện nội trú mẫu cho pat-grandpa-01
    v_in = db.query(Visit).filter(Visit.id == "visit-inpatient-demo").first()
    if not v_in:
        v_in = Visit(
            id="visit-inpatient-demo",
            visit_code="VK-DEMO-INPATIENT-001",
            patient_id="pat-grandpa-01",
            visit_type="INPATIENT",
            department_name="Khoa Nội Tim Mạch - Can Thiệp",
            admission_days=5,
            reception_channel="COUNTER",
            is_priority=True,
            queue_number=1,
            status="COMPLETED",
            check_in_at=now - timedelta(days=12),
            completed_at=now - timedelta(days=7),
        )
        db.add(v_in)
        db.flush()

        db.add(Diagnosis(
            id="diag-in-01",
            visit_id=v_in.id,
            doctor_id="acc-03-doctor",
            icd10_code="I10",
            diagnosis_description="Cơn tăng huyết áp kịch phát (HA vào viện 190/105 mmHg) / Đái tháo đường type 2",
        ))

        db.add(TreatmentPlan(
            id="treat-in-01",
            visit_id=v_in.id,
            doctor_id="acc-03-doctor",
            plan_content="Hạ áp khẩn cấp bằng truyền tĩnh mạch Nicardipine. Kiểm soát đường huyết bằng phác đồ Insulin nền kết hợp thuốc uống. Theo dõi điện tim liên tục 48 giờ.",
            status="COMPLETED",
        ))

        db.add(Conclusion(
            id="conc-in-01",
            visit_id=v_in.id,
            doctor_id="acc-03-doctor",
            conclusion_text="Sau 5 ngày điều trị nội trú, huyết áp bệnh nhân ổn định mức 125/80 mmHg, đường huyết đói 6.4 mmol/L. Không xuất hiện cơn chóng mặt hay đau ngực. Cho xuất viện điều trị duy trì.",
            doctor_recommendation="Tuân thủ uống thuốc hạ áp mỗi sáng. Tự đo huyết áp tại nhà ngày 2 lần. Tái khám chuyên khoa Tim mạch sau 2 tuần hoặc ngay khi huyết áp > 160 mmHg.",
            certificate_type="GIAY_RA_VIEN",
        ))

        vp_echo = VisitProgress(
            id="vp-echo-demo",
            visit_id=v_in.id,
            exam_service_id="es-06-sieu-am",
            service_point_id="sp-07-ultrasound",
            service_source="DOCTOR_ORDER",
            status="COMPLETED",
            assigned_at=v_in.check_in_at,
            completed_at=v_in.completed_at,
        )
        db.add(vp_echo)
        db.flush()

        db.add(ExamResult(
            id="res-pacs-echo",
            visit_progress_id=vp_echo.id,
            result_content="Siêu âm doppler tim màu: Chức năng tâm thu thất trái bảo tồn (EF = 62%). Dày nhẹ đồng tâm thất trái do tăng huyết áp. Hở nhẹ van 2 lá (1/4). Không rối loạn vận động vùng.",
            modality="US",
            body_part="Siêu âm Tim Doppler màu",
            image_urls="https://images.unsplash.com/photo-1579684385127-1ef15d508118?auto=format&fit=crop&w=800&q=80",
            recorded_by_id="acc-03-doctor",
        ))

        db.add(Invoice(
            id="inv-demo-inpatient",
            invoice_code="HD-DEMO-IN-001",
            visit_id=v_in.id,
            patient_id="pat-grandpa-01",
            payer_name="Nguyễn Văn Hùng",
            payer_phone="0987111222",
            total_amount=3200000,
            payment_status="PAID",
            payment_method="TRANSFER",
            description="Quyết toán viện phí đợt điều trị nội trú 5 ngày - Khoa Nội Tim Mạch",
        ))

    # 12.3. Đợt khám sức khỏe định kỳ mẫu cho pat-grandma-01
    v_chk = db.query(Visit).filter(Visit.id == "visit-checkup-demo").first()
    if not v_chk:
        v_chk = Visit(
            id="visit-checkup-demo",
            visit_code="VK-DEMO-HC-001",
            patient_id="pat-grandma-01",
            appointment_id=grandma_checkup_appointment.id,
            package_id="pkg-01-basic",
            visit_type="HEALTH_CHECKUP",
            department_name="Trung Tâm Khám Sức Khỏe Định Kỳ",
            reception_channel="COUNTER",
            is_priority=False,
            queue_number=5,
            status="COMPLETED",
            check_in_at=grandma_checkup_appointment.appointment_time,
            completed_at=grandma_checkup_appointment.appointment_time + timedelta(hours=2),
        )
        db.add(v_chk)
        db.flush()

        db.add(Conclusion(
            id="conc-chk-01",
            visit_id=v_chk.id,
            doctor_id="acc-03-doctor",
            conclusion_text="Xếp loại sức khỏe: Loại I (Rất khỏe). Các cơ quan tuần hoàn, hô hấp, tiêu hóa, mắt, tai mũi họng bình thường.",
            doctor_recommendation="Tiếp tục duy trì chế độ dinh dưỡng giàu chất xơ, bổ sung Canxi & Vitamin D cho người lớn tuổi. Khám sức khỏe định kỳ hàng năm.",
            certificate_type="CHUNG_NHAN_SUC_KHOE",
            health_rating="LOAI_1",
        ))

        db.add(Invoice(
            id="inv-demo-checkup",
            invoice_code="HD-DEMO-HC-001",
            visit_id=v_chk.id,
            patient_id="pat-grandma-01",
            payer_name="Lê Thị Mai",
            payer_phone="0987333444",
            total_amount=db.query(Package).filter_by(id="pkg-01-basic").one().base_price,
            payment_status="PAID",
            payment_method="CASH",
            description="Hóa đơn thanh toán Gói khám sức khỏe tổng quát định kỳ",
        ))

    v_chk = db.query(Visit).filter_by(id="visit-checkup-demo").one()
    v_chk.appointment_id = grandma_checkup_appointment.id
    v_chk.completed_at = grandma_checkup_appointment.appointment_time + timedelta(hours=2)
    _ensure_completed_package_visit(
        db,
        grandma_checkup_appointment,
        "visit-checkup-demo",
        "VK-202611-KSK01",
        visit_type="HEALTH_CHECKUP",
    )
    grandma_invoice = db.query(Invoice).filter_by(id="inv-demo-checkup").one_or_none()
    if grandma_invoice is not None:
        grandma_invoice.issued_at = v_chk.completed_at

    # 13. Dữ liệu mẫu Doanh nghiệp và Tóm tắt sức khỏe (TOMTATSUCKHOE)
    print("-> Nạp dữ liệu mẫu Doanh nghiệp và Tóm tắt sức khỏe (TOMTATSUCKHOE)...")
    comp_acc = db.query(Account).filter(Account.username == "fpt_enterprise").first()
    if not comp_acc:
        comp_acc = Account(
            id="acc-comp-fpt",
            username="fpt_enterprise",
            full_name="Đại diện doanh nghiệp mẫu",
            role="COMPANY",
            hashed_password=get_password_hash(demo_password),
            status="ACTIVE",
        )
        db.add(comp_acc)
        db.flush()
    elif comp_acc.role != "COMPANY":
        _convert_legacy_demo_company_account(db, comp_acc, demo_password)

    comp = db.query(Company).filter(Company.id == "comp-01-fpt").first()
    if not comp:
        comp = Company(
            id="comp-01-fpt",
            account_id=comp_acc.id,
            code="DN-DEMO-01",
            name="Công ty Công nghệ Mẫu Sao Bắc Đẩu",
            tax_code="DEMO-TAX-001",
            contact_person="Đại diện doanh nghiệp mẫu",
            phone_number="0900000000",
            email="doanhnghiep@example.invalid",
            address="Địa chỉ minh họa tại TP. Hồ Chí Minh",
            status="ACTIVE",
        )
        db.add(comp)
        db.flush()
    else:
        comp.account_id = comp_acc.id
        db.flush()
    comp_acc.company_id = comp.id
    db.flush()

    pending_request = db.query(CompanyOnlineRequest).filter_by(
        id="company-request-demo-pending"
    ).first()
    if pending_request is None:
        pending_request = CompanyOnlineRequest(
            id="company-request-demo-pending",
            name="Công ty Dịch vụ Mẫu Bình Minh",
            tax_code="DEMO-TAX-002",
            contact_person="Đại diện doanh nghiệp mẫu",
            phone_number="0900000002",
            email="binhminh@example.invalid",
            address="Địa chỉ minh họa tại TP. Hồ Chí Minh",
            package_id="pkg-04-enterprise",
            target_group="Nhân viên văn phòng",
            quantity_registered=25,
            valid_from=now + timedelta(days=14),
            valid_to=now + timedelta(days=74),
            status="PENDING",
        )
        db.add(pending_request)
        db.flush()

    # Hợp đồng gói 1: Gói Cơ bản (50 suất)
    comp_reg1 = db.query(CompanyPackageRegistration).filter(CompanyPackageRegistration.id == "cpr-01-fpt").first()
    if not comp_reg1:
        comp_reg1 = CompanyPackageRegistration(
            id="cpr-01-fpt",
            company_id="comp-01-fpt",
            package_id="pkg-04-enterprise",
            target_group="Nhân viên văn phòng & Kỹ sư phần mềm",
            quantity_registered=50,
            valid_from=now - timedelta(days=60),
            valid_to=now + timedelta(days=90),
            status="ACTIVE",
        )
        db.add(comp_reg1)
        db.flush()
    elif comp_reg1.package_id != "pkg-04-enterprise":
        comp_reg1.package_id = "pkg-04-enterprise"
    comp_reg1.company_id = comp.id
    comp_reg1.quantity_registered = 50
    seed_valid_from = now - timedelta(days=60)
    seed_valid_to = now + timedelta(days=90)
    existing_valid_from = comp_reg1.valid_from
    existing_valid_to = comp_reg1.valid_to
    if existing_valid_from.tzinfo is None:
        existing_valid_from = existing_valid_from.replace(tzinfo=timezone.utc)
    if existing_valid_to.tzinfo is None:
        existing_valid_to = existing_valid_to.replace(tzinfo=timezone.utc)
    if existing_valid_from > seed_valid_from:
        comp_reg1.valid_from = seed_valid_from
    if existing_valid_to < seed_valid_to:
        comp_reg1.valid_to = seed_valid_to

    # Hợp đồng gói 2: Gói Nâng cao (20 suất)
    comp_reg2 = db.query(CompanyPackageRegistration).filter(CompanyPackageRegistration.id == "cpr-02-fpt").first()
    if not comp_reg2:
        comp_reg2 = CompanyPackageRegistration(
            id="cpr-02-fpt",
            company_id="comp-01-fpt",
            package_id="pkg-04-enterprise",
            target_group="Cán bộ quản lý & Chuyên gia cấp cao",
            quantity_registered=20,
            valid_from=now - timedelta(days=10),
            valid_to=now + timedelta(days=120),
            status="ACTIVE",
        )
        db.add(comp_reg2)
        db.flush()
    comp_reg2.company_id = comp.id
    comp_reg2.quantity_registered = 20
    comp_reg2_floor = now - timedelta(days=10)
    comp_reg2_ceiling = now + timedelta(days=120)
    existing_comp_reg2_from = comp_reg2.valid_from
    existing_comp_reg2_to = comp_reg2.valid_to
    if existing_comp_reg2_from.tzinfo is None:
        existing_comp_reg2_from = existing_comp_reg2_from.replace(tzinfo=timezone.utc)
    if existing_comp_reg2_to.tzinfo is None:
        existing_comp_reg2_to = existing_comp_reg2_to.replace(tzinfo=timezone.utc)
    if existing_comp_reg2_from > comp_reg2_floor:
        comp_reg2.valid_from = comp_reg2_floor
    if existing_comp_reg2_to < comp_reg2_ceiling:
        comp_reg2.valid_to = comp_reg2_ceiling

    _ensure_company_package_invoice(
        db,
        comp_reg1,
        comp,
        db.query(Package).filter_by(id=comp_reg1.package_id).one(),
    )
    _ensure_company_package_invoice(
        db,
        comp_reg2,
        comp,
        db.query(Package).filter_by(id=comp_reg2.package_id).one(),
    )

    # Older seed runs and the admin demo loader can leave valid enterprise
    # registrations without their invoice snapshots. Reconstruct only missing
    # invoices from each registration and its package; keep existing invoices.
    for registration in db.query(CompanyPackageRegistration).all():
        package = db.query(Package).filter_by(id=registration.package_id).one()
        if package.package_type != "ENTERPRISE":
            continue
        company = db.query(Company).filter_by(id=registration.company_id).one()
        _ensure_company_package_invoice(
            db, registration, company, package, price_is_estimated=True
        )

    # Cập nhật thông tin nhân viên Nguyễn Văn Hùng
    hung_patient = db.query(Patient).filter(Patient.id == main_pat_id).first()
    if hung_patient:
        hung_patient.company_id = "comp-01-fpt"
        hung_patient.employee_code = "DEMO-0012"
        hung_patient.department = "Phát triển Phần mềm 1"
        hung_patient.company_join_status = "DA_THAM_GIA"
        hung_patient.company_joined_at = now - timedelta(days=90)
        hung_patient.is_health_share_consented = True
        hung_patient.creator_type = "PATIENT"

    # Nhân viên 2: Hoàng Minh Tuấn (do DN tạo hộ)
    proxy_emp = db.query(Patient).filter(Patient.id == "pat-emp-proxy-01").first()
    if not proxy_emp:
        proxy_emp = Patient(
            id="pat-emp-proxy-01",
            account_id=None,
            patient_code="BN-NV-DEMO01",
            employee_code="DEMO-0089",
            department="Kiểm thử QA",
            full_name="Hoàng Minh Tuấn",
            date_of_birth=datetime(1996, 5, 12).date(),
            gender="MALE",
            phone_number="0912999888",
            id_card_number="079096001234",
            country="Việt Nam",
            address="TP. Thủ Đức, TP.HCM",
            company_id="comp-01-fpt",
            company_join_status="DA_THAM_GIA",
            company_joined_at=now - timedelta(days=90),
            is_health_share_consented=False,
            creator_type="COMPANY",
        )
        db.add(proxy_emp)
        db.flush()
    else:
        proxy_emp.employee_code = "DEMO-0089"
        proxy_emp.department = "Kiểm thử QA"
        proxy_emp.company_id = "comp-01-fpt"
        proxy_emp.company_join_status = "DA_THAM_GIA"
        proxy_emp.company_joined_at = now - timedelta(days=90)
        proxy_emp.is_health_share_consented = False
        proxy_emp.creator_type = "COMPANY"

    # Danh sách nhân viên mẫu DEMO bổ sung để kiểm tra liên kết hệ thống
    additional_employees = [
        {
            "id": "pat-emp-fpt-03",
            "patient_code": "BN-NV-DEMO03",
            "employee_code": "DEMO-0105",
            "department": "Hạ tầng Cloud & DevOps",
            "full_name": "Lê Thanh Hà",
            "date_of_birth": datetime(1995, 7, 14).date(),
            "gender": "FEMALE",
            "phone_number": "0913555777",
            "id_card_number": "079195003344",
            "company_join_status": "DA_THAM_GIA",
            "is_health_share_consented": True,
            "creator_type": "PATIENT",
        },
        {
            "id": "pat-emp-fpt-04",
            "patient_code": "BN-NV-DEMO04",
            "employee_code": "DEMO-0043",
            "department": "Viện Trí tuệ Nhân tạo (AI Lab)",
            "full_name": "Phạm Quốc Bảo",
            "date_of_birth": datetime(1992, 11, 3).date(),
            "gender": "MALE",
            "phone_number": "0914222333",
            "id_card_number": "079092005566",
            "company_join_status": "DA_THAM_GIA",
            "is_health_share_consented": True,
            "creator_type": "PATIENT",
        },
        {
            "id": "pat-emp-fpt-05",
            "patient_code": "BN-NV-DEMO05",
            "employee_code": "DEMO-0210",
            "department": "Tài chính Kế toán",
            "full_name": "Trần Thị Mai Anh",
            "date_of_birth": datetime(1998, 3, 25).date(),
            "gender": "FEMALE",
            "phone_number": "0918444555",
            "id_card_number": "079198007788",
            "company_join_status": "DA_THAM_GIA",
            "is_health_share_consented": True,
            "creator_type": "PATIENT",
        },
        {
            "id": "pat-emp-fpt-06",
            "patient_code": "BN-NV-DEMO06",
            "employee_code": "DEMO-0306",
            "department": "Nhân sự",
            "full_name": "Nguyễn Thảo Vy",
            "date_of_birth": datetime(1994, 6, 18).date(),
            "gender": "FEMALE",
            "phone_number": "0918666006",
            "id_card_number": "079194006606",
            "company_join_status": "DA_THAM_GIA",
            "is_health_share_consented": True,
            "creator_type": "PATIENT",
        },
        {
            "id": "pat-emp-fpt-08",
            "patient_code": "BN-NV-DEMO08",
            "employee_code": "DEMO-9999",
            "department": "Ứng viên tự do",
            "full_name": "Vũ Hoàng Long",
            "date_of_birth": datetime(2000, 1, 1).date(),
            "gender": "MALE",
            "phone_number": "0901234567",
            "id_card_number": "079000008899",
            "company_join_status": "TU_CHOI",
            "rejection_reason": "Mã nhân viên không khớp với dữ liệu nhân sự DEMO đang hoạt động.",
            "is_health_share_consented": False,
            "creator_type": "PATIENT",
        },
    ]

    employee_profiles = [hung_patient, proxy_emp]
    for emp_info in additional_employees:
        p = db.query(Patient).filter(Patient.id == emp_info["id"]).first()
        if not p:
            p = Patient(
                company_id="comp-01-fpt",
                company_joined_at=now - timedelta(days=60) if emp_info["company_join_status"] == "DA_THAM_GIA" else None,
                country="Việt Nam",
                address="TP. Hồ Chí Minh",
                **emp_info,
            )
            db.add(p)
        else:
            for k, v in emp_info.items():
                setattr(p, k, v)
            p.company_id = "comp-01-fpt"
            p.company_joined_at = (
                now - timedelta(days=60)
                if emp_info["company_join_status"] == "DA_THAM_GIA"
                else None
            )
            p.country = "Việt Nam"
            p.address = "TP. Hồ Chí Minh"
        employee_profiles.append(p)
    for employee in employee_profiles:
        if employee is not None:
            _ensure_employee_account(db, employee, demo_password)
    db.commit()

    # Tạo tóm tắt sức khỏe mẫu (TOMTATSUCKHOE) cho các nhân viên đã có kết luận
    summaries_data = [
        {
            "id": "hs-demo-hung",
            "patient_id": main_pat_id,
            "company_id": "comp-01-fpt",
            "visit_id": v_out.id if v_out else "visit-outpatient-demo",
            "health_classification": "LOAI_2",
            "need_followup": False,
            "need_specialist_exam": True,
            "general_notes": "Sức khỏe loại II: Thể lực tốt, huyết áp ổn định. Cần lưu ý theo dõi viêm mũi dị ứng và trào ngược dạ dày.",
            "publish_status": "PUBLISHED",
            "published_at": now - timedelta(days=2),
        },
        {
            "id": "hs-demo-ha",
            "patient_id": "pat-emp-fpt-03",
            "company_id": "comp-01-fpt",
            "visit_id": v_out.id if v_out else "visit-outpatient-demo",
            "health_classification": "LOAI_1",
            "need_followup": False,
            "need_specialist_exam": False,
            "general_notes": "Sức khỏe loại I (Rất tốt): Các chỉ số huyết học, sinh hóa máu, X-Quang phổi và thị lực hoàn toàn bình thường.",
            "publish_status": "PUBLISHED",
            "published_at": now - timedelta(days=3),
        },
        {
            "id": "hs-demo-bao",
            "patient_id": "pat-emp-fpt-04",
            "company_id": "comp-01-fpt",
            "visit_id": v_out.id if v_out else "visit-outpatient-demo",
            "health_classification": "LOAI_3",
            "need_followup": True,
            "need_specialist_exam": True,
            "general_notes": "Sức khỏe loại III: Cận loạn thị tiến triển (MP: -3.5D, MT: -4.0D). Tiền tăng huyết áp (135/85 mmHg). Cần khám chuyên khoa Mắt và điều chỉnh chế độ sinh hoạt.",
            "publish_status": "PUBLISHED",
            "published_at": now - timedelta(days=1),
        },
    ]

    for sd in summaries_data:
        hs = db.query(HealthSummary).filter(HealthSummary.id == sd["id"]).first()
        if not hs:
            hs = HealthSummary(**sd)
            db.add(hs)
        else:
            for k, v in sd.items():
                setattr(hs, k, v)
    db.commit()

    # 14. Approved company batches with real employee accounts and usage history.
    print("-> N?p c?c ??t doanh nghi?p, su?t, l?ch h?n v? l?ch s? ?? s? d?ng...")
    q4_exam_day = _business_date(today, -3)
    q3_exam_day = _business_date(today, -45)
    q4_start, q4_end = q4_exam_day, today + timedelta(days=25)
    q3_start, q3_end = q3_exam_day - timedelta(days=2), q3_exam_day + timedelta(days=7)
    lead_start, lead_end = today + timedelta(days=10), today + timedelta(days=20)
    lead_booking_day = lead_start
    while lead_booking_day.weekday() == 6:
        lead_booking_day += timedelta(days=1)

    def upsert_batch(batch_id, values):
        batch = db.query(CompanyExamBatch).filter_by(id=batch_id).first()
        if batch is None:
            batch = CompanyExamBatch(id=batch_id, **values)
            db.add(batch)
            db.flush()
        else:
            for field, value in values.items():
                setattr(batch, field, value)
        return batch

    q4_batch = upsert_batch("batch-01-fpt", {
        "company_id": comp.id,
        "company_package_registration_id": comp_reg1.id,
        "batch_code": "DOT-DEMO-2026-Q4",
        "name": "FPT Q4/2026 employee health screening",
        "start_date": q4_start,
        "end_date": q4_end,
        "max_quantity": comp_reg1.quantity_registered,
        "general_notes": "Approved employee screening batch; used appointments are linked to completed visits.",
        "status": "IN_PROGRESS",
        "is_locked": True,
        "approval_status": "APPROVED",
        "approved_at": now - timedelta(days=7),
        "approved_by_id": "acc-06-manager",
        "locked_at": now - timedelta(days=8),
        "created_at": now - timedelta(days=10),
        "confirmed_at": now - timedelta(days=7),
    })
    q3_batch = upsert_batch("batch-02-fpt-q3", {
        "company_id": comp.id,
        "company_package_registration_id": comp_reg1.id,
        "batch_code": "DOT-DEMO-2026-Q3",
        "name": "FPT completed Q3/2026 employee screening",
        "start_date": q3_start,
        "end_date": q3_end,
        "max_quantity": comp_reg1.quantity_registered,
        "general_notes": "Completed historical batch; unused employee allocation expired at batch end.",
        "status": "COMPLETED",
        "is_locked": True,
        "approval_status": "APPROVED",
        "approved_at": now - timedelta(days=55),
        "approved_by_id": "acc-06-manager",
        "locked_at": now - timedelta(days=56),
        "created_at": now - timedelta(days=60),
        "confirmed_at": now - timedelta(days=55),
    })
    lead_batch = upsert_batch("batch-03-fpt-lead", {
        "company_id": comp.id,
        "company_package_registration_id": comp_reg2.id,
        "batch_code": "DOT-DEMO-2027-LEAD",
        "name": "FPT leadership screening, approved and upcoming",
        "start_date": lead_start,
        "end_date": lead_end,
        "max_quantity": comp_reg2.quantity_registered,
        "general_notes": "Upcoming approved batch with one available and one booked employee allocation.",
        "status": "CONFIRMED",
        "is_locked": True,
        "approval_status": "APPROVED",
        "approved_at": now - timedelta(days=1),
        "approved_by_id": "acc-06-manager",
        "locked_at": now - timedelta(days=2),
        "created_at": now - timedelta(days=3),
        "confirmed_at": now - timedelta(days=1),
    })

    def upsert_assignment(assignment_id, batch, patient, status, appointment_id=None, assigned_at=None):
        assignment = db.query(CompanyBatchPatient).filter_by(id=assignment_id).first()
        values = {
            "batch_id": batch.id,
            "patient_id": patient.id,
            "status": status,
            "appointment_id": appointment_id,
            "assigned_at": assigned_at or now - timedelta(days=2),
        }
        if assignment is None:
            assignment = CompanyBatchPatient(id=assignment_id, **values)
            db.add(assignment)
        else:
            for field, value in values.items():
                setattr(assignment, field, value)
        return assignment

    main_employee = hung_patient
    proxy_employee = proxy_emp
    employee_ha = db.query(Patient).filter_by(id="pat-emp-fpt-03").one()
    employee_bao = db.query(Patient).filter_by(id="pat-emp-fpt-04").one()
    employee_maianh = db.query(Patient).filter_by(id="pat-emp-fpt-05").one()
    employee_thaovy = db.query(Patient).filter_by(id="pat-emp-fpt-06").one()

    q4_used_appointment = _ensure_seed_appointment(
        db, "appointment-company-q4-hung", "APT-DEMO-COMP-Q4-001",
        main_employee.id, "pkg-04-enterprise", q4_exam_day, "09:30", "CHECKED_IN",
    )
    q3_ha_appointment = _ensure_seed_appointment(
        db, "appointment-company-q3-ha", "APT-DEMO-COMP-Q3-001",
        employee_ha.id, "pkg-04-enterprise", q3_exam_day, "09:30", "CHECKED_IN",
    )
    q3_bao_appointment = _ensure_seed_appointment(
        db, "appointment-company-q3-bao", "APT-DEMO-COMP-Q3-002",
        employee_bao.id, "pkg-04-enterprise", q3_exam_day, "10:30", "CHECKED_IN",
    )
    lead_booked_appointment = _ensure_seed_appointment(
        db, "appointment-demo-enterprise-booked", "APT-DEMO-ENT-BOOKED",
        employee_ha.id, comp_reg2.package_id, lead_booking_day, "09:30", "CONFIRMED",
    )

    q4_used_visit = _ensure_completed_package_visit(
        db, q4_used_appointment, "visit-company-q4-hung", "VK-DEMO-COMP-Q4-001", comp_reg1.id
    )
    q3_ha_visit = _ensure_completed_package_visit(
        db, q3_ha_appointment, "visit-company-q3-ha", "VK-DEMO-COMP-Q3-001", comp_reg1.id
    )
    q3_bao_visit = _ensure_completed_package_visit(
        db, q3_bao_appointment, "visit-company-q3-bao", "VK-DEMO-COMP-Q3-002", comp_reg1.id
    )

    upsert_assignment("bp-01-hung", q4_batch, main_employee, "USED", q4_used_appointment.id, now - timedelta(days=10))
    upsert_assignment("bp-02-tuan", q4_batch, proxy_employee, "AVAILABLE", assigned_at=now - timedelta(days=8))
    upsert_assignment("bp-03-ha", q3_batch, employee_ha, "USED", q3_ha_appointment.id, now - timedelta(days=55))
    upsert_assignment("bp-04-bao", q3_batch, employee_bao, "USED", q3_bao_appointment.id, now - timedelta(days=55))
    upsert_assignment("bp-05-maianh", q3_batch, employee_maianh, "EXPIRED", assigned_at=now - timedelta(days=55))
    upsert_assignment("bp-06-hung-q3", q3_batch, main_employee, "EXPIRED", assigned_at=now - timedelta(days=55))
    upsert_assignment("bp-demo-available", lead_batch, proxy_employee, "AVAILABLE", assigned_at=now - timedelta(days=2))
    upsert_assignment("bp-demo-booked", lead_batch, employee_ha, "BOOKED", lead_booked_appointment.id, now - timedelta(days=2))

    for summary_id, visit in (("hs-demo-hung", q4_used_visit), ("hs-demo-ha", q3_ha_visit), ("hs-demo-bao", q3_bao_visit)):
        summary = db.query(HealthSummary).filter_by(id=summary_id).one()
        summary.visit_id = visit.id

    pending_batch = upsert_batch("batch-04-demo-pending", {
        "company_id": comp.id,
        "company_package_registration_id": comp_reg1.id,
        "batch_code": "DOT-DEMO-PENDING-01",
        "name": "FPT company screening awaiting hospital approval",
        "start_date": today + timedelta(days=20),
        "end_date": today + timedelta(days=27),
        "overlap_reason": "Tách nhóm quản lý khỏi đợt khám chung; danh sách nhân viên không trùng.",
        "general_notes": "Locked and submitted for the hospital manager approval workflow.",
        "status": "CONFIRMED",
        "is_locked": True,
        "approval_status": "PENDING_APPROVAL",
        "approved_at": None,
        "approved_by_id": None,
        "locked_at": now - timedelta(hours=1),
        "created_at": now - timedelta(hours=2),
        "confirmed_at": now - timedelta(hours=2),
    })
    upsert_assignment(
        "bp-pending-fpt-employee",
        pending_batch,
        employee_thaovy,
        "AVAILABLE",
        assigned_at=now - timedelta(hours=2),
    )

    completed_package_usage = (
        db.query(func.count(func.distinct(CompanyBatchPatient.patient_id)))
        .filter(
            CompanyBatchPatient.batch_id == q3_batch.id,
            CompanyBatchPatient.status.in_(("USED", "COMPLETED", "CHECKED_IN")),
        )
        .scalar()
        or 0
    )
    q4_seed_assignments = db.query(CompanyBatchPatient).filter_by(batch_id=q4_batch.id).count()
    q4_batch.max_quantity = max(2, q4_seed_assignments)
    pending_seed_capacity = max(
        1, comp_reg1.quantity_registered - completed_package_usage - q4_batch.max_quantity
    )
    pending_batch.max_quantity = pending_seed_capacity

    _seed_company_rounds_reference(db, demo_password, now)

    _validate_seed_integrity(db)
    db.commit()

    db.close()
    print("=== NẠP DỮ LIỆU MẪU CHUNG HOÀN TẤT ===")


if __name__ == "__main__":
    load_seed_data()
