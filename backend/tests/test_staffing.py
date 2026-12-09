"""Nghiệm thu điều kiện chuyên môn, lịch, phân công và nhân sự tại phòng."""

from copy import deepcopy
from datetime import UTC, datetime, timedelta

import pytest
from conftest import verified_profile
from seed.staffing_demo import seed_catalog
from test_admin_revision import client as client  # noqa: PLC0414
from test_admin_revision import staff_payload

from app.core.database import get_utc_now
from app.core.security import create_access_token
from app.models import (
    Account,
    DoctorDegree,
    DoctorTransferHistory,
    DoctorWorkSchedule,
    RoomStaffRequirement,
    ServicePoint,
    Specialty,
    SystemLog,
    Visit,
    VisitProgress,
)


@pytest.fixture
def room_setup(db_session):
    db_session.add_all(
        [
            ServicePoint(id="sp-card", code="SP-CARD", name="Khám Tim mạch"),
            ServicePoint(id="sp-dent", code="SP-DENT", name="Khám Răng Hàm Mặt"),
        ]
    )
    db_session.flush()
    seed_catalog(db_session)
    db_session.commit()


def create_doctor(client, db_session, profile=None, point=None):
    response = client.post(
        "/admin/accounts",
        json=staff_payload(
            "DOCTOR",
            license_number="TEST-LICENSE",
            specialty="Nội khoa",
            professional_profile=profile or verified_profile(db_session),
            assigned_service_point_id=point,
            transfer_reason="Phân công theo hồ sơ mẫu",
        ),
    )
    assert response.status_code == 201, response.text
    return response.json()


def profile_for_two_rooms(db_session):
    profile = verified_profile(db_session)
    second = deepcopy(profile["degrees"][0])
    second.update(
        specialty_id=db_session.query(Specialty).filter_by(code="TM").one().id,
        diploma_number="TEST-CARD-DEGREE",
    )
    profile["degrees"].append(second)
    profile["practice_scopes"].append(
        {**profile["practice_scopes"][0], "service_point_id": "sp-card"}
    )
    return profile


@pytest.mark.parametrize(
    "case",
    [
        "no_degree",
        "unverified",
        "wrong_degree",
        "scope",
        "license",
        "title",
        "technical",
        "closed_room",
        "disabled_account",
    ],
)
def test_room_eligibility_rejects_each_missing_condition(
    client, db_session, room_setup, case
):
    profile = verified_profile(db_session)
    if case == "no_degree":
        profile["degrees"] = []
    if case == "unverified":
        profile["degrees"][0]["verification_status"] = "PENDING"
    if case == "wrong_degree":
        profile["degrees"][0]["specialty_id"] = (
            db_session.query(Specialty).filter_by(code="RHM").one().id
        )
    if case == "scope":
        profile["practice_scopes"] = []
    if case == "license":
        profile["license_status"] = "PENDING"
    if case == "title":
        profile["professional_title"] = "OTHER"
    if case == "technical":
        db_session.get(
            RoomStaffRequirement, "sp-internal"
        ).requires_technical_verification = True
        profile["practice_scopes"][0]["technical_verified"] = False
    if case == "closed_room":
        db_session.get(ServicePoint, "sp-internal").status = "DISABLED"
    db_session.commit()
    doctor = create_doctor(client, db_session, profile)
    if case == "disabled_account":
        assert (
            client.put(
                f"/admin/accounts/{doctor['id']}",
                json={
                    "role": "DOCTOR",
                    "status": "DISABLED",
                    "disable_note": "Tạm khóa tài khoản để kiểm thử",
                },
            ).status_code
            == 200
        )
    response = client.post(
        "/admin/doctor-eligibility", json={"doctor_id": doctor["id"]}
    )
    assert response.status_code == 200
    room = next(r for r in response.json() if r["id"] == "sp-internal")
    assert room["state"] in {"LOCKED", "PENDING"}
    assert room["reason"]
    moved = client.put(
        f"/admin/accounts/{doctor['id']}",
        json={
            "role": "DOCTOR",
            "status": "ACTIVE",
            "assigned_service_point_id": "sp-internal",
            "transfer_reason": "Thử bypass giao diện",
        },
    )
    assert moved.status_code == 400
    assert db_session.get(Account, doctor["id"]).assigned_service_point_id is None
    assert db_session.query(DoctorTransferHistory).count() == 0


