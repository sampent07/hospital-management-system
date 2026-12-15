"""Kiểm tra mã nhật ký, đối tượng và bảo toàn bản ghi gốc."""

import pytest

from app.core.exceptions import PermissionDenied
from app.models import Account, SystemLog, SystemLogCode
from app.schemas.admin import RecordFilters
from app.services.admin_service import AdminService


def test_log_code_is_unique_stable_and_resolves_real_target(db_session):
    account = db_session.query(Account).filter_by(role="DOCTOR").first()
    logs = [
        SystemLog(
            actor_id=account.id,
            action_type="ACCOUNT_UPDATE",
            target_type="accounts",
            target_id=account.id,
            details={"operation": "DISABLE"},
        )
        for _ in range(2)
    ]
    db_session.add_all(logs)
    db_session.commit()
    codes = db_session.query(SystemLogCode).order_by(SystemLogCode.code).all()
    assert [r.code for r in codes] == ["NK000001", "NK000002"]
    service = AdminService(db_session)
    page = service.list_records("logs", RecordFilters(search="NK000001"))
    assert page["total"] == 1
    assert page["items"][0]["log_code"] == "NK000001"
    assert page["items"][0]["target_code"] == account.public_code
    assert service.list_records("logs", RecordFilters(page_size=1))["total"] == 2
    codes[0].code = "NK999999"
    with pytest.raises(PermissionDenied):
        db_session.commit()
    db_session.rollback()
    assert service.list_records("logs", RecordFilters(search="NK000001"))["total"] == 1


def test_migration_preserves_log_content_and_backfills_codes(tmp_path, monkeypatch):
    import sqlite3
    from pathlib import Path

    from alembic.config import Config

    from alembic import command

    database = tmp_path / "audit.db"
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{database.as_posix()}")
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    config.set_main_option(
        "script_location", str(Path(__file__).resolve().parents[1] / "alembic")
    )
    command.upgrade(config, "0009_company_request_source")
    with sqlite3.connect(database) as db:
        db.execute(
            "INSERT INTO system_logs(id,action_type,target_type,details,created_at) VALUES ('old-log','CREATE','system','{}','2026-01-01')"
        )
        before = db.execute("SELECT * FROM system_logs").fetchall()
    command.upgrade(config, "head")
    with sqlite3.connect(database) as db:
        assert db.execute("SELECT * FROM system_logs").fetchall() == before
        assert db.execute("SELECT log_id,code FROM system_log_codes").fetchall() == [
            ("old-log", "NK000001")
        ]
        assert db.execute(
            "SELECT value FROM public_code_sequences WHERE prefix='NK'"
        ).fetchone() == (1,)


def test_admin_gets_public_code_without_changing_permissions(db_session):
    account = db_session.query(Account).filter_by(role="SYSTEM_ADMIN").first()
    assert account.public_code.startswith("AD")
    db_session.add(
        SystemLog(
            actor_id=account.id,
            action_type="LOGIN",
            target_type="accounts",
            target_id=account.id,
        )
    )
    db_session.commit()
    row = AdminService(db_session).list_records("logs", RecordFilters())["items"][0]
    assert row["target_code"] == account.public_code
    assert row["actor_id_code"] == account.public_code
