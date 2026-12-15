"""Tín hiệu bệnh nhân không thể giả làm trạng thái hoàn tất y khoa."""

from datetime import UTC, datetime, timedelta

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.v1.patient_signal_router import router as signal_router
from app.api.v1.queue_router import router as queue_router
from app.api.v1.visit_router import router as visit_router
from app.core.database import get_db
from app.core.exceptions import AppException, app_exception_handler
from app.core.security import create_access_token
from app.models import Account, Patient, ServicePoint, SystemLog, Visit, VisitProgress
from app.services.patient_signal_service import PatientSignalService


@pytest.fixture
def signal_flow(db_session):
    db = db_session
    db.add(
        Account(
            id="patient-signal",
            username="patient-signal",
            hashed_password="unused",
            full_name="Bệnh nhân thử",
            role="PATIENT",
            status="ACTIVE",
        )
    )
    db.flush()
    patient = db.get(Patient, "pat-01")
    patient.account_id = "patient-signal"
    room = db.get(ServicePoint, "sp-internal")
    room.room_verify_code = "sample-room-secret"
    visit = Visit(
        visit_code="SIGNAL-VISIT",
        patient_id=patient.id,
        queue_number=1,
        status="IN_PROGRESS",
        check_in_at=datetime.now(UTC),
    )
    db.add(visit)
    db.flush()
    progress = VisitProgress(
        visit_id=visit.id,
        exam_service_id="es-kham-noi",
        service_point_id=room.id,
        status="WAITING",
    )
    db.add(progress)
    db.commit()
    return db, visit, progress, room


def test_arrival_and_done_are_separate_from_clinical_completion(signal_flow):
    db, visit, progress, room = signal_flow
    service = PatientSignalService(db)
    pin = service.room_codes(room, datetime.now(UTC))[0]
    with pytest.raises(AppException):
        service.signal(
            "patient-signal",
            visit.id,
            progress.id,
            "0000" if pin != "0000" else "9999",
            "ARRIVED",
        )
    result = service.signal("patient-signal", visit.id, progress.id, pin, "ARRIVED")
    assert result["signal"] == "ARRIVED"
    assert progress.status == "WAITING" and progress.patient_arrived_at is not None
    service.signal("patient-signal", visit.id, progress.id, pin, "REPORTED_DONE")
    db.refresh(progress)
    assert progress.status == "WAITING" and progress.completed_at is None
    assert (
        progress.patient_reported_done_at is not None
        and progress.performed_by_id is None
    )
    assert (
        db.query(SystemLog).filter_by(action_type="PATIENT_REPORTED_DONE").count() == 1
    )
    with pytest.raises(AppException):
        service.signal("patient-signal", visit.id, progress.id, pin, "REPORTED_DONE")


def test_wrong_owner_or_stage_cannot_signal(signal_flow):
    db, visit, progress, room = signal_flow
    service = PatientSignalService(db)
    pin, _ = service.room_codes(room, datetime.now(UTC))
    with pytest.raises(AppException):
        service.signal("acc-admin-01", visit.id, progress.id, pin, "ARRIVED")
    with pytest.raises(AppException):
        service.signal("patient-signal", visit.id, progress.id, pin, "REPORTED_DONE")
    progress.status = "NOT_STARTED"
    db.commit()
    with pytest.raises(AppException):
        service.signal("patient-signal", visit.id, progress.id, pin, "ARRIVED")
    assert (
        progress.patient_arrived_at is None
        and progress.patient_reported_done_at is None
    )


def test_room_pin_rotates_and_only_assigned_staff_sees_proof(signal_flow):
    db, _, _, room = signal_flow
    service = PatientSignalService(db)
    morning = datetime(2026, 12, 14, 2, tzinfo=UTC)
    evening = morning + timedelta(hours=12)
    assert service.room_codes(room, morning) != service.room_codes(room, evening)
    with pytest.raises(AppException):
        service.room_proof("acc-admin-01", room.id)
    doctor = db.get(Account, "acc-doctor-01")
    doctor.assigned_service_point_id = room.id
    db.commit()
    proof = service.room_proof(doctor.id, room.id)
    assert len(proof["pin"]) == 4 and proof["svg_base64"]


def test_patient_cannot_read_other_visits_or_staff_queue(signal_flow):
    db, visit, _, _ = signal_flow
    db.add(
        Account(
            id="other-patient",
            username="other-patient",
            hashed_password="unused",
            full_name="Bệnh nhân khác",
            role="PATIENT",
            status="ACTIVE",
        )
    )
    db.commit()
    app = FastAPI()
    for router in (signal_router, visit_router, queue_router):
        app.include_router(router, prefix="/api/v1")
    app.add_exception_handler(AppException, app_exception_handler)
    app.dependency_overrides[get_db] = lambda: db
    with TestClient(app) as client:
        own = {
            "Authorization": "Bearer "
            + create_access_token("patient-signal", "PATIENT")
        }
        other = {
            "Authorization": "Bearer " + create_access_token("other-patient", "PATIENT")
        }
        assert (
            client.get("/api/v1/patients/me/visits", headers=own).json()["total"] == 1
        )
        assert (
            client.get(f"/api/v1/visits/{visit.id}", headers=other).status_code == 404
        )
        assert client.get(f"/api/v1/visits/{visit.id}", headers=own).status_code == 200
        assert client.get("/api/v1/queues", headers=own).status_code == 403
        assert client.get("/api/v1/queues").status_code == 401
