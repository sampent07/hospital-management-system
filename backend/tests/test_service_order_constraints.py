"""Chỉ định bác sĩ tuân theo ràng buộc loại trừ và trạng thái lượt khám."""

import pytest

from app.core.exceptions import ConstraintViolation, PermissionDenied
from app.models import (
    Constraint,
    ExamService,
    StepConstraint,
    SystemLog,
    Visit,
    VisitProgress,
)
from app.services.service_order_service import ServiceOrderService


def test_service_order_rejects_mutex_duplicate_and_closed_visit(db_session):
    db = db_session
    other = ExamService(
        id="es-other",
        code="DV-OTHER",
        name="Dịch vụ thứ hai",
        category="Mẫu",
        default_service_point_id="sp-internal",
    )
    visit = Visit(visit_code="ORDER-TEST", patient_id="pat-01", queue_number=1)
    rule = Constraint(
        code="ORDER-MUTEX",
        name="Loại trừ mẫu",
        description="Hai dịch vụ không thể cùng chỉ định",
        status="ACTIVE",
        constraint_level="STRICT",
    )
    db.add_all([other, visit, rule])
    db.flush()
    db.add(
        StepConstraint(
            constraint_id=rule.id,
            prior_service_id="es-kham-noi",
            later_service_id=other.id,
            relation_type="MUTEX",
        )
    )
    db.add(
        VisitProgress(
            visit_id=visit.id,
            exam_service_id="es-kham-noi",
            service_point_id="sp-internal",
            status="NOT_STARTED",
        )
    )
    db.commit()
    service = ServiceOrderService(db)
    with pytest.raises(ConstraintViolation, match="loại trừ"):
        service.add_services(visit.id, [other.id], "acc-doctor-01")
    assert db.query(VisitProgress).filter_by(visit_id=visit.id).count() == 1
    rule.status = "DISABLED"
    db.commit()
    created = service.add_services(visit.id, [other.id], "acc-doctor-01")
    assert len(created) == 1
    assert created[0].service_source == "DOCTOR_ORDER"
    assert db.query(SystemLog).filter_by(target_id=created[0].id).count() == 1
    with pytest.raises(ConstraintViolation, match="đã có"):
        service.add_services(visit.id, [other.id], "acc-doctor-01")
    visit.status = "CANCELLED"
    db.commit()
    with pytest.raises(ConstraintViolation, match="đã kết thúc"):
        service.add_services(visit.id, ["es-kham-noi"], "acc-doctor-01")
    with pytest.raises(PermissionDenied):
        service.add_services(visit.id, [other.id], "acc-admin-01")
