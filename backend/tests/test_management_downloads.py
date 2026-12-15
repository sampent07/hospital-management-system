"""Kiểm tra phân quyền quản trị và báo cáo trên schema của bản Downloads."""

from datetime import UTC, datetime, timedelta

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from test_admin import ADMIN, seed_package

from app.api.v1.api import api_router
from app.core.database import get_db
from app.core.exceptions import (
    AppException,
    ConstraintViolation,
    PermissionDenied,
    app_exception_handler,
)
from app.core.security import create_access_token
from app.models import (
    Account,
    Company,
    CompanyPackageInvoice,
    CompanyPackageRegistration,
    Constraint,
    Package,
    PackageTier,
    PatientPackageRegistration,
)
from app.schemas.admin import CompanyOnlineWrite, ConstraintWrite, TierWrite
from app.services.admin_service import AdminService
from app.services.company_online_service import CompanyOnlineService


@pytest.fixture
def site(db_session):
    system = db_session.get(Account, ADMIN)
    system.role = "SYSTEM_ADMIN"
    manager = Account(
        id="manager-test",
        username="manager-test",
        full_name="Điều hành mẫu",
        hashed_password=system.hashed_password,
        role="HOSPITAL_MANAGER",
        status="ACTIVE",
    )
    db_session.add(manager)
    seed_package(db_session)
    db_session.get(Package, "pkg-demo").base_price = 10000
    db_session.commit()
    app = FastAPI()
    app.include_router(api_router, prefix="/api/v1")
    app.add_exception_handler(AppException, app_exception_handler)
    app.dependency_overrides[get_db] = lambda: db_session
    with TestClient(app) as client:
        yield client, db_session


def token(role):
    account_id = ADMIN if role == "SYSTEM_ADMIN" else "manager-test"
    return {"Authorization": f"Bearer {create_access_token(account_id, role)}"}


@pytest.mark.parametrize(
    "role,path",
    [
        ("HOSPITAL_MANAGER", "/admin/settings"),
        ("HOSPITAL_MANAGER", "/admin/logs"),
        ("HOSPITAL_MANAGER", "/admin/patient-accounts"),
        ("SYSTEM_ADMIN", "/admin/packages"),
        ("SYSTEM_ADMIN", "/admin/company-requests"),
        ("SYSTEM_ADMIN", "/management/business-summary"),
        ("SYSTEM_ADMIN", "/management/company-packages"),
        ("SYSTEM_ADMIN", "/admin/constraints?scope=PACKAGE_RULES"),
        ("HOSPITAL_MANAGER", "/admin/constraints?scope=STEP"),
    ],
)
def test_cross_role_forbidden(site, role, path):
    client, _ = site
    assert client.get("/api/v1" + path, headers=token(role)).status_code == 403


def test_allowed_read_and_business_summary(site):
    client, _ = site
    assert (
        client.get("/api/v1/admin/settings", headers=token("SYSTEM_ADMIN")).status_code
        == 200
    )
    assert (
        client.get(
            "/api/v1/admin/service-points", headers=token("SYSTEM_ADMIN")
        ).status_code
        == 200
    )
    assert (
        client.get(
            "/api/v1/admin/packages", headers=token("HOSPITAL_MANAGER")
        ).status_code
        == 200
    )
    result = client.get(
        "/api/v1/management/business-summary", headers=token("HOSPITAL_MANAGER")
    )
    assert result.status_code == 200, result.text
    assert result.json()["utilization_percent"] == 0
    assert result.json()["individual_value"] == 0
    assert all(row["estimated_slots"] is None for row in result.json()["capacity"])


def test_approval_is_atomic_and_duplicate_is_rejected(site):
    client, db = site
    now = datetime.now(UTC)
    receipt = CompanyOnlineService(db).submit(
        CompanyOnlineWrite(
            name="Doanh nghiệp kiểm thử",
            tax_code="9988776655",
            contact_person="Đại diện mẫu",
            phone_number="0900000001",
            email="demo@example.com",
            package_id="pkg-demo",
            target_group="Nhân viên mẫu",
            quantity_registered=10,
            valid_from=now + timedelta(days=5),
            valid_to=now + timedelta(days=6),
        )
    )
    path = f"/api/v1/management/company-packages/{receipt['id']}/approve"
    assert (
        client.post(
            path, json={"reason": "Đã đối chiếu hồ sơ"}, headers=token("SYSTEM_ADMIN")
        ).status_code
        == 403
    )
    response = client.post(
        path, json={"reason": "Đã đối chiếu hồ sơ"}, headers=token("HOSPITAL_MANAGER")
    )
    assert response.status_code == 200, response.text
    assert (
        client.post(
            path, json={"reason": "Duyệt lại"}, headers=token("HOSPITAL_MANAGER")
        ).status_code
        == 409
    )
    assert db.query(CompanyPackageRegistration).count() == 1
    assert db.query(CompanyPackageInvoice).count() == 1
    summary = client.get(
        "/api/v1/management/business-summary", headers=token("HOSPITAL_MANAGER")
    ).json()
    assert summary["company_value"] == 100000
    assert summary["reserved_slots"] == 10
    company = db.query(Company).filter(Company.tax_code == "9988776655").one()
    company_account = Account(
        id="company-approved-test",
        username="company-approved-test",
        full_name=company.name,
        hashed_password=db.get(Account, ADMIN).hashed_password,
        role="COMPANY",
        status="ACTIVE",
        company_id=company.id,
    )
    company.account_id = company_account.id
    db.add(company_account)
    db.commit()
    company_headers = {
        "Authorization": f"Bearer {create_access_token(company_account.id, 'COMPANY')}"
    }
    available = client.get(
        f"/api/v1/companies/{company.id}/packages", headers=company_headers
    )
    assert available.status_code == 200, available.text
    assert any(
        item["registration_id"] == response.json()["registration_id"]
        for item in available.json()
    )
    opened = client.post(
        f"/api/v1/companies/{company.id}/batches",
        headers=company_headers,
        json={
            "name": "Đợt khám đã duyệt",
            "company_package_registration_id": response.json()["registration_id"],
            "start_date": (now + timedelta(days=5)).date().isoformat(),
            "end_date": (now + timedelta(days=6)).date().isoformat(),
        },
    )
    assert opened.status_code == 200, opened.text


