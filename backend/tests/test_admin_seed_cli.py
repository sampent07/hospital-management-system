"""Kiểm thử nhập mật khẩu CLI, không truy cập CSDL hoặc in mật khẩu."""

from pathlib import Path
from secrets import token_urlsafe
from unittest.mock import Mock

import pytest


@pytest.fixture
def seed_cli(monkeypatch):
    monkeypatch.syspath_prepend(str(Path(__file__).resolve().parents[2]))
    from seed import admin_demo

    monkeypatch.delenv("OPD_DEMO_PASSWORD", raising=False)
    monkeypatch.setattr(admin_demo, "demo_account_exists", Mock(return_value=False))
    return admin_demo


def test_password_prompt_retries_empty_and_short_without_seeding(
    seed_cli, monkeypatch, capsys
):
    password = token_urlsafe(24)
    short = token_urlsafe(3)
    monkeypatch.setattr(
        seed_cli.getpass, "getpass", Mock(side_effect=["", short, password, password])
    )
    load = Mock()
    monkeypatch.setattr(seed_cli, "load_admin_demo", load)
    assert seed_cli.main() == 0
    load.assert_called_once_with(password)
    output = capsys.readouterr().out
    assert seed_cli.PASSWORD_MESSAGES["empty"] in output
    assert seed_cli.PASSWORD_MESSAGES["short"] in output
    assert password not in output
    assert "Traceback" not in output


def test_password_prompt_retries_mismatched_confirmation(seed_cli, monkeypatch, capsys):
    password, other = token_urlsafe(24), token_urlsafe(24)
    monkeypatch.setattr(
        seed_cli.getpass,
        "getpass",
        Mock(side_effect=[password, other, password, password]),
    )
    assert seed_cli.read_demo_password() == password
    output = capsys.readouterr().out
    assert seed_cli.PASSWORD_MESSAGES["mismatch"] in output
    assert password not in output and other not in output


