"""Luồng công khai gửi yêu cầu, phân quyền duyệt và chống xử lý lại."""

from datetime import UTC, datetime, timedelta

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from test_admin import ADMIN, DOCTOR, seed_package

from app.api.v1.admin_router import router as admin_router
from app.api.v1.company_online_router import router as online_router
from app.core.database import get_db
from app.core.exceptions import AppException, app_exception_handler
from app.core.security import create_access_token
from app.models import (
    Account,
    Company,
    CompanyOnlineRequest,
    CompanyPackageRegistration,
    Notification,
    Package,
    SystemLog,
)


@pytest.fixture
def client(db_session):
    seed_package(db_session)
    db_session.get(Package, "pkg-demo").base_price = 100000
    db_session.commit()
    app = FastAPI()
    app.include_router(admin_router)
    app.include_router(online_router)
    app.add_exception_handler(AppException, app_exception_handler)
    app.dependency_overrides[get_db] = lambda: db_session
    with TestClient(app) as client:
        client.headers.update(auth())
        yield client


def payload():
    now = datetime.now(UTC)
    return {
        "name": "Công ty mẫu An Bình",
        "tax_code": "9900000031",
        "contact_person": "Người liên hệ mẫu",
        "phone_number": "0900000001",
        "email": "demo@example.com",
        "address": "Địa chỉ mẫu",
        "package_id": "pkg-demo",
        "target_group": "Nhân viên",
        "quantity_registered": 15,
        "valid_from": (now + timedelta(days=5)).isoformat(),
        "valid_to": (now + timedelta(days=6)).isoformat(),
    }


def auth(role="HOSPITAL_MANAGER"):
    return {
        "Authorization": "Bearer "
        + create_access_token(
            "acc-manager-01" if role == "HOSPITAL_MANAGER" else DOCTOR, role
        )
    }


def submit(client):
    response = client.post("/company-online/requests", json=payload())
    assert response.status_code == 201, response.text
    return response.json()["id"]


def test_submit_is_pending_private_and_notifies_admin(client, db_session):
    request_id = submit(client)
    assert db_session.query(Company).count() == 0
    assert db_session.query(CompanyPackageRegistration).count() == 0
    assert db_session.query(Notification).one().notification_type == "COMPANY_REQUEST"
    client.headers.pop("Authorization")
    assert client.get("/admin/company-requests").status_code == 401
    assert (
        client.get("/admin/company-requests", headers=auth("DOCTOR")).status_code == 403
    )
    listing = client.get(
        "/admin/company-requests?status=PENDING&search=An", headers=auth()
    ).json()
    assert listing["items"][0]["id"] == request_id
    assert listing["items"][0]["package_id_label"] == "Gói mẫu"


@pytest.mark.parametrize("decision", ["APPROVED", "REJECTED"])
def test_review_once_with_atomic_registration_and_audit(client, db_session, decision):
    request_id = submit(client)
    url = f"/admin/company-requests/{request_id}"
    body = {"decision": decision, "review_note": "Đối chiếu hồ sơ mẫu"}
    assert client.put(url, json=body, headers=auth("DOCTOR")).status_code == 403
    result = client.put(url, json=body, headers=auth())
    assert result.status_code == 200, result.text
    assert result.json()["status"] == decision
    assert result.json()["reviewed_by_id"] == "acc-manager-01"
    assert client.put(url, json=body, headers=auth()).status_code == 409
    count = 1 if decision == "APPROVED" else 0
    assert db_session.query(CompanyPackageRegistration).count() == count
    assert db_session.query(Company).count() == count
    assert (
        db_session.query(SystemLog)
        .filter_by(action_type="COMPANY_REQUEST_REVIEW")
        .count()
        == 1
    )


def test_failed_approval_rolls_back_claim(client, db_session):
    request_id = submit(client)
    package = db_session.get(Package, "pkg-demo")
    package.status = "DISABLED"
    db_session.commit()
    result = client.put(
        f"/admin/company-requests/{request_id}",
        headers=auth(),
        json={"decision": "APPROVED", "review_note": "Đã kiểm tra"},
    )
    assert result.status_code == 400
    db_session.expire_all()
    assert db_session.get(CompanyOnlineRequest, request_id).status == "PENDING"
    assert db_session.query(CompanyPackageRegistration).count() == 0