def test_summary_uses_paid_price_snapshot(site):
    client, db = site
    now = datetime.now(UTC)
    db.add(
        PatientPackageRegistration(
            patient_id="pat-01",
            package_id="pkg-demo",
            price_snapshot=123456,
            status="PAID",
            paid_at=now,
        )
    )
    db.commit()
    response = client.get(
        "/api/v1/management/business-summary", headers=token("HOSPITAL_MANAGER")
    )
    assert response.status_code == 200, response.text
    assert response.json()["individual_value"] == 123456
    assert response.json()["individual_packages"] == 1


def test_tier_limits_reject_existing_invalid_package(site):
    _, db = site
    tier = db.get(PackageTier, "tier-demo")
    with pytest.raises(ConstraintViolation):
        AdminService(db).save_catalog(
            "package-tiers",
            TierWrite(
                kind="package-tiers",
                code=tier.code,
                name=tier.name,
                tier_order=tier.tier_order,
                max_services=1,
                required_service_ids=["es-second"],
                excluded_service_ids=[],
            ),
            "manager-test",
            tier.id,
        )
    assert db.get(PackageTier, tier.id).required_service_ids == []
    saved = AdminService(db).save_catalog(
        "package-tiers",
        TierWrite(
            kind="package-tiers",
            code=tier.code,
            name=tier.name,
            tier_order=tier.tier_order,
            max_services=1,
            required_service_ids=["es-kham-noi"],
            excluded_service_ids=["es-second"],
        ),
        "manager-test",
        tier.id,
    )
    assert saved["max_services"] == 1
    assert saved["required_service_ids"] == ["es-kham-noi"]


def test_service_rule_records_actor_and_rejects_wrong_role(site):
    _, db = site
    write = ConstraintWrite(
        kind="constraints",
        code="STEP-DEMO",
        name="Bước trước",
        scope="STEP",
        relation_type="PRECEDES",
        source_id="es-kham-noi",
        target_id="es-second",
        stage_level=1,
        parallel_group="A",
        description="Hoàn tất bước trước rồi sang bước sau.",
    )
    with pytest.raises(PermissionDenied):
        AdminService(db).save_catalog("constraints", write, "manager-test")
    saved = AdminService(db).save_catalog("constraints", write, ADMIN)
    row = db.get(Constraint, saved["id"])
    assert row.stage_level == 1 and row.parallel_group == "A"
    assert row.updated_by_id == ADMIN and row.updated_at is not None


def test_system_admin_company_audit_requires_reason_and_cannot_edit_identity(site):
    client, db = site
    company = Company(
        id="company-audit",
        code="COMP-AUDIT",
        name="Công ty kiểm thử",
        tax_code="1234567899",
    )
    account = Account(
        id="company-audit-account",
        username="company-audit",
        full_name="Công ty kiểm thử",
        hashed_password=db.get(Account, ADMIN).hashed_password,
        role="COMPANY",
        status="ACTIVE",
        company_id=company.id,
    )
    db.add_all([company, account])
    db.commit()
    path = "/api/v1/admin/accounts/company-audit-account"
    headers = token("SYSTEM_ADMIN")
    assert (
        client.put(
            path, json={"role": "COMPANY", "status": "DISABLED"}, headers=headers
        ).status_code
        == 400
    )
    assert (
        client.put(
            path,
            json={"role": "COMPANY", "status": "ACTIVE", "full_name": "Tên khác"},
            headers=headers,
        ).status_code
        == 403
    )
    locked = client.put(
        path,
        json={
            "role": "COMPANY",
            "status": "DISABLED",
            "disable_note": "Cần đối chiếu hồ sơ",
        },
        headers=headers,
    )
    assert locked.status_code == 200, locked.text
    assert locked.json()["status"] == "DISABLED"
    assert db.get(Account, account.id).status == "DISABLED"
    opened = client.put(
        path, json={"role": "COMPANY", "status": "ACTIVE"}, headers=headers
    )
    assert opened.status_code == 200, opened.text
    assert opened.json()["status"] == "ACTIVE"


def test_constraint_description_is_required():
    from pydantic import ValidationError

    with pytest.raises(ValidationError):
        ConstraintWrite(
            kind="constraints",
            code="STEP-NO-DESC",
            name="Quy tắc thiếu mô tả",
            scope="STEP",
            relation_type="PRECEDES",
            source_id="es-kham-noi",
            target_id="es-second",
        )


def test_system_health_is_private_and_reports_ai_outage(site, monkeypatch):
    from app.integrations.ai_client import AIClient

    monkeypatch.setattr(AIClient, "check_health", lambda self: False)
    client, _ = site
    path = "/api/v1/admin/system-health"
    assert client.get(path, headers=token("HOSPITAL_MANAGER")).status_code == 403
    result = client.get(path, headers=token("SYSTEM_ADMIN"))
    assert result.status_code == 200, result.text
    assert result.json()["database"] == "HEALTHY"
    assert result.json()["ai_service"] == "UNAVAILABLE"
    assert isinstance(result.json()["admin_websocket_connections"], int)
