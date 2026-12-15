from app.core.security import create_access_token

"""Bộ lọc kết hợp không nhân đôi lượt và nhãn audit không thay đổi nhật ký gốc."""

from datetime import UTC, datetime

from test_admin_crossfilter import add_visit
from test_admin_revision import client as client  # noqa: PLC0414

from app.models import Account, SystemLog, VisitProgress


def test_combined_room_individual_filter_is_unique_and_paginated(client, db_session):
    client.headers["Authorization"] = "Bearer " + create_access_token(
        "acc-manager-01", "HOSPITAL_MANAGER"
    )
    when = datetime(2026, 11, 26, 1, tzinfo=UTC)
    visit, _ = add_visit(db_session, "LK-20261126-001", when)
    db_session.add(
        VisitProgress(
            visit_id=visit.id,
            exam_service_id="es-kham-noi",
            service_point_id="sp-internal",
            status="WAITING",
        )
    )
    add_visit(db_session, "LK-20261126-002", when, "COMPLETED")
    add_visit(db_session, "OTHER-ROOM", when, point="sp-reception")
    db_session.commit()
    url = "/admin/visits?visit_kind=INDIVIDUAL&service_point_id=sp-internal&page_size=1"
    first = client.get(url).json()
    second = client.get(url + "&page=2").json()
    assert first["total"] == second["total"] == 2
    assert first["items"][0]["id"] != second["items"][0]["id"]
    done = client.get(url + "&status=COMPLETED").json()
    assert done["total"] == 1
    assert done["items"][0]["visit_code"] == "LK-20261126-002"
    assert client.get(url + "&start_date=2026-11-27").json()["total"] == 0


def test_log_target_shows_account_code_name_and_preserves_original(client, db_session):
    person = db_session.get(Account, "acc-doctor-01")
    entry = SystemLog(
        actor_id="acc-admin-01",
        action_type="UPDATE",
        target_type="accounts",
        target_id=person.id,
        details={"status": "ACTIVE"},
    )
    missing = SystemLog(
        action_type="UPDATE", target_type="companies", target_id="missing"
    )
    db_session.add_all([entry, missing])
    db_session.commit()
    items = client.get("/admin/logs").json()["items"]
    result = next(r for r in items if r["id"] == entry.id)
    assert person.full_name in result["target_record"]
    if person.public_code:
        assert person.public_code in result["target_record"]
    assert person.id not in result["target_record"]
    assert (
        next(r for r in items if r["id"] == missing.id)["target_record"]
        == "Bản ghi không còn tồn tại"
    )
    db_session.refresh(entry)
    assert entry.target_id == person.id
    assert entry.details == {"status": "ACTIVE"}
