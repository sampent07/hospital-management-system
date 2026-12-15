"""Kiểm thử bổ sung theo ADM-01–18, chỉ dùng CSDL độc lập và dữ liệu mẫu."""

from datetime import UTC, date, datetime, timedelta
from secrets import token_urlsafe

import pytest
from conftest import verified_profile
from fastapi import FastAPI
from fastapi.testclient import TestClient
from httpx import Response

from app.api.v1.admin_router import router
from app.core.database import get_db
from app.core.exceptions import AppException, app_exception_handler
from app.core.security import create_access_token, verify_password
from app.models import Account, Patient, StaffMember, SystemLog, Visit, VisitProgress
from app.schemas.admin import AccountCreate, AccountUpdate
from app.schemas.auth import RegisterPatientRequest
from app.services.admin_service import AdminService
from app.services.auth_service import AuthService

ADMIN = "acc-admin-01"
DOCTOR = "acc-doctor-01"


@pytest.fixture
def admin_client(db_session):
    app = FastAPI()
    app.include_router(router)
    from app.api.v1.auth_router import router as auth_router

    app.include_router(auth_router)
    app.add_exception_handler(AppException, app_exception_handler)
    app.dependency_overrides[get_db] = lambda: db_session
    with TestClient(app) as client:
        client.headers["Authorization"] = (
            f"Bearer {create_access_token(ADMIN, 'SYSTEM_ADMIN')}"
        )
        yield client


def account_payload(**overrides):
    return {
        "username": "new-sample",
        "full_name": "Nhân viên mẫu",
        "role": "COORDINATOR",
        "password": token_urlsafe(24),
        "assigned_service_point_id": "sp-reception",
        **overrides,
    }


def create_for_role(client, payload, db_session):
    if payload["role"] == "PATIENT":
        keys = (
            "username",
            "password",
            "full_name",
            "date_of_birth",
            "gender",
            "phone_number",
        )
        response = client.post(
            "/auth/register-patient", json={key: payload[key] for key in keys}
        )
        assert response.status_code == 201
        assert (
            client.post(
                "/auth/login",
                json={"username": payload["username"], "password": payload["password"]},
            ).status_code
            == 403
        )
        receipt = response.json()
        verified = client.post(
            "/auth/verify",
            json={"challenge_id": receipt["id"], "code": receipt["demo_code"]},
        )
        assert verified.status_code == 200, verified.text
        account = (
            db_session.query(Account).filter_by(username=payload["username"]).one()
        )
        return Response(
            201, json={"id": account.id, "public_code": account.public_code}
        )
    return client.post("/admin/accounts", json=payload)


def test_adm02_create_account_audits_without_credentials(admin_client, db_session):
    payload = account_payload()
    response = admin_client.post("/admin/accounts", json=payload)
    assert response.status_code == 201
    account = db_session.get(Account, response.json()["id"])
    assert verify_password(payload["password"], account.hashed_password)
    assert db_session.get(StaffMember, account.id).staff_type == "COORDINATOR"
    log = db_session.query(SystemLog).one()
    assert log.actor_id == ADMIN and log.action_type == "ACCOUNT_CREATE"
    assert payload["password"] not in response.text + str(log.details)
    assert "hashed_password" not in response.text
    duplicate = admin_client.post("/admin/accounts", json=payload)
    assert duplicate.status_code == 409
    assert db_session.query(SystemLog).count() == 1


def test_adm02_patient_requires_profile(admin_client, db_session):
    payload = account_payload(role="PATIENT", assigned_service_point_id=None)
    assert admin_client.post("/admin/accounts", json=payload).status_code == 422
    payload.update(
        date_of_birth="1995-05-01", gender="OTHER", phone_number="DEMO-PATIENT"
    )
    response = admin_client.post("/admin/accounts", json=payload)
    assert response.status_code == 403
    patient = AuthService(db_session).register_patient(
        RegisterPatientRequest(
            **{
                key: payload[key]
                for key in (
                    "username",
                    "full_name",
                    "password",
                    "date_of_birth",
                    "gender",
                    "phone_number",
                )
            }
        )
    )
    assert db_session.query(Patient).filter_by(
        account_id=patient.id
    ).one().date_of_birth == date(1995, 5, 1)


