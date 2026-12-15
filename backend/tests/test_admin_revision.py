"""Kiểm thử các quy tắc Admin được chốt ngày 21/11/2026."""

from secrets import token_urlsafe

import pytest
from conftest import verified_profile
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.v1.admin_router import router as admin_router
from app.api.v1.auth_router import router as auth_router
from app.core.database import get_db
from app.core.exceptions import AppException, app_exception_handler
from app.core.security import create_access_token
from app.models import (
    Account,
    Doctor,
    DoctorPracticeScope,
    Patient,
    Route,
    RouteDecision,
    RouteStep,
    ServicePoint,
    SystemLog,
    Visit,
    VisitProgress,
)

ADMIN = "acc-admin-01"
DOCTOR = "acc-doctor-01"


@pytest.fixture
def client(db_session):
    app = FastAPI()
    app.include_router(admin_router)
    app.include_router(auth_router)
    app.add_exception_handler(AppException, app_exception_handler)
    app.dependency_overrides[get_db] = lambda: db_session
    with TestClient(app) as result:
        result.headers["Authorization"] = (
            f"Bearer {create_access_token(ADMIN, 'SYSTEM_ADMIN')}"
        )
        yield result


def staff_payload(role="COORDINATOR", **extra):
    return {
        "username": token_urlsafe(10),
        "password": token_urlsafe(24),
        "full_name": "Nhân viên mẫu",
        "role": role,
        **extra,
    }


def test_split_accounts_and_patient_self_registration(client, db_session):
    payload = staff_payload(
        "PATIENT", date_of_birth="2000-01-01", gender="OTHER", phone_number="DEMO-PHONE"
    )
    assert client.post("/admin/accounts", json=payload).status_code == 403
    payload.pop("role")
    response = client.post("/auth/register-patient", json=payload)
    assert response.status_code == 201
    receipt = response.json()
    assert (
        client.post(
            "/auth/login",
            json={"username": payload["username"], "password": payload["password"]},
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/auth/verify",
            json={"challenge_id": receipt["id"], "code": receipt["demo_code"]},
        ).status_code
        == 200
    )
    patient_account = client.get(
        "/admin/patient-accounts", params={"search": payload["username"]}
    ).json()["items"][0]
    assert patient_account["public_code"].startswith("ID")
    patient = (
        db_session.query(Patient).filter_by(account_id=patient_account["id"]).one()
    )
    assert patient.public_code == patient_account["public_code"]
    staff = client.get("/admin/staff-accounts").json()["items"]
    patients = client.get("/admin/patient-accounts").json()["items"]
    assert all(
        row["role"] in {"DOCTOR", "COORDINATOR", "HOSPITAL_MANAGER"} for row in staff
    )
    assert [row["id"] for row in patients] == [patient_account["id"]]
    assert (
        client.post(
            "/auth/register-patient", json={**payload, "role": "SYSTEM_ADMIN"}
        ).status_code
        == 422
    )


@pytest.mark.parametrize("role", ["DOCTOR", "COORDINATOR"])
def test_lock_blocks_login_and_old_session_after_unlock(client, role):
    payload = staff_payload(
        role,
        specialty="Nội khoa",
        license_number="DEMO-CERT",
        degree_name="Bằng nội khoa",
    )
    created = client.post("/admin/accounts", json=payload).json()
    credentials = {"username": payload["username"], "password": payload["password"]}
    logged = client.post("/auth/login", json=credentials)
    assert logged.status_code == 200
    token = logged.json()["access_token"]
    assert (
        client.put(
            f"/admin/accounts/{created['id']}",
            json={
                "role": role,
                "status": "DISABLED",
                "disable_note": "Tạm khóa để kiểm thử",
            },
        ).status_code
        == 200
    )
    assert client.post("/auth/login", json=credentials).status_code == 403
    assert (
        client.get("/auth/me", headers={"Authorization": f"Bearer {token}"}).status_code
        == 401
    )
    assert (
        client.put(
            f"/admin/accounts/{created['id']}", json={"role": role, "status": "ACTIVE"}
        ).status_code
        == 200
    )
    assert (
        client.get("/auth/me", headers={"Authorization": f"Bearer {token}"}).status_code
        == 401
    )
    assert client.post("/auth/login", json=credentials).status_code == 200