@pytest.mark.parametrize(
    "name,status,expected",
    [
        ("Công ty khác", "ACTIVE", 400),
        ("Công ty mẫu An Bình", "DISABLED", 400),
        ("Công ty mẫu An Bình", "ACTIVE", 200),
    ],
)
def test_existing_legal_entity_is_never_overwritten(
    client, db_session, name, status, expected
):
    company = Company(
        id="existing",
        code="EXISTING",
        name=name,
        tax_code=payload()["tax_code"],
        email="original@example.com",
        status=status,
    )
    db_session.add(company)
    db_session.commit()
    request_id = submit(client)
    result = client.put(
        f"/admin/company-requests/{request_id}",
        headers=auth(),
        json={"decision": "APPROVED", "review_note": "Đã kiểm tra"},
    )
    assert result.status_code == expected, result.text
    db_session.expire_all()
    assert db_session.get(Company, "existing").email == "original@example.com"
    assert db_session.query(Company).count() == 1


def test_expired_request_cannot_be_approved_but_can_be_rejected(
    client, db_session, monkeypatch
):
    request_id = submit(client)
    monkeypatch.setattr(
        "app.services.company_online_service.get_utc_now",
        lambda: datetime.now(UTC) + timedelta(days=10),
    )
    url = f"/admin/company-requests/{request_id}"
    assert (
        client.put(
            url,
            headers=auth(),
            json={"decision": "APPROVED", "review_note": "Kiểm tra"},
        ).status_code
        == 400
    )
    assert (
        client.put(
            url,
            headers=auth(),
            json={"decision": "REJECTED", "review_note": "Đề nghị gửi lịch mới"},
        ).status_code
        == 200
    )


@pytest.mark.parametrize(
    "field,value",
    [
        ("email", "invalid"),
        ("tax_code", "DEMO-TAX"),
        ("phone_number", "abc"),
        ("quantity_registered", 0),
        ("valid_from", "2020-01-01T00:00:00Z"),
        ("valid_to", "2020-01-01T00:00:00Z"),
        ("status", "APPROVED"),
    ],
)
def test_public_validation_rejects_invalid_or_injected_fields(client, field, value):
    response = client.post("/company-online/requests", json={**payload(), field: value})
    assert response.status_code in (400, 422)


def test_disable_note_saved_without_new_account_column(client, db_session):
    result = client.put(
        f"/admin/accounts/{DOCTOR}",
        headers={
            "Authorization": "Bearer " + create_access_token(ADMIN, "SYSTEM_ADMIN")
        },
        json={
            "role": "DOCTOR",
            "status": "DISABLED",
            "disable_note": "Tạm ngừng công tác",
        },
    )
    assert result.status_code == 200, result.text
    audit = db_session.query(SystemLog).filter_by(action_type="ACCOUNT_UPDATE").one()
    assert audit.details["disable_note"] == "Tạm ngừng công tác"
    assert db_session.get(Account, DOCTOR).status == "DISABLED"


def test_registration_edit_flag_matches_server_clock(client, db_session, monkeypatch):
    request_id = submit(client)
    result = client.put(
        f"/admin/company-requests/{request_id}",
        headers=auth(),
        json={"decision": "APPROVED", "review_note": "Đã đối chiếu"},
    )
    assert result.status_code == 200
    assert (
        client.get("/admin/registrations", headers=auth()).json()["items"][0][
            "can_edit"
        ]
        is True
    )
    start = (
        db_session.query(CompanyPackageRegistration)
        .one()
        .valid_from.replace(tzinfo=UTC)
    )
    monkeypatch.setattr("app.services.admin_service.get_utc_now", lambda: start)
    assert (
        client.get("/admin/registrations", headers=auth()).json()["items"][0][
            "can_edit"
        ]
        is False
    )
