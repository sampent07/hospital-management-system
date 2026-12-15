from app.core.security import create_access_token

"""Kiểm tra khóa/mở, tìm người quyết định và danh mục bổ sung có ràng buộc."""

import json
from pathlib import Path
from secrets import token_urlsafe

import pytest
from seed.admin_catalog_extension import extend_catalog
from test_admin_revision import client as client  # noqa: PLC0414

from app.core.exceptions import ConstraintViolation
from app.models import (
    Account,
    Constraint,
    ExamService,
    Package,
    PackageTier,
    Route,
    RouteDecision,
    Visit,
)
from app.schemas.admin import PackageWrite
from app.services.admin_service import AdminService


@pytest.mark.parametrize("role", ["DOCTOR", "COORDINATOR", "PATIENT"])
def test_test_account_can_be_locked_and_reopened_but_old_token_stays_revoked(
    client, role
):
    password = token_urlsafe(18)
    payload = {
        "username": token_urlsafe(10),
        "password": password,
        "full_name": "Người kiểm thử mẫu",
    }
    if role in {"DOCTOR", "COORDINATOR"}:
        created = client.post(
            "/admin/accounts",
            json={**payload, "role": role, "license_number": "TEST-ACCESS"},
        )
    else:
        created = client.post(
            "/auth/register-patient",
            json={
                **payload,
                "date_of_birth": "2000-01-01",
                "gender": "OTHER",
                "phone_number": "DEMO-ACCESS",
            },
        )
    assert created.status_code == 201
    if role == "PATIENT":
        receipt = created.json()
        assert (
            client.post(
                "/auth/login",
                json={"username": payload["username"], "password": password},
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
        account = client.get(
            "/admin/patient-accounts", params={"search": payload["username"]}
        ).json()["items"][0]
    else:
        account = created.json()
    credentials = {k: payload[k] for k in ("username", "password")}
    session = client.post("/auth/login", json=credentials).json()
    old_headers = {"Authorization": "Bearer " + session["access_token"]}
    assert (
        client.put(
            f"/admin/accounts/{account['id']}",
            json={
                "role": role,
                "status": "DISABLED",
                "disable_note": "Tạm khóa kiểm thử",
            },
        ).status_code
        == 200
    )
    denied = client.post("/auth/login", json=credentials)
    assert denied.status_code == 403
    assert "Không đăng nhập được" in denied.json()["message"]
    assert client.get("/auth/me", headers=old_headers).status_code == 401
    assert (
        client.put(
            f"/admin/accounts/{account['id']}", json={"role": role, "status": "ACTIVE"}
        ).status_code
        == 200
    )
    assert client.post("/auth/login", json=credentials).status_code == 200
    assert client.get("/auth/me", headers=old_headers).status_code == 401


def test_decisions_searches_actor_name_and_public_code(client, db_session):
    actor = db_session.get(Account, "acc-doctor-01")
    actor.full_name = "Điều phối An Bình"
    actor.public_code = "BS999"
    visit = Visit(visit_code="LK-TEST-123", patient_id="pat-01", queue_number=1)
    db_session.add(visit)
    db_session.flush()
    route = Route(visit_id=visit.id, version=1)
    db_session.add(route)
    db_session.flush()
    db_session.add(
        RouteDecision(
            route_id=route.id,
            visit_id=visit.id,
            decided_by_id=actor.id,
            decision_type="ACCEPTED_NEW",
        )
    )
    db_session.commit()
    for query in ("An", "AN bình", "BS999", "LK-TEST-123"):
        response = client.get(
            "/admin/decisions",
            params={"search": query},
            headers={
                "Authorization": "Bearer "
                + create_access_token("acc-manager-01", "HOSPITAL_MANAGER")
            },
        )
        assert response.json()["total"] == 1
    assert (
        client.get(
            "/admin/decisions?search=nonexistent",
            headers={
                "Authorization": "Bearer "
                + create_access_token("acc-manager-01", "HOSPITAL_MANAGER")
            },
        ).json()["total"]
        == 0
    )


def test_catalog_extension_is_valid_repeatable_and_preserves_user_edits(db_session):
    config = json.loads(
        (Path(__file__).parents[2] / "seed/admin_catalog_extension.json").read_text(
            encoding="utf-8"
        )
    )
    for code in {p["tier_code"] for p in config["packages"]}:
        db_session.add(PackageTier(code=code, name=code))
    known_services = {r.code for r in db_session.query(ExamService)}
    for code in {
        c for p in config["packages"] for c in p["service_codes"]
    } - known_services:
        db_session.add(
            ExamService(
                code=code,
                name=code,
                category="Mẫu",
                default_service_point_id="sp-internal",
            )
        )
    db_session.commit()
    result = extend_catalog(db_session, "acc-manager-01")
    assert result == {
        "packages": len(config["packages"]),
        "constraints": len(config["constraints"]),
    }
    assert AdminService(db_session).validate_constraints() == {
        "valid": True,
        "issues": [],
    }
    package = db_session.query(Package).filter_by(code="PKG-GENERAL-BASIC").one()
    package.description = "Nội dung Admin chỉnh riêng"
    db_session.commit()
    assert extend_catalog(db_session, "acc-manager-01") == {
        "packages": 0,
        "constraints": 0,
    }
    db_session.refresh(package)
    assert package.description == "Nội dung Admin chỉnh riêng"
    assert db_session.query(Constraint).count() == len(config["constraints"])
    service_ids = [item.exam_service_id for item in package.service_items]
    with pytest.raises(ConstraintViolation):
        AdminService(db_session).save_catalog(
            "packages",
            PackageWrite(
                kind="packages",
                code=package.code,
                name=package.name,
                package_type=package.package_type,
                package_tier_id=package.package_tier_id,
                base_price=float(package.base_price),
                service_ids=service_ids[1:],
            ),
            "acc-manager-01",
            package.id,
        )
    db_session.refresh(package)
    assert {item.exam_service_id for item in package.service_items} == set(service_ids)


def test_assignment_cannot_silently_reenable_a_disabled_coordinator(client):
    created = client.post(
        "/admin/accounts",
        json={
            "username": token_urlsafe(10),
            "password": token_urlsafe(18),
            "full_name": "Điều phối thử",
            "role": "COORDINATOR",
        },
    ).json()
    path = f"/admin/accounts/{created['id']}"
    assert (
        client.put(
            path,
            json={
                "role": "COORDINATOR",
                "status": "DISABLED",
                "disable_note": "Tạm khóa kiểm thử",
            },
        ).status_code
        == 200
    )
    result = client.put(
        path,
        json={
            "role": "COORDINATOR",
            "status": "ACTIVE",
            "assigned_service_point_id": "sp-internal",
            "transfer_reason": "Phân công thử",
        },
    )
    assert result.status_code == 400
    assert client.get("/admin/staff-accounts?status=DISABLED").json()["total"] == 1
