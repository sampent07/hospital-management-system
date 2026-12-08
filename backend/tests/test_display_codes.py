"""Mã hiển thị không thay ID, mã tích hợp và không tái sử dụng sau cập nhật."""

from app.models import Constraint, Visit
from app.schemas.admin import RecordFilters
from app.services.admin_service import AdminService


def test_migration_backfills_without_changing_legacy_codes(tmp_path, monkeypatch):
    import sqlite3
    from pathlib import Path

    from alembic.config import Config

    from alembic import command

    database = tmp_path / "display-codes.db"
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{database.as_posix()}")
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    config.set_main_option(
        "script_location", str(Path(__file__).resolve().parents[1] / "alembic")
    )
    command.upgrade(config, "0005_company_indexes")
    with sqlite3.connect(database) as db:
        db.execute(
            "INSERT INTO patients(id,full_name,date_of_birth,gender,phone_number,created_at) VALUES ('patient','Sample','2000-01-01','OTHER','DEMO','2026-01-01')"
        )
        for n in range(2):
            db.execute(
                "INSERT INTO visits(id,visit_code,patient_id,visit_type,reception_channel,is_priority,queue_number,status,check_in_at) VALUES (?,?,'patient','PACKAGE','COUNTER',0,1,'REGISTERED','2026-01-01')",
                (f"v{n}", f"LONG-LEGACY-{n}"),
            )
        db.execute(
            "INSERT INTO constraints(id,code,name,constraint_level,status) VALUES ('rule','LEGACY-RULE','Sample','STRICT','ACTIVE')"
        )
    command.upgrade(config, "head")
    with sqlite3.connect(database) as db:
        assert db.execute(
            "SELECT id,visit_code,display_code FROM visits ORDER BY id"
        ).fetchall() == [
            ("v0", "LONG-LEGACY-0", "LK000001"),
            ("v1", "LONG-LEGACY-1", "LK000002"),
        ]
        assert db.execute(
            "SELECT id,code,display_code FROM constraints"
        ).fetchone() == ("rule", "LEGACY-RULE", "RB001")
        assert db.execute(
            "SELECT value FROM public_code_sequences WHERE prefix='LK'"
        ).fetchone() == (2,)
        assert not db.execute("PRAGMA foreign_key_check").fetchall()


def test_codes_are_unique_stable_and_searchable(db_session):
    visits = [
        Visit(visit_code=f"LEGACY-{n}", patient_id="pat-01", queue_number=n)
        for n in range(3)
    ]
    rules = [
        Constraint(code=f"LEGACY-RULE-{n}", name="RÃ ng buá»™c máº«u") for n in range(2)
    ]
    db_session.add_all([*visits, *rules])
    db_session.commit()
    original = [(v.id, v.visit_code, v.display_code) for v in visits]
    assert len({v.display_code for v in visits}) == 3
    assert all(
        v.display_code.startswith("LK") and len(v.display_code) == 8 for v in visits
    )
    assert all(r.display_code.startswith("RB") for r in rules)
    visits[0].status = "CANCELLED"
    db_session.commit()
    assert [(v.id, v.visit_code, v.display_code) for v in visits] == original
    result = AdminService(db_session).list_records(
        "visits", RecordFilters(search=visits[1].display_code)
    )
    assert result["total"] == 1
    assert result["items"][0]["id"] == visits[1].id


def test_decision_examples_are_repeatable_and_leave_old_history_unchanged(db_session):
    from seed.admin_decision_examples import add_decision_examples

    from app.models import Route, RouteDecision, RouteStep, VisitProgress

    source = Visit(
        visit_code="SOURCE", patient_id="pat-01", queue_number=1, status="COMPLETED"
    )
    db_session.add(source)
    db_session.flush()
    route = Route(visit_id=source.id)
    progress = VisitProgress(
        visit_id=source.id,
        exam_service_id="es-kham-noi",
        service_point_id="sp-internal",
        status="COMPLETED",
    )
    db_session.add_all([route, progress])
    db_session.flush()
    db_session.add(
        RouteStep(route_id=route.id, visit_progress_id=progress.id, step_order=1)
    )
    original = RouteDecision(
        route_id=route.id,
        visit_id=source.id,
        decision_type="ACCEPTED_NEW",
        decided_by_id="acc-doctor-01",
        is_proxy_action=True,
    )
    db_session.add(original)
    db_session.commit()
    original_values = (original.id, original.decided_by_id, original.decided_at)
    assert add_decision_examples(db_session, "acc-admin-01") > 0
    db_session.commit()
    count = db_session.query(RouteDecision).count()
    assert add_decision_examples(db_session, "acc-admin-01") == 0
    db_session.commit()
    assert db_session.query(RouteDecision).count() == count
    assert (original.id, original.decided_by_id, original.decided_at) == original_values
    assert source.visit_code == "SOURCE"
