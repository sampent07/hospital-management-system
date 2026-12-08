import pytest

from app.core.exceptions import AppException, PermissionDenied
from app.models import (
    Account,
    ExamService,
    Package,
    PackageServiceItem,
    ServicePoint,
    VisitProgress,
)
from app.schemas.clinical import ConclusionCreate
from app.schemas.visit import StatusTransitionRequest, VisitCreateRequest
from app.services.clinical_service import ClinicalService
from app.services.order_service import OrderService
from app.services.visit_service import VisitService


def prepare(db):
    service = VisitService(db)
    db.get(ServicePoint, "sp-internal").resource_count = 3
    visits = [
        service.create_visit(
            VisitCreateRequest(patient_id="pat-01", visit_type="SYMPTOM_ORDER"),
            "acc-doctor-01",
        )
        for _ in range(2)
    ]
    items = [
        VisitProgress(
            visit_id=v.id,
            exam_service_id="es-kham-noi",
            service_point_id="sp-internal",
            status="WAITING",
            version=1,
        )
        for v in visits
    ]
    db.add_all(items)
    db.commit()
    return service, visits, items


@pytest.mark.asyncio
async def test_doctor_cannot_start_second_patient_and_can_continue_after_finish(
    db_session,
):
    service, visits, items = prepare(db_session)
    await service.update_progress_status(
        items[0].id,
        StatusTransitionRequest(new_status="IN_PROGRESS", expected_version=1),
        "acc-doctor-01",
    )
    assert (
        VisitService(db_session).current_consultation("acc-doctor-01").visit_id
        == visits[0].id
    )
    with pytest.raises(AppException) as error:
        await service.update_progress_status(
            items[1].id,
            StatusTransitionRequest(new_status="IN_PROGRESS", expected_version=1),
            "acc-doctor-01",
        )
    assert error.value.code == "DOCTOR_BUSY"
    assert items[1].status == "WAITING"
    await service.update_progress_status(
        items[0].id,
        StatusTransitionRequest(new_status="COMPLETED", expected_version=2),
        "acc-doctor-01",
    )
    await service.update_progress_status(
        items[1].id,
        StatusTransitionRequest(new_status="IN_PROGRESS", expected_version=1),
        "acc-doctor-01",
    )
    assert service.current_consultation("acc-doctor-01").visit_id == visits[1].id


@pytest.mark.asyncio
async def test_package_order_only_current_visit_and_skip_existing_services(db_session):
    service, visits, items = prepare(db_session)
    await service.update_progress_status(
        items[0].id,
        StatusTransitionRequest(new_status="IN_PROGRESS", expected_version=1),
        "acc-doctor-01",
    )
    db_session.add(
        ExamService(
            id="extra-service",
            code="EXTRA",
            name="Sample extra",
            category="Sample",
            default_service_point_id="sp-internal",
        )
    )
    db_session.add(
        Package(id="sample-package", code="PKG", name="Sample package", status="ACTIVE")
    )
    db_session.flush()
    db_session.add_all(
        [
            PackageServiceItem(package_id="sample-package", exam_service_id=sid)
            for sid in ["es-kham-noi", "extra-service"]
        ]
    )
    db_session.commit()
    orders = OrderService(db_session)
    with pytest.raises(PermissionDenied):
        orders.order_services(visits[1].id, [], "sample-package", "acc-doctor-01")
    created = orders.order_services(
        visits[0].id, ["extra-service"], "sample-package", "acc-doctor-01"
    )
    assert len(created) == 1
    assert created[0].exam_service_id == "extra-service"
    assert created[0].service_source == "PACKAGE"
    assert (
        orders.order_services(visits[0].id, [], "sample-package", "acc-doctor-01") == []
    )
    assert db_session.query(VisitProgress).filter_by(visit_id=visits[0].id).count() == 2


@pytest.mark.asyncio
async def test_final_conclusion_closes_current_service_and_releases_doctor(db_session):
    service, visits, items = prepare(db_session)
    await service.update_progress_status(
        items[0].id,
        StatusTransitionRequest(new_status="IN_PROGRESS", expected_version=1),
        "acc-doctor-01",
    )
    clinical = ClinicalService(db_session)
    current = clinical.require_current_consultation(visits[0].id, "acc-doctor-01")
    with pytest.raises(PermissionDenied):
        clinical.require_current_consultation(visits[1].id, "acc-doctor-01")
    clinical.create_conclusion(
        ConclusionCreate(visit_id=visits[0].id, conclusion_text="Sample final"),
        "acc-doctor-01",
        current_progress=current,
    )
    assert items[0].status == "COMPLETED"
    assert visits[0].status == "COMPLETED"
    assert service.current_consultation("acc-doctor-01") is None


@pytest.mark.asyncio
async def test_different_doctors_can_each_have_one_patient(db_session):
    service, visits, items = prepare(db_session)
    db_session.add(
        Account(
            id="second-doctor",
            username="second-doctor",
            full_name="Sample doctor 2",
            hashed_password="unused",
            role="DOCTOR",
            status="ACTIVE",
            assigned_service_point_id="sp-internal",
        )
    )
    db_session.commit()
    await service.update_progress_status(
        items[0].id,
        StatusTransitionRequest(new_status="IN_PROGRESS", expected_version=1),
        "acc-doctor-01",
    )
    await service.update_progress_status(
        items[1].id,
        StatusTransitionRequest(new_status="IN_PROGRESS", expected_version=1),
        "second-doctor",
    )
    assert service.current_consultation("acc-doctor-01").visit_id == visits[0].id
    assert service.current_consultation("second-doctor").visit_id == visits[1].id


@pytest.mark.asyncio
async def test_invalid_package_does_not_add_any_services(db_session):
    service, visits, items = prepare(db_session)
    await service.update_progress_status(
        items[0].id,
        StatusTransitionRequest(new_status="IN_PROGRESS", expected_version=1),
        "acc-doctor-01",
    )
    with pytest.raises(AppException):
        OrderService(db_session).order_services(
            visits[0].id, [], "missing-package", "acc-doctor-01"
        )
    assert db_session.query(VisitProgress).filter_by(visit_id=visits[0].id).count() == 1
