"""Kiểm chứng cùng tập lượt khám cho dashboard, báo cáo và thông báo riêng tư."""

from datetime import UTC, datetime, timedelta

import pytest
from test_admin import seed_package
from test_admin_revision import client as client  # noqa: PLC0414

from app.core.security import create_access_token
from app.models import (
    Account,
    Company,
    CompanyPackageRegistration,
    Notification,
    Visit,
    VisitProgress,
)


def add_visit(db, code, at, status="REGISTERED", point="sp-internal", **extra):
    row = Visit(
        visit_code=code,
        patient_id="pat-01",
        queue_number=1,
        check_in_at=at,
        status=status,
        **extra,
    )
    db.add(row)
    db.flush()
    part = VisitProgress(
        visit_id=row.id,
        exam_service_id="es-kham-noi",
        service_point_id=point,
        status="COMPLETED" if status == "COMPLETED" else "WAITING",
    )
    db.add(part)
    return row, part


def test_crossfilter_uses_admission_date_for_every_visit_metric(client, db_session):
    client.headers["Authorization"] = "Bearer " + create_access_token(
        "acc-manager-01", "HOSPITAL_MANAGER"
    )
    boundary = datetime(2026, 11, 25, 17, tzinfo=UTC)
    _, old = add_visit(
        db_session, "PREVIOUS", boundary - timedelta(seconds=1), "COMPLETED"
    )
    old.queued_at = boundary
    old.started_at = boundary + timedelta(hours=2)
    old.completed_at = boundary + timedelta(hours=3)
    done, part = add_visit(db_session, "SELECTED-DONE", boundary, "COMPLETED")
    part.queued_at = boundary + timedelta(days=1)
    part.started_at = part.queued_at + timedelta(minutes=15)
    part.completed_at = part.started_at + timedelta(minutes=10)
    done.completed_at = part.completed_at
    add_visit(db_session, "SELECTED-WAIT", boundary + timedelta(hours=1))
    add_visit(db_session, "NEXT", boundary + timedelta(days=1))
    add_visit(db_session, "OTHER-POINT", boundary, point="sp-reception")
    db_session.commit()
    url = "/admin/dashboard-stats?start_date=2026-11-25&end_date=2026-11-28&service_point_id=sp-internal"
    data = client.get(url + "&selected_date=2026-11-26&page_size=1").json()
    assert data["total_visits"] == data["visits"]["total"] == 2
    assert data["completed_visits"] == 1
    assert data["completion_rate"] == 50
    assert data["waiting_patients"] == 1
    assert data["avg_wait_minutes"] == 15
    assert data["queues"][0]["completed_count"] == 1
    assert len(data["trend"]) == 4
    assert [r["total"] for r in data["trend"]] == [1, 2, 1, 0]
    second = client.get(url + "&selected_date=2026-11-26&page=2&page_size=1").json()
    assert second["visits"]["items"][0]["id"] != data["visits"]["items"][0]["id"]
    filtered = client.get(url + "&selected_date=2026-11-26&status=COMPLETED").json()
    assert filtered["total_visits"] == filtered["visits"]["total"] == 1
    assert filtered["waiting_patients"] == 0
    assert filtered["visits"]["items"][0]["visit_code"] == "SELECTED-DONE"
    empty = client.get(url + "&selected_date=2026-11-28").json()
    assert (
        empty["total_visits"]
        == empty["completion_rate"]
        == empty["waiting_patients"]
        == 0
    )
    assert empty["visits"]["items"] == []
    assert len(empty["trend"]) == 4
    assert all(r["count"] == r["percentage"] == 0 for r in empty["visit_statuses"])
    assert client.get(url).json()["total_visits"] == 4
    assert client.get(url + "&selected_date=2026-12-01").status_code == 400
    csv = client.get(
        url.replace("dashboard-stats", "reports.csv") + "&selected_date=2026-11-26"
    ).text
    assert "2026-11-26,2,1" in csv
    assert "2026-11-25,1,1" not in csv


