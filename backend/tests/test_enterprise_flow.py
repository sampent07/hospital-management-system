"""Luồng duyệt/gán suất/đặt lịch doanh nghiệp dùng DB thật trong test."""

from base64 import b64decode
from datetime import UTC, date, datetime, timedelta
from types import SimpleNamespace

import pytest
from test_admin import seed_package

from app.core.exceptions import AppException
from app.models import (
    Account,
    Appointment,
    Company,
    CompanyBatchPatient,
    CompanyExamBatch,
    CompanyMember,
    CompanyPackageRegistration,
    EnterpriseBookingSlot,
    Patient,
    Visit,
)
from app.schemas.enterprise import (
    BatchWrite,
    BookWrite,
    CancelBookingWrite,
    CsvImportWrite,
)
from app.services.enterprise_service import EnterpriseService


@pytest.fixture
def flow(db_session):
    db = db_session
    seed_package(db)
    now = datetime.now(UTC)
    company = Company(
        id="co-flow", code="CO-FLOW", name="Công ty mẫu", tax_code="9955001122"
    )
    db.add(company)
    db.flush()
    owner = Account(
        id="owner-flow",
        username="owner-flow",
        full_name="Đại diện mẫu",
        role="COMPANY",
        status="ACTIVE",
        company_id=company.id,
        hashed_password="unused",
    )
    patient_account = Account(
        id="patient-flow",
        username="patient-flow",
        full_name="Nhân viên mẫu",
        role="PATIENT",
        status="ACTIVE",
        hashed_password="unused",
    )
    db.add_all([owner, patient_account])
    db.flush()
    patient = Patient(
        id="patient-enterprise",
        account_id=patient_account.id,
        full_name="Nhân viên mẫu",
        date_of_birth=date(1990, 1, 1),
        gender="MALE",
        phone_number="0900000099",
    )
    db.add(patient)
    db.flush()
    db.add(
        CompanyMember(
            company_id=company.id,
            patient_id=patient.id,
            employee_code="NV01",
            department="Mẫu",
        )
    )
    reg = CompanyPackageRegistration(
        id="reg-flow",
        company_id=company.id,
        package_id="pkg-demo",
        target_group="Mẫu",
        quantity_registered=1,
        agreed_unit_price=100000,
        valid_from=now - timedelta(days=1),
        valid_to=now + timedelta(days=3),
    )
    db.add(reg)
    slot = EnterpriseBookingSlot(
        id="slot-flow",
        starts_at=now + timedelta(hours=1),
        ends_at=now + timedelta(hours=2),
        capacity=1,
    )
    slot2 = EnterpriseBookingSlot(
        id="slot-flow-2",
        starts_at=now + timedelta(hours=3),
        ends_at=now + timedelta(hours=4),
        capacity=1,
    )
    db.add_all([slot, slot2])
    db.commit()
    service = EnterpriseService(db)
    batch = service.create_batch(
        owner.id,
        company.id,
        BatchWrite(
            registration_id=reg.id,
            name="Đợt mẫu",
            valid_from=now - timedelta(hours=1),
            valid_to=now + timedelta(days=2),
        ),
    )
    service.assign(owner.id, company.id, batch["id"])
    row = db.query(CompanyBatchPatient).one()
    return SimpleNamespace(
        db=db,
        service=service,
        company=company,
        owner=owner,
        patient=patient_account,
        row=row,
        batch=batch,
        slot=slot,
        slot2=slot2,
    )


def test_book_reschedule_cancel_and_checkin_once(flow):
    f = flow
    booked = f.service.book(
        f.patient.id, f.row.id, BookWrite(slot_id=f.slot.id, expected_version=0)
    )
    assert booked["status"] == "BOOKED"
    assert b"<svg" in b64decode(
        f.service.checkin_qr(f.patient.id, f.row.id)["svg_base64"]
    )
    old_appointment = booked["appointment_id"]
    f.service.book(
        f.patient.id,
        f.row.id,
        BookWrite(slot_id=f.slot2.id, expected_version=1),
        reschedule=True,
    )
    f.db.expire_all()
    assert f.db.get(Appointment, old_appointment).status == "CANCELLED"
    assert f.db.get(EnterpriseBookingSlot, f.slot.id).booked_count == 0
    f.service.cancel(f.patient.id, f.row.id, CancelBookingWrite(expected_version=2))
    again = f.service.book(
        f.patient.id, f.row.id, BookWrite(slot_id=f.slot.id, expected_version=3)
    )
    result = f.service.checkin("acc-doctor-01", again["checkin_token"])
    assert result["status"] == "USED"
    with pytest.raises(AppException):
        f.service.checkin_qr(f.patient.id, f.row.id)
    with pytest.raises(AppException):
        f.service.checkin("acc-doctor-01", again["checkin_token"])
    assert f.db.query(Visit).filter_by(company_registration_id="reg-flow").count() == 1
    assert f.service.patient_packages(f.patient.id, "USED", 1, 20)["total"] == 1


def test_cross_patient_and_stale_version_cannot_book(flow):
    f = flow
    with pytest.raises(AppException):
        f.service.book(
            f.owner.id, f.row.id, BookWrite(slot_id=f.slot.id, expected_version=0)
        )
    with pytest.raises(AppException):
        f.service.checkin_qr(f.owner.id, f.row.id)
    with pytest.raises(AppException):
        f.service.book(
            f.patient.id, f.row.id, BookWrite(slot_id=f.slot.id, expected_version=99)
        )
    assert f.db.get(EnterpriseBookingSlot, f.slot.id).booked_count == 0


def test_import_preview_errors_do_not_write_and_assign_all_idempotent(flow):
    f = flow
    assert f.service.assign(f.owner.id, f.company.id, f.batch["id"])["assigned"] == 0
    csv = "full_name,phone_number,id_card_number,date_of_birth,gender,employee_code,department\nMẫu,invalid,123,2030-01-01,MALE,NV02,Mẫu\n"
    result = f.service.import_csv(
        f.owner.id, f.company.id, CsvImportWrite(content=csv, preview=False)
    )
    assert result["errors"] and result["imported"] == 0
    assert f.db.query(CompanyMember).count() == 1


def test_expiry_and_full_slot_do_not_keep_stale_booking(flow):
    f = flow
    f.slot.booked_count = 1
    f.db.commit()
    with pytest.raises(AppException):
        f.service.book(
            f.patient.id, f.row.id, BookWrite(slot_id=f.slot.id, expected_version=0)
        )
    f.db.expire_all()
    assert f.row.status == "AVAILABLE" and f.row.version == 0
    batch = f.db.get(CompanyExamBatch, f.batch["id"])
    batch.valid_from = datetime.now(UTC) - timedelta(days=2)
    batch.valid_to = datetime.now(UTC) - timedelta(days=1)
    f.db.commit()
    assert f.service.patient_packages(f.patient.id, "EXPIRED", 1, 20)["total"] == 1
    assert f.service.patient_packages(f.patient.id, "AVAILABLE", 1, 20)["total"] == 0
