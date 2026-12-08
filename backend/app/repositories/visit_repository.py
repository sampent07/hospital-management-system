from typing import Optional, List
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import func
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
            .filter((Visit.id == visit_id) | (Visit.visit_code == visit_id))
            .first()
        )

    def get_next_queue_number_for_today(self) -> int:
        """Cấp số kế tiếp sau số lớn nhất, tránh chen trước các lượt mẫu có số cách quãng."""
        highest = self.db.query(func.max(Visit.queue_number)).scalar()
        return (highest or 0) + 1

    def list_visits(self, status: Optional[str] = None, patient_id: Optional[str] = None, limit: int = 50) -> List[Visit]:
        q = (
            self.db.query(Visit)
            .options(
                joinedload(Visit.patient),
                joinedload(Visit.package),
                joinedload(Visit.progress_items).joinedload(VisitProgress.exam_service),
                joinedload(Visit.progress_items).joinedload(VisitProgress.service_point)
            )
        )
        if status:
            q = q.filter(Visit.status == status)
        if patient_id:
            q = q.filter(Visit.patient_id == patient_id)
        return q.order_by(Visit.check_in_at.desc()).limit(limit).all()


class ProgressRepository(BaseRepository[VisitProgress]):
    def __init__(self, db: Session):
        super().__init__(VisitProgress, db)

    def actor_account(self, actor_id):
        from app.models.account import Account
        return self.db.query(Account).filter_by(id=actor_id).first()

    def lock_doctor(self, actor_id):
        from app.models.account import Account
        # UPDATE không đổi dữ liệu vẫn khóa ghi trên SQLite và khóa hàng PostgreSQL.
        self.db.query(Account).filter_by(id=actor_id).update(
            {Account.last_login_at: Account.last_login_at}, synchronize_session=False
        )

    def current_for_doctor(self, actor_id):
        return self.db.query(VisitProgress).filter_by(
            performed_by_id=actor_id, status="IN_PROGRESS"
        ).order_by(VisitProgress.started_at.asc(), VisitProgress.id.asc()).all()

    def refresh_progress(self, progress):
        self.db.refresh(progress)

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