def test_qualification_filters_and_rejects_assignment_outside_scope(client, db_session):
    payload = staff_payload(
        "DOCTOR",
        specialty="Nội khoa",
        license_number="DEMO-CERT",
        degree_name="Bằng nội khoa",
        professional_profile=verified_profile(db_session),
        transfer_reason="Phân công mẫu",
        assigned_service_point_id="sp-internal",
    )
    created = client.post("/admin/accounts", json=payload)
    assert created.status_code == 201
    account_id = created.json()["id"]
    assert created.json()["public_code"].startswith("BS")
    assert (
        client.get("/admin/eligible-doctors?service_point_id=sp-reception").json()[
            "total"
        ]
        == 0
    )
    eligible = client.get(
        "/admin/eligible-doctors?service_point_id=sp-internal"
    ).json()["items"]
    assert account_id in [row["id"] for row in eligible]
    assert (
        client.put(
            f"/admin/accounts/{account_id}",
            json={
                "role": "DOCTOR",
                "status": "ACTIVE",
                "assigned_service_point_id": "sp-reception",
            },
        ).status_code
        == 400
    )
    assert (
        client.put(
            f"/admin/accounts/{account_id}",
            json={"role": "COORDINATOR", "status": "ACTIVE"},
        ).status_code
        == 400
    )


def test_profile_stays_unchanged_until_approved_and_is_reviewed_once(
    client, db_session
):
    doctor = db_session.get(Account, DOCTOR)
    original = doctor.full_name
    headers = {"Authorization": f"Bearer {create_access_token(DOCTOR, 'DOCTOR')}"}
    response = client.post(
        "/auth/profile-requests", json={"full_name": "Tên đề nghị mẫu"}, headers=headers
    )
    assert response.status_code == 201
    request_id = response.json()["id"]
    db_session.refresh(doctor)
    assert doctor.full_name == original
    assert (
        client.get(
            "/admin/dashboard-stats",
            headers={
                "Authorization": "Bearer "
                + create_access_token("acc-manager-01", "HOSPITAL_MANAGER")
            },
        ).json()["pending_profile_changes"]
        == 1
    )
    assert (
        client.post(
            "/auth/profile-requests", json={"full_name": "Tên khác"}, headers=headers
        ).status_code
        == 400
    )
    assert (
        client.put(
            f"/admin/profile-requests/{request_id}",
            json={"decision": "APPROVED", "review_note": "Đã kiểm tra"},
            headers=headers,
        ).status_code
        == 403
    )
    assert (
        client.put(
            f"/admin/profile-requests/{request_id}",
            json={"decision": "APPROVED", "review_note": "Đã kiểm tra"},
        ).status_code
        == 200
    )
    db_session.refresh(doctor)
    assert doctor.full_name == "Tên đề nghị mẫu"
    assert client.get("/auth/me", headers=headers).status_code == 401
    assert (
        client.put(
            f"/admin/profile-requests/{request_id}",
            json={"decision": "REJECTED", "review_note": "Lặp lại"},
        ).status_code
        == 400
    )
    assert (
        db_session.query(SystemLog).filter_by(action_type="PROFILE_REVIEW").count() == 1
    )


def test_rejection_preserves_profile_and_allows_new_request(client, db_session):
    headers = {"Authorization": f"Bearer {create_access_token(DOCTOR, 'DOCTOR')}"}
    original = db_session.get(Account, DOCTOR).full_name
    request_id = client.post(
        "/auth/profile-requests", json={"full_name": "Tên bị từ chối"}, headers=headers
    ).json()["id"]
    assert (
        client.put(
            f"/admin/profile-requests/{request_id}",
            json={"decision": "REJECTED", "review_note": "Chưa đúng hồ sơ"},
        ).status_code
        == 200
    )
    assert db_session.get(Account, DOCTOR).full_name == original
    assert (
        client.post(
            "/auth/profile-requests",
            json={"full_name": "Tên đề nghị lần hai"},
            headers=headers,
        ).status_code
        == 201
    )
    assert len(client.get("/auth/profile-requests", headers=headers).json()) == 2


def test_public_codes_are_stable_across_lock_and_new_accounts(client):
    first = client.post("/admin/accounts", json=staff_payload()).json()
    second = client.post("/admin/accounts", json=staff_payload()).json()
    assert first["public_code"].startswith("DPS")
    assert int(second["public_code"][3:]) == int(first["public_code"][3:]) + 1
    locked = client.put(
        f"/admin/accounts/{first['id']}",
        json={
            "role": "COORDINATOR",
            "status": "DISABLED",
            "disable_note": "Tạm khóa để kiểm thử",
        },
    ).json()
    assert locked["public_code"] == first["public_code"]
    assert (
        client.get(
            "/admin/staff-accounts", params={"search": first["public_code"]}
        ).json()["total"]
        == 1
    )


