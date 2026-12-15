"""Thứ tự trong bảng ràng buộc có hiệu lực cho cả khởi khám và lộ trình AI."""

import pytest

from app.core.exceptions import ConstraintViolation
from app.models import Constraint, ExamService, StepConstraint, Visit, VisitProgress
from app.services.constraint_engine import ConstraintEngine


def test_active_precedence_blocks_start_and_reorders_route(db_session):
    db = db_session
    second = ExamService(
        id="es-second",
        code="DV-SECOND",
        name="Dịch vụ thứ hai",
        category="Mẫu",
        default_service_point_id="sp-internal",
    )
    db.add(second)
    visit = Visit(visit_code="CONSTRAINT-VISIT", patient_id="pat-01", queue_number=1)
    db.add(visit)
    db.flush()
    prior = VisitProgress(
        visit_id=visit.id,
        exam_service_id="es-kham-noi",
        service_point_id="sp-internal",
        status="NOT_STARTED",
    )
    later = VisitProgress(
        visit_id=visit.id,
        exam_service_id=second.id,
        service_point_id="sp-internal",
        status="WAITING",
    )
    header = Constraint(
        code="BEFORE-SECOND",
        name="Thứ tự mẫu",
        description="Dịch vụ một trước dịch vụ hai",
        status="ACTIVE",
        constraint_level="STRICT",
    )
    db.add_all([prior, later, header])
    db.flush()
    db.add(
        StepConstraint(
            constraint_id=header.id,
            prior_service_id=prior.exam_service_id,
            later_service_id=later.exam_service_id,
            relation_type="PRECEDES",
        )
    )
    db.commit()
    engine = ConstraintEngine(db)
    with pytest.raises(ConstraintViolation):
        engine.ensure_startable(later)
    proposed = [
        {"service_id": second.id, "step_order": 1},
        {"service_id": prior.exam_service_id, "step_order": 2},
    ]
    ordered = engine.ordered_route_steps(proposed, [prior, later])
    assert [step["service_id"] for step in ordered] == [
        prior.exam_service_id,
        second.id,
    ]
    assert [step["step_order"] for step in ordered] == [1, 2]
    prior.status = "COMPLETED"
    db.commit()
    engine.ensure_startable(later)
    header.status = "DISABLED"
    prior.status = "NOT_STARTED"
    db.commit()
    engine.ensure_startable(later)
