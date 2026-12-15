"""Kiểm thử nghiệp vụ và biên bảo mật của phân hệ Admin."""

from datetime import UTC, datetime
from uuid import uuid4

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from app.api.v1.admin_router import router
from app.core.database import get_db
from app.core.exceptions import (
    AppException,
    ConstraintViolation,
    PermissionDenied,
    app_exception_handler,
)
from app.core.permissions import (
    get_current_user_payload,
    require_patient_flow,
    require_permission,
)
from app.core.security import create_access_token
from app.models import (
    Account,
    Company,
    CompanyPackageRegistration,
    ExamService,
    Package,
    PackageServiceItem,
    PackageTier,
    SystemLog,
    Visit,
)
from app.schemas.admin import (
    AccountUpdate,
    ConstraintWrite,
    PackageWrite,
    RegistrationWrite,
    ServicePointWrite,
)
from app.schemas.auth import RegisterStaffRequest
from app.services.admin_service import AdminService
from app.services.auth_service import AuthService

ADMIN = "acc-admin-01"
DOCTOR = "acc-doctor-01"


def test_admin_cannot_operate_patient_flow():
    for permission in (
        "progress:update_status",
        "progress:undo",
        "service_order:create",
    ):
        with pytest.raises(PermissionDenied):
            require_permission(permission)({"role": "ADMIN"})
    with pytest.raises(PermissionDenied):
        require_patient_flow({"role": "ADMIN"})


def test_staff_cannot_access_admin():
    for role in ("DOCTOR", "COORDINATOR", "PATIENT"):
        with pytest.raises(PermissionDenied):
            require_permission("dashboard:view")({"role": role})


def test_system_admin_and_hospital_manager_permissions_are_separate():
    for permission in ("account:manage", "system:config", "logs:view", "constraint:tech_manage"):
        require_permission(permission)({"role": "SYSTEM_ADMIN"})
    with pytest.raises(PermissionDenied):
        require_permission("company:manage")({"role": "SYSTEM_ADMIN"})

    for permission in ("dashboard:view", "company:manage", "package:manage", "visit:view", "service:manage", "staff:manage", "constraint:package_manage"):
        require_permission(permission)({"role": "HOSPITAL_MANAGER"})
    for permission in ("account:manage", "system:config", "logs:view", "constraint:tech_manage"):
        with pytest.raises(PermissionDenied):
            require_permission(permission)({"role": "HOSPITAL_MANAGER"})


def test_self_change_does_not_write_audit(db_session):
    with pytest.raises(PermissionDenied):
        AdminService(db_session).update_account(
            ADMIN,
            AccountUpdate(
                role="DOCTOR", status="DISABLED", disable_note="Tạm khóa để kiểm thử"
            ),
            ADMIN,
        )
    assert db_session.query(SystemLog).count() == 0
    assert db_session.get(Account, ADMIN).role == "ADMIN"


def test_staff_registration_is_active_without_approval(db_session):
    account = AuthService(db_session).register_staff(
        RegisterStaffRequest(
            username="pending-staff",
            password=uuid4().hex,
            full_name="Nhân viên mẫu",
            employee_code="DEMO-NEW",
            staff_type="COORDINATOR",
        )
    )
    assert account.status == "ACTIVE"
    AdminService(db_session).update_account(
        account.id, AccountUpdate(role="COORDINATOR", status="ACTIVE"), ADMIN
    )
    assert account.status == "ACTIVE"


def test_disabling_and_reenabling_cannot_restore_old_token(db_session):
    token = create_access_token(DOCTOR, "DOCTOR")
    service = AdminService(db_session)
    service.update_account(
        DOCTOR,
        AccountUpdate(
            role="DOCTOR", status="DISABLED", disable_note="Tạm khóa để kiểm thử"
        ),
        ADMIN,
    )
    service.update_account(DOCTOR, AccountUpdate(role="DOCTOR", status="ACTIVE"), ADMIN)
    with pytest.raises(HTTPException) as error:
        get_current_user_payload(token, db_session)
    assert error.value.status_code == 401
    assert db_session.query(SystemLog).count() == 2


