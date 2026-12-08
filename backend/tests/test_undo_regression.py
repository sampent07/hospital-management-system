from datetime import UTC, datetime
from unittest.mock import AsyncMock

import pytest

from app.core.exceptions import VisitAlreadyCompleted
from app.models.account import SystemLog
from app.models.visit import VisitProgress
from app.schemas.clinical import ConclusionCreate
from app.schemas.visit import VisitCreateRequest
from app.services.clinical_service import ClinicalService
from app.services.visit_service import VisitService


@pytest.mark.asyncio
async def test_undo_sqlite_timestamp_records_actor_and_audit(db_session):
    progress = VisitProgress(
        visit_id="dummy-visit",
        exam_service_id="es-kham-noi",
        service_point_id="sp-internal",
        status="COMPLETED",
        version=3,
        completed_at=datetime.now(UTC),
    )
    db_session.add(progress)
    db_session.commit()
    db_session.refresh(progress)
    result = await VisitService(db_session).undo_status_transition(
        progress.id, actor_id="acc-doctor-01"
    )
    assert result.status == "IN_PROGRESS"
    assert result.completed_at is None
    assert result.version == 4
    assert result.performed_by_id == "acc-doctor-01"
    log = db_session.query(SystemLog).filter_by(action_type="UNDO_STATUS").one()
    assert log.details["from_status"] == "COMPLETED"
    assert log.actor_id == "acc-doctor-01"


@pytest.mark.asyncio
async def test_cannot_undo_service_after_visit_conclusion(db_session, monkeypatch):
    service = VisitService(db_session)
    visit = service.create_visit(
        VisitCreateRequest(patient_id="pat-01", visit_type="SYMPTOM_ORDER"),
        creator_id="acc-doctor-01",
    )
    progress = VisitProgress(
        visit_id=visit.id,
        exam_service_id="es-kham-noi",
        service_point_id="sp-internal",
        status="COMPLETED",
        version=3,
        completed_at=datetime.now(UTC),
    )
    db_session.add(progress)
    db_session.commit()
    conclusion = ClinicalService(db_session).create_conclusion(
        ConclusionCreate(visit_id=visit.id, conclusion_text="Sample final conclusion"),
        doctor_account_id="acc-doctor-01",
    )
    completed_at = progress.completed_at
    visit_completed_at = visit.completed_at
    broadcast = AsyncMock()
    monkeypatch.setattr(
        "app.services.visit_service.ws_manager.broadcast_event", broadcast
    )

    with pytest.raises(VisitAlreadyCompleted) as error:
        await service.undo_status_transition(progress.id, actor_id="acc-doctor-01")

    assert error.value.status_code == 409
    assert error.value.code == "VISIT_ALREADY_COMPLETED"
    db_session.refresh(progress)
    db_session.refresh(visit)
    db_session.refresh(conclusion)
    assert progress.status == "COMPLETED"
    assert progress.version == 3
    assert progress.completed_at == completed_at
    assert visit.status == "COMPLETED"
    assert visit.completed_at == visit_completed_at
    assert conclusion.conclusion_text == "Sample final conclusion"
    assert db_session.query(SystemLog).filter_by(action_type="UNDO_STATUS").count() == 0
    broadcast.assert_not_awaited()
