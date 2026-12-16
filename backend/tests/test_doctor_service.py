from datetime import date, time
import pytest
from app.models.account import Account, StaffMember, Doctor
from app.models.customer import DoctorSchedule
from app.services.doctor_service import DoctorService
from app.core.exceptions import ConstraintViolation
from app.models.account import SystemLog
from app.models.package import Constraint, Package, PackageServiceItem, PackageTier, PackageTierConstraint, StepConstraint
from app.models.service import ExamService
from app.models.visit import Visit, VisitProgress
from app.services.order_service import OrderService
from app.schemas.consultation import ConsultationDraft
from app.schemas.admin import ConstraintWrite
from app.services.admin_service import AdminService
from app.services.consultation_service import ConsultationService
from uuid import uuid4


def seed_test_doctor(db_session):
    account = db_session.query(Account).filter(Account.id == "acc-doctor-01").first()
    if not account:
        account = Account(
            id="acc-doctor-01",
            username="doctor",
            full_name="BS. Nguyễn Văn A",
            role="DOCTOR",
            status="ACTIVE",
        )
        db_session.add(account)

    staff = db_session.query(StaffMember).filter(StaffMember.id == "acc-doctor-01").first()
    if not staff:
        staff = StaffMember(id="acc-doctor-01", staff_type="DOCTOR")
        db_session.add(staff)

    doc = db_session.query(Doctor).filter(Doctor.id == "acc-doctor-01").first()
    if not doc:
        doc = Doctor(
            id="acc-doctor-01",
            specialty="Nội Tổng Quát",
            license_number="CCHN-00123/HCM",
            academic_title="TS. BS.",
            avatar_url="https://images.unsplash.com/photo-1537368910025-700350fe46c7?w=300",
            education="• Đại học Y Dược TP.HCM",
            experience="• Trưởng khoa Nội",
            memberships="• Hội Tim Mạch Việt Nam",
            schedule_summary="Sáng Thứ 2, Thứ 4",
        )
        db_session.add(doc)
    db_session.commit()
    return doc


def test_list_doctors_and_specialties(db_session):
    seed_test_doctor(db_session)
    service = DoctorService(db_session)
    doctors = service.list_doctors()
    assert len(doctors) >= 1

    specialties = service.list_specialties()
    assert "Nội Tổng Quát" in specialties

    # Check first doctor structure
    first = doctors[0]
    assert first.full_name is not None
    assert first.academic_title == "TS. BS."
    assert first.specialty == "Nội Tổng Quát"


def test_filter_doctors_by_day_and_specialty(db_session):
    seed_test_doctor(db_session)
    service = DoctorService(db_session)
    all_docs = service.list_doctors()

    assert len(all_docs) >= 1
    spec = all_docs[0].specialty
    filtered_by_spec = service.list_doctors(specialty=spec)
    assert len(filtered_by_spec) >= 1
    assert all(d.specialty == spec for d in filtered_by_spec)


def test_doctor_detail_tabs(db_session):
    seed_test_doctor(db_session)
    service = DoctorService(db_session)
    detail = service.get_doctor_detail("acc-doctor-01")
    assert detail.id == "acc-doctor-01"
    assert detail.academic_title == "TS. BS."
    assert "Đại học Y Dược" in detail.education
    assert "Trưởng khoa Nội" in detail.experience
    assert "Hội Tim Mạch" in detail.memberships
    assert isinstance(detail.schedules, list)


def test_doctor_order_returns_configured_constraint_description(db_session):
    db_session.add(ExamService(
        id="es-second-order", code="DV-SECOND", name="Dịch vụ thứ hai",
        category="Xét nghiệm", default_service_point_id="sp-internal",
    ))
    visit = Visit(
        id="visit-order-constraint", visit_code="VK-ORDER-01", display_code="VK-ORDER-01",
        patient_id="pat-01", queue_number=8, status="IN_PROGRESS",
    )
    current = VisitProgress(
        id="progress-order-current", visit_id=visit.id, exam_service_id="es-kham-noi",
        service_point_id="sp-internal", status="IN_PROGRESS", performed_by_id="acc-doctor-01",
    )
    header = Constraint(
        id="constraint-order-test", code="ORDER-EXCLUSION", display_code="RB000001",
        name="Dịch vụ loại trừ", description="Không được chỉ định đồng thời theo cấu hình đang bật.",
        status="ACTIVE",
    )
    rule = StepConstraint(
        constraint_id=header.id, prior_service_id="es-kham-noi",
        later_service_id="es-second-order", relation_type="EXCLUSION",
    )
    db_session.add_all([visit, current, header, rule])
    db_session.commit()

    with pytest.raises(ConstraintViolation) as error:
        OrderService(db_session).order_services(
            visit_id=visit.id, service_ids={"es-second-order"},
            package_id=None, actor_id="acc-doctor-01",
        )

    assert str(error.value) == header.description
    assert db_session.query(SystemLog).filter_by(action_type="ORDER_SERVICES").count() == 0
    draft = ConsultationDraft(request_id=uuid4(), progress_id=current.id, expected_version=current.version,
                              service_ids=["es-second-order"])
    with pytest.raises(ConstraintViolation) as preview_error:
        ConsultationService(db_session).preview(visit.id, draft, "acc-doctor-01")
    assert str(preview_error.value) == header.description

    header.status = "INACTIVE"
    db_session.commit()
    preview = ConsultationService(db_session).preview(visit.id, draft, "acc-doctor-01")
    assert "DV-SECOND" in {step.service_code for step in preview.summary.services}
    assert db_session.query(VisitProgress).filter_by(visit_id=visit.id).count() == 1


