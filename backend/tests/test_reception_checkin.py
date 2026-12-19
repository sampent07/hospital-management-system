import asyncio
from datetime import timedelta

from app.models.account import Account
from app.models.customer import Patient
from app.core.database import get_utc_now, get_facility_tz
from app.models.account import SystemLog
from app.models.customer import (
    Appointment,
    Company,
    CompanyBatchPatient,
    CompanyExamBatch,
    CompanyPackageRegistration,
)
from app.models.package import Constraint, Package, PackageServiceItem, PackageTier, StepConstraint
from app.models.service import ExamService
from app.models.visit import Visit, VisitProgress
from app.schemas.route import RouteDecisionRequest
from app.schemas.visit import ArrivalConfirmationRequest
from app.services.patient_service import PatientService
from app.services.route_service import RouteService
from app.services.visit_service import VisitService


def test_reception_checkin_marks_enterprise_slot_used_and_creates_enterprise_visit(db_session, monkeypatch):
    tier = PackageTier(id="tier-reception", code="TIER-RECEPTION", name="Tiêu chuẩn", tier_order=1)
    package = Package(
        id="pkg-reception", code="PKG-RECEPTION", name="Gói doanh nghiệp", package_type="ENTERPRISE",
        base_price=100000, package_tier_id=tier.id,
    )
    company = Company(id="company-reception", code="DN-RECEPTION", name="Doanh nghiệp mẫu", tax_code="0123456789")
    now = get_utc_now()
    registration = CompanyPackageRegistration(
        id="reg-reception", company_id=company.id, package_id=package.id, target_group="Nhân viên",
        quantity_registered=1, valid_from=now - timedelta(days=1), valid_to=now + timedelta(days=1), status="ACTIVE",
    )
    facility_today = now.astimezone(get_facility_tz()).date()
    batch = CompanyExamBatch(
        id="batch-reception", company_id=company.id, company_package_registration_id=registration.id,
        batch_code="BATCH-RECEPTION", name="Đợt khám mẫu", start_date=facility_today, end_date=facility_today,
        status="CONFIRMED", approval_status="APPROVED",
    )
    appointment = Appointment(
        id="appointment-reception", patient_id="pat-01", package_id=package.id,
        appointment_time=now, appointment_type="FIRST_VISIT", appointment_code="APT-RECEPTION-1", status="CONFIRMED",
    )
    assignment = CompanyBatchPatient(
        id="assignment-reception", batch_id=batch.id, patient_id="pat-01", appointment_id=appointment.id,
        status="BOOKED",
    )
    service = db_session.query(ExamService).filter_by(id="es-kham-noi").one()
    later_service = ExamService(
        name="Dịch vụ mẫu tiếp theo", code="TST-FOLLOWING", category="TEST",
        default_service_point_id="sp-internal",
    )
    constraint = Constraint(code="TST-PRECEDES", display_code="TST-PRECEDES", name="Thứ tự mẫu")
    employee = Account(id="acc-employee-reception", username="employee-reception", hashed_password="x",
                       full_name="Nhân viên mẫu", role="PATIENT", status="ACTIVE")
    patient = db_session.get(Patient, "pat-01")
    patient.account_id = employee.id
    patient.is_account_owner = True
    db_session.add(employee)
    db_session.add_all([tier, package, company, registration, batch, appointment, assignment, later_service, constraint])
    db_session.flush()
    db_session.add_all([
        PackageServiceItem(package_id=package.id, exam_service_id=item.id, is_mandatory=True)
        for item in (service, later_service)
    ])
    db_session.add(StepConstraint(constraint_id=constraint.id, prior_service_id=service.id,
                                  later_service_id=later_service.id, relation_type="PRECEDES"))
    db_session.commit()

    patient_service = PatientService(db_session)
    assert patient_service.list_my_company_batches(employee.id)[0].assignment_status == "BOOKED"
    assert patient_service.list_upcoming_company_appointments()[0].appointment_id == appointment.id
    visit = patient_service.staff_check_in_appointment("acc-admin-01", appointment.appointment_code)

    db_session.refresh(assignment)
    db_session.refresh(appointment)
    assert visit.appointment_id == appointment.id
    assert visit.company_registration_id == registration.id
    assert assignment.status == "USED"
    assert appointment.status == "CHECKED_IN"
    assert patient_service.list_my_company_batches(employee.id)[0].assignment_status == "USED"
    assert patient_service.list_upcoming_company_appointments() == []
    assert db_session.query(SystemLog).filter_by(action_type="STAFF_APPOINTMENT_CHECKED_IN").count() == 1
    assert db_session.query(Visit).filter_by(appointment_id=appointment.id).count() == 1

    from app.services.route_service import ai_client

    async def infer_next_step_or_route(*, patient_state, valid_activities, queue_metrics):
        assert patient_state["visit_id"] == visit.id
        assert {activity["service_id"] for activity in valid_activities} == {service.id, later_service.id}
        assert "sp-internal" in queue_metrics
        return {
            "suggestion_source": "AI_RL",
            "estimated_total_duration_seconds": 600,
            "steps": [{"service_id": item.id, "step_order": index, "estimated_wait_seconds": 0,
                       "estimated_service_seconds": 300}
                      for index, item in enumerate((later_service, service), start=1)],
        }

    monkeypatch.setattr(ai_client, "infer_next_step_or_route", infer_next_step_or_route)
    routes = RouteService(db_session)
    route = asyncio.run(routes.calculate_or_recalculate_route(visit.id, is_initial=True))
    assert route.status == "ACTIVE"
    assert [(step.step_order, step.service_id) for step in route.steps] == [(1, service.id), (2, later_service.id)]
    assert routes.get_current_route(visit.id, employee.id).id == route.id

    async def improved_route(**kwargs):
        result = await infer_next_step_or_route(**kwargs)
        return {**result, "estimated_total_duration_seconds": 300}

    monkeypatch.setattr(ai_client, "infer_next_step_or_route", improved_route)
    proposed = asyncio.run(routes.calculate_or_recalculate_route(visit.id, actor_id=employee.id))
    assert proposed.status == "PROPOSED"
    assert routes.get_current_route(visit.id, employee.id).id == route.id
    routes.record_decision(proposed.id, RouteDecisionRequest(decision_type="ACCEPTED_NEW"), employee.id)
    assert routes.get_current_route(visit.id, employee.id).id == proposed.id


