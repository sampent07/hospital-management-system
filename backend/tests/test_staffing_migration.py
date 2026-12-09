"""Nâng CSDL cũ không mất hồ sơ và kiểm tra trigger lịch sử bằng SQL trực tiếp."""

import sqlite3
from pathlib import Path

import pytest
from alembic.config import Config

from alembic import command


def test_upgrade_preserves_legacy_credentials_and_protects_transfer_history(
    tmp_path, monkeypatch
):
    database = tmp_path / "legacy-staffing.db"
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{database.as_posix()}")
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    config.set_main_option(
        "script_location", str(Path(__file__).resolve().parents[1] / "alembic")
    )
    command.upgrade(config, "0003_admin_profiles")
    with sqlite3.connect(database) as db:
        db.execute(
            "INSERT INTO service_points(id,code,name,resource_count,avg_service_duration_seconds,queue_capacity,result_wait_duration_seconds,status) VALUES ('room','LEGACY','Phòng cũ',1,300,10,0,'ACTIVE')"
        )
        db.execute(
            "INSERT INTO accounts(id,username,hashed_password,full_name,role,status,created_at,session_version,assigned_service_point_id) VALUES ('doctor','legacy','unchanged-test-hash','Bác sĩ mẫu cũ','DOCTOR','DISABLED','2026-01-01',7,'room')"
        )
        db.execute(
            "INSERT INTO staff_members(id,staff_type) VALUES ('doctor','DOCTOR')"
        )
        db.execute(
            "INSERT INTO doctors(id,specialty,license_number,degree_name) VALUES ('doctor','Nội khoa cũ','LEGACY','Bằng cấp dạng chữ chưa đối chiếu')"
        )
        db.execute(
            "INSERT INTO doctor_qualifications(doctor_id,service_point_id) VALUES ('doctor','room')"
        )
    command.upgrade(config, "head")
    with sqlite3.connect(database) as db:
        assert db.execute(
            "SELECT hashed_password,status,session_version,assigned_service_point_id FROM accounts WHERE id='doctor'"
        ).fetchone() == ("unchanged-test-hash", "DISABLED", 7, "room")
        assert (
            db.execute("SELECT degree_name FROM doctors WHERE id='doctor'").fetchone()[
                0
            ]
            == "Bằng cấp dạng chữ chưa đối chiếu"
        )
        assert (
            db.execute("SELECT count(*) FROM doctor_qualifications").fetchone()[0] == 1
        )
        assert db.execute("SELECT count(*) FROM doctor_degrees").fetchone()[0] == 0
        assert (
            db.execute("SELECT count(*) FROM doctor_professional_profiles").fetchone()[
                0
            ]
            == 0
        )
        db.execute(
            "INSERT INTO doctor_transfer_history(id,doctor_id,new_point_id,reason,actor_id,occurred_at) VALUES ('history','doctor','room','Test bất biến','doctor','2026-01-01')"
        )
        db.commit()
        with pytest.raises(sqlite3.IntegrityError, match="immutable"):
            db.execute(
                "UPDATE doctor_transfer_history SET reason='changed' WHERE id='history'"
            )
        with pytest.raises(sqlite3.IntegrityError, match="immutable"):
            db.execute("DELETE FROM doctor_transfer_history WHERE id='history'")
