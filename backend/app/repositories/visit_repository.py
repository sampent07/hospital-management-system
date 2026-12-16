from typing import Optional, List
from sqlalchemy.orm import Session, joinedload
from app.models.account import Account
from app.models.package import Constraint, StepConstraint
from app.models.visit import Visit, VisitProgress
from app.models.service import ExamService, ServicePoint
from app.repositories.base import BaseRepository


class VisitRepository(BaseRepository[Visit]):
    def __init__(self, db: Session):
        super().__init__(Visit, db)

    def get_by_code(self, code: str) -> Optional[Visit]:
        return self.db.query(Visit).filter(Visit.visit_code == code).first()

    def get_visit_with_details(self, visit_id: str) -> Optional[Visit]:
        return (
            self.db.query(Visit)
            .options(
                joinedload(Visit.patient),
                joinedload(Visit.package),
                joinedload(Visit.progress_items).joinedload(VisitProgress.exam_service),
                joinedload(Visit.progress_items).joinedload(VisitProgress.service_point)
            )
            .filter(Visit.id == visit_id)
            .first()
        )

    def get_next_queue_number_for_today(self) -> int:
        """Đếm số lượt khám trong ngày để tạo số thứ tự."""
        count = self.db.query(Visit).count()
        return count + 1


class ProgressRepository(BaseRepository[VisitProgress]):
    def __init__(self, db: Session):
        super().__init__(VisitProgress, db)

    def lock_progress(self, progress_id: str) -> Optional[VisitProgress]:
        return (
            self.db.query(VisitProgress).filter(VisitProgress.id == progress_id)
            .populate_existing().with_for_update().first()
        )

    def actor_account(self, actor_id: str) -> Optional[Account]:
        return self.db.get(Account, actor_id)

    def lock_doctor(self, doctor_id: str) -> None:
        self.db.query(Account.id).filter(Account.id == doctor_id).with_for_update().first()

    def lock_service_point(self, point_id: str) -> Optional[ServicePoint]:
        return self.db.query(ServicePoint).filter_by(id=point_id).with_for_update().first()

    def count_at_point(self, point_id: str, status: str, arrived_only: bool = False) -> int:
        query = self.db.query(VisitProgress).filter_by(service_point_id=point_id, status=status)
        if arrived_only:
            query = query.filter(VisitProgress.patient_arrived_at.is_not(None))
        return query.count()

    def unfinished_prerequisite(self, progress: VisitProgress) -> Constraint | None:
        return (
            self.db.query(Constraint)
            .join(StepConstraint, StepConstraint.constraint_id == Constraint.id)
            .join(VisitProgress, VisitProgress.exam_service_id == StepConstraint.prior_service_id)
            .filter(
                Constraint.status == "ACTIVE",
                StepConstraint.relation_type.in_(("PRECEDES", "PRECEDENCE")),
                StepConstraint.later_service_id == progress.exam_service_id,
                VisitProgress.visit_id == progress.visit_id,
                VisitProgress.status != "COMPLETED",
            )
            .order_by(Constraint.code)
            .first()
        )

    def get_by_visit_and_service(self, visit_id: str, service_id: str) -> Optional[VisitProgress]:
        return (
            self.db.query(VisitProgress)
            .filter(VisitProgress.visit_id == visit_id, VisitProgress.exam_service_id == service_id)
            .first()
        )

    def get_progress_items_by_visit(self, visit_id: str) -> List[VisitProgress]:
        return (
            self.db.query(VisitProgress)
            .options(
                joinedload(VisitProgress.exam_service),
                joinedload(VisitProgress.service_point)
            )
            .filter(VisitProgress.visit_id == visit_id)
            .all()
        )
