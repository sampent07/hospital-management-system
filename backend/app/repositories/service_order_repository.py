"""Các truy vấn cần thiết khi bác sĩ chỉ định thêm dịch vụ."""

from app.models import Account, ExamService, ServicePoint, Visit, VisitProgress


class ServiceOrderRepository:
    def __init__(self, db):
        self.db = db

    def visit_for_update(self, visit_id):
        return self.db.query(Visit).filter_by(id=visit_id).with_for_update().first()

    def doctor(self, account_id):
        return self.db.query(Account).filter_by(id=account_id).first()

    def services(self, service_ids):
        return self.db.query(ExamService).filter(ExamService.id.in_(service_ids)).all()

    def active_point_ids(self, point_ids):
        return {
            row.id
            for row in self.db.query(ServicePoint.id)
            .filter(ServicePoint.id.in_(point_ids), ServicePoint.status == "ACTIVE")
            .all()
        }

    def existing_service_ids(self, visit_id):
        return {
            row.exam_service_id
            for row in self.db.query(VisitProgress.exam_service_id)
            .filter(VisitProgress.visit_id == visit_id)
            .all()
        }