@pytest.mark.parametrize(
    "source, target",
    [
        ("PATIENT", "DOCTOR"),
        ("PATIENT", "COORDINATOR"),
        ("DOCTOR", "PATIENT"),
        ("COORDINATOR", "PATIENT"),
    ],
)
def test_account_role_cannot_cross_patient_staff_boundary(
    admin_client, db_session, source, target
):
    payload = account_payload(
        role=source,
        assigned_service_point_id=None,
        date_of_birth="1995-05-01",
        gender="OTHER",
        phone_number="DEMO-ROLE",
        specialty="Chuyên khoa mẫu",
        license_number="DEMO-ROLE",
    )
    created = create_for_role(admin_client, payload, db_session)
    assert created.status_code == 201
    account_id = created.json()["id"]
    version = db_session.get(Account, account_id).session_version
    log_count = db_session.query(SystemLog).count()
    response = admin_client.put(
        f"/admin/accounts/{account_id}",
        json={
            "role": target,
            "status": "ACTIVE",
            "assigned_service_point_id": None,
            "specialty": "Chuyên khoa mẫu",
            "license_number": "DEMO-ROLE",
        },
    )
    assert response.status_code == 400
    db_session.expire_all()
    account = db_session.get(Account, account_id)
    assert account.role == source and account.session_version == version
    assert db_session.query(SystemLog).count() == log_count


def test_patient_can_edit_name_while_role_and_identity_stay_fixed(
    admin_client, db_session
):
    created = create_for_role(
        admin_client,
        account_payload(
            role="PATIENT",
            assigned_service_point_id=None,
            date_of_birth="1995-05-01",
            gender="OTHER",
            phone_number="DEMO-FIXED",
        ),
        db_session,
    )
    assert created.status_code == 201
    account_id = created.json()["id"]
    patient_id = (
        db_session.query(Patient).filter(Patient.account_id == account_id).one().id
    )
    response = admin_client.put(
        f"/admin/accounts/{account_id}",
        json={
            "role": "PATIENT",
            "status": "ACTIVE",
            "full_name": "Bệnh nhân mẫu cập nhật",
        },
    )
    assert response.status_code == 200
    assert response.json()["id"] == account_id
    assert response.json()["role"] == "PATIENT"
    patient = db_session.get(Patient, patient_id)
    assert patient.account_id == account_id
    assert patient.full_name == "Bệnh nhân mẫu cập nhật"


def test_staff_cannot_switch_roles_and_identity_is_preserved(admin_client, db_session):
    created = admin_client.post(
        "/admin/accounts", json=account_payload(employee_code="DEMO-FIXED")
    )
    assert created.status_code == 201
    account_id = created.json()["id"]
    version = db_session.get(Account, account_id).session_version
    for role in ("DOCTOR",):
        response = admin_client.put(
            f"/admin/accounts/{account_id}",
            json={
                "role": role,
                "status": "ACTIVE",
                "specialty": "Chuyên khoa mẫu",
                "license_number": "DEMO-LICENSE",
            },
        )
        assert response.status_code == 400
        assert db_session.get(Account, account_id).role == "COORDINATOR"
        assert db_session.get(StaffMember, account_id).staff_type == "COORDINATOR"
        assert db_session.get(Account, account_id).session_version == version


@pytest.mark.parametrize("role", ["PATIENT", "DOCTOR", "COORDINATOR"])
def test_account_ids_are_unique_searchable_and_not_editable(
    admin_client, db_session, role
):
    from uuid import UUID, uuid4

    created = create_for_role(
        admin_client,
        account_payload(
            role=role,
            assigned_service_point_id=None,
            date_of_birth="1995-05-01",
            gender="OTHER",
            phone_number="DEMO-ID",
            specialty="Chuyên khoa mẫu",
            license_number="DEMO-ID",
        ),
        db_session,
    )
    assert created.status_code == 201
    account_id = created.json()["id"]
    assert str(UUID(account_id)) == account_id
    result = admin_client.get("/admin/accounts", params={"search": account_id}).json()
    assert result["total"] == 1 and result["items"][0]["id"] == account_id
    response = admin_client.put(
        f"/admin/accounts/{account_id}",
        json={
            "role": role,
            "status": "ACTIVE",
            "id": str(uuid4()),
        },
    )
    assert response.status_code == 422
    assert db_session.get(Account, account_id).role == role


def test_adm02_staff_cannot_create_accounts(admin_client):
    response = admin_client.post(
        "/admin/accounts",
        json=account_payload(),
        headers={"Authorization": f"Bearer {create_access_token(DOCTOR, 'DOCTOR')}"},
    )
    assert response.status_code == 403