@pytest.mark.parametrize("condition", [{"allowed_genders": ["MALE"]}, {"min_age": 120}])
def test_standalone_order_enforces_service_eligibility_managed_in_catalog(db_session, condition):
    extra = ExamService(id="es-standalone-eligibility", code="DV-STANDALONE", name="Dịch vụ mẫu",
                        category="Kiểm thử", default_service_point_id="sp-internal")
    visit = Visit(id="visit-standalone", visit_code="VK-STANDALONE", display_code="LK-STANDALONE",
                  patient_id="pat-01", visit_type="SYMPTOM_ORDER", queue_number=1, status="IN_PROGRESS")
    current = VisitProgress(id="standalone-current", visit_id=visit.id, exam_service_id="es-kham-noi",
                            service_point_id="sp-internal", status="IN_PROGRESS", performed_by_id="acc-doctor-01")
    db_session.add_all([extra, visit, current])
    db_session.commit()
    description = "Dịch vụ mẫu giới hạn đối tượng theo cấu hình."
    config = ConstraintWrite(
        kind="constraints", code="SAMPLE-SERVICE-ELIGIBILITY", name="Điều kiện đối tượng mẫu",
        scope="SERVICE_ELIGIBILITY", relation_type="ALLOWED", source_id=extra.id,
        condition_json=condition, description=description,
    )
    admin = AdminService(db_session)
    rule = admin.save_catalog("constraints", config, "acc-admin-01")
    assert next(row for row in admin.repo.rules() if row["constraint_id"] == rule["id"])["condition_json"] == condition

    orders = OrderService(db_session)
    with pytest.raises(ConstraintViolation) as error:
        orders.order_services(visit.id, [extra.id], None, "acc-doctor-01")
    assert str(error.value) == description
    assert db_session.query(VisitProgress).filter_by(visit_id=visit.id).count() == 1

    admin.save_catalog("constraints", config.model_copy(update={"status": "DISABLED", "change_reason": "Kiểm thử tắt quy tắc"}),
                       "acc-admin-01", record_id=rule["id"])
    added = orders.order_services(visit.id, [extra.id], None, "acc-doctor-01")
    assert [progress.exam_service_id for progress in added] == [extra.id]


@pytest.mark.parametrize("condition", [
    {"allowed_genders": ["MALE"]},
    {"excluded_services": ["DV-ELIGIBLE"]},
    {"max_services": 1},
])
def test_doctor_order_enforces_database_package_constraint_description(db_session, condition):
    service = ExamService(
        id="es-eligible-order", code="DV-ELIGIBLE", name="Dịch vụ có điều kiện",
        category="Chuyên khoa", default_service_point_id="sp-internal",
    )
    tier = PackageTier(id="tier-eligible", code="TIER-ELIGIBLE", name="Gói giới hạn", tier_order=1)
    package = Package(
        id="pkg-eligible", code="PKG-ELIGIBLE", name="Gói đủ điều kiện", package_type="INDIVIDUAL",
        base_price=100000, package_tier_id=tier.id,
    )
    visit = Visit(
        id="visit-order-eligibility", visit_code="VK-ELIGIBILITY", display_code="LK-ELIGIBILITY",
        patient_id="pat-01", package_id=package.id, queue_number=9, status="IN_PROGRESS",
    )
    current = VisitProgress(
        id="progress-order-eligibility", visit_id=visit.id, exam_service_id="es-kham-noi",
        service_point_id="sp-internal", status="IN_PROGRESS", performed_by_id="acc-doctor-01",
    )
    header = Constraint(
        id="constraint-order-eligibility", code="ORDER-ELIGIBILITY", display_code="RB000002",
        name="Điều kiện gói", description="Dịch vụ này không phù hợp với điều kiện đang áp dụng cho gói.",
        status="ACTIVE",
    )
    rule = PackageTierConstraint(
        constraint_id=header.id, package_id=package.id, package_tier_id=tier.id,
        relation_type="ALLOWED", condition_json=condition,
    )
    db_session.add_all([service, tier, package, visit, current, header, rule])
    db_session.flush()
    db_session.add(PackageServiceItem(package_id=package.id, exam_service_id="es-kham-noi", is_mandatory=True))
    db_session.commit()

    with pytest.raises(ConstraintViolation) as error:
        OrderService(db_session).order_services(
            visit_id=visit.id, service_ids={service.id}, package_id=None, actor_id="acc-doctor-01",
        )

    assert str(error.value) == header.description
