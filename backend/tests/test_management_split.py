"""Phân quyền chéo, hậu kiểm, duyệt nguyên tử và số liệu theo giá chốt."""

from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from test_admin import ADMIN, seed_package

from app.api.v1.api import api_router
from app.core.database import get_db
from app.core.exceptions import AppException, ConstraintViolation, app_exception_handler
from app.core.security import create_access_token
from app.models import (
    Account,
    Company,
    CompanyPackageRegistration,
    Package,
    PackageTier,
    SystemLog,
)
from app.schemas.admin import (
    CompanyAccountWrite,
    CompanyOnlineWrite,
    ProfileReview,
    TierWrite,
)
from app.services.admin_service import AdminService
from app.services.company_account_service import CompanyAccountService
from app.services.company_online_service import CompanyOnlineService
from app.services.management_service import ManagementService


@pytest.fixture
def setup(db_session):
    admin = db_session.get(Account, ADMIN)
    admin.role = "SYSTEM_ADMIN"
    manager = Account(
        id="management-test",
        username="manager-test",
        full_name="Điều hành mẫu",
        hashed_password=admin.hashed_password,
        role="HOSPITAL_MANAGER",
        status="ACTIVE",
    )
    db_session.add(manager)
    seed_package(db_session)
    db_session.get(Package, "pkg-demo").base_price = 100000
    db_session.commit()
    app = FastAPI()
    app.include_router(api_router, prefix="/api/v1")
    app.add_exception_handler(AppException, app_exception_handler)
    app.dependency_overrides[get_db] = lambda: db_session
    with TestClient(app) as client:
        yield client, db_session, manager


def auth(role):
    return {
        "Authorization": "Bearer "
        + create_access_token(
            ADMIN if role == "SYSTEM_ADMIN" else "management-test", role
        )
    }


@pytest.mark.parametrize(
    "role,path",
    [
        ("HOSPITAL_MANAGER", "/admin/settings"),
        ("HOSPITAL_MANAGER", "/admin/accounts"),
        ("HOSPITAL_MANAGER", "/admin/logs"),
        ("SYSTEM_ADMIN", "/management/business-summary"),
        ("SYSTEM_ADMIN", "/admin/packages"),
        ("HOSPITAL_MANAGER", "/admin/service-points/sp-internal/staff"),
        ("SYSTEM_ADMIN", "/management/company-packages"),
        ("SYSTEM_ADMIN", "/admin/company-requests"),
    ],
)
def test_cross_role_api_denied(setup, role, path):
    client, _, _ = setup
    assert client.get("/api/v1" + path, headers=auth(role)).status_code == 403


def test_allowed_endpoints_and_empty_report(setup):
    client, _, _ = setup
    assert (
        client.get("/api/v1/admin/settings", headers=auth("SYSTEM_ADMIN")).status_code
        == 200
    )
    response = client.get(
        "/api/v1/management/business-summary", headers=auth("HOSPITAL_MANAGER")
    )
    assert response.status_code == 200, response.text
    assert response.json()["utilization_percent"] == 0
    assert all(row["estimated_slots"] is None for row in response.json()["capacity"])


def company_payload():
    return {
        "name": "Doanh nghiệp mẫu kiểm thử",
        "tax_code": "9988776655",
        "contact_person": "Đại diện mẫu",
        "phone_number": "0900000001",
        "email": "demo@example.com",
    }


def test_company_immediate_activation_and_post_audit_rejection(setup):
    _, db, _ = setup
    service = CompanyAccountService(db)
    receipt = service.register(
        CompanyAccountWrite(
            **company_payload(), username="company-new", password="Demo-test-123456"
        )
    )
    assert receipt["status"] == "ACTIVE"
    account = db.query(Account).filter_by(username="company-new").one()
    assert account.company_id and account.status == "ACTIVE"
    service.review(
        receipt["id"],
        ProfileReview(decision="REJECTED", review_note="Hồ sơ mẫu chưa khớp thông tin"),
        ADMIN,
    )
    assert account.status == "DISABLED" and account.session_version == 1
    assert db.get(Company, account.company_id) is not None


def test_existing_tax_cannot_link_new_account_automatically(setup):
    _, db, _ = setup
    service = CompanyAccountService(db)
    service.register(
        CompanyAccountWrite(
            **company_payload(),
            username="company-original",
            password="Demo-test-123456",
        )
    )
    with pytest.raises(ConstraintViolation):
        service.register(
            CompanyAccountWrite(
                **company_payload(),
                username="company-duplicate",
                password="Demo-test-123456",
            )
        )
    assert db.query(Account).filter_by(username="company-duplicate").count() == 0


def test_approval_price_snapshot_and_duplicate_review(setup):
    client, db, _manager = setup
    now = datetime.now(UTC)
    receipt = CompanyOnlineService(db).submit(
        CompanyOnlineWrite(
            **company_payload(),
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
            path, json={"reason": "Đã đối chiếu"}, headers=auth("SYSTEM_ADMIN")
        ).status_code
        == 403
    )
    response = client.post(
        path, json={"reason": "Đã đối chiếu"}, headers=auth("HOSPITAL_MANAGER")
    )
    assert response.status_code == 200, response.text
    assert (
        client.post(
            path, json={"reason": "Duyệt lại"}, headers=auth("HOSPITAL_MANAGER")
        ).status_code
        == 409
    )
    row = db.query(CompanyPackageRegistration).one()
    assert row.agreed_unit_price == 100000
    db.get(Package, "pkg-demo").base_price = 999999
    db.commit()
    summary = ManagementService(db).summary()
    assert summary["company_value"] == 1000000
    assert summary["reserved_slots"] == 10 and summary["used_slots"] == 0
    assert (
        db.query(SystemLog).filter_by(action_type="COMPANY_REQUEST_REVIEW").count() == 1
    )


def test_tier_required_excluded_and_limit_enforced_atomically(setup):
    _, db, manager = setup
    tier = db.query(PackageTier).first()
    before = tier.description
    request = TierWrite(
        kind="package-tiers",
        code=tier.code,
        name=tier.name,
        tier_order=1,
        description="Thay đổi phải rollback",
        max_services=1,
        required_service_ids=["es-second"],
        excluded_service_ids=[],
    )
    with pytest.raises(ConstraintViolation):
        AdminService(db).save_catalog("package-tiers", request, manager.id, tier.id)
    assert db.get(PackageTier, tier.id).description == before


def test_capacity_clips_schedules_caps_concurrency_and_includes_requested_demand():
    start = datetime(2026, 12, 9, 1, tzinfo=UTC)
    end = start + timedelta(hours=2)
    point = SimpleNamespace(
        id="room",
        name="Phòng mẫu",
        resource_count=2,
        avg_service_duration_seconds=1800,
    )
    schedules = [
        SimpleNamespace(
            service_point_id="room", starts_at=start - timedelta(hours=1), ends_at=end
        ),
        SimpleNamespace(
            service_point_id="room", starts_at=start, ends_at=end + timedelta(hours=1)
        ),
        SimpleNamespace(service_point_id="room", starts_at=start, ends_at=end),
    ]
    service = ManagementService(None)
    service.repo = Mock()
    service.repo.capacity_inputs.return_value = (
        [point],
        schedules,
        {"room": 5},
        {"room": 2},
    )
    row = service.capacity(start, end, "package", 2)[0]
    assert row["scheduled_minutes"] == 240
    assert row["estimated_slots"] == 8
    assert row["requested_services"] == 4
    assert row["remaining_slots"] == 0
    assert row["occupancy_percent"] == 112.5
