from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base, get_db, get_utc_now
from app.core.exceptions import QueueFull
from app.core.security import create_access_token, get_password_hash
from app.main import app
from app.models import Account, Notification, Patient, ServicePoint, VisitProgress
from app.models.route import Route
from app.schemas.appointment import AppointmentCreate
from app.schemas.authorization import AuthorizationCreate
from app.schemas.clinical import (
    ConclusionCreate,
    ExamResultCreate,
    PrescriptionCreate,
    PrescriptionItemCreate,
)
from app.schemas.route import RouteDecisionRequest
from app.schemas.visit import StatusTransitionRequest, VisitCreateRequest
from app.services.appointment_service import AppointmentService
from app.services.auth_service import AuthService
from app.services.authorization_service import AuthorizationService
from app.services.clinical_service import ClinicalService
from app.services.notifications_service import NotificationsService
from app.services.order_service import OrderService
from app.services.route_service import RouteService
from app.services.visit_service import VisitService


def _create_extra_accounts(db_session):
    coord = Account(
        id="acc-coord-01",
        username="coord1",
        hashed_password="h",
        full_name="Thư Ký Test",
        role="COORDINATOR",
        status="ACTIVE",
    )
    pat_acc = Account(
        id="acc-patient-01",
        username="patient1",
        hashed_password="h",
        full_name="Trần Thị B",
        role="PATIENT",
        status="ACTIVE",
    )
    db_session.add_all([coord, pat_acc])
    patient = db_session.get(Patient, "pat-01")
    patient.account_id = pat_acc.id
    db_session.commit()
    return coord, pat_acc


def test_notification_api_owner_isolation_and_read_flow():
    """Kiểm tra API chuông thông báo, đếm chưa đọc, đánh dấu đọc và chặn truy cập chéo."""
    test_engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestSession = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)
    Base.metadata.create_all(bind=test_engine)
    session = TestSession()
    session.add_all(
        [
            Account(
                id="acc-doctor-01",
                username="doctor",
                hashed_password=get_password_hash("Doctor@123"),
                full_name="Bác Sĩ Test",
                role="DOCTOR",
                status="ACTIVE",
            ),
            Account(
                id="acc-patient-01",
                username="patient1",
                hashed_password="h",
                full_name="Trần Thị B",
                role="PATIENT",
                status="ACTIVE",
            ),
        ]
    )
    session.commit()

    svc = NotificationsService(session)
    doc_items = svc.dispatch_notifications(
        recipient_account_ids=["acc-doctor-01"],
        notification_type="RESULT_READY",
        title="Có kết quả mới",
        content="Kết quả xét nghiệm đã sẵn sàng.",
        severity="SUCCESS",
        related_entity_type="VISIT",
        related_entity_id="v-01",
        metadata={"visit_code": "VK-001", "patient_name": "Trần Thị B"},
    )
    pat_items = svc.dispatch_notifications(
        recipient_account_ids=["acc-patient-01"],
        notification_type="QUEUE_TURN",
        title="Đến lượt khám",
        content="Mời vào phòng 101.",
        severity="URGENT",
    )
    assert len(doc_items) == 1 and len(pat_items) == 1

    def override_get_db():
        yield session

    app.dependency_overrides[get_db] = override_get_db
    try:
        client = TestClient(app)
        unauth = client.get("/api/v1/notifications")
        assert unauth.status_code == 401

        doc_token = create_access_token("acc-doctor-01", "DOCTOR")
        headers = {"Authorization": f"Bearer {doc_token}"}

        list_res = client.get("/api/v1/notifications", headers=headers)
        assert list_res.status_code == 200
        body = list_res.json()
        assert body["total"] == 1
        assert body["unread_count"] == 1
        assert body["items"][0]["metadata"]["visit_code"] == "VK-001"

        # Truy cập thông báo của bệnh nhân phải bị chặn (404)
        cross_res = client.get(
            f"/api/v1/notifications/{pat_items[0].id}", headers=headers
        )
        assert cross_res.status_code == 404

        # Xem chi tiết & đánh dấu đã đọc
        detail_res = client.get(
            f"/api/v1/notifications/{doc_items[0].id}", headers=headers
        )
        assert detail_res.status_code == 200
        read_res = client.post(
            f"/api/v1/notifications/{doc_items[0].id}/read", headers=headers
        )
        assert read_res.status_code == 200
        assert read_res.json()["is_read"] is True

        unread_res = client.get("/api/v1/notifications/unread-count", headers=headers)
        assert unread_res.status_code == 200
        assert unread_res.json()["unread_count"] == 0

        # Bệnh nhân tự xem & đọc tất cả
        pat_token = create_access_token("acc-patient-01", "PATIENT")
        pat_headers = {"Authorization": f"Bearer {pat_token}"}
        read_all_res = client.post(
            "/api/v1/notifications/read-all", headers=pat_headers
        )
        assert read_all_res.status_code == 200
        assert read_all_res.json()["updated_count"] == 1
    finally:
        app.dependency_overrides.clear()
        session.close()
        Base.metadata.drop_all(bind=test_engine)


