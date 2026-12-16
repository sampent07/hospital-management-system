from datetime import date, timedelta

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session
from starlette.websockets import WebSocketDisconnect

from app.core.arrival_codes import (
    make_arrival_code,
    make_arrival_qr_payload,
    verify_arrival_code,
)
from app.api.v1.api import api_router
from app.core.exceptions import AppException, ConstraintViolation, ResourceNotFound, app_exception_handler
from app.core.database import get_db, get_utc_now, get_facility_tz
from app.core.security import create_access_token
from app.main import websocket_endpoint
from app.models import Account, Patient, Visit, VisitProgress
from app.schemas.visit import ArrivalConfirmationRequest
from app.services.visit_service import VisitService


def test_arrival_qr_and_pin_are_bound_to_service_point_and_facility_date():
    today = get_utc_now().astimezone(get_facility_tz()).date()
    code = make_arrival_code("SP-INT", today)
    payload = make_arrival_qr_payload("SP-INT", today)

    assert len(code) == 4 and code.isdigit()
    assert verify_arrival_code("SP-INT", code, None)
    assert verify_arrival_code("SP-INT", None, payload)
    assert not verify_arrival_code("SP-REC", code, None)
    assert not verify_arrival_code("SP-INT", None, make_arrival_qr_payload("SP-INT", today - timedelta(days=1)))
    assert len(make_arrival_qr_payload("Phòng xét nghiệm_điểm dịch vụ dài", today)) <= 25


def test_room_qr_api_updates_staff_queue_over_websocket(db_session, monkeypatch):
    account = Account(id="arrival-owner", username="arrival-owner", hashed_password="x",
                      full_name="Bệnh nhân mẫu", role="PATIENT", status="ACTIVE")
    patient = db_session.get(Patient, "pat-01")
    patient.account_id = account.id
    visit = Visit(id="arrival-ws", visit_code="ARRIVAL-WS", display_code="ARRIVAL-WS",
                  patient_id=patient.id, queue_number=4)
    progress = VisitProgress(id="arrival-ws-step", visit_id=visit.id, exam_service_id="es-kham-noi",
                             service_point_id="sp-internal", status="WAITING")
    db_session.add_all([account, visit, progress])
    db_session.commit()

    app = FastAPI()
    app.add_exception_handler(AppException, app_exception_handler)
    app.include_router(api_router, prefix="/api/v1")
    app.add_api_websocket_route("/ws", websocket_endpoint)
    app.dependency_overrides[get_db] = lambda: db_session
    monkeypatch.setattr("app.core.database.SessionLocal", lambda: Session(bind=db_session.get_bind()))
    monkeypatch.setattr("app.main.WS_AUTH_TIMEOUT_SECONDS", 0.1)
    doctor_token = create_access_token("acc-doctor-01", "DOCTOR")
    patient_token = create_access_token(account.id, "PATIENT")
    doctor_headers = {"Authorization": f"Bearer {doctor_token}"}
    patient_headers = {"Authorization": f"Bearer {patient_token}"}

    with TestClient(app) as client:
        for frame in (None, {}, {"token": patient_token}, {"token": "mock-doctor"}, {"token": "invalid"}):
            with client.websocket_connect("/ws") as rejected_socket:
                if frame is not None:
                    rejected_socket.send_json(frame)
                with pytest.raises(WebSocketDisconnect) as error:
                    rejected_socket.receive_json()
                assert error.value.code == 1008

    with TestClient(app) as client, client.websocket_connect("/ws") as staff_socket:
        staff_socket.send_json({"token": doctor_token})
        assert staff_socket.receive_json()["event_type"] == "staff.connected"
        room = client.get("/api/v1/queues/service-points/sp-internal/arrival-code", headers=doctor_headers)
        assert room.status_code == 200
        arrival_url = f"/api/v1/patients/me/visits/{visit.id}/progress/{progress.id}/confirm-arrival"
        for invalid in ({"room_code": "１２３４"}, {"qr_payload": "mã phòng không hợp lệ"}):
            rejected = client.post(arrival_url, json=invalid, headers=patient_headers)
            assert rejected.status_code == 400
            assert rejected.json()["code"] == "CONSTRAINT_VIOLATION"
        assert progress.patient_arrived_at is None
        result = client.post(
            arrival_url,
            json={"qr_payload": room.json()["qr_payload"]}, headers=patient_headers,
        )
        assert result.status_code == 200
        assert result.json()["status"] == "WAITING"
        event = staff_socket.receive_json()
        assert event["event_type"] == "visit_progress.patient_signal"
        assert event["payload"]["progress_id"] == progress.id
        assert event["payload"]["signal"] == "ARRIVAL_CONFIRMED"
        assert staff_socket.receive_json()["event_type"] == "queue.updated"
        queues = client.get("/api/v1/queues", headers=doctor_headers).json()
        room_queue = next(queue for queue in queues if queue["service_point_id"] == "sp-internal")
        assert room_queue["waiting_patients"][0]["patient_arrived_at"] is not None

        visits = client.get("/api/v1/patients/me/visits", headers=patient_headers).json()
        assert visits[0]["progress_items"][0]["patient_arrived_at"] is not None
        db_session.get(Account, "acc-doctor-01").session_version += 1
        db_session.commit()
        from app.core.websocket import ws_manager

        client.portal.call(ws_manager.broadcast_event, "visit_progress.patient_signal", {"progress_id": progress.id})
        with pytest.raises(WebSocketDisconnect) as revoked:
            staff_socket.receive_json()
        assert revoked.value.code == 1008


