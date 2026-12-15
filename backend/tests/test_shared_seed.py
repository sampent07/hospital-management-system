"""Seed dùng chung nạp lặp an toàn và hoàn tác toàn bộ khi dữ liệu sai."""

import json
from pathlib import Path

import pytest
from seed.load import load_seed_data
from sqlalchemy import create_engine
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker

from app.core.database import Base
from app.models import Account, PackageServiceItem, ServicePoint, SystemLog


@pytest.fixture
def seed_database(tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path / 'seed.db'}")
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine)
    yield factory
    engine.dispose()


def test_shared_seed_repeat_preserves_accounts_and_does_not_duplicate(seed_database):
    load_seed_data(session_factory=seed_database)
    with seed_database() as db:
        account = db.get(Account, "acc-01-admin")
        assert account.role == "SYSTEM_ADMIN"
        password_hash = account.hashed_password
        account.full_name = "Tên được sửa sau khi nạp"
        account.status = "DISABLED"
        counts = {
            model: db.query(model).count()
            for model in [Account, PackageServiceItem, ServicePoint, SystemLog]
        }
        db.commit()
    load_seed_data(session_factory=seed_database)
    with seed_database() as db:
        account = db.get(Account, "acc-01-admin")
        assert account.full_name == "Tên được sửa sau khi nạp"
        assert account.status == "DISABLED"
        assert account.hashed_password == password_hash
        assert all(db.query(model).count() == count for model, count in counts.items())


def test_shared_seed_error_at_patient_stage_rolls_back_all(seed_database, tmp_path):
    source = Path(__file__).resolve().parents[2] / "seed" / "seed_data.json"
    data = json.loads(source.read_text(encoding="utf-8"))
    data["patients"][-1]["date_of_birth"] = "invalid-date"
    broken = tmp_path / "broken.json"
    broken.write_text(json.dumps(data), encoding="utf-8")
    with pytest.raises(ValueError):
        load_seed_data(broken, seed_database)
    with seed_database() as db:
        for model in [Account, PackageServiceItem, ServicePoint, SystemLog]:
            assert db.query(model).count() == 0


def test_shared_seed_conflicting_code_preserves_existing_data(seed_database):
    with seed_database() as db:
        db.add(
            ServicePoint(
                id="existing-room",
                code="SP-REC",
                name="Phòng hiện có",
                resource_count=1,
                avg_service_duration_seconds=300,
                queue_capacity=10,
            )
        )
        db.commit()
    with pytest.raises(IntegrityError):
        load_seed_data(session_factory=seed_database)
    with seed_database() as db:
        assert db.query(ServicePoint).count() == 1
        assert db.get(ServicePoint, "existing-room").name == "Phòng hiện có"
        assert db.query(Account).count() == 0