def test_adm02_doctor_creation_requires_and_saves_profile(admin_client, db_session):
    from app.models import Doctor

    payload = account_payload(role="DOCTOR", assigned_service_point_id="sp-internal")
    assert admin_client.post("/admin/accounts", json=payload).status_code == 422
    payload.update(
        specialty="Nội tổng quát mẫu",
        license_number="DEMO-LICENSE",
        degree_name="Bằng nội khoa mẫu",
        professional_profile=verified_profile(db_session),
        transfer_reason="Phân công mẫu",
    )
    response = admin_client.post("/admin/accounts", json=payload)
    assert response.status_code == 201
    doctor = db_session.get(Doctor, response.json()["id"])
    assert doctor.specialty == payload["specialty"]
    assert doctor.license_number == payload["license_number"]


def test_adm03_switch_to_doctor_requires_profile(db_session):
    from app.core.exceptions import ConstraintViolation
    from app.models import Doctor

    service = AdminService(db_session)
    account = service.create_account(AccountCreate(**account_payload()), ADMIN)
    with pytest.raises(ConstraintViolation):
        service.update_account(
            account.id, AccountUpdate(role="DOCTOR", status="ACTIVE"), ADMIN
        )
    assert db_session.get(Account, account.id).role == "COORDINATOR"
    with pytest.raises(ConstraintViolation):
        service.update_account(
            account.id,
            AccountUpdate(
                role="DOCTOR",
                status="ACTIVE",
                specialty="Chuyên khoa mẫu",
                license_number="DEMO-LICENSE",
            ),
            ADMIN,
        )
    assert db_session.get(Doctor, account.id) is None
    assert db_session.get(StaffMember, account.id).staff_type == "COORDINATOR"


@pytest.mark.parametrize("role, expected", [("SYSTEM_ADMIN", 422), ("PATIENT", 403)])
def test_adm03_rejects_assignment_for_nonoperational_roles(
    admin_client, role, expected
):
    payload = account_payload(
        role=role,
        date_of_birth="1995-05-01",
        gender="OTHER",
        phone_number="DEMO-PATIENT",
    )
    assert admin_client.post("/admin/accounts", json=payload).status_code == expected


@pytest.mark.parametrize("replacement", ["CHANGED-CODE", None, ""])
def test_employee_code_cannot_be_changed_or_cleared(
    admin_client, db_session, replacement
):
    doctor = db_session.get(Account, DOCTOR)
    doctor.employee_code = "DEMO-FIXED"
    db_session.commit()
    response = admin_client.put(
        f"/admin/accounts/{DOCTOR}",
        json={"role": "DOCTOR", "status": "ACTIVE", "employee_code": replacement},
    )
    assert response.status_code == 422
    db_session.refresh(doctor)
    assert doctor.employee_code == "DEMO-FIXED"
    assert doctor.session_version == 0
    assert db_session.query(SystemLog).count() == 0
    response = admin_client.put(
        f"/admin/accounts/{DOCTOR}",
        json={"role": "DOCTOR", "status": "ACTIVE", "full_name": "Tên mẫu mới"},
    )
    assert response.status_code == 200
    db_session.refresh(doctor)
    assert doctor.employee_code == "DEMO-FIXED"
    assert doctor.full_name == "Tên mẫu mới"


def test_admins_excluded_from_management_but_retained_in_audit(
    admin_client, db_session
):
    second_admin = Account(
        username="another-admin",
        full_name="Admin mẫu thứ hai",
        role="SYSTEM_ADMIN",
        status="DISABLED",
        hashed_password="unused",
    )
    db_session.add(second_admin)
    db_session.add(
        SystemLog(
            actor_id=ADMIN,
            action_type="LOGIN",
            target_type="accounts",
            target_id=ADMIN,
            details={},
        )
    )
    db_session.commit()
    listing = admin_client.get("/admin/accounts?page_size=1").json()
    assert listing["total"] == 2
    assert len(listing["items"]) == 1
    assert listing["items"][0]["role"] in {"DOCTOR", "HOSPITAL_MANAGER"}
    assert admin_client.get("/admin/accounts?role=SYSTEM_ADMIN").json()["total"] == 0
    assert admin_client.get("/admin/accounts?search=admin").json()["total"] == 0
    for target in (ADMIN, second_admin.id):
        for status in ("ACTIVE", "DISABLED", "DELETED"):
            response = admin_client.put(
                f"/admin/accounts/{target}",
                json={"role": "COORDINATOR", "status": status},
            )
            assert response.status_code == 403
        db_session.refresh(db_session.get(Account, target))
        assert db_session.get(Account, target).role == "SYSTEM_ADMIN"
        assert db_session.get(Account, target).session_version == 0
    actors = admin_client.get("/admin/log-actors").json()["items"]
    assert actors == [
        {"id": ADMIN, "full_name": db_session.get(Account, ADMIN).full_name}
    ]
    assert admin_client.get(f"/admin/logs?actor_id={ADMIN}").json()["total"] == 1
    assert db_session.query(SystemLog).count() == 1


