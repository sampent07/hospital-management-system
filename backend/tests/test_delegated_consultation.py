from datetime import timedelta

import pytest

from app.core.database import get_utc_now
from app.core.exceptions import AppException, PermissionDenied
from app.core.permissions import (
    effective_doctor,
    get_current_user_payload,
    require_permission,
)
from app.core.security import create_access_token
from app.models import Account, Authorization, SystemLog, VisitProgress
from app.schemas.authorization import AuthorizationCreate
from app.schemas.clinical import DiagnosisCreate
from app.schemas.visit import StatusTransitionRequest, VisitCreateRequest
from app.services.auth_service import AuthService
from app.services.authorization_service import AuthorizationService
from app.services.clinical_service import ClinicalService
from app.services.visit_service import VisitService


def test_coordinator_options_use_current_database_name(db_session):
    coordinator = Account(
        id="name-test",
        username="name-test",
        full_name="Updated coordinator name",
        role="COORDINATOR",
        status="ACTIVE",
        hashed_password="unused",
    )
    db_session.add(coordinator)
    db_session.commit()
    service = AuthorizationService(db_session)
    assert {
        "id": coordinator.id,
        "full_name": "Updated coordinator name",
    } in service.coordinator_options()
    coordinator.full_name = "Renamed coordinator"
    db_session.commit()
    assert {
        "id": coordinator.id,
        "full_name": "Renamed coordinator",
    } in service.coordinator_options()
    coordinator.status = "DISABLED"
    db_session.commit()
    assert all(item["id"] != coordinator.id for item in service.coordinator_options())


def prepare(db):
    coordinator = Account(
        id="proxy-coordinator",
        username="proxy-coordinator",
        full_name="Sample secretary",
        role="COORDINATOR",
        status="ACTIVE",
        hashed_password="unused",
        assigned_service_point_id="sp-internal",
    )
    db.add(coordinator)
    db.commit()
    authorization = AuthorizationService(db).create_authorization(
        "acc-doctor-01",
        AuthorizationCreate(
            coordinator_id=coordinator.id, ended_at=get_utc_now() + timedelta(hours=1)
        ),
    )
    token = create_access_token(subject=coordinator.id, role="COORDINATOR")
    return coordinator, authorization, token


def test_pending_has_no_doctor_rights_active_has_rights_and_revoke_removes_them(
    db_session,
):
    coordinator, authorization, token = prepare(db_session)
    payload = get_current_user_payload(token, db_session)
    with pytest.raises(PermissionDenied):
        require_permission("clinical:diagnose")(payload)
    AuthorizationService(db_session).accept_authorization(
        authorization.id, coordinator.id
    )
    payload = get_current_user_payload(token, db_session)
    require_permission("clinical:diagnose")(payload)
    require_permission("clinical:prescribe")(payload)
    require_permission("service_order:create")(payload)
    assert payload["sub"] == coordinator.id
    assert effective_doctor(payload) == "acc-doctor-01"
    profile = AuthService(db_session).get_account_profile(coordinator.id)
    assert profile["role"] == "COORDINATOR"
    assert profile["acting_doctor_id"] == "acc-doctor-01"
    AuthorizationService(db_session).revoke_authorization(
        authorization.id, "acc-doctor-01"
    )
    with pytest.raises(PermissionDenied):
        require_permission("clinical:diagnose")(
            get_current_user_payload(token, db_session)
        )
    assert "delegation" not in db_session.info


def test_expired_authorization_does_not_grant_doctor_rights(db_session):
    coordinator, authorization, token = prepare(db_session)
    AuthorizationService(db_session).accept_authorization(
        authorization.id, coordinator.id
    )
    row = db_session.get(Authorization, authorization.id)
    row.ended_at = get_utc_now() - timedelta(seconds=1)
    db_session.commit()
    with pytest.raises(PermissionDenied):
        require_permission("service_order:create")(
            get_current_user_payload(token, db_session)
        )


@pytest.mark.asyncio
async def test_proxy_writes_doctor_current_patient_but_audits_real_secretary(
    db_session,
):
    coordinator, authorization, token = prepare(db_session)
    visit_service = VisitService(db_session)
    visit = visit_service.create_visit(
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
    db_session.add(progress)
    db_session.commit()
    await visit_service.update_progress_status(
        progress.id,
        StatusTransitionRequest(new_status="IN_PROGRESS", expected_version=1),
        "acc-doctor-01",
    )
    AuthorizationService(db_session).accept_authorization(
        authorization.id, coordinator.id
    )
    payload = get_current_user_payload(token, db_session)
    principal = effective_doctor(payload)
    assert visit_service.current_consultation(principal).id == progress.id
    clinical = ClinicalService(db_session)
    clinical.require_current_consultation(visit.id, principal)
    diagnosis = clinical.record_diagnosis(
        DiagnosisCreate(
            visit_id=visit.id, diagnosis_description="Sample delegated entry"
        ),
        principal,
    )
    assert diagnosis.doctor_id == "acc-doctor-01"
    log = (
        db_session.query(SystemLog).filter_by(action_type="PROXY_CLINICAL_WRITE").one()
    )
    assert log.actor_id == coordinator.id
    assert log.details["doctor_id"] == "acc-doctor-01"
    assert log.details["authorization_id"] == authorization.id
    assert progress.performed_by_id == "acc-doctor-01"


def test_expired_pending_cannot_be_accepted(db_session):
    coordinator, authorization, _token = prepare(db_session)
    row = db_session.get(Authorization, authorization.id)
    row.ended_at = get_utc_now() - timedelta(seconds=1)
    db_session.commit()
    with pytest.raises(AppException):
        AuthorizationService(db_session).accept_authorization(
            authorization.id, coordinator.id
        )