def test_lock_and_unlock_do_not_require_an_active_assigned_room(client, db_session):
    payload = staff_payload(assigned_service_point_id="sp-reception")
    account = client.post("/admin/accounts", json=payload).json()
    db_session.get(ServicePoint, "sp-reception").status = "DISABLED"
    db_session.commit()
    for status in ["DISABLED", "ACTIVE"]:
        response = client.put(
            f"/admin/accounts/{account['id']}",
            json={
                "role": "COORDINATOR",
                "status": status,
                "disable_note": "Kiểm thử khóa và mở lại",
            },
        )
        assert response.status_code == 200
        assert response.json()["status"] == status


def test_admin_can_complete_legacy_doctor_profile_before_assignment(client, db_session):
    response = client.put(
        f"/admin/accounts/{DOCTOR}",
        json={
            "role": "DOCTOR",
            "status": "ACTIVE",
            "specialty": "Nội khoa",
            "license_number": "DEMO-CERT",
            "degree_name": "Bằng nội khoa mẫu",
            "professional_profile": verified_profile(db_session),
            "transfer_reason": "Phân công mẫu",
            "assigned_service_point_id": "sp-internal",
        },
    )
    assert response.status_code == 200
    assert db_session.get(Doctor, DOCTOR).degree_name == "Bằng nội khoa mẫu"
    assert db_session.get(DoctorPracticeScope, (DOCTOR, "sp-internal")) is not None


@pytest.mark.asyncio
async def test_journey_retains_doctor_when_coordinator_completes_service(
    client, db_session
):
    from app.schemas.visit import StatusTransitionRequest
    from app.services.visit_service import VisitService

    doctor = client.post(
        "/admin/accounts",
        json=staff_payload(
            "DOCTOR",
            specialty="Nội khoa",
            license_number="DEMO-CERT",
            degree_name="Bằng nội khoa mẫu",
            professional_profile=verified_profile(db_session),
            transfer_reason="Phân công mẫu",
        ),
    ).json()
    coordinator = client.post("/admin/accounts", json=staff_payload()).json()
    visit = Visit(patient_id="pat-01", visit_code="REVISION-VISIT", queue_number=1)
    db_session.add(visit)
    db_session.flush()
    progress = VisitProgress(
        visit_id=visit.id,
        exam_service_id="es-kham-noi",
        service_point_id="sp-internal",
        status="WAITING",
        version=1,
    )
    db_session.add(progress)
    db_session.commit()
    service = VisitService(db_session)
    await service.update_progress_status(
        progress.id,
        StatusTransitionRequest(
            new_status="IN_PROGRESS",
            expected_version=1,
        ),
        actor_id=doctor["id"],
    )
    await service.update_progress_status(
        progress.id,
        StatusTransitionRequest(
            new_status="COMPLETED",
            expected_version=2,
        ),
        actor_id=coordinator["id"],
    )
    detail = client.get(
        f"/admin/visits/{visit.id}",
        headers={
            "Authorization": "Bearer "
            + create_access_token("acc-manager-01", "HOSPITAL_MANAGER")
        },
    ).json()
    assert detail["progress"][0]["doctor_code"] == doctor["public_code"]
    assert detail["progress"][0]["doctor_name"] == doctor["full_name"]
    assert detail["progress"][0]["performed_by_id"] == coordinator["id"]
    assert detail["progress"][0]["department_name"] == "Phòng Khám Nội"
    assert (
        detail["visit"]["patient_code"] == db_session.get(Patient, "pat-01").public_code
    )