def test_role_change_is_rejected_without_revoking_session(db_session):
    token = create_access_token(DOCTOR, "DOCTOR")
    with pytest.raises(ConstraintViolation):
        AdminService(db_session).update_account(
            DOCTOR, AccountUpdate(role="COORDINATOR", status="ACTIVE"), ADMIN
        )
    assert db_session.get(Account, DOCTOR).role == "DOCTOR"
    assert get_current_user_payload(token, db_session)["role"] == "DOCTOR"
    assert db_session.query(SystemLog).count() == 0


def test_deleted_account_cannot_be_reactivated(db_session):
    service = AdminService(db_session)
    service.update_account(
        DOCTOR,
        AccountUpdate(
            role="DOCTOR", status="DELETED", disable_note="Xóa mềm tài khoản mẫu"
        ),
        ADMIN,
    )
    assert db_session.get(Account, DOCTOR) is not None
    with pytest.raises(AppException):
        service.update_account(
            DOCTOR, AccountUpdate(role="DOCTOR", status="ACTIVE"), ADMIN
        )


def test_audit_update_and_delete_are_rejected(db_session):
    log = SystemLog(
        actor_id=ADMIN, action_type="TEST", target_type="accounts", details={}
    )
    db_session.add(log)
    db_session.commit()
    log.action_type = "REWRITE"
    with pytest.raises(PermissionDenied):
        db_session.commit()
    db_session.rollback()
    db_session.delete(db_session.query(SystemLog).one())
    with pytest.raises(PermissionDenied):
        db_session.commit()
    db_session.rollback()


def test_account_list_never_exposes_password_or_session_version(db_session):
    result = AdminService(db_session).repo.list_records("accounts", 1, 1, "", "")
    assert result["total"] == 1
    assert len(result["items"]) == 1
    assert result["items"][0]["id"] == DOCTOR
    assert "hashed_password" not in result["items"][0]
    assert "session_version" not in result["items"][0]


def test_catalog_create_duplicate_rollback(db_session):
    request = ServicePointWrite(
        kind="service-points",
        code="DEMO-POINT",
        name="Điểm mẫu",
        resource_count=1,
        queue_capacity=10,
        avg_service_duration_seconds=300,
    )
    service = AdminService(db_session)
    service.save_catalog("service-points", request, ADMIN)
    with pytest.raises(AppException) as error:
        service.save_catalog("service-points", request, ADMIN)
    assert error.value.status_code == 409
    assert db_session.query(SystemLog).count() == 1


def test_can_disable_empty_point_while_preserving_service_reference(db_session):
    AdminService(db_session).save_catalog(
        "service-points",
        ServicePointWrite(
            kind="service-points",
            code="SP-INT",
            name="Điểm mẫu",
            resource_count=1,
            queue_capacity=20,
            avg_service_duration_seconds=600,
            status="DISABLED",
            change_reason="Bảo trì điểm khám",
        ),
        ADMIN,
        "sp-internal",
    )
    assert (
        db_session.get(ExamService, "es-kham-noi").default_service_point_id
        == "sp-internal"
    )
    assert db_session.query(SystemLog).one().details["after"]["status"] == "DISABLED"


def seed_package(db_session):
    tier = PackageTier(id="tier-demo", code="TIER-DEMO", name="Cơ bản", tier_order=1)
    package = Package(
        id="pkg-demo",
        code="PKG-DEMO",
        name="Gói mẫu",
        package_type="ENTERPRISE",
        package_tier_id=tier.id,
    )
    package.service_items = [PackageServiceItem(exam_service_id="es-kham-noi")]
    db_session.add_all(
        [
            tier,
            package,
            ExamService(
                id="es-second",
                code="DV-SECOND",
                name="Dịch vụ mẫu",
                category="Mẫu",
                default_service_point_id="sp-internal",
            ),
        ]
    )
    db_session.commit()


def rule(code, source, target, relation="PRECEDES", scope="STEP"):
    return ConstraintWrite(
        kind="constraints",
        code=code,
        name=code,
        description="Mô tả quy tắc áp dụng.",
        scope=scope,
        relation_type=relation,
        source_id=source,
        target_id=target,
    )