def test_reception_checkin_reuses_existing_visit(db_session):
    appointment = Appointment(
        id="appointment-existing", patient_id="pat-01", appointment_time=get_utc_now(),
        appointment_type="FIRST_VISIT", appointment_code="APT-EXISTING-1", status="CHECKED_IN",
    )
    visit = Visit(
        id="visit-existing", visit_code="VK-EXISTING", display_code="VK-EXISTING",
        patient_id="pat-01", appointment_id=appointment.id, queue_number=12,
    )
    db_session.add_all([appointment, visit])
    db_session.commit()

    result = PatientService(db_session).staff_check_in_appointment("acc-admin-01", appointment.appointment_code)

    assert result.id == visit.id


def test_reception_checkin_personal_package_creates_progress(db_session):
    tier = PackageTier(id="tier-personal-counter", code="TIER-PERSONAL", name="Mẫu", tier_order=1)
    package = Package(id="pkg-personal-counter", code="PKG-PERSONAL", name="Gói cá nhân mẫu",
                      package_type="INDIVIDUAL", base_price=100000, package_tier_id=tier.id)
    appointment = Appointment(id="personal-counter", patient_id="pat-01", package_id=package.id,
                              appointment_time=get_utc_now(), appointment_type="PACKAGE",
                              appointment_code="APT-PERSONAL-COUNTER", status="CONFIRMED")
    db_session.add_all([tier, package, appointment, PackageServiceItem(
        package_id=package.id, exam_service_id="es-kham-noi", is_mandatory=True,
    )])
    db_session.commit()

    result = PatientService(db_session).staff_check_in_appointment(
        "acc-admin-01", " apt-personal-counter ",
    )

    assert result.appointment_id == appointment.id
    assert result.company_registration_id is None
    assert result.progress_items[0].exam_service_id == "es-kham-noi"
    assert result.progress_items[0].status == "WAITING"