def test_password_limit_counts_utf8_bytes(seed_cli):
    password = chr(0x1F512) * (seed_cli.MAX_PASSWORD_BYTES // 4 + 1)
    with pytest.raises(ValueError, match="72 byte"):
        seed_cli.validate_demo_password(password)


@pytest.mark.parametrize("length", [12, 72])
def test_password_boundary_lengths_are_accepted(seed_cli, length):
    seed_cli.validate_demo_password(token_urlsafe(60)[:length])


def test_invalid_environment_password_exits_without_prompt_or_database(
    seed_cli, monkeypatch, capsys
):
    password = token_urlsafe(3)
    monkeypatch.setenv("OPD_DEMO_PASSWORD", password)
    prompt, load = Mock(), Mock()
    monkeypatch.setattr(seed_cli.getpass, "getpass", prompt)
    monkeypatch.setattr(seed_cli, "load_admin_demo", load)
    assert seed_cli.main() == 1
    prompt.assert_not_called()
    load.assert_not_called()
    output = capsys.readouterr().out
    assert "OPD_DEMO_PASSWORD" in output
    assert password not in output
    assert "Traceback" not in output


@pytest.mark.parametrize("error", [KeyboardInterrupt, EOFError])
def test_cancelled_password_prompt_does_not_seed(seed_cli, monkeypatch, capsys, error):
    monkeypatch.setattr(seed_cli.getpass, "getpass", Mock(side_effect=error))
    load = Mock()
    monkeypatch.setattr(seed_cli, "load_admin_demo", load)
    assert seed_cli.main() == 130
    load.assert_not_called()
    assert seed_cli.PASSWORD_MESSAGES["cancelled"] in capsys.readouterr().out


def test_existing_account_does_not_prompt_or_read_environment_password(
    seed_cli, monkeypatch, capsys
):
    monkeypatch.setattr(seed_cli, "demo_account_exists", Mock(return_value=True))
    monkeypatch.setenv("OPD_DEMO_PASSWORD", "")
    prompt, load = Mock(), Mock()
    monkeypatch.setattr(seed_cli.getpass, "getpass", prompt)
    monkeypatch.setattr(seed_cli, "load_admin_demo", load)
    assert seed_cli.main() == 0
    prompt.assert_not_called()
    load.assert_called_once_with()
    assert seed_cli.PASSWORD_MESSAGES["existing"] in capsys.readouterr().out


@pytest.mark.parametrize("username", ["admin-demo", "existing-hospital-admin"])
def test_reseeding_preserves_existing_password_and_records(
    seed_cli, monkeypatch, username
):
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker

    from app.core.database import Base
    from app.core.security import get_password_hash
    from app.models import (
        Account,
        CompanyPackageRegistration,
        Patient,
        RouteDecision,
        ServicePoint,
        SystemLog,
        Visit,
        VisitProgress,
    )

    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    sessions = sessionmaker(bind=engine, autoflush=False)
    monkeypatch.setattr(seed_cli, "SessionLocal", sessions)
    original_hash = get_password_hash(token_urlsafe(24))
    with sessions.begin() as db:
        db.add(
            Account(
                username=username,
                full_name="Admin mẫu",
                role="SYSTEM_ADMIN",
                status="ACTIVE",
                hashed_password=original_hash,
                session_version=4,
            )
        )
    try:
        seed_cli.load_admin_demo()
        with sessions() as db:
            count = db.query(Visit).count()
        seed_cli.load_admin_demo()
        with sessions() as db:
            admin = db.query(Account).filter(Account.username == username).one()
            assert admin.hashed_password == original_hash
            assert admin.session_version == 4
            assert db.query(Visit).count() == count
            assert count == 1800
            assert db.query(Patient).count() == 600
            assert db.query(Account).filter(Account.role == "PATIENT").count() == 600
            assert all(
                patient.account.role == "PATIENT" for patient in db.query(Patient)
            )
            assert db.query(Account).filter(Account.role == "SYSTEM_ADMIN").count() == 1
            assert db.query(SystemLog).count() == 1
            assert db.query(CompanyPackageRegistration).count() == 6
            assert {visit.reception_channel for visit in db.query(Visit)} == {
                "COUNTER",
                "APP",
                "KIOSK",
            }
            assert db.query(Visit.package_id).distinct().count() == 12
            assert (
                db.query(Visit.company_registration_id)
                .filter(Visit.company_registration_id.is_not(None))
                .distinct()
                .count()
                == 6
            )
            assert db.query(RouteDecision).count() == count
            for contract in db.query(CompanyPackageRegistration):
                assert (
                    db.query(Visit)
                    .filter(
                        Visit.company_registration_id == contract.id,
                        Visit.status != "CANCELLED",
                    )
                    .count()
                    <= contract.quantity_registered
                )
            for point in db.query(ServicePoint):
                assert (
                    db.query(VisitProgress)
                    .filter(
                        VisitProgress.service_point_id == point.id,
                        VisitProgress.status == "IN_PROGRESS",
                    )
                    .count()
                    <= point.resource_count
                )
                assert (
                    db.query(VisitProgress)
                    .filter(
                        VisitProgress.service_point_id == point.id,
                        VisitProgress.status == "WAITING",
                    )
                    .count()
                    <= point.queue_capacity
                )
            for visit in db.query(Visit).all():
                assert {
                    part.exam_service_id for part in visit.package.service_items
                } == {part.exam_service_id for part in visit.progress_items}
                if visit.status == "COMPLETED":
                    assert all(
                        part.status == "COMPLETED" for part in visit.progress_items
                    )
                    assert visit.completed_at == max(
                        part.completed_at for part in visit.progress_items
                    )
            for part in db.query(VisitProgress).filter(
                VisitProgress.status == "COMPLETED"
            ):
                assert (
                    part.assigned_at
                    <= part.queued_at
                    <= part.started_at
                    <= part.completed_at
                )
                assert part.performed_by_id is not None
            from app.services.admin_service import AdminService

            assert AdminService(db).validate_constraints()["valid"]
    finally:
        engine.dispose()


def test_old_sample_patients_gain_accounts_without_changing_existing_profiles(
    seed_cli, db_session
):
    from datetime import date

    from app.models import Account, Patient, Visit

    original = Patient(
        full_name="Bệnh nhân mẫu cũ",
        date_of_birth=date(1990, 1, 1),
        gender="OTHER",
        phone_number="DEMO-LEGACY",
    )
    db_session.add(original)
    db_session.flush()
    db_session.add(
        Visit(visit_code="HOSP-DEMO-LEGACY", patient_id=original.id, queue_number=1)
    )
    db_session.commit()
    data = {"patient_count": 2, "patient_names": ["Bệnh nhân thử"]}
    _, created = seed_cli._patients(db_session, data)
    db_session.commit()
    assert created == 3
    assert original.full_name == "Bệnh nhân mẫu cũ"
    assert original.phone_number == "DEMO-LEGACY"
    assert original.date_of_birth == date(1990, 1, 1)
    account_id = original.account_id
    assert db_session.get(Account, account_id).role == "PATIENT"
    assert len(db_session.get(Account, account_id).username) <= 50
    assert seed_cli._patients(db_session, data)[1] == 0
    assert original.account_id == account_id
