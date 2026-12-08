import pytest

from app.services.queue_service import QueueService


def test_room_queue_numbers_use_assigned_ticket_within_priority_groups(db_session):
    from datetime import timedelta

    from app.core.database import get_utc_now
    from app.models.visit import Visit, VisitProgress
    from app.repositories.queue_repository import QueueRepository

    now = get_utc_now()
    for number, priority, minutes in [
        (30, False, 50),
        (10, False, 10),
        (25, True, 40),
        (5, True, 5),
    ]:
        visit = Visit(
            id=f"queue-visit-{number}",
            visit_code=f"Q-{number}",
            patient_id="pat-01",
            queue_number=number,
            is_priority=priority,
            status="IN_PROGRESS",
        )
        db_session.add(visit)
        db_session.flush()
        db_session.add(
            VisitProgress(
                visit_id=visit.id,
                exam_service_id="es-kham-noi",
                service_point_id="sp-internal",
                status="WAITING",
                version=1,
                queued_at=now - timedelta(minutes=minutes),
            )
        )
    db_session.commit()
    items = QueueRepository(db_session).get_queue_patients_for_service_point(
        "sp-internal"
    )["waiting"]
    assert [item["visit_code"] for item in items] == ["Q-5", "Q-25", "Q-10", "Q-30"]
    assert [item["queue_number"] for item in items] == [5, 25, 10, 30]
    assert db_session.get(Visit, "queue-visit-30").queue_number == 30


async def assert_fixed_numbers_after_transition(db, progress_id, status, expected):
    from app.models.visit import VisitProgress
    from app.repositories.queue_repository import QueueRepository
    from app.schemas.visit import StatusTransitionRequest
    from app.services.visit_service import VisitService

    progress = db.get(VisitProgress, progress_id)
    await VisitService(db).update_progress_status(
        progress_id,
        StatusTransitionRequest(
            new_status=status,
            expected_version=progress.version,
        ),
        actor_id="acc-doctor-01",
    )
    db.expire_all()
    buckets = QueueRepository(db).get_queue_patients_for_service_point("sp-internal")
    actual = {
        p["progress_id"]: p["queue_number"] for group in buckets.values() for p in group
    }
    assert actual == expected


@pytest.mark.asyncio
async def test_ticket_stays_fixed_when_starting_completing_undoing_and_adding_patient(
    db_session,
):
    from app.core.database import get_utc_now
    from app.models.visit import Visit, VisitProgress
    from app.repositories.queue_repository import QueueRepository
    from app.services.visit_service import VisitService

    db = db_session
    for number in [1, 2, 3]:
        db.add(
            Visit(
                id=f"fixed-visit-{number}",
                visit_code=f"FIXED-{number}",
                patient_id="pat-01",
                queue_number=number,
                status="REGISTERED",
            )
        )
        db.flush()
        db.add(
            VisitProgress(
                id=f"fixed-progress-{number}",
                visit_id=f"fixed-visit-{number}",
                exam_service_id="es-kham-noi",
                service_point_id="sp-internal",
                status="WAITING",
                queued_at=get_utc_now(),
                version=1,
            )
        )
    db.commit()
    expected = {f"fixed-progress-{n}": n for n in [1, 2, 3]}
    await assert_fixed_numbers_after_transition(
        db, "fixed-progress-1", "IN_PROGRESS", expected
    )
    await assert_fixed_numbers_after_transition(
        db, "fixed-progress-1", "COMPLETED", expected
    )
    await VisitService(db).undo_status_transition("fixed-progress-1", "acc-doctor-01")
    db.expire_all()
    buckets = QueueRepository(db).get_queue_patients_for_service_point("sp-internal")
    assert {
        p["progress_id"]: p["queue_number"] for group in buckets.values() for p in group
    } == expected
    db.add(
        Visit(
            id="fixed-visit-4",
            visit_code="FIXED-4",
            patient_id="pat-01",
            queue_number=4,
            status="REGISTERED",
        )
    )
    db.flush()
    db.add(
        VisitProgress(
            id="fixed-progress-4",
            visit_id="fixed-visit-4",
            exam_service_id="es-kham-noi",
            service_point_id="sp-internal",
            status="WAITING",
            queued_at=get_utc_now(),
            version=1,
        )
    )
    db.commit()
    expected["fixed-progress-4"] = 4
    db.expire_all()
    buckets = QueueRepository(db).get_queue_patients_for_service_point("sp-internal")
    assert {
        p["progress_id"]: p["queue_number"] for group in buckets.values() for p in group
    } == expected


def test_queue_wait_time_formula():
    """Kiểm tra công thức thời gian chờ: (waiting * avg_duration) / max(1, resources)."""
    # 6 người chờ, mỗi người 600s, 2 bàn khám -> (6 * 600) / 2 = 1800s (30 phút)
    wait_time = QueueService.calculate_estimated_wait_seconds(
        waiting_count=6, avg_duration_seconds=600, resource_count=2
    )
    assert wait_time == 1800

    # 0 người chờ -> 0s
    assert QueueService.calculate_estimated_wait_seconds(0, 600, 2) == 0

    # 1 người chờ, 1 bàn khám -> 600s
    assert QueueService.calculate_estimated_wait_seconds(1, 600, 1) == 600
