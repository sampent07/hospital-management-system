"""Số chỗ khám và cảnh báo thiếu bác sĩ sau thao tác tài khoản."""

import pytest
from test_admin_revision import client as client  # noqa: PLC0414
from test_staffing import create_doctor

from app.models import Account, DoctorDegree, Notification, ServicePoint


@pytest.mark.parametrize("slots", [2, 3, 4])
def test_required_doctors_tracks_slots(client, db_session, slots):
    point = db_session.get(ServicePoint, "sp-internal")
    point.resource_count = slots
    db_session.commit()
    row = client.get("/admin/service-points/sp-internal/coverage").json()
    assert row["required_doctors"] == slots
    assert row["missing_doctors"] == slots
    assert "Yêu cầu bổ sung" in row["staffing_warning"]


@pytest.mark.parametrize("status", ["DISABLED", "DELETED"])
def test_lock_or_dismiss_allows_action_but_warns_and_notifies(
    client, db_session, status
):
    point = db_session.get(ServicePoint, "sp-internal")
    point.resource_count = 2
    db_session.commit()
    first = create_doctor(client, db_session, point=point.id)
    create_doctor(client, db_session, point=point.id)
    url = f"/admin/service-points/{point.id}/coverage"
    assert client.get(url).json()["missing_doctors"] == 0
    result = client.put(
        f"/admin/accounts/{first['id']}",
        json={
            "role": "DOCTOR",
            "status": status,
            "disable_note": "Bác sĩ nghỉ công tác theo yêu cầu",
        },
    )
    assert result.status_code == 200, result.text
    assert "thiếu 1" in result.json()["staffing_warnings"][0]
    assert db_session.get(Account, first["id"]).status == status
    row = client.get(url).json()
    assert row["required_doctors"] == 2
    assert (
        row["qualified_doctors"] == row["active_doctors"] == row["missing_doctors"] == 1
    )
    notes = (
        db_session.query(Notification)
        .filter_by(notification_type="STAFFING_SHORTAGE")
        .all()
    )
    assert len(notes) == 1
    assert "thiếu 1" in notes[0].content
    if status == "DISABLED":
        assert (
            client.put(
                f"/admin/accounts/{first['id']}",
                json={"role": "DOCTOR", "status": "ACTIVE"},
            ).json()["staffing_warnings"]
            == []
        )
        assert client.get(url).json()["missing_doctors"] == 0


def test_unverified_doctor_and_coordinator_do_not_cover_doctor_slot(client, db_session):
    doctor = create_doctor(client, db_session, point="sp-internal")
    degree = db_session.query(DoctorDegree).filter_by(doctor_id=doctor["id"]).first()
    degree.verification_status = "PENDING"
    db_session.commit()
    row = client.get("/admin/service-points/sp-internal/coverage").json()
    assert row["active_doctors"] == 1
    assert row["qualified_doctors"] == 0
    assert row["missing_doctors"] == row["resource_count"]
    reception = client.get("/admin/service-points/sp-reception/coverage").json()
    assert reception["required_doctors"] == 0
    assert reception["staffing_warning"] is None


def test_changing_number_of_slots_refreshes_warning(client, db_session):
    create_doctor(client, db_session, point="sp-internal")
    point = db_session.get(ServicePoint, "sp-internal")
    body = {
        "kind": "service-points",
        "code": point.code,
        "name": point.name,
        "resource_count": 4,
        "queue_capacity": 20,
        "status": "ACTIVE",
    }
    changed = client.put("/admin/service-points/sp-internal", json=body)
    assert changed.status_code == 200, changed.text
    assert changed.json()["required_doctors"] == 4
    assert "thiếu 3" in changed.json()["staffing_warnings"][0]
    body["resource_count"] = 1
    changed = client.put("/admin/service-points/sp-internal", json=body)
    assert changed.status_code == 200
    assert changed.json()["missing_doctors"] == 0
    assert changed.json()["staffing_warnings"] == []
    points = client.get("/admin/service-points").json()["items"]
    assert next(row for row in points if row["id"] == point.id)["required_doctors"] == 1