def test_personnel_controls_cannot_create_or_promote_admin(admin_client, db_session):
    assert (
        admin_client.post(
            "/admin/accounts",
            json=account_payload(role="SYSTEM_ADMIN", assigned_service_point_id=None),
        ).status_code
        == 422
    )
    assert (
        admin_client.put(
            f"/admin/accounts/{DOCTOR}",
            json={"role": "SYSTEM_ADMIN", "status": "ACTIVE"},
        ).status_code
        == 422
    )
    assert db_session.get(Account, DOCTOR).role == "DOCTOR"
    assert db_session.query(Account).count() == 3
    assert db_session.query(SystemLog).count() == 0


def test_dashboard_summary_excludes_admin_and_handles_empty_period(
    admin_client, db_session
):
    for role in ("SYSTEM_ADMIN", "PATIENT", "DOCTOR", "COORDINATOR"):
        db_session.add(
            Account(
                username=f"pending-{role}",
                full_name="Dữ liệu mẫu",
                role=role,
                status="PENDING",
                hashed_password="unused",
            )
        )
    db_session.commit()
    data = admin_client.get(
        "/admin/dashboard-stats?start_date=2026-11-17&end_date=2026-11-17",
        headers={
            "Authorization": "Bearer "
            + create_access_token("acc-manager-01", "HOSPITAL_MANAGER")
        },
    ).json()
    assert data["active_staff"] == 1
    assert data["pending_profile_changes"] == 0
    assert data["completion_rate"] == 0
    assert (
        data["waiting_patients"] == data["serving_patients"] == data["full_points"] == 0
    )
    assert len(data["visit_statuses"]) == 4
    assert all(row["count"] == row["percentage"] == 0 for row in data["visit_statuses"])


def test_dashboard_distribution_and_queues_follow_selected_day(
    admin_client, db_session
):
    from app.models import ServicePoint

    moment = datetime(2026, 11, 17, 1, tzinfo=UTC)
    add_visit(db_session, "DONE", moment)
    add_visit(db_session, "CURRENT", moment, status="IN_PROGRESS")
    old = add_visit(
        db_session, "OLD-WAIT", moment - timedelta(days=1), status="IN_PROGRESS"
    )
    old.progress_items[0].status = "WAITING"
    old.progress_items[0].started_at = None
    db_session.get(ServicePoint, "sp-internal").queue_capacity = 1
    db_session.commit()
    data = admin_client.get(
        "/admin/dashboard-stats?start_date=2026-11-17&end_date=2026-11-17&service_point_id=sp-internal",
        headers={
            "Authorization": "Bearer "
            + create_access_token("acc-manager-01", "HOSPITAL_MANAGER")
        },
    ).json()
    assert data["total_visits"] == 2
    assert data["completion_rate"] == 50
    assert data["visit_statuses"][:2] == [
        {"status": "COMPLETED", "count": 1, "percentage": 50},
        {"status": "IN_PROGRESS", "count": 1, "percentage": 50},
    ]
    assert data["waiting_patients"] == data["full_points"] == 0
    assert data["serving_patients"] == 1
    assert data["queues"][0]["occupancy_percent"] == 0
    previous = admin_client.get(
        "/admin/dashboard-stats?start_date=2026-11-16&end_date=2026-11-16&service_point_id=sp-internal",
        headers={
            "Authorization": "Bearer "
            + create_access_token("acc-manager-01", "HOSPITAL_MANAGER")
        },
    ).json()
    assert (
        previous["total_visits"]
        == previous["waiting_patients"]
        == previous["full_points"]
        == 1
    )
    assert previous["serving_patients"] == 0


def test_adm02_combined_role_point_status_filters(admin_client, db_session):
    account = AdminService(db_session).create_account(
        AccountCreate(**account_payload()), ADMIN
    )
    response = admin_client.get(
        "/admin/accounts",
        params={
            "role": "COORDINATOR",
            "service_point_id": "sp-reception",
            "status": "ACTIVE",
            "search": "new-",
        },
    )
    assert response.status_code == 200
    assert [row["id"] for row in response.json()["items"]] == [account.id]
    assert admin_client.get("/admin/accounts?role=INVALID").status_code == 422


