"""Truy vấn quan hệ dịch vụ có hiệu lực từ bảng ràng buộc."""

from app.models import Constraint, StepConstraint, VisitProgress


class ConstraintRepository:
    def __init__(self, db):
        self.db = db

    def active_steps(self):
        return (
            self.db.query(StepConstraint)
            .join(Constraint, Constraint.id == StepConstraint.constraint_id)
            .filter(
                Constraint.status == "ACTIVE", Constraint.constraint_level == "STRICT"
            )
            .all()
        )

    def visit_progress(self, visit_id):
        return self.db.query(VisitProgress).filter_by(visit_id=visit_id).all()
