from datetime import timedelta
from uuid import uuid4

import pytest

from app.core.database import get_utc_now
from app.core.exceptions import AppException
from app.models import (
    Appointment,
    Conclusion,
    Diagnosis,
    ExamService,
    Prescription,
    SystemLog,
    VisitProgress,
)
from app.schemas.clinical import PrescriptionItemCreate
from app.schemas.consultation import ConsultationDraft, FollowUpDraft
from app.schemas.visit import StatusTransitionRequest, VisitCreateRequest
from app.services.consultation_service import ConsultationService
from app.services.visit_service import VisitService


async def setup_case(db):
    visits = VisitService(db)
    visit = visits.create_visit(
        VisitCreateRequest(patient_id="pat-01", visit_type="SYMPTOM_ORDER"),
        "acc-doctor-01",
    )
    progress = VisitProgress(
        visit_id=visit.id,
        exam_service_id="es-kham-noi",
        service_point_id="sp-internal",
        status="WAITING",
        version=1,
    )
    db.add(progress)
    db.add(
        ExamService(
            id="new-test-service",
            code="NEW-TEST",
            name="New sample service",
            category="Sample",
            default_service_point_id="sp-internal",
        )
    )
    db.commit()
    await visits.update_progress_status(
        progress.id,
        StatusTransitionRequest(new_status="IN_PROGRESS", expected_version=1),
        "acc-doctor-01",
    )
    draft = ConsultationDraft(
        request_id=uuid4(),
        progress_id=progress.id,
        expected_version=2,
        diagnosis="Sample draft diagnosis",
        treatment_plan="Sample plan",
        advice="Sample advice",
        drugs=[
            PrescriptionItemCreate(
                drug_name="Sample drug",
                dosage="Sample dose",
                unit="Sample unit",
                quantity=1,
                usage_instructions="For testing only",
            )
        ],
        follow_up=FollowUpDraft(
            appointment_time=get_utc_now() + timedelta(days=2), notes="Sample follow-up"
        ),
    )
    return visit, progress, draft


@pytest.mark.asyncio
async def test_preview_contains_unsaved_content_and_does_not_write(db_session):
    visit, progress, draft = await setup_case(db_session)
    sheet = ConsultationService(db_session).preview(visit.id, draft, "acc-doctor-01")
    assert sheet.summary.diagnoses[-1].diagnosis_description == draft.diagnosis
    assert sheet.summary.prescriptions[-1].items[0].drug_name == "Sample drug"
    assert sheet.follow_up.notes == "Sample follow-up"
    assert db_session.query(Diagnosis).count() == 0
    assert db_session.query(Appointment).count() == 0
    assert progress.status == "IN_PROGRESS"
    assert (
        VisitService(db_session).current_consultation("acc-doctor-01").id == progress.id
    )


@pytest.mark.asyncio
async def test_print_order_saves_everything_once_and_releases_only_room_case(
    db_session,
):
    visit, progress, draft = await setup_case(db_session)
    draft.service_ids = ["new-test-service"]
    service = ConsultationService(db_session)
    first = service.finalize(visit.id, draft, "acc-doctor-01")
    second = service.finalize(visit.id, draft, "acc-doctor-01")
    assert first.sheet_type == second.sheet_type == "ORDER"
    assert progress.status == "COMPLETED"
    assert visit.status == "IN_PROGRESS"
    assert db_session.query(Diagnosis).count() == 1
    assert db_session.query(Prescription).count() == 1
    assert db_session.query(Appointment).count() == 1
    assert (
        db_session.query(VisitProgress)
        .filter_by(exam_service_id="new-test-service")
        .count()
        == 1
    )
    assert VisitService(db_session).current_consultation("acc-doctor-01") is None
    assert db_session.query(Conclusion).count() == 0
    draft.advice = "Changed after save"
    with pytest.raises(AppException) as error:
        service.finalize(visit.id, draft, "acc-doctor-01")
    assert error.value.code == "PRINT_REQUEST_CONFLICT"


@pytest.mark.asyncio
async def test_print_final_result_completes_visit(db_session):
    visit, progress, draft = await setup_case(db_session)
    draft.conclusion = "Final sample conclusion"
    service = ConsultationService(db_session)
    assert service.preview(visit.id, draft, "acc-doctor-01").sheet_type == "RESULT"
    result = service.finalize(visit.id, draft, "acc-doctor-01")
    assert result.sheet_type == "RESULT"
    assert visit.status == "COMPLETED"
    assert progress.status == "COMPLETED"
    assert result.summary.conclusion.conclusion_text == draft.conclusion


@pytest.mark.asyncio
async def test_final_conclusion_cannot_close_newly_ordered_services(db_session):
    visit, progress, draft = await setup_case(db_session)
    draft.conclusion = "Sample final"
    draft.service_ids = ["new-test-service"]
    with pytest.raises(AppException):
        ConsultationService(db_session).finalize(visit.id, draft, "acc-doctor-01")
    db_session.refresh(progress)
    assert progress.status == "IN_PROGRESS"
    assert db_session.query(Diagnosis).count() == 0
    assert db_session.query(Appointment).count() == 0


@pytest.mark.asyncio
async def test_failure_rolls_back_orders_and_all_clinical_content(
    db_session, monkeypatch
):
    visit, progress, draft = await setup_case(db_session)
    draft.service_ids = ["new-test-service"]
    service = ConsultationService(db_session)
    original = service.repo.store_content

    def fail(*args, **kwargs):
        original(*args, **kwargs)
        db_session.flush()
        raise RuntimeError("Injected storage failure")

    monkeypatch.setattr(service.repo, "store_content", fail)
    with pytest.raises(RuntimeError):
        service.finalize(visit.id, draft, "acc-doctor-01")
    assert db_session.query(Diagnosis).count() == 0
    assert db_session.query(Prescription).count() == 0
    assert db_session.query(Appointment).count() == 0
    assert (
        db_session.query(VisitProgress)
        .filter_by(exam_service_id="new-test-service")
        .count()
        == 0
    )
    assert (
        db_session.query(SystemLog)
        .filter_by(action_type="CONSULTATION_PRINT_SAVED")
        .count()
        == 0
    )
    db_session.refresh(progress)
    assert progress.status == "IN_PROGRESS"