def test_multiple_degrees_allow_only_matching_rooms_and_write_history(
    client, db_session, room_setup
):
    doctor = create_doctor(client, db_session, point="sp-internal")
    profile = client.get(f"/admin/doctors/{doctor['id']}/professional-profile").json()
    extra = profile_for_two_rooms(db_session)
    profile["degrees"].append(extra["degrees"][1])
    profile["practice_scopes"].append(extra["practice_scopes"][1])
    response = client.put(
        f"/admin/accounts/{doctor['id']}",
        json={
            "role": "DOCTOR",
            "status": "ACTIVE",
            "professional_profile": profile,
            "assigned_service_point_id": "sp-card",
            "transfer_reason": "Bổ sung phòng Tim mạch theo bằng cấp mới",
        },
    )
    assert response.status_code == 200, response.text
    assert response.json()["assigned_service_point_id"] == "sp-card"
    history = client.get(f"/admin/doctors/{doctor['id']}/transfers").json()
    assert history["total"] == 2
    assert history["items"][0]["previous_point_id"] == "sp-internal"
    assert history["items"][0]["new_point_id"] == "sp-card"
    assert history["items"][0]["actor_id"] == "acc-admin-01"
    assert (
        client.put(
            f"/admin/accounts/{doctor['id']}",
            json={
                "role": "DOCTOR",
                "status": "ACTIVE",
                "assigned_service_point_id": "sp-dent",
                "transfer_reason": "Sai chuyên môn",
            },
        ).status_code
        == 400
    )
    assert db_session.query(DoctorTransferHistory).count() == 2


def test_removing_degree_archives_it_and_keeps_current_assignment(client, db_session):
    doctor = create_doctor(client, db_session, point="sp-internal")
    profile = client.get(f"/admin/doctors/{doctor['id']}/professional-profile").json()
    degree_id = profile["degrees"][0]["id"]
    profile["degrees"] = []
    response = client.put(
        f"/admin/accounts/{doctor['id']}",
        json={"role": "DOCTOR", "status": "ACTIVE", "professional_profile": profile},
    )
    assert response.status_code == 200
    assert response.json()["assigned_service_point_id"] == "sp-internal"
    assert db_session.get(DoctorDegree, degree_id).is_active is False
    audit = (
        db_session.query(SystemLog)
        .filter_by(action_type="PROFESSIONAL_PROFILE_UPDATE", target_id=doctor["id"])
        .order_by(SystemLog.created_at.desc())
        .first()
    )
    assert audit.actor_id == "acc-admin-01"
    assert audit.details["before"]["degrees"][0]["id"] == degree_id
    assert audit.details["after"]["degrees"] == []
    assert "diploma_number" not in str(audit.details)
    assert "institution" not in str(audit.details)
    room = next(
        r
        for r in client.post(
            "/admin/doctor-eligibility", json={"doctor_id": doctor["id"]}
        ).json()
        if r["id"] == "sp-internal"
    )
    assert room["state"] == "LOCKED"
    assert (
        client.get("/admin/eligible-doctors?service_point_id=sp-internal").json()[
            "total"
        ]
        == 0
    )


@pytest.mark.parametrize("days_from_now", [2, -2])
def test_unresolved_schedule_and_patient_assignment_block_transfer(
    client, db_session, room_setup, days_from_now
):
    doctor = create_doctor(
        client, db_session, profile_for_two_rooms(db_session), "sp-internal"
    )
    start = get_utc_now() + timedelta(days=days_from_now)
    schedule = {
        "service_point_id": "sp-internal",
        "starts_at": start.isoformat(),
        "ends_at": (start + timedelta(hours=2)).isoformat(),
    }
    response = client.post(f"/admin/doctors/{doctor['id']}/schedules", json=schedule)
    assert response.status_code == 201
    assert (
        client.post(
            f"/admin/doctors/{doctor['id']}/schedules", json=schedule
        ).status_code
        == 400
    )
    move = {
        "role": "DOCTOR",
        "status": "ACTIVE",
        "assigned_service_point_id": "sp-card",
        "transfer_reason": "Điều chuyển mẫu",
    }
    assert client.put(f"/admin/accounts/{doctor['id']}", json=move).status_code == 400
    assert (
        client.put(
            f"/admin/doctors/{doctor['id']}/schedules/{response.json()['id']}",
            json={"status": "CANCELLED"},
        ).status_code
        == 200
    )
    visit = Visit(patient_id="pat-01", visit_code="PATIENT-BLOCK", queue_number=1)
    db_session.add(visit)
    db_session.flush()
    progress = VisitProgress(
        visit_id=visit.id,
        exam_service_id="es-kham-noi",
        service_point_id="sp-internal",
        status="WAITING",
        responsible_doctor_id=doctor["id"],
    )
    db_session.add(progress)
    db_session.commit()
    assert client.put(f"/admin/accounts/{doctor['id']}", json=move).status_code == 400
    progress.status = "COMPLETED"
    db_session.commit()
    assert client.put(f"/admin/accounts/{doctor['id']}", json=move).status_code == 200


def test_inactive_staff_are_excluded_from_room_but_preserved_in_management(
    client, db_session
):
    doctor = create_doctor(client, db_session, point="sp-internal")
    assert len(client.get("/admin/service-points/sp-internal/staff").json()) == 1
    assert (
        client.put(
            f"/admin/accounts/{doctor['id']}",
            json={
                "role": "DOCTOR",
                "status": "DISABLED",
                "disable_note": "Tạm khóa tài khoản để kiểm thử",
            },
        ).status_code
        == 200
    )
    assert client.get("/admin/service-points/sp-internal/staff").json() == []
    assert (
        client.get("/admin/staff-accounts?service_point_id=sp-internal").json()["total"]
        == 0
    )
    assert client.get("/admin/staff-accounts?status=DISABLED").json()["total"] == 1
    assert db_session.get(Account, doctor["id"]) is not None