def test_company_filter_and_export_do_not_mix_companies_or_individuals(
    client, db_session
):
    seed_package(db_session)
    when = datetime(2026, 11, 26, 1, tzinfo=UTC)
    for code in ("A", "B"):
        db_session.add(
            Company(id=code, code=code, name=f"Công ty {code}", tax_code=f"DEMO-{code}")
        )
        db_session.flush()
        db_session.add(
            CompanyPackageRegistration(
                id=f"reg-{code}",
                company_id=code,
                package_id="pkg-demo",
                target_group="Mẫu",
                quantity_registered=10,
                valid_from=when,
                valid_to=when + timedelta(days=30),
            )
        )
        db_session.flush()
        add_visit(
            db_session,
            f"COMPANY-{code}",
            when,
            company_registration_id=f"reg-{code}",
            package_id="pkg-demo",
        )
    add_visit(db_session, "INDIVIDUAL", when)
    db_session.commit()
    trend = client.get(
        "/admin/dashboard-stats?start_date=2026-11-26&end_date=2026-11-27",
        headers={
            "Authorization": "Bearer "
            + create_access_token("acc-manager-01", "HOSPITAL_MANAGER")
        },
    ).json()["trend"]
    assert trend[0]["enterprise"] == 2
    assert trend[0]["individual"] == 1
    assert trend[0]["total"] == trend[0]["enterprise"] + trend[0]["individual"]
    assert trend[1]["enterprise"] == trend[1]["individual"] == 0

    response = client.get(
        "/admin/visits?company_id=A&visit_kind=ENTERPRISE&start_date=2026-11-26&end_date=2026-11-26",
        headers={
            "Authorization": "Bearer "
            + create_access_token("acc-manager-01", "HOSPITAL_MANAGER")
        },
    )
    assert response.json()["total"] == 1
    assert response.json()["items"][0]["company_name"] == "Công ty A"
    csv = client.get(
        "/admin/company-visits.csv?company_id=A",
        headers={
            "Authorization": "Bearer "
            + create_access_token("acc-manager-01", "HOSPITAL_MANAGER")
        },
    ).text
    assert response.json()["items"][0]["display_code"] in csv
    assert "Công ty B" not in csv
    assert (
        db_session.query(Visit).filter_by(visit_code="INDIVIDUAL").one().display_code
        not in csv
    )
    assert (
        client.get(
            "/admin/company-visits.csv",
            headers={
                "Authorization": "Bearer "
                + create_access_token("acc-manager-01", "HOSPITAL_MANAGER")
            },
        ).status_code
        == 400
    )
    assert (
        client.get(
            "/admin/visits?visit_kind=INDIVIDUAL",
            headers={
                "Authorization": "Bearer "
                + create_access_token("acc-manager-01", "HOSPITAL_MANAGER")
            },
        ).json()["total"]
        == 1
    )


def test_profile_submission_creates_real_private_notification_and_read_is_persistent(
    client, db_session
):
    staff = {
        "Authorization": f"Bearer {create_access_token('acc-doctor-01', 'DOCTOR')}"
    }
    assert (
        client.post(
            "/auth/profile-requests", headers=staff, json={"full_name": "Tên mẫu mới"}
        ).status_code
        == 201
    )
    data = client.get("/admin/notifications").json()
    assert data["unread_count"] == 1
    assert data["items"][0]["notification_type"] == "PROFILE_REQUEST"
    notification_id = data["items"][0]["id"]
    db_session.add(
        Notification(
            id="someone-else",
            recipient_account_id="acc-doctor-01",
            notification_type="TEST",
            content="Riêng tư",
        )
    )
    db_session.commit()
    assert client.get("/admin/notifications").json()["total"] == 1
    assert client.put("/admin/notifications/someone-else/read").status_code == 404
    assert client.put(f"/admin/notifications/{notification_id}/read").status_code == 200
    assert client.get("/admin/notifications").json()["unread_count"] == 0
    assert client.get("/admin/notifications", headers=staff).status_code == 403


@pytest.mark.parametrize("role", ["DOCTOR", "PATIENT"])
def test_locked_test_accounts_cannot_login_and_old_token_remains_revoked(
    client, db_session, role
):
    from secrets import token_urlsafe

    from app.core.security import get_password_hash

    password = token_urlsafe(24)
    row = Account(
        username=f"test-{role}",
        full_name="Tài khoản thử",
        role=role,
        status="ACTIVE",
        hashed_password=get_password_hash(password),
    )
    db_session.add(row)
    db_session.commit()
    login = {"username": row.username, "password": password}
    original = client.post("/auth/login", json=login)
    assert original.status_code == 200
    assert (
        client.put(
            f"/admin/accounts/{row.id}",
            json={
                "role": role,
                "status": "DISABLED",
                "disable_note": "Tạm khóa để kiểm thử đăng nhập",
            },
        ).status_code
        == 200
    )
    assert client.post("/auth/login", json=login).status_code == 403
    assert (
        client.put(
            f"/admin/accounts/{row.id}", json={"role": role, "status": "ACTIVE"}
        ).status_code
        == 200
    )
    assert client.post("/auth/login", json=login).status_code == 200
    assert (
        client.get(
            "/auth/me",
            headers={"Authorization": f"Bearer {original.json()['access_token']}"},
        ).status_code
        == 401
    )