def test_doctor_cancel_keeps_history_and_releases_enterprise_slot(db_session):
    tier = PackageTier(id="tier-cancel", code="TIER-CANCEL", name="Tiêu chuẩn", tier_order=1)
    package = Package(
        id="pkg-cancel", code="PKG-CANCEL", name="Gói doanh nghiệp", package_type="ENTERPRISE",
        base_price=100000, package_tier_id=tier.id,
    )
    company = Company(id="company-cancel", code="DN-CANCEL", name="Doanh nghiệp mẫu", tax_code="0123456789")
    now = get_utc_now()
    registration = CompanyPackageRegistration(
        id="reg-cancel", company_id=company.id, package_id=package.id, target_group="Nhân viên",
        quantity_registered=1, valid_from=now - timedelta(days=1), valid_to=now + timedelta(days=1), status="ACTIVE",
    )
    today = now.astimezone(get_facility_tz()).date()
    batch = CompanyExamBatch(
        id="batch-cancel", company_id=company.id, company_package_registration_id=registration.id,
        batch_code="BATCH-CANCEL", name="Đợt khám", start_date=today, end_date=today,
        status="CONFIRMED", approval_status="APPROVED",
    )
    appointment = Appointment(
        id="appointment-cancel", patient_id="pat-01", package_id=package.id,
        appointment_time=now, appointment_type="PACKAGE", appointment_code="APT-CANCEL-1",
        status="CHECKED_IN",
    )
    assignment = CompanyBatchPatient(
        id="assignment-cancel", batch_id=batch.id, patient_id="pat-01",
        appointment_id=appointment.id, status="USED",
    )
    visit = Visit(
        id="visit-cancel", visit_code="VK-CANCEL", display_code="LK-CANCEL",
        patient_id="pat-01", appointment_id=appointment.id, package_id=package.id,
        queue_number=13, status="IN_PROGRESS",
    )
    progress = VisitProgress(
        id="progress-cancel", visit_id=visit.id, exam_service_id="es-kham-noi",
        service_point_id="sp-internal", status="IN_PROGRESS", performed_by_id="acc-doctor-01",
    )
    db_session.add_all([tier, package, company, registration, batch, appointment, assignment, visit, progress])
    db_session.commit()

    result = asyncio.run(
        VisitService(db_session).cancel_in_progress(progress.id, "acc-doctor-01", "Bệnh nhân cần rời viện")
    )

    db_session.refresh(assignment)
    db_session.refresh(appointment)
    db_session.refresh(visit)
    assert result.status == "CANCELLED"
    assert result.cancellation_reason == "Bệnh nhân cần rời viện"
    assert visit.status == "CANCELLED"
    assert appointment.status == "CANCELLED"
    assert assignment.status == "AVAILABLE"


def test_demo_confirm_arrival_allowed_only_in_demo_mode(db_session, monkeypatch):
    import pytest
    from app.core.config import settings
    from app.core.exceptions import ConstraintViolation

    patient = db_session.get(Patient, "pat-01")
    account = Account(
        id="acc-demo-arrival",
        username="patient-demo-arrival",
        hashed_password="x",
        full_name="Bệnh nhân mẫu",
        role="PATIENT",
        status="ACTIVE",
    )
    patient.account_id = account.id
    patient.is_account_owner = True
    visit = Visit(
        id="visit-demo-arrival",
        visit_code="VK-DEMO-ARR",
        display_code="LK-DEMO-ARR",
        patient_id=patient.id,
        queue_number=21,
        status="IN_PROGRESS",
    )
    progress = VisitProgress(
        id="progress-demo-arrival",
        visit_id=visit.id,
        exam_service_id="es-kham-noi",
        service_point_id="sp-internal",
        status="WAITING",
    )
    db_session.add_all([account, visit, progress])
    db_session.commit()

    monkeypatch.setattr(settings, "DEMO_MODE", False)
    with pytest.raises(ConstraintViolation):
        asyncio.run(
            VisitService(db_session).confirm_patient_arrival(
                progress.id, account.id, ArrivalConfirmationRequest(demo_confirm=True), expected_visit_id=visit.id
            )
        )

    monkeypatch.setattr(settings, "DEMO_MODE", True)
    confirmed = asyncio.run(
        VisitService(db_session).confirm_patient_arrival(
            progress.id, account.id, ArrivalConfirmationRequest(demo_confirm=True), expected_visit_id=visit.id
        )
    )
    assert confirmed.patient_arrived_at is not None
    assert db_session.query(SystemLog).filter_by(action_type="PATIENT_CONFIRMED_ARRIVAL", target_id=progress.id).count() == 1