@pytest.mark.asyncio
async def test_visit_queue_turn_undo_and_queue_full_notifications(db_session):
    """Kiểm tra phát thông báo ở tiếp nhận, vào hàng đợi, đến lượt, hoàn thành, hoàn tác và đầy hàng đợi."""
    coord, pat_acc = _create_extra_accounts(db_session)
    coord.assigned_service_point_id = "sp-internal"
    db_session.commit()
    visit_svc = VisitService(db_session)

    visit = visit_svc.create_visit(
        VisitCreateRequest(
            patient_id="pat-01", visit_type="SYMPTOM_ORDER", is_priority=True
        ),
        creator_id=coord.id,
    )
    progress = VisitProgress(
        visit_id=visit.id,
        exam_service_id="es-kham-noi",
        service_point_id="sp-internal",
        status="NOT_STARTED",
        version=1,
    )
    db_session.add(progress)
    db_session.commit()
    db_session.refresh(progress)

    # NOT_STARTED -> WAITING -> IN_PROGRESS -> COMPLETED
    p1 = await visit_svc.update_progress_status(
        progress.id,
        StatusTransitionRequest(new_status="WAITING", expected_version=1),
        actor_id=coord.id,
    )
    p2 = await visit_svc.update_progress_status(
        p1.id,
        StatusTransitionRequest(new_status="IN_PROGRESS", expected_version=p1.version),
        actor_id="acc-doctor-01",
    )
    await visit_svc.undo_status_transition(p2.id, actor_id="acc-doctor-01")

    pat_types = [
        n.notification_type
        for n in db_session.query(Notification)
        .filter_by(recipient_account_id=pat_acc.id)
        .all()
    ]
    assert {
        "VISIT_CHECKED_IN",
        "QUEUE_ENTERED",
        "QUEUE_TURN",
        "PROGRESS_UNDONE",
    } <= set(pat_types)

    # Kiểm tra QueueFull phát thông báo QUEUE_FULL_ALERT cho Admin & nhân viên điểm dịch vụ
    sp = db_session.get(ServicePoint, "sp-internal")
    sp.queue_capacity = 1
    db_session.commit()
    extra_progress = VisitProgress(
        visit_id=visit.id,
        exam_service_id="es-kham-noi",
        service_point_id="sp-internal",
        status="NOT_STARTED",
        version=1,
    )
    db_session.add(extra_progress)
    db_session.commit()
    with pytest.raises(QueueFull):
        await visit_svc.update_progress_status(
            extra_progress.id,
            StatusTransitionRequest(new_status="WAITING", expected_version=1),
            actor_id=coord.id,
        )
    admin_alerts = (
        db_session.query(Notification)
        .filter_by(
            recipient_account_id="acc-admin-01", notification_type="QUEUE_FULL_ALERT"
        )
        .all()
    )
    assert len(admin_alerts) == 1


