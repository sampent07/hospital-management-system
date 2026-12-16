from sqlalchemy import or_

from app.models.account import SystemLog
from app.models.admin import StepPackageConstraint
from app.models.package import (
    Constraint,
    Package,
    PackageTierConstraint,
    ServiceEligibilityConstraint,
    StepConstraint,
)
from app.models.service import ExamService, ServicePoint


class OrderRepository:
    def __init__(self, db):
        self.db = db

    def package(self, package_id):
        return self.db.query(Package).filter_by(id=package_id).first()

    def services(self, service_ids):
        return self.db.query(ExamService).filter(ExamService.id.in_(service_ids)).all()

    def available_services(self, offset: int, limit: int):
        return (
            self.db.query(ExamService)
            .join(ExamService.default_service_point)
            .filter(ExamService.status == "ACTIVE", ServicePoint.status == "ACTIVE")
            .order_by(ExamService.code)
            .offset(offset)
            .limit(limit)
            .all()
        )

    def step_constraints(self):
        return (
            self.db.query(StepConstraint, Constraint)
            .join(Constraint, Constraint.id == StepConstraint.constraint_id)
            .filter(Constraint.status == "ACTIVE")
            .all()
        )

    def step_package_constraints(self, package_id):
        return (
            self.db.query(StepPackageConstraint, Constraint)
            .join(Constraint, Constraint.id == StepPackageConstraint.constraint_id)
            .join(Package, Package.id == StepPackageConstraint.package_id)
            .filter(
                Constraint.status == "ACTIVE",
                StepPackageConstraint.package_id == package_id,
                or_(
                    StepPackageConstraint.package_tier_id.is_(None),
                    StepPackageConstraint.package_tier_id == Package.package_tier_id,
                ),
            )
            .all()
        )

    def package_tier_constraints(self, package_id):
        return (
            self.db.query(PackageTierConstraint, Constraint)
            .join(Constraint, Constraint.id == PackageTierConstraint.constraint_id)
            .join(Package, Package.id == PackageTierConstraint.package_id)
            .filter(
                Constraint.status == "ACTIVE",
                PackageTierConstraint.package_id == package_id,
                PackageTierConstraint.package_tier_id == Package.package_tier_id,
            )
            .all()
        )

    def service_eligibility_constraints(self, service_ids):
        return (
            self.db.query(ServiceEligibilityConstraint, Constraint)
            .join(
                Constraint, Constraint.id == ServiceEligibilityConstraint.constraint_id
            )
            .filter(
                Constraint.status == "ACTIVE",
                ServiceEligibilityConstraint.exam_service_id.in_(service_ids),
            )
            .order_by(Constraint.code)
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
