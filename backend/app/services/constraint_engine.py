"""Áp dụng quan hệ thứ tự hoạt động từ CSDL vào khám và lộ trình."""

from typing import Any

from app.core.exceptions import ConstraintViolation
from app.repositories.constraint_repository import ConstraintRepository


class ConstraintEngine:
    def __init__(self, db):
        self.repo = ConstraintRepository(db)

    def ensure_startable(self, progress):
        """Chặn bắt đầu dịch vụ khi tiền nhiệm chưa hoàn tất hoặc gặp loại trừ."""
        items = self.repo.visit_progress(progress.visit_id)
        by_service = {item.exam_service_id: item for item in items}
        for rule in self.repo.active_steps():
            prior, later = (
                by_service.get(rule.prior_service_id),
                by_service.get(rule.later_service_id),
            )
            if not prior or not later:
                continue
            if rule.relation_type == "MUTEX" and progress.id in {prior.id, later.id}:
                raise ConstraintViolation(
                    "Lượt khám chứa hai dịch vụ loại trừ nhau theo ràng buộc đang bật."
                )
            if (
                rule.relation_type == "PRECEDES"
                and later.id == progress.id
                and prior.status != "COMPLETED"
            ):
                raise ConstraintViolation(
                    "Dịch vụ tiền nhiệm chưa hoàn tất; chưa thể bắt đầu bước này."
                )

    def ensure_compatible_services(self, service_ids):
        """Không cho chỉ định đồng thời hai dịch vụ bị loại trừ trong quy tắc đang bật."""
        for rule in self.repo.active_steps():
            if (
                rule.relation_type == "MUTEX"
                and rule.prior_service_id in service_ids
                and rule.later_service_id in service_ids
            ):
                raise ConstraintViolation(
                    "Các dịch vụ chỉ định xung đột với ràng buộc loại trừ đang bật."
                )

    def ordered_route_steps(self, steps, progress_items):
        """Giữ ưu tiên của AI trong các bước độc lập, đưa tiền nhiệm trước hậu nhiệm."""
        pending = {item.exam_service_id for item in progress_items}
        result: list[dict[str, Any]] = []
        remaining = list(steps)
        edges = [
            (r.prior_service_id, r.later_service_id)
            for r in self.repo.active_steps()
            if r.relation_type == "PRECEDES"
            and r.prior_service_id in pending
            and r.later_service_id in pending
        ]
        while remaining:
            ready = next(
                (
                    step
                    for step in remaining
                    if all(
                        later != step["service_id"]
                        or prior not in {part["service_id"] for part in remaining}
                        for prior, later in edges
                    )
                ),
                None,
            )
            if ready is None:
                raise ConstraintViolation(
                    "Ràng buộc thứ tự dịch vụ tạo chu trình; cần Admin kiểm tra bảng ràng buộc."
                )
            remaining.remove(ready)
            result.append({**ready, "step_order": len(result) + 1})
        return result
