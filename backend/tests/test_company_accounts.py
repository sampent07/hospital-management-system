"""Đăng ký, duyệt, đăng nhập, khóa tài khoản và bảo vệ dữ liệu doanh nghiệp."""

from secrets import token_urlsafe

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from test_admin import ADMIN, seed_package
from test_company_online import payload as package_payload

from app.api.v1.admin_router import router as admin_router
from app.api.v1.auth_router import router as auth_router
from app.api.v1.company_account_router import router as company_router
from app.api.v1.company_online_router import router as online_router
from app.core.database import get_db
from app.core.exceptions import AppException, app_exception_handler
from app.core.security import create_access_token
from app.models import (
    Account,
    Company,
    CompanyAccountRequest,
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
    for router in (admin_router, auth_router, company_router, online_router):
        app.include_router(router)
    app.add_exception_handler(AppException, app_exception_handler)
    app.dependency_overrides[get_db] = lambda: db_session
    with TestClient(app) as client:
        yield client


def admin():
    return {"Authorization": "Bearer " + create_access_token(ADMIN, "SYSTEM_ADMIN")}


def payload(suffix="1"):
    return {
        "username": "company.test." + suffix,
        "password": token_urlsafe(16),
        "name": "Doanh nghiệp mẫu " + suffix,
        "tax_code": "99000000" + suffix.zfill(2),
        "contact_person": "Người đại diện mẫu",
        "phone_number": "0900000001",
        "email": "demo@example.com",
        "address": "Địa chỉ mẫu",
    }


def register(client, data):
    response = client.post("/company-account/register", json=data)
    assert response.status_code == 201, response.text
    receipt = response.json()
    assert receipt["status"] == "UNVERIFIED"
    assert login(client, data).status_code == 403
    verified = client.post(
        "/auth/verify",
        json={"challenge_id": receipt["id"], "code": receipt["demo_code"]},
    )
    assert verified.status_code == 200, verified.text
    db = client.app.dependency_overrides[get_db]()
    account = db.query(Account).filter_by(username=data["username"]).one()
    return db.query(CompanyAccountRequest).filter_by(account_id=account.id).one().id


def review(client, request_id, decision="APPROVED"):
    return client.put(
        f"/admin/company-account-requests/{request_id}",
        headers=admin(),
        json={"decision": decision, "review_note": "Đã đối chiếu hồ sơ mẫu"},
    )


def login(client, data):
    return client.post(
        "/auth/login", json={"username": data["username"], "password": data["password"]}
    )


def approved(client, suffix="1"):
    data = payload(suffix)
    request_id = register(client, data)
    result = review(client, request_id)
    assert result.status_code == 200, result.text
    response = login(client, data)
    assert response.status_code == 200, response.text
    return (
        data,
        {"Authorization": "Bearer " + response.json()["access_token"]},
        response.json()["account_id"],
    )


def test_post_audit_waits_for_direct_verification(client, db_session):
    data = payload("97")
    receipt = client.post("/company-account/register", json=data).json()
    account = db_session.query(Account).filter_by(username=data["username"]).one()
    request_id = (
        db_session.query(CompanyAccountRequest)
        .filter_by(account_id=account.id)
        .one()
        .id
    )
    assert db_session.query(Notification).count() == 0
    denied = review(client, request_id)
    assert denied.status_code == 400
    assert "chưa nhập mã xác thực" in denied.json()["message"]
    assert (
        client.post(
            "/auth/verify",
            json={"challenge_id": receipt["id"], "code": receipt["demo_code"]},
        ).status_code
        == 200
    )
    assert db_session.query(Notification).count() >= 1
    assert review(client, request_id).status_code == 200


def test_new_account_activates_before_post_audit_without_package(client, db_session):
    data = payload()
    request_id = register(client, data)
    account = db_session.query(Account).filter_by(username=data["username"]).one()
    assert account.role == "COMPANY" and account.status == "ACTIVE"
    assert account.verification_level == "SELF_VERIFIED"
    assert account.public_code.startswith("DN")
    assert account.hashed_password != data["password"]
    assert db_session.query(Company).count() == 1
    assert db_session.query(CompanyPackageRegistration).count() == 0
    assert login(client, data).status_code == 200
    assert review(client, request_id).status_code == 200
    assert review(client, request_id).status_code == 409
    assert login(client, data).status_code == 200
    assert db_session.query(CompanyPackageRegistration).count() == 0
    assert data["password"] not in str([r.details for r in db_session.query(SystemLog)])
    assert (
        db_session.query(Notification).first().notification_type
        == "COMPANY_ACCOUNT_REQUEST"
    )


def test_rejected_account_cannot_login(client, db_session):
    data = payload()
    request_id = register(client, data)
    assert review(client, request_id, "REJECTED").status_code == 200
    response = login(client, data)
    assert response.status_code == 403 and "vô hiệu hóa" in response.json()["message"]
    assert db_session.query(Company).count() == 1
    assert review(client, request_id).status_code == 409


def test_company_data_is_scoped_and_cannot_use_admin_apis(client, db_session):
    first, headers, _account_id = approved(client, "1")
    second, other_headers, _other_id = approved(client, "2")
    profile = client.get("/company-account/me", headers=headers).json()
    other_profile = client.get("/company-account/me", headers=other_headers).json()
    assert profile["company"]["name"] == first["name"]
    assert profile["company"]["id"] != other_profile["company"]["id"]
    for url in (
        "/admin/company-accounts",
        "/admin/company-account-requests",
        "/admin/companies",
        "/admin/dashboard-stats",
    ):
        assert client.get(url, headers=headers).status_code == 403
    body = {**package_payload(), "name": second["name"], "tax_code": second["tax_code"]}
    result = client.post(
        "/company-account/package-requests", headers=headers, json=body
    )
    assert result.status_code == 201, result.text
    row = db_session.get(CompanyOnlineRequest, result.json()["id"])
    assert row.company_id == profile["company"]["id"] and row.name == first["name"]
    assert (
        client.get("/company-account/package-requests", headers=other_headers).json()[
            "total"
        ]
        == 0
    )
    assert (
        client.get(
            "/company-account/package-requests?company_id=" + row.company_id,
            headers=other_headers,
        ).json()["total"]
        == 0
    )
    assert (
        client.get("/company-account/package-requests", headers=headers).json()["total"]
        == 1
    )
    assert client.post("/company-online/requests", json=body).status_code == 401
    assert (
        client.post("/company-online/requests", json=body, headers=headers).status_code
        == 403
    )
    assert (
        client.post(
            "/company-account/package-requests",
            json={**body, "company_id": other_profile["company"]["id"]},
            headers=headers,
        ).status_code
        == 422
    )
    result = client.put(
        f"/admin/company-requests/{row.id}",
        headers={
            "Authorization": "Bearer "
            + create_access_token("acc-manager-01", "HOSPITAL_MANAGER")
        },
        json={"decision": "APPROVED", "review_note": "Đã kiểm tra"},
    )
    assert result.status_code == 200, result.text
    assert (
        client.get("/company-account/registrations", headers=headers).json()["total"]
        == 1
    )
    assert (
        client.get("/company-account/registrations", headers=other_headers).json()[
            "total"
        ]
        == 0
    )


def test_lock_unlock_revokes_old_session_and_company_listing(client, db_session):
    data, headers, account_id = approved(client)
    result = client.put(
        f"/admin/accounts/{account_id}",
        headers=admin(),
        json={
            "role": "COMPANY",
            "status": "DISABLED",
            "disable_note": "Tạm khóa kiểm thử",
        },
    )
    assert result.status_code == 200, result.text
    assert login(client, data).status_code == 403
    assert client.get("/company-account/me", headers=headers).status_code == 401
    assert (
        client.put(
            f"/admin/accounts/{account_id}",
            headers=admin(),
            json={"role": "COMPANY", "status": "ACTIVE"},
        ).status_code
        == 200
    )
    assert login(client, data).status_code == 200
    assert client.get("/company-account/me", headers=headers).status_code == 401
    rows = client.get("/admin/company-accounts", headers=admin()).json()["items"]
    assert len(rows) == 1 and rows[0]["role"] == "COMPANY"
    assert account_id not in [
        r["id"]
        for r in client.get("/admin/staff-accounts", headers=admin()).json()["items"]
    ]


def test_invalid_and_duplicate_registration_does_not_write_partial_data(
    client, db_session
):
    data = payload()
    assert (
        client.post(
            "/company-account/register", json={**data, "role": "SYSTEM_ADMIN"}
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/company-account/register", json={**data, "password": "short"}
        ).status_code
        == 422
    )
    request_id = register(client, data)
    assert client.post("/company-account/register", json=data).status_code == 400
    assert db_session.query(CompanyAccountRequest).count() == 1
    assert (
        client.put(
            f"/admin/company-account-requests/{request_id}",
            json={"decision": "APPROVED", "review_note": "Test"},
        ).status_code
        == 401
    )


def test_legal_identity_conflict_leaves_pending(client, db_session):
    data = payload()
    request_id = register(client, data)
    company = db_session.query(Company).filter_by(tax_code=data["tax_code"]).one()
    company.name = "Pháp nhân khác"
    db_session.commit()
    assert review(client, request_id).status_code == 400
    db_session.expire_all()
    assert db_session.get(CompanyAccountRequest, request_id).status == "PENDING"
    assert (
        db_session.query(Account).filter_by(username=data["username"]).one().status
        == "ACTIVE"
    )


def test_offline_requests_share_review_and_source_filter(client, db_session):
    data = payload("81")
    assert (
        client.post("/company-account/register-offline", json=data).status_code == 401
    )
    response = client.post(
        "/company-account/register-offline", json=data, headers=admin()
    )
    assert response.status_code == 201
    receipt = response.json()
    assert login(client, data).status_code == 403
    assert (
        client.post(
            "/auth/verify",
            json={"challenge_id": receipt["id"], "code": receipt["demo_code"]},
        ).status_code
        == 200
    )
    row = (
        db_session.query(CompanyAccountRequest)
        .join(Account, CompanyAccountRequest.account_id == Account.id)
        .filter(Account.username == data["username"])
        .one()
    )
    assert row.source == "OFFLINE"
    assert login(client, data).status_code == 200
    online = payload("82")
    register(client, online)
    result = client.get(
        "/admin/company-account-requests?source=OFFLINE", headers=admin()
    ).json()
    assert result["total"] == 1
    assert result["items"][0]["id"] == row.id
    assert review(client, row.id).status_code == 200
    assert login(client, data).status_code == 200
    assert (
        db_session.query(SystemLog)
        .filter_by(action_type="COMPANY_ACCOUNT_REGISTER", target_id=row.id)
        .one()
        .actor_id
        == ADMIN
    )


def test_disable_requires_reason_and_audits_target(client, db_session):
    _, _, account_id = approved(client, "83")
    body = {"role": "COMPANY", "status": "DISABLED"}
    response = client.put(f"/admin/accounts/{account_id}", json=body, headers=admin())
    assert response.status_code == 400
    assert db_session.get(Account, account_id).status == "ACTIVE"
    body["disable_note"] = "Doanh nghiệp yêu cầu tạm khóa tài khoản"
    response = client.put(f"/admin/accounts/{account_id}", json=body, headers=admin())
    assert response.status_code == 200
    log = (
        db_session.query(SystemLog)
        .filter_by(action_type="ACCOUNT_UPDATE", target_id=account_id)
        .one()
    )
    assert log.actor_id == ADMIN
    assert log.details["operation"] == "DISABLE"
    assert log.details["disable_note"] == body["disable_note"]
    assert log.details["before"]["status"] == "ACTIVE"
    assert log.details["after"]["status"] == "DISABLED"


def test_company_management_embeds_only_linked_accounts(client, db_session):
    data, _, account_id = approved(client, "91")
    approved(client, "92")
    rows = client.get(
        "/admin/companies?search=" + data["username"], headers=admin()
    ).json()
    assert rows["total"] == 1
    accounts = rows["items"][0]["linked_accounts"]
    assert len(accounts) == 1
    assert accounts[0]["id"] == account_id
    assert accounts[0]["username"] == data["username"]
    assert "hashed_password" not in accounts[0]
    assert "session_version" not in accounts[0]