def test_adm02_edits_name_and_preserves_omitted_assignment(db_session):
    service = AdminService(db_session)
    row = service.create_account(AccountCreate(**account_payload()), ADMIN)
    service.update_account(
        row.id,
        AccountUpdate(
            role="COORDINATOR", status="ACTIVE", full_name="Tên mẫu cập nhật"
        ),
        ADMIN,
    )
    assert row.full_name == "Tên mẫu cập nhật"
    assert row.assigned_service_point_id == "sp-reception"
    assert row.session_version == 1


def add_visit(db_session, code, moment, point="sp-internal", status="COMPLETED"):
    visit = Visit(
        visit_code=code,
        patient_id="pat-01",
        queue_number=1,
        check_in_at=moment,
        completed_at=moment + timedelta(minutes=30) if status == "COMPLETED" else None,
        status=status,
    )
    db_session.add(visit)
    db_session.flush()
    progress = VisitProgress(
        visit_id=visit.id,
        exam_service_id="es-kham-noi",
        service_point_id=point,
        status=status,
        queued_at=moment,
        started_at=moment + timedelta(minutes=10),
        completed_at=visit.completed_at,
        performed_by_id=DOCTOR,
    )
    db_session.add(progress)
    db_session.commit()
    return visit


def test_adm05_deletion_blocks_unfinished_work_and_preserves_history(
    admin_client, db_session
):
    visit = add_visit(
        db_session,
        "ONGOING",
        datetime(2026, 11, 17, 1, tzinfo=UTC),
        status="IN_PROGRESS",
    )
    payload = {
        "role": "DOCTOR",
        "status": "DELETED",
        "disable_note": "Kết thúc công tác mẫu",
    }
    assert (
        admin_client.put(f"/admin/accounts/{DOCTOR}", json=payload).status_code == 400
    )
    assert db_session.get(Account, DOCTOR).status == "ACTIVE"
    progress = visit.progress_items[0]
    progress.status = "COMPLETED"
    db_session.commit()
    assert (
        admin_client.put(f"/admin/accounts/{DOCTOR}", json=payload).status_code == 200
    )
    assert db_session.get(Account, DOCTOR).status == "DELETED"
    assert db_session.get(VisitProgress, progress.id).performed_by_id == DOCTOR
    assert db_session.query(SystemLog).count() == 1


def test_adm14_15_point_filter_does_not_duplicate_visits(admin_client, db_session):
    moment = datetime(2026, 11, 17, 1, tzinfo=UTC)
    first = add_visit(db_session, "POINT-A", moment)
    add_visit(db_session, "POINT-B", moment, point="sp-reception")
    db_session.add(
        VisitProgress(
            visit_id=first.id,
            exam_service_id="es-kham-noi",
            service_point_id="sp-internal",
            status="NOT_STARTED",
        )
    )
    db_session.commit()
    response = admin_client.get(
        "/admin/dashboard-stats",
        params={
            "start_date": "2026-11-17",
            "end_date": "2026-11-17",
            "service_point_id": "sp-internal",
        },
        headers={
            "Authorization": "Bearer "
            + create_access_token("acc-manager-01", "HOSPITAL_MANAGER")
        },
    )
    assert response.status_code == 200
    data = response.json()
    assert (
        data["total_visits"]
        == data["completed_visits"]
        == data["trend"][0]["total"]
        == 1
    )
    assert data["avg_wait_minutes"] == 10
    assert data["avg_stay_minutes"] == 30
    assert len(data["queues"]) == 1 and data["queues"][0]["completed_count"] == 1


def test_adm16_export_uses_same_filter_and_rejects_empty(admin_client, db_session):
    add_visit(db_session, "REPORT", datetime(2026, 11, 17, 1, tzinfo=UTC))
    params = {
        "start_date": "2026-11-17",
        "end_date": "2026-11-17",
        "service_point_id": "sp-internal",
    }
    response = admin_client.get(
        "/admin/reports.csv",
        params=params,
        headers={
            "Authorization": "Bearer "
            + create_access_token("acc-manager-01", "HOSPITAL_MANAGER")
        },
    )
    assert response.status_code == 200
    assert "2026-11-17,1,1" in response.text
    assert "sp-internal" in response.text and "REPORT" not in response.text
    params["service_point_id"] = "sp-reception"
    assert (
        admin_client.get(
            "/admin/reports.csv",
            params=params,
            headers={
                "Authorization": "Bearer "
                + create_access_token("acc-manager-01", "HOSPITAL_MANAGER")
            },
        ).status_code
        == 400
    )