def test_constraint_cycle_rejected_atomically(db_session):
    seed_package(db_session)
    service = AdminService(db_session)
    service.save_catalog(
        "constraints", rule("RULE-A", "es-kham-noi", "es-second"), ADMIN
    )
    with pytest.raises(ConstraintViolation):
        service.save_catalog(
            "constraints", rule("RULE-B", "es-second", "es-kham-noi"), ADMIN
        )
    assert service.validate_constraints()["valid"]
    assert db_session.query(SystemLog).count() == 1


def test_package_mutex_validated_before_commit(db_session):
    seed_package(db_session)
    service = AdminService(db_session)
    service.save_catalog(
        "constraints", rule("RULE-MUTEX", "es-kham-noi", "es-second", "MUTEX"), ADMIN
    )
    with pytest.raises(ConstraintViolation):
        service.save_catalog(
            "packages",
            PackageWrite(
                kind="packages",
                code="PKG-DEMO",
                name="Gói mẫu",
                package_type="ENTERPRISE",
                base_price=100,
                package_tier_id="tier-demo",
                service_ids=["es-kham-noi", "es-second"],
            ),
            ADMIN,
            "pkg-demo",
        )
    assert len(db_session.get(Package, "pkg-demo").service_items) == 1


def test_step_package_required_rule_checks_existing_package(db_session):
    seed_package(db_session)
    with pytest.raises(ConstraintViolation):
        AdminService(db_session).save_catalog(
            "constraints",
            rule("RULE-REQUIRED", "es-second", "pkg-demo", "REQUIRED", "STEP_PACKAGE"),
            ADMIN,
        )


def test_contract_cannot_shrink_below_used_quantity(db_session):
    seed_package(db_session)
    start = datetime(2026, 1, 1, tzinfo=UTC)
    end = datetime(2027, 1, 1, tzinfo=UTC)
    db_session.add(
        Company(
            id="company-demo", code="COMP-DEMO", name="Công ty mẫu", tax_code="DEMO"
        )
    )
    db_session.add(
        CompanyPackageRegistration(
            id="registration-demo",
            company_id="company-demo",
            package_id="pkg-demo",
            target_group="Mẫu",
            quantity_registered=3,
            valid_from=start,
            valid_to=end,
        )
    )
    for index in range(2):
        db_session.add(
            Visit(
                visit_code=f"DEMO-{index}",
                patient_id="pat-01",
                queue_number=index + 1,
                company_registration_id="registration-demo",
            )
        )
    db_session.commit()
    with pytest.raises(ConstraintViolation):
        AdminService(db_session).save_catalog(
            "registrations",
            RegistrationWrite(
                kind="registrations",
                company_id="company-demo",
                package_id="pkg-demo",
                target_group="Mẫu",
                quantity_registered=1,
                valid_from=start,
                valid_to=end,
            ),
            ADMIN,
            "registration-demo",
        )


def test_dashboard_respects_vietnam_day_boundary(db_session):
    before = datetime(2026, 11, 12, 16, 59, tzinfo=UTC)
    inside = datetime(2026, 11, 12, 17, 0, tzinfo=UTC)
    for index, timestamp in enumerate([before, inside]):
        db_session.add(
            Visit(
                visit_code=f"BOUNDARY-{index}",
                patient_id="pat-01",
                queue_number=index + 1,
                check_in_at=timestamp,
            )
        )
    db_session.commit()
    from datetime import date

    result = AdminService(db_session).dashboard(date(2026, 11, 13), date(2026, 11, 13))
    assert result["total_visits"] == 1
    assert result["avg_stay_minutes"] is None
    assert result["trend"][0]["total"] == 1


def test_pending_settings_cannot_be_written(db_session):
    with pytest.raises(ConstraintViolation):
        AdminService(db_session).update_setting(
            "ROUTE_RECALC_COOLDOWN_SECONDS", 100, ADMIN
        )


def test_setting_is_persisted_with_audit(db_session):
    service = AdminService(db_session)
    service.update_setting("STATUS_UNDO_WINDOW_SECONDS", 90, ADMIN)
    assert (
        next(
            row
            for row in service.list_settings()
            if row["key"] == "STATUS_UNDO_WINDOW_SECONDS"
        )["value"]
        == 90
    )
    assert db_session.query(SystemLog).one().details["after"] == 90