def test_decision_details_include_actor_patient_and_ordered_services(
    client, db_session
):
    coordinator = client.post("/admin/accounts", json=staff_payload()).json()
    visit = Visit(patient_id="pat-01", visit_code="REVISION-ROUTE", queue_number=1)
    db_session.add(visit)
    db_session.flush()
    route = Route(visit_id=visit.id, version=1)
    db_session.add(route)
    db_session.flush()
    for position in [2, 1]:
        progress = VisitProgress(
            visit_id=visit.id,
            exam_service_id="es-kham-noi",
            service_point_id="sp-internal",
            status="NOT_STARTED",
        )
        db_session.add(progress)
        db_session.flush()
        db_session.add(
            RouteStep(
                route_id=route.id, visit_progress_id=progress.id, step_order=position
            )
        )
    decision = RouteDecision(
        route_id=route.id,
        visit_id=visit.id,
        decision_type="ACCEPTED_NEW",
        decided_by_id=coordinator["id"],
        is_proxy_action=True,
    )
    db_session.add(decision)
    db_session.commit()
    assert (
        client.get(
            "/admin/decisions?search=REVISION-ROUTE",
            headers={
                "Authorization": "Bearer "
                + create_access_token("acc-manager-01", "HOSPITAL_MANAGER")
            },
        ).json()["total"]
        == 1
    )
    assert (
        client.get(
            "/admin/decisions?search=UNKNOWN-VISIT",
            headers={
                "Authorization": "Bearer "
                + create_access_token("acc-manager-01", "HOSPITAL_MANAGER")
            },
        ).json()["total"]
        == 0
    )
    detail = client.get(
        f"/admin/decisions/{decision.id}",
        headers={
            "Authorization": "Bearer "
            + create_access_token("acc-manager-01", "HOSPITAL_MANAGER")
        },
    ).json()
    assert detail["visit_code"] == visit.visit_code
    listed = client.get(
        "/admin/decisions",
        headers={
            "Authorization": "Bearer "
            + create_access_token("acc-manager-01", "HOSPITAL_MANAGER")
        },
    ).json()["items"]
    assert (
        next(r for r in listed if r["id"] == decision.id)["visit_id_label"]
        == visit.display_code
    )
    assert detail["decided_by_name"] == coordinator["full_name"]
    assert detail["decided_by_code"] == coordinator["public_code"]
    assert detail["patient_name"] == db_session.get(Patient, "pat-01").full_name
    assert detail["patient_code"] == db_session.get(Patient, "pat-01").public_code
    assert [step["step_order"] for step in detail["route"]["steps"]] == [1, 2]
    assert all(
        step["service_name"] == "Khám Nội Tổng Quát"
        and step["department_name"] == "Phòng Khám Nội"
        for step in detail["route"]["steps"]
    )


def test_approved_degree_change_requires_scope_reverification(client, db_session):
    doctor = client.post(
        "/admin/accounts",
        json=staff_payload(
            "DOCTOR",
            specialty="Nội khoa",
            license_number="DEMO-CERT",
            degree_name="Bằng mẫu cũ",
            professional_profile=verified_profile(db_session),
            transfer_reason="Phân công mẫu",
            assigned_service_point_id="sp-internal",
        ),
    ).json()
    headers = {"Authorization": f"Bearer {create_access_token(doctor['id'], 'DOCTOR')}"}
    request = client.post(
        "/auth/profile-requests",
        headers=headers,
        json={"full_name": doctor["full_name"], "degree_name": "Bằng mẫu mới"},
    ).json()
    assert (
        client.put(
            f"/admin/profile-requests/{request['id']}",
            json={
                "decision": "APPROVED",
                "review_note": "Đã kiểm tra bằng mới",
            },
        ).status_code
        == 200
    )
    assert doctor["id"] not in [
        row["id"]
        for row in client.get(
            "/admin/eligible-doctors?service_point_id=sp-internal",
        ).json()["items"]
    ]
    assert (
        client.put(
            f"/admin/accounts/{doctor['id']}",
            json={
                "role": "DOCTOR",
                "status": "ACTIVE",
                "assigned_service_point_id": "sp-reception",
                "transfer_reason": "Yêu cầu chuyển mẫu",
            },
        ).status_code
        == 400
    )
    rows = client.get(
        "/admin/staff-accounts", params={"search": doctor["public_code"]}
    ).json()["items"]
    assert rows[0]["degree_name"] == "Bằng mẫu mới"
    assert rows[0]["assigned_service_point_id"] == "sp-internal"
    assert (
        client.get(f"/admin/doctors/{doctor['id']}/professional-profile").json()[
            "license_status"
        ]
        == "PENDING"
    )


def test_approval_does_not_overwrite_profile_changed_since_submission(
    client, db_session
):
    headers = {"Authorization": f"Bearer {create_access_token(DOCTOR, 'DOCTOR')}"}
    request = client.post(
        "/auth/profile-requests", headers=headers, json={"full_name": "Tên đề nghị"}
    ).json()
    assert (
        client.put(
            f"/admin/accounts/{DOCTOR}",
            json={
                "role": "DOCTOR",
                "status": "ACTIVE",
                "full_name": "Tên đã được xác minh",
            },
        ).status_code
        == 200
    )
    assert (
        client.put(
            f"/admin/profile-requests/{request['id']}",
            json={
                "decision": "APPROVED",
                "review_note": "Duyệt dữ liệu cũ",
            },
        ).status_code
        == 400
    )
    assert db_session.get(Account, DOCTOR).full_name == "Tên đã được xác minh"
