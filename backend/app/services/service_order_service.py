"""Chỉ định dịch vụ bổ sung, kiểm tra quyền và ràng buộc trước khi ghi."""

from app.core.database import get_utc_now
from app.core.exceptions import ConstraintViolation, PermissionDenied, ResourceNotFound
from app.models import SystemLog, VisitProgress
from app.repositories.service_order_repository import ServiceOrderRepository
from app.services.constraint_engine import ConstraintEngine


class ServiceOrderService:
    def __init__(self, db):
        self.db = db
        self.repo = ServiceOrderRepository(db)

    def add_services(self, visit_id: str, service_ids: list[str], actor_id: str):
        """Thêm dịch vụ chưa có vào lượt khám đang mở; lỗi khi trùng hoặc bị loại trừ."""
        doctor = self.repo.doctor(actor_id)
        if not doctor or doctor.role != "DOCTOR" or doctor.status != "ACTIVE":
            raise PermissionDenied("Chỉ bác sĩ đang hoạt động được chỉ định dịch vụ.")
        visit = self.repo.visit_for_update(visit_id)
        if not visit:
            raise ResourceNotFound("Visit", visit_id)
        if visit.status not in {"REGISTERED", "IN_PROGRESS"}:
            raise ConstraintViolation(
                "Lượt khám đã kết thúc hoặc đã hủy; không thể chỉ định thêm dịch vụ."
            )
        if len(set(service_ids)) != len(service_ids):
            raise ConstraintViolation("Danh sách chỉ định có dịch vụ trùng lặp.")
        services = self.repo.services(service_ids)
        if len(services) != len(service_ids):
            raise ConstraintViolation("Danh sách chỉ định có dịch vụ không tồn tại.")
        if any(item.status != "ACTIVE" for item in services):
            raise ConstraintViolation("Chỉ được chỉ định dịch vụ đang hoạt động.")
        active_points = self.repo.active_point_ids(
            [item.default_service_point_id for item in services]
        )
        if any(item.default_service_point_id not in active_points for item in services):
            raise ConstraintViolation("Điểm dịch vụ của chỉ định đang ngừng hoạt động.")
        existing_ids = self.repo.existing_service_ids(visit_id)
        if existing_ids.intersection(service_ids):
            raise ConstraintViolation("Lượt khám đã có dịch vụ được chỉ định.")
        ConstraintEngine(self.db).ensure_compatible_services(
            existing_ids.union(service_ids)
        )
        now = get_utc_now()
        progress_items = [
            VisitProgress(
                visit_id=visit.id,
                exam_service_id=item.id,
                service_point_id=item.default_service_point_id,
                service_source="DOCTOR_ORDER",
                status="NOT_STARTED",
                assigned_at=now,
                performed_by_id=actor_id,
                version=1,
            )
            for item in services
        ]
        self.db.add_all(progress_items)
        self.db.flush()
        for item in progress_items:
            self.db.add(
                SystemLog(
                    actor_id=actor_id,
                    action_type="SERVICE_ORDER_CREATE",
                    target_type="VISIT_PROGRESS",
                    target_id=item.id,
                    details={
                        "visit_id": visit_id,
                        "exam_service_id": item.exam_service_id,
                    },
                )
            )
        self.db.commit()
        return progress_items
