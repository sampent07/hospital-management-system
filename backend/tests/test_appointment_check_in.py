from datetime import date, timedelta

import pytest

from app.core.database import get_utc_now
from app.core.exceptions import ConstraintViolation, QueueFull
from app.models import (
    Account,
    Appointment,
    ExamService,
    Package,
    PackageServiceItem,
    Patient,
    ServicePoint,
    SystemLog,
    Visit,
    VisitProgress,
)
from app.repositories.queue_repository import QueueRepository
from app.schemas.visit import VisitCreateRequest
from app.services.appointment_service import AppointmentService
from app.services.visit_service import VisitService


def appointment(db, status="SCHEDULED"):
    item = Appointment(
        patient_id="pat-01",
        appointment_type="FOLLOW_UP",
        appointment_time=get_utc_now(),
        status=status,
    )
    db.add(item)
    db.commit()
    return item


@pytest.mark.asyncio
@pytest.mark.parametrize("actor_id", ["acc-doctor-01", "acc-coordinator-test"])
async def test_follow_up_check_in_appends_to_waiting_queue_and_is_idempotent(
    db_session,
    actor_id,
):
    db = db_session
    if actor_id == "acc-coordinator-test":
        db.add(
            Account(
                id=actor_id,
                username="sample-coordinator",
                hashed_password=db.get(Account, "acc-doctor-01").hashed_password,
                full_name="Sample coordinator",
                role="COORDINATOR",
                status="ACTIVE",
                assigned_service_point_id="sp-internal",
            )
        )
    other = Patient(
        id="pat-other",
        full_name="Sample",
        date_of_birth=date(1990, 1, 1),
        gender="MALE",
        phone_number="0900000099",
    )
    db.add(other)
    db.commit()
    older = VisitService(db).create_visit(
        VisitCreateRequest(patient_id=other.id, visit_type="SYMPTOM_ORDER"),
        "acc-doctor-01",
    )
    older.queue_number = 500
    db.add(
        VisitProgress(
            visit_id=older.id,
            exam_service_id="es-kham-noi",
            service_point_id="sp-internal",
            status="WAITING",
            queued_at=get_utc_now() - timedelta(minutes=5),
            version=2,
        )
    )
    db.commit()
    appt = appointment(db)
    service = AppointmentService(db)
    result = await service.check_in(appt.id, actor_id)
    assert result.status == "CHECKED_IN"
    queue = QueueRepository(db).get_queue_patients_for_service_point("sp-internal")
    assert queue["waiting"][0]["visit_id"] == older.id
    visit = db.query(Visit).filter_by(patient_id="pat-01").one()
    assert queue["waiting"][-1]["visit_id"] == visit.id
    assert visit.visit_type == "SYMPTOM_ORDER"
    assert visit.queue_number == 501
    assert (
        db.query(VisitProgress).filter_by(visit_id=visit.id, status="WAITING").count()
        == 1
    )
    await service.check_in(appt.id, actor_id)
    assert db.query(Visit).filter_by(patient_id="pat-01").count() == 1
    assert (
        db.query(SystemLog).filter_by(action_type="APPOINTMENT_CHECKED_IN").count() == 1
    )


@pytest.mark.asyncio
async def test_full_queue_leaves_appointment_and_visit_unchanged(db_session):
    appt = appointment(db_session)
    point = db_session.get(ServicePoint, "sp-internal")
    point.queue_capacity = 0
    db_session.commit()
    with pytest.raises(QueueFull):
        await AppointmentService(db_session).check_in(appt.id, "acc-doctor-01")
    db_session.refresh(appt)
    assert appt.status == "SCHEDULED"
    assert db_session.query(Visit).count() == 0
    assert db_session.query(VisitProgress).count() == 0
    assert (
        db_session.query(SystemLog)
        .filter_by(action_type="APPOINTMENT_CHECKED_IN")
        .count()
        == 0
    )


@pytest.mark.asyncio
async def test_cannot_check_in_cancelled_appointment(db_session):
    appt = appointment(db_session, "CANCELLED")
    with pytest.raises(ConstraintViolation):
        await AppointmentService(db_session).check_in(appt.id, "acc-doctor-01")
    assert db_session.query(Visit).count() == 0


@pytest.mark.asyncio
async def test_cannot_create_second_active_visit_from_appointment(db_session):
    VisitService(db_session).create_visit(
        VisitCreateRequest(patient_id="pat-01", visit_type="SYMPTOM_ORDER"),
        "acc-doctor-01",
    )
    appt = appointment(db_session)
    with pytest.raises(ConstraintViolation):
        await AppointmentService(db_session).check_in(appt.id, "acc-doctor-01")
    assert db_session.query(Visit).count() == 1
    db_session.refresh(appt)
    assert appt.status == "SCHEDULED"


@pytest.mark.asyncio
async def test_package_appointment_only_queues_initial_consultation(db_session):
    db = db_session
    db.add(Package(id="follow-up-package", code="PK-SAMPLE", name="Sample package"))
    db.add(
        ExamService(
            id="sample-lab",
            code="LAB-SAMPLE",
            name="Sample lab",
            category="Sample",
            default_service_point_id="sp-reception",
        )
    )
    db.flush()
    db.add_all(
        [
            PackageServiceItem(package_id="follow-up-package", exam_service_id=sid)
            for sid in ["es-kham-noi", "sample-lab"]
        ]
    )
    appt = appointment(db)
    appt.package_id = "follow-up-package"
    db.commit()
    await AppointmentService(db).check_in(appt.id, "acc-doctor-01")
    visit = db.query(Visit).one()
    assert visit.package_id == "follow-up-package"
    progresses = db.query(VisitProgress).filter_by(visit_id=visit.id).all()
    assert {p.exam_service_id: p.status for p in progresses} == {
        "es-kham-noi": "WAITING",
        "sample-lab": "NOT_STARTED",
    }
