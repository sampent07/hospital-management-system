import pytest

from app.core.exceptions import AppException, PermissionDenied
from app.models.account import Account, SystemLog
from app.models.route import Route
from app.models.visit import VisitProgress
from app.schemas.route import RouteDecisionRequest
from app.schemas.visit import StatusTransitionRequest, VisitCreateRequest
from app.services.auth_service import AuthService
from app.services.route_service import RouteService
from app.services.visit_service import VisitService


@pytest.mark.asyncio
async def test_coordinator_can_only_update_assigned_point(db_session):
    coordinator = Account(
        id="assigned-coordinator",
        username="assigned-coordinator",
        full_name="Sample coordinator",
        hashed_password="unused",
        role="COORDINATOR",
        status="ACTIVE",
        assigned_service_point_id="sp-internal",
    )
    db_session.add(coordinator)
    progress = VisitProgress(
        visit_id="sample",
        exam_service_id="es-kham-noi",
        service_point_id="sp-reception",
        status="NOT_STARTED",
        version=1,
    )
    db_session.add(progress)
    db_session.commit()
    request = StatusTransitionRequest(new_status="WAITING", expected_version=1)
    with pytest.raises(PermissionDenied):
        await VisitService(db_session).update_progress_status(
            progress.id, request, coordinator.id
        )
    AuthService(db_session).assign_service_point(
        coordinator.id, "sp-reception", "acc-admin-01"
    )
    result = await VisitService(db_session).update_progress_status(
        progress.id, request, coordinator.id
    )
    assert result.status == "WAITING"


def test_profile_changes_require_review_and_cannot_be_reviewed_twice(db_session):
    service = AuthService(db_session)
    account = db_session.get(Account, "acc-doctor-01")
    old_name = account.full_name
    service.update_profile(account.id, full_name="Updated sample name")
    assert account.full_name == old_name
    request = service.list_profile_requests()[0]
    assert request["status"] == "PENDING"
    service.decide_profile_request(request["id"], True, "acc-admin-01")
    assert account.full_name == "Updated sample name"
    with pytest.raises(AppException) as error:
        service.decide_profile_request(request["id"], True, "acc-admin-01")
    assert error.value.status_code == 409
    assert (
        db_session.query(SystemLog).filter_by(action_type="PROFILE_REQUEST").count()
        == 1
    )


def test_rejected_profile_and_self_approval_do_not_change_account(db_session):
    service = AuthService(db_session)
    account = db_session.get(Account, "acc-doctor-01")
    old_name = account.full_name
    service.update_profile(account.id, full_name="Rejected name")
    request = service.list_profile_requests()[0]
    with pytest.raises(AppException):
        service.decide_profile_request(request["id"], True, account.id)
    service.decide_profile_request(request["id"], False, "acc-admin-01")
    assert account.full_name == old_name


def test_stale_route_cannot_replace_current_route(db_session):
    visit = VisitService(db_session).create_visit(
        VisitCreateRequest(patient_id="pat-01", visit_type="SYMPTOM_ORDER"),
        "acc-doctor-01",
    )
    original = Route(visit_id=visit.id, status="ACTIVE", version=1)
    stale = Route(visit_id=visit.id, status="PROPOSED", version=2)
    latest = Route(visit_id=visit.id, status="PROPOSED", version=3)
    db_session.add_all([original, stale, latest])
    db_session.commit()
    service = RouteService(db_session)
    with pytest.raises(AppException) as error:
        service.record_decision(
            stale.id,
            RouteDecisionRequest(decision_type="ACCEPTED_NEW"),
            "acc-doctor-01",
        )
    assert error.value.code == "STALE_ROUTE"
    assert service.current_route(visit.id).id == original.id


@pytest.mark.asyncio
async def test_admin_reassignment_changes_doctor_allowed_point(db_session):
    service = VisitService(db_session)
    progress = VisitProgress(
        visit_id="sample",
        exam_service_id="es-kham-noi",
        service_point_id="sp-reception",
        status="NOT_STARTED",
        version=1,
    )
    db_session.add(progress)
    db_session.commit()
    request = StatusTransitionRequest(new_status="WAITING", expected_version=1)
    with pytest.raises(PermissionDenied):
        await service.update_progress_status(progress.id, request, "acc-doctor-01")
    AuthService(db_session).assign_service_point(
        "acc-doctor-01", "sp-reception", "acc-admin-01"
    )
    result = await service.update_progress_status(progress.id, request, "acc-doctor-01")
    assert result.status == "WAITING"
    assert (
        db_session.query(SystemLog)
        .filter_by(action_type="ASSIGN_SERVICE_POINT")
        .count()
        == 1
    )


@pytest.mark.asyncio
@pytest.mark.parametrize("decision", ["ACCEPTED_NEW", "KEPT_EXISTING"])
async def test_route_proposal_preserves_active_route_until_decision(
    db_session, monkeypatch, decision
):
    visit = VisitService(db_session).create_visit(
        VisitCreateRequest(patient_id="pat-01", visit_type="SYMPTOM_ORDER"),
        "acc-doctor-01",
    )
    db_session.add(
        VisitProgress(
            visit_id=visit.id,
            exam_service_id="es-kham-noi",
            service_point_id="sp-internal",
            status="NOT_STARTED",
            version=1,
        )
    )
    original = Route(
        visit_id=visit.id,
        status="ACTIVE",
        version=1,
        estimated_total_duration_seconds=1200,
    )
    db_session.add(original)
    db_session.commit()

    async def infer(**kwargs):
        return {
            "estimated_total_duration_seconds": 600,
            "steps": [
                {
                    "service_id": "es-kham-noi",
                    "step_order": 1,
                    "estimated_wait_seconds": 0,
                    "estimated_service_seconds": 600,
                }
            ],
        }

    monkeypatch.setattr(
        "app.services.route_service.ai_client.infer_next_step_or_route", infer
    )
    service = RouteService(db_session)
    proposal = await service.calculate_or_recalculate_route(
        visit.visit_code, actor_id="acc-doctor-01"
    )
    assert proposal.status == "PROPOSED"
    assert service.current_route(visit.id).id == original.id
    service.record_decision(
        proposal.id,
        RouteDecisionRequest(decision_type=decision, is_proxy_action=True),
        "acc-doctor-01",
    )
    current = service.current_route(visit.id)
    assert current.id == (proposal.id if decision == "ACCEPTED_NEW" else original.id)
    with pytest.raises(AppException):
        service.record_decision(
            proposal.id, RouteDecisionRequest(decision_type=decision), "acc-doctor-01"
        )