def test_adm17_filtered_visit_detail_is_readonly(admin_client, db_session):
    visit = add_visit(db_session, "READONLY", datetime(2026, 11, 17, 1, tzinfo=UTC))
    rows = admin_client.get(
        "/admin/visits?service_point_id=sp-internal",
        headers={
            "Authorization": "Bearer "
            + create_access_token("acc-manager-01", "HOSPITAL_MANAGER")
        },
    ).json()
    assert rows["total"] == 1
    detail = admin_client.get(
        f"/admin/visits/{visit.id}",
        headers={
            "Authorization": "Bearer "
            + create_access_token("acc-manager-01", "HOSPITAL_MANAGER")
        },
    )
    assert detail.status_code == 200 and len(detail.json()["progress"]) == 1
    assert db_session.query(SystemLog).count() == 0
    assert (
        admin_client.get(
            "/admin/visits?service_point_id=sp-reception",
            headers={
                "Authorization": "Bearer "
                + create_access_token("acc-manager-01", "HOSPITAL_MANAGER")
            },
        ).json()["total"]
        == 0
    )


def test_adm18_log_filters_use_facility_day_and_actor(admin_client, db_session):
    for actor, action, moment in [
        (ADMIN, "UPDATE", datetime(2026, 11, 16, 17, tzinfo=UTC)),
        (ADMIN, "UPDATE", datetime(2026, 11, 17, 17, tzinfo=UTC)),
        (DOCTOR, "UPDATE", datetime(2026, 11, 16, 18, tzinfo=UTC)),
        (ADMIN, "LOGIN", datetime(2026, 11, 16, 18, tzinfo=UTC)),
    ]:
        db_session.add(
            SystemLog(
                actor_id=actor,
                action_type=action,
                target_type="sample",
                created_at=moment,
            )
        )
    db_session.commit()
    response = admin_client.get(
        "/admin/logs",
        params={
            "start_date": "2026-11-17",
            "end_date": "2026-11-17",
            "actor_id": ADMIN,
            "action_type": "UPDATE",
        },
    )
    assert response.status_code == 200
    assert response.json()["total"] == 1
    assert response.json()["items"][0]["created_at"] == "2026-11-16T17:00:00Z"
    assert (
        admin_client.get(
            "/admin/logs?start_date=2026-11-18&end_date=2026-11-17"
        ).status_code
        == 400
    )


def test_adm09_used_package_keeps_original_services(admin_client, db_session):
    from app.models import ExamService, Package, PackageServiceItem, PackageTier

    tier = PackageTier(
        id="sample-tier", code="SAMPLE-TIER", name="Cấp mẫu", tier_order=1
    )
    package = Package(
        id="sample-package",
        code="SAMPLE-PACKAGE",
        name="Gói mẫu",
        package_type="INDIVIDUAL",
        package_tier_id=tier.id,
        base_price=100,
    )
    package.service_items = [PackageServiceItem(exam_service_id="es-kham-noi")]
    db_session.add_all(
        [
            tier,
            package,
            ExamService(
                id="sample-extra",
                code="SAMPLE-EXTRA",
                name="Dịch vụ mẫu",
                category="Mẫu",
                default_service_point_id="sp-internal",
            ),
        ]
    )
    db_session.commit()
    visit = add_visit(
        db_session, "PACKAGE-HISTORY", datetime(2026, 11, 17, 1, tzinfo=UTC)
    )
    visit.package_id = package.id
    db_session.commit()
    response = admin_client.put(
        f"/admin/packages/{package.id}",
        json={
            "kind": "packages",
            "code": package.code,
            "name": package.name,
            "package_type": "INDIVIDUAL",
            "package_tier_id": tier.id,
            "base_price": 100,
            "service_ids": ["sample-extra"],
        },
        headers={
            "Authorization": "Bearer "
            + create_access_token("acc-manager-01", "HOSPITAL_MANAGER")
        },
    )
    assert response.status_code == 400
    assert [
        item.exam_service_id
        for item in db_session.get(Package, package.id).service_items
    ] == ["es-kham-noi"]
    assert db_session.get(Visit, visit.id).package_id == package.id
    assert db_session.query(SystemLog).count() == 0