def test_api_auth_and_validation(db_session):
    app = FastAPI()
    app.include_router(router)
    app.add_exception_handler(AppException, app_exception_handler)
    app.dependency_overrides[get_db] = lambda: db_session
    with TestClient(app) as client:
        assert client.get("/admin/accounts").status_code == 401
        doctor = {"Authorization": f"Bearer {create_access_token(DOCTOR, 'DOCTOR')}"}
        assert client.get("/admin/accounts", headers=doctor).status_code == 403
        admin = {"Authorization": f"Bearer {create_access_token(ADMIN, 'ADMIN')}"}
        assert client.get("/admin/accounts", headers=admin).status_code == 200
        assert (
            client.get("/admin/accounts?page_size=101", headers=admin).status_code
            == 422
        )
        assert (
            client.post(
                "/admin/service-points",
                headers=admin,
                json={
                    "kind": "service-points",
                    "code": "INVALID",
                    "name": "Mẫu",
                    "resource_count": 0,
                },
            ).status_code
            == 422
        )


def test_logout_revokes_existing_token(db_session):
    token = create_access_token(ADMIN, "ADMIN")
    AuthService(db_session).logout(ADMIN)
    with pytest.raises(HTTPException):
        get_current_user_payload(token, db_session)


def test_all_catalogs_create_read_and_update_through_api(db_session, monkeypatch):
    monkeypatch.setattr(
        "app.services.admin_service.get_utc_now",
        lambda: datetime(2025, 12, 1, tzinfo=UTC),
    )
    app = FastAPI()
    app.include_router(router)
    app.add_exception_handler(AppException, app_exception_handler)
    app.dependency_overrides[get_db] = lambda: db_session
    headers = {"Authorization": f"Bearer {create_access_token(ADMIN, 'ADMIN')}"}
    with TestClient(app) as client:

        def save(resource, payload):
            response = client.post(
                f"/admin/{resource}",
                headers=headers,
                json={"kind": resource, **payload},
            )
            assert response.status_code == 201, response.text
            record_id = response.json()["id"]
            listing = client.get(f"/admin/{resource}", headers=headers)
            assert listing.status_code == 200
            assert record_id in {row["id"] for row in listing.json()["items"]}
            update = client.put(
                f"/admin/{resource}/{record_id}",
                headers=headers,
                json={"kind": resource, **payload},
            )
            assert update.status_code == 200, update.text
            return record_id

        point = save(
            "service-points",
            {
                "code": "CRUD-POINT",
                "name": "Điểm mẫu",
                "resource_count": 2,
                "queue_capacity": 10,
                "avg_service_duration_seconds": 300,
            },
        )
        service = save(
            "exam-services",
            {
                "code": "CRUD-SERVICE",
                "name": "Dịch vụ mẫu",
                "category": "Mẫu",
                "default_service_point_id": point,
            },
        )
        tier = save(
            "package-tiers", {"code": "CRUD-TIER", "name": "Cấp mẫu", "tier_order": 1}
        )
        package = save(
            "packages",
            {
                "code": "CRUD-PACKAGE",
                "name": "Gói mẫu",
                "package_type": "ENTERPRISE",
                "package_tier_id": tier,
                "base_price": 100,
                "service_ids": [service],
            },
        )
        company = save(
            "companies",
            {"code": "CRUD-COMPANY", "name": "Công ty mẫu", "tax_code": "9900000081"},
        )
        save(
            "registrations",
            {
                "company_id": company,
                "package_id": package,
                "target_group": "Nhân viên mẫu",
                "quantity_registered": 10,
                "valid_from": "2026-01-01T00:00:00+07:00",
                "valid_to": "2027-01-01T00:00:00+07:00",
            },
        )
        save(
            "constraints",
            {
                "code": "CRUD-RULE",
                "name": "Ràng buộc mẫu",
                "description": "Mô tả quy tắc mẫu để kiểm tra tạo và cập nhật.",
                "scope": "STEP_PACKAGE",
                "source_id": service,
                "target_id": package,
                "relation_type": "REQUIRED",
            },
        )
        assert client.post("/admin/constraints/validate", headers=headers).json()[
            "valid"
        ]
        monkeypatch.undo()
        stats = client.get("/admin/dashboard-stats?days=7", headers=headers)
        assert stats.status_code == 200
        assert len(stats.json()["trend"]) == 7
        # ADM-16 cần dữ liệu trong kỳ; kiểm thử xuất vẫn phải tạo được CSV có lượt khám.
        from app.core.database import get_utc_now

        db_session.add(
            Visit(
                visit_code="REPORT-SAMPLE",
                patient_id="pat-01",
                package_id=package,
                queue_number=1,
                check_in_at=get_utc_now(),
            )
        )
        db_session.commit()
        report = client.get("/admin/reports.csv?days=7", headers=headers)
        assert report.status_code == 200
        assert "Tổng lượt khám" in report.text
        assert len(report.text.splitlines()) >= 8