def test_schedule_normalizes_offset_to_utc_before_storage(client, db_session):
    doctor = create_doctor(client, db_session, point="sp-internal")
    response = client.post(
        f"/admin/doctors/{doctor['id']}/schedules",
        json={
            "service_point_id": "sp-internal",
            "starts_at": "2026-12-01T08:00:00+07:00",
            "ends_at": "2026-12-01T09:00:00+07:00",
        },
    )
    assert response.status_code == 201, response.text
    db_session.expire_all()
    schedule = db_session.get(DoctorWorkSchedule, response.json()["id"])
    assert schedule.starts_at.replace(tzinfo=UTC) == datetime(
        2026, 12, 1, 1, tzinfo=UTC
    )
    assert schedule.ends_at.replace(tzinfo=UTC) == datetime(2026, 12, 1, 2, tzinfo=UTC)


def test_manual_scope_bypass_and_non_admin_are_rejected(client, db_session):
    doctor = create_doctor(client, db_session)
    assert (
        client.put(
            f"/admin/accounts/{doctor['id']}",
            json={
                "role": "DOCTOR",
                "status": "ACTIVE",
                "qualified_service_point_ids": ["sp-internal"],
            },
        ).status_code
        == 400
    )
    headers = {"Authorization": f"Bearer {create_access_token(doctor['id'], 'DOCTOR')}"}
    assert (
        client.post(
            "/admin/doctor-eligibility",
            json={"doctor_id": doctor["id"]},
            headers=headers,
        ).status_code
        == 403
    )
    assert (
        client.put(
            f"/admin/accounts/{doctor['id']}",
            json={"role": "DOCTOR", "status": "ACTIVE"},
            headers=headers,
        ).status_code
        == 403
    )


def test_stale_profile_and_failed_transfer_roll_back_all_changes(
    client, db_session, room_setup
):
    doctor = create_doctor(client, db_session, point="sp-internal")
    profile = client.get(f"/admin/doctors/{doctor['id']}/professional-profile").json()
    profile["degrees"][0]["institution"] = "Đơn vị sửa thử"
    response = client.put(
        f"/admin/accounts/{doctor['id']}",
        json={
            "role": "DOCTOR",
            "status": "ACTIVE",
            "professional_profile": profile,
            "assigned_service_point_id": "sp-dent",
            "transfer_reason": "Chuyển sai chuyên môn",
        },
    )
    assert response.status_code == 400
    assert (
        client.get(f"/admin/doctors/{doctor['id']}/professional-profile").json()[
            "degrees"
        ][0]["institution"]
        != "Đơn vị sửa thử"
    )
    assert (
        client.put(
            f"/admin/accounts/{doctor['id']}",
            json={
                "role": "DOCTOR",
                "status": "ACTIVE",
                "professional_profile": profile,
            },
        ).status_code
        == 200
    )
    assert (
        client.put(
            f"/admin/accounts/{doctor['id']}",
            json={
                "role": "DOCTOR",
                "status": "ACTIVE",
                "professional_profile": profile,
            },
        ).status_code
        == 409
    )
    assert db_session.query(DoctorTransferHistory).count() == 1


def test_staffing_seed_fills_rooms_without_reviving_locked_accounts(
    client, db_session, monkeypatch
):
    from conftest import TestingSessionLocal
    from seed import staffing_demo

    from app.services.staffing_service import StaffingService

    monkeypatch.setattr(staffing_demo, "SessionLocal", TestingSessionLocal)
    old_accounts = {
        a.id: (a.hashed_password, a.status, a.assigned_service_point_id)
        for a in db_session.query(Account)
    }
    staffing_demo.load_staffing_demo()
    db_session.expire_all()
    service = StaffingService(db_session)
    for point_id in ("sp-internal", "sp-reception"):
        staff = service.repo.room_staff(point_id)
        assert any(a["role"] == "COORDINATOR" for a in staff)
        if point_id == "sp-internal":
            doctor = next(a for a in staff if a["role"] == "DOCTOR")
            assert any(
                r["id"] == point_id and r["state"] == "ELIGIBLE"
                for r in service.eligibility(doctor["id"])
            )
    for account_id, original in old_accounts.items():
        account = db_session.get(Account, account_id)
        assert (
            account.hashed_password,
            account.status,
            account.assigned_service_point_id,
        ) == original
    count = db_session.query(Account).count()
    staffing_demo.load_staffing_demo()
    assert db_session.query(Account).count() == count
    assert (
        client.put(
            f"/admin/accounts/{doctor['id']}",
            json={
                "role": "DOCTOR",
                "status": "DISABLED",
                "disable_note": "Tạm khóa tài khoản để kiểm thử",
            },
        ).status_code
        == 200
    )
    staffing_demo.load_staffing_demo()
    db_session.expire_all()
    assert db_session.query(Account).count() == count
    assert db_session.get(Account, doctor["id"]).status == "DISABLED"
    assert all(a["id"] != doctor["id"] for a in service.repo.room_staff("sp-internal"))
