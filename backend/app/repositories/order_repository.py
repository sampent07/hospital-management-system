from app.models.account import SystemLog
from app.models.package import Constraint, Package, StepConstraint
from app.models.service import ExamService


class OrderRepository:
    def __init__(self, db):
        self.db = db

    def package(self, package_id):
        return self.db.query(Package).filter_by(id=package_id).first()

    def services(self, service_ids):
        return self.db.query(ExamService).filter(ExamService.id.in_(service_ids)).all()

    def exclusions(self):
        return (
            self.db.query(StepConstraint)
            .join(Constraint, Constraint.id == StepConstraint.constraint_id)
            .filter(
                Constraint.status == "ACTIVE", StepConstraint.relation_type == "MUTEX"
            )
            .all()
        )

    def add(self, entity):
        self.db.add(entity)

    def audit(self, actor_id, visit_id, package_id, service_ids):
        delegation = self.db.info.get("delegation", {})
        actor_id = delegation.get("actor_id", actor_id)
        self.db.add(
            SystemLog(
                actor_id=actor_id,
                action_type="ORDER_SERVICES",
                target_type="VISIT",
                target_id=visit_id,
                details={
                    "package_id": package_id,
                    "service_ids": service_ids,
                    **delegation,
                },
            )
        )