@pytest.mark.asyncio
async def test_clinical_order_route_authorization_and_profile_notifications(
    db_session, monkeypatch
):
    """Kiểm tra phát thông báo cho chỉ định BS, cận lâm sàng, lộ trình, lịch hẹn, ủy quyền và hồ sơ."""
    coord, pat_acc = _create_extra_accounts(db_session)
    visit_svc = VisitService(db_session)
    visit = visit_svc.create_visit(
        VisitCreateRequest(patient_id="pat-01", visit_type="SYMPTOM_ORDER"),
        creator_id=coord.id,
    )
    consult = VisitProgress(
        visit_id=visit.id,
        exam_service_id="es-kham-noi",
        service_point_id="sp-internal",
        status="IN_PROGRESS",
        performed_by_id="acc-doctor-01",
        version=2,
    )
    db_session.add(consult)
    db_session.commit()

    # Chỉ định bổ sung
    from app.models.service import ExamService

    extra_srv = ExamService(
        id="es-xn-test",
        code="DV-XN-TEST",
        name="Xét nghiệm máu",
        category="Xét nghiệm",
        default_service_point_id="sp-internal",
    )
    db_session.add(extra_srv)
    db_session.commit()
    created_orders = OrderService(db_session).order_services(
        visit.id, ["es-xn-test"], None, "acc-doctor-01"
    )
    assert len(created_orders) == 1

    # Kết quả CLS + đơn thuốc + kết luận
    clinical = ClinicalService(db_session)
    clinical.record_exam_result(
        ExamResultCreate(
            visit_progress_id=created_orders[0].id, result_content="Chỉ số bình thường."
        ),
        actor_id=coord.id,
    )
    created_orders[0].status = "COMPLETED"
    db_session.commit()

    clinical.create_prescription(
        PrescriptionCreate(
            visit_id=visit.id,
            doctor_advice="Uống đủ nước",
            items=[
                PrescriptionItemCreate(
                    drug_name="Vitamin C",
                    dosage="500mg",
                    unit="viên",
                    quantity=10,
                    usage_instructions="1 viên/ngày",
                )
            ],
        ),
        doctor_account_id="acc-doctor-01",
    )
    clinical.create_conclusion(
        ConclusionCreate(visit_id=visit.id, conclusion_text="Sức khỏe ổn định."),
        doctor_account_id="acc-doctor-01",
        current_progress=consult,
    )

    # Ủy quyền & Lịch hẹn
    auth_svc = AuthorizationService(db_session)
    auth = auth_svc.create_authorization(
        "acc-doctor-01",
        AuthorizationCreate(coordinator_id=coord.id, scope="Hỗ trợ tiếp nhận"),
    )
    auth_svc.accept_authorization(auth.id, coord.id)
    auth_svc.revoke_authorization(auth.id, "acc-doctor-01")

    appt = AppointmentService(db_session).create_appointment(
        AppointmentCreate(
            patient_id="pat-01",
            appointment_time=get_utc_now() + timedelta(days=3),
            appointment_type="FOLLOW_UP",
        )
    )
    AppointmentService(db_session).update_appointment_status(appt.id, "CONFIRMED")

    # Hồ sơ & Phân công
    auth_user_svc = AuthService(db_session)
    auth_user_svc.update_profile("acc-doctor-01", full_name="BS. Nguyễn Văn A (Mới)")
    req_id = auth_user_svc.list_profile_requests()[0]["id"]
    auth_user_svc.decide_profile_request(req_id, True, "acc-admin-01")
    auth_user_svc.assign_service_point("acc-doctor-01", "sp-reception", "acc-admin-01")

    # Lộ trình AI
    visit2 = visit_svc.create_visit(
        VisitCreateRequest(patient_id="pat-01", visit_type="SYMPTOM_ORDER"),
        creator_id=coord.id,
    )
    db_session.add(
        VisitProgress(
            visit_id=visit2.id,
            exam_service_id="es-kham-noi",
            service_point_id="sp-internal",
            status="NOT_STARTED",
            version=1,
        )
    )
    db_session.add(
        Route(
            visit_id=visit2.id,
            status="ACTIVE",
            version=1,
            estimated_total_duration_seconds=1200,
        )
    )
    db_session.commit()

    async def fake_infer(**kwargs):
        return {
            "estimated_total_duration_seconds": 600,
            "steps": [
                {
                    "service_id": "es-kham-noi",
                    "step_order": 1,
                    "estimated_wait_seconds": 0,
                    "estimated_service_seconds": 600,
                }
            ],
        }

    monkeypatch.setattr(
        "app.services.route_service.ai_client.infer_next_step_or_route", fake_infer
    )
    route_svc = RouteService(db_session)
    proposed = await route_svc.calculate_or_recalculate_route(
        visit2.visit_code, actor_id=pat_acc.id
    )
    route_svc.record_decision(
        proposed.id, RouteDecisionRequest(decision_type="ACCEPTED_NEW"), pat_acc.id
    )

    all_types = {n.notification_type for n in db_session.query(Notification).all()}
    expected_types = {
        "SERVICE_ORDERED",
        "RESULT_READY",
        "PRESCRIPTION_CREATED",
        "VISIT_CONCLUDED",
        "AUTHORIZATION_REQUESTED",
        "AUTHORIZATION_ACCEPTED",
        "AUTHORIZATION_REVOKED",
        "APPOINTMENT_CREATED",
        "APPOINTMENT_STATUS_CHANGED",
        "PROFILE_CHANGE_REQUESTED",
        "PROFILE_CHANGE_DECIDED",
        "SERVICE_POINT_ASSIGNED",
        "ROUTE_PROPOSED",
        "ROUTE_DECISION",
    }
    assert expected_types <= all_types