@pytest.mark.asyncio
async def test_patient_confirms_arrival_without_starting_service(db_session):
    patient_account = Account(
        id="acc-patient-arrival", username="patient-arrival", hashed_password="x",
        full_name="Bệnh nhân mẫu", role="PATIENT", status="ACTIVE",
    )
    patient = Patient(
        id="pat-arrival", account_id=patient_account.id, full_name=patient_account.full_name,
        date_of_birth=date(1990, 1, 1), gender="OTHER", phone_number="0900000000",
    )
    visit = Visit(
        id="visit-arrival", visit_code="VK-ARRIVAL", display_code="VK-ARRIVAL",
        patient_id=patient.id, queue_number=1,
    )
    progress = VisitProgress(
        id="progress-arrival", visit_id=visit.id, exam_service_id="es-kham-noi",
        service_point_id="sp-internal", status="WAITING",
    )
    db_session.add_all([patient_account, patient, visit, progress])
    db_session.commit()
    code = make_arrival_code("SP-INT")

    result = await VisitService(db_session).confirm_patient_arrival(
        progress.id, patient_account.id, ArrivalConfirmationRequest(room_code=code)
    )
    assert result.patient_arrived_at is not None
    assert result.status == "WAITING"
    assert result.started_at is None
    assert result.completed_at is None

    with pytest.raises(ResourceNotFound):
        await VisitService(db_session).confirm_patient_arrival(
            progress.id, "acc-doctor-01", ArrivalConfirmationRequest(room_code=code)
        )


@pytest.mark.asyncio
async def test_patient_cannot_confirm_arrival_with_wrong_room_or_status(db_session):
    patient_account = Account(
        id="acc-patient-arrival-2", username="patient-arrival-2", hashed_password="x",
        full_name="Bệnh nhân mẫu", role="PATIENT", status="ACTIVE",
    )
    patient = Patient(
        id="pat-arrival-2", account_id=patient_account.id, full_name=patient_account.full_name,
        date_of_birth=date(1990, 1, 1), gender="OTHER", phone_number="0900000001",
    )
    visit = Visit(
        id="visit-arrival-2", visit_code="VK-ARRIVAL-2", display_code="VK-ARRIVAL-2",
        patient_id=patient.id, queue_number=2,
    )
    progress = VisitProgress(
        id="progress-arrival-2", visit_id=visit.id, exam_service_id="es-kham-noi",
        service_point_id="sp-internal", status="IN_PROGRESS",
    )
    db_session.add_all([patient_account, patient, visit, progress])
    db_session.commit()

    with pytest.raises(ConstraintViolation, match="đang chờ"):
        await VisitService(db_session).confirm_patient_arrival(
            progress.id, patient_account.id, ArrivalConfirmationRequest(room_code=make_arrival_code("SP-INT"))
        )