def test_contract_timestamps_are_normalized_to_utc():
    request = RegistrationWrite(
        kind="registrations",
        company_id="company",
        package_id="package",
        target_group="Mẫu",
        quantity_registered=1,
        valid_from="2026-11-13T00:00:00+07:00",
        valid_to="2026-11-14T00:00:00+07:00",
    )
    assert request.valid_from.isoformat() == "2026-11-12T17:00:00+00:00"


def test_migration_preserves_legacy_accounts_and_protects_sql_audit(
    tmp_path, monkeypatch
):
    from alembic.config import Config
    from sqlalchemy import create_engine, inspect, text
    from sqlalchemy.exc import IntegrityError

    from alembic import command

    url = f"sqlite:///{(tmp_path / 'migration.db').as_posix()}"
    monkeypatch.setenv("DATABASE_URL", url)
    config = Config("alembic.ini")
    command.upgrade(config, "0001_baseline")
    engine = create_engine(url)
    with engine.begin() as connection:
        connection.execute(
            text(
                "INSERT INTO accounts (id, username, hashed_password, full_name, role, status, created_at) VALUES ('legacy', 'legacy', 'unused-hash', 'Sample', 'ADMIN', 'ACTIVE', CURRENT_TIMESTAMP)"
            )
        )
    command.upgrade(config, "head")
    assert "session_version" in {
        column["name"] for column in inspect(engine).get_columns("accounts")
    }
    with engine.begin() as connection:
        assert (
            connection.execute(
                text("SELECT session_version FROM accounts WHERE id='legacy'")
            ).scalar()
            == 0
        )
        connection.execute(
            text(
                "INSERT INTO system_logs (id, action_type, target_type, details, created_at) VALUES ('audit-test', 'TEST', 'system', '{}', CURRENT_TIMESTAMP)"
            )
        )
    for statement in (
        "UPDATE system_logs SET action_type='CHANGED'",
        "DELETE FROM system_logs",
    ):
        with pytest.raises(IntegrityError), engine.begin() as connection:
            connection.execute(text(statement))
    engine.dispose()


def test_admin_websocket_rejects_staff_and_sends_only_refresh_events(
    db_session, monkeypatch
):
    from sqlalchemy.orm import Session
    from starlette.websockets import WebSocketDisconnect

    from app.core.websocket import ws_manager
    from app.main import app

    monkeypatch.setattr(
        "app.core.database.SessionLocal", lambda: Session(bind=db_session.get_bind())
    )
    app.dependency_overrides[get_db] = lambda: db_session
    try:
        with TestClient(app) as client:
            for frame in ({}, {"token": create_access_token(DOCTOR, "DOCTOR")}):
                with client.websocket_connect("/ws/admin") as ws:
                    ws.send_json(frame)
                    with pytest.raises(WebSocketDisconnect) as error:
                        ws.receive_json()
                    assert error.value.code == 1008
            with client.websocket_connect("/ws/admin") as ws:
                ws.send_json({"token": create_access_token(ADMIN, "ADMIN")})
                connected = ws.receive_json()
                assert connected["event_type"] == "admin.connected"
                assert connected["event_id"] and connected["occurred_at"]
                client.portal.call(ws_manager.broadcast_admin_event, "queue.updated")
                message = ws.receive_json()
                assert message["event_type"] == "queue.updated"
                assert message["payload"] == {}
    finally:
        app.dependency_overrides.clear()
