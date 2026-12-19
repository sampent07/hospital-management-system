from graphlib import CycleError, TopologicalSorter
from heapq import heappop, heappush
from typing import Optional, List, Dict, Any
from sqlalchemy.orm import Session
from app.models.visit import Visit, VisitProgress
from app.models.route import Route, RouteStep, RouteDecision
from app.models.service import ServicePoint, ExamService
from app.models.account import SystemLog
from app.repositories.route_repository import RouteRepository
from app.repositories.order_repository import OrderRepository
from app.repositories.visit_repository import ProgressRepository
from app.services.queue_service import QueueService
from app.integrations.ai_client import ai_client
from app.core.exceptions import ResourceNotFound, AppException, ConstraintViolation
from app.core.config import settings
from app.core.database import get_utc_now
from app.core.websocket import ws_manager
from app.schemas.route import RouteResponse, RouteStepResponse, RouteDecisionRequest
from app.core.exceptions import PermissionDenied


class RouteService:
    def __init__(self, db: Session):
        self.db = db
        self.route_repo = RouteRepository(db)
        self.progress_repo = ProgressRepository(db)
        self.queue_service = QueueService(db)
        self.order_repo = OrderRepository(db)

    def assert_actor_can_access_visit(self, visit_id: str, actor_id: str) -> None:
        """Kiểm tra bệnh nhân chỉ thao tác lộ trình thuộc tài khoản của mình."""
        role = self.route_repo.get_account_role(actor_id)
        if role == "PATIENT" and self.route_repo.patient_owns_visit(actor_id, visit_id):
            return
        if role in {"COORDINATOR", "DOCTOR"}:
            return
        raise PermissionDenied("Bạn không có quyền truy cập lượt khám này.")

    def get_current_route(self, visit_id: str, actor_id: str) -> RouteResponse | None:
        """Đọc lộ trình đang áp dụng của lượt khám mà người gọi được phép xem."""
        self.assert_actor_can_access_visit(visit_id, actor_id)
        route = self.route_repo.get_active_route_for_visit(visit_id)
        return self._build_route_response(route) if route else None

    async def calculate_or_recalculate_route(
        self,
        visit_id: str,
        is_initial: bool = False,
        actor_id: Optional[str] = None,
        is_proxy: bool = False
    ) -> RouteResponse:
        """Tính toán lộ trình tối ưu cho lượt khám (Initial hoặc Recalculate).
        
        Quy tắc:
        - Chỉ đề xuất lộ trình mới khi tiết kiệm >= ROUTE_MIN_IMPROVEMENT_MINUTES (3 phút).
        - Nếu không tốt hơn, trả thông báo 'Lộ trình hiện tại đã tối ưu'.
        - Tự động dùng fallback khi AI quá hạn / lỗi.
        """
        visit = self.db.query(Visit).filter_by(id=visit_id).first()
        if not visit:
            raise ResourceNotFound("Visit", visit_id)

        active_route = self.route_repo.get_active_route_for_visit(visit_id)
        if is_initial and active_route:
            return self._build_route_response(active_route)

        # Lấy các dịch vụ chưa hoàn thành
        uncompleted_items = (
            self.db.query(VisitProgress)
            .filter(VisitProgress.visit_id == visit_id, VisitProgress.status.in_(["NOT_STARTED", "WAITING"]))
            .all()
        )
        if not uncompleted_items:
            raise AppException(code="ALL_SERVICES_COMPLETED", message="Tất cả các dịch vụ của lượt khám đã hoàn thành.")

        # Lấy chỉ số hàng đợi hiện tại
        queue_summaries = self.queue_service.get_all_queue_summaries()
        queue_metrics = {
            qs.service_point_id: {
                "waiting_count": qs.waiting_count,
                "in_progress_count": qs.in_progress_count,
                "estimated_wait_seconds": qs.estimated_wait_seconds,
                "avg_service_duration_seconds": qs.avg_service_duration_seconds
            }
            for qs in queue_summaries
        }

        # Chuẩn bị danh sách hoạt động hợp lệ gửi tới AI
        valid_activities = [
            {
                "progress_id": vp.id,
                "service_id": vp.exam_service_id,
                "service_point_id": vp.service_point_id,
            }
            for vp in uncompleted_items
        ]
        progress_by_service = {item.exam_service_id: item for item in uncompleted_items}
        dependencies = self._get_route_dependencies(set(progress_by_service))

        # Gọi AI Service trước khi khóa bản ghi visits để không giữ lock Postgres qua lệnh await
        ai_result = await ai_client.infer_next_step_or_route(
            patient_state={"visit_id": visit_id, "is_priority": visit.is_priority},
            valid_activities=valid_activities,
            queue_metrics=queue_metrics
        )
        ordered_steps = self._rank_route_steps(ai_result.get("steps", []), dependencies)

        visit = self.route_repo.lock_visit(visit_id)
        if not visit:
            raise ResourceNotFound("Visit", visit_id)
        active_route = self.route_repo.get_active_route_for_visit(visit_id)
        if is_initial and active_route:
            return self._build_route_response(active_route)

        current_est_seconds = active_route.estimated_total_duration_seconds if active_route else 999999
        new_est_seconds = ai_result.get("estimated_total_duration_seconds", 0)

        # Kiểm tra ngưỡng cải thiện ROUTE_MIN_IMPROVEMENT_MINUTES (3 phút = 180s)
        savings_seconds = current_est_seconds - new_est_seconds
        min_improvement_seconds = settings.ROUTE_MIN_IMPROVEMENT_MINUTES * 60

        if not is_initial and active_route and savings_seconds < min_improvement_seconds:
            # Không có lộ trình tốt hơn!
            return self._build_route_response(
                active_route,
                is_better=False,
                message=f"Lộ trình hiện tại đã tối ưu (Phương án mới chỉ tiết kiệm {max(0, savings_seconds // 60)} phút, dưới ngưỡng tối thiểu {settings.ROUTE_MIN_IMPROVEMENT_MINUTES} phút)."
            )

        # Tạo bản ghi Route mới
        new_route = Route(
            visit_id=visit_id,
            version=self.route_repo.next_version(visit_id),
            creation_reason="INITIAL" if is_initial else "RECALC_REQUEST",
            status="ACTIVE" if is_initial else "PROPOSED",
            suggestion_source=ai_result.get("suggestion_source", "HEURISTIC_FALLBACK"),
            confidence=ai_result.get("confidence", 0.8),
            latency_ms=ai_result.get("latency_ms", 10),
            estimated_total_duration_seconds=new_est_seconds
        )
        self.db.add(new_route)
        self.db.flush()

        # Tạo RouteSteps
        for step_order, step_data in enumerate(ordered_steps, start=1):
            vp = progress_by_service[step_data["service_id"]]
            r_step = RouteStep(
                route_id=new_route.id,
                visit_progress_id=vp.id,
                step_order=step_order,
                estimated_wait_seconds=step_data["estimated_wait_seconds"],
                estimated_service_seconds=step_data["estimated_service_seconds"]
            )
            self.db.add(r_step)

        self.db.commit()

        # Phát sự kiện Realtime
        await ws_manager.broadcast_event(
            "route.proposed" if not is_initial else "route.applied",
            {"visit_id": visit_id, "route_id": new_route.id, "version": new_route.version}
        )

        return self.get_route_by_id(new_route.id)

    def _get_route_dependencies(self, service_ids: set[str]) -> dict[str, set[str]]:
        dependencies: dict[str, set[str]] = {service_id: set() for service_id in service_ids}
        for rule, constraint in self.order_repo.step_constraints():
            prior = rule.prior_service_id
            later = rule.later_service_id
            if prior not in service_ids or later not in service_ids:
                continue
            if rule.relation_type in {"MUTEX", "EXCLUSION"}:
                raise ConstraintViolation(constraint.description or constraint.name)
            if rule.relation_type in {"PRECEDES", "PRECEDENCE"}:
                dependencies[later].add(prior)
        return dependencies

    @staticmethod
    def _rank_route_steps(steps: list[dict], dependencies: dict[str, set[str]]) -> list[dict]:
        ranked = {}
        for step in sorted(steps, key=lambda item: item["step_order"]):
            if step["service_id"] in dependencies:
                ranked.setdefault(step["service_id"], step)
        if ranked.keys() != dependencies.keys():
            raise AppException("INCOMPLETE_ROUTE", "Dịch vụ lộ trình chưa trả đủ các bước của lượt khám.")

        sorter = TopologicalSorter(dependencies)
        try:
            sorter.prepare()
        except CycleError as exc:
            raise ConstraintViolation("Bảng ràng buộc thứ tự dịch vụ đang có chu trình.") from exc

        rank_index = {service_id: index for index, service_id in enumerate(ranked)}
        ready: list[tuple[int, str]] = []
        ordered = []
        # Giữ ưu tiên từ dịch vụ lộ trình trong số các bước đã đủ điều kiện thứ tự.
        while sorter.is_active():
            for service_id in sorter.get_ready():
                heappush(ready, (rank_index[service_id], service_id))
            _, service_id = heappop(ready)
            ordered.append(ranked[service_id])
            sorter.done(service_id)
        return ordered

    def record_decision(self, route_id: str, req: RouteDecisionRequest, actor_id: str) -> None:
        """Ghi nhận quyết định bất biến của bệnh nhân (hoặc nhân viên thao tác hộ)."""
        route = self.route_repo.get_by_id(route_id)
        if not route:
            raise ResourceNotFound("Route", route_id)
        self.assert_actor_can_access_visit(route.visit_id, actor_id)
        self.route_repo.lock_visit(route.visit_id)
        self.db.refresh(route)
        if route.status != "PROPOSED" or req.decision_type not in {"ACCEPTED_NEW", "KEPT_EXISTING"}:
            raise AppException("INVALID_ROUTE_DECISION", "Chỉ xác nhận được lộ trình đang đề xuất.", 409)

        decision = RouteDecision(
            route_id=route_id,
            visit_id=route.visit_id,
            decision_type=req.decision_type,
            decided_by_id=actor_id,
            is_proxy_action=req.is_proxy_action,
            decided_at=get_utc_now()
        )
        self.db.add(decision)

        if req.decision_type == "ACCEPTED_NEW":
            # Đánh dấu các lộ trình cũ là REPLACED
            self.route_repo.deactivate_previous_routes(route.visit_id)
            route.status = "ACTIVE"
        elif req.decision_type == "KEPT_EXISTING":
            route.status = "REJECTED"

        self.db.commit()

    def get_route_by_id(self, route_id: str) -> RouteResponse:
        route = self.route_repo.get_by_id(route_id)
        if not route:
            raise ResourceNotFound("Route", route_id)
        return self._build_route_response(route)

    def _build_route_response(self, route: Route, is_better: bool = True, message: Optional[str] = None) -> RouteResponse:
        steps_out = []
        for st in route.steps:
            vp = self.db.query(VisitProgress).filter(VisitProgress.id == st.visit_progress_id).first()
            exam_serv = vp.exam_service if vp else None
            sp = vp.service_point if vp else None
            steps_out.append(
                RouteStepResponse(
                    id=st.id,
                    visit_progress_id=st.visit_progress_id,
                    step_order=st.step_order,
                    service_id=vp.exam_service_id if vp else "",
                    service_name=exam_serv.name if exam_serv else "",
                    parallel_group=exam_serv.parallel_group if exam_serv else None,
                    service_point_id=vp.service_point_id if vp else "",
                    service_point_name=sp.name if sp else "",
                    room_number=sp.room_number if sp else "",
                    status=vp.status if vp else "NOT_STARTED",
                    estimated_wait_seconds=st.estimated_wait_seconds,
                    estimated_service_seconds=st.estimated_service_seconds
                )
            )
        return RouteResponse(
            id=route.id,
            visit_id=route.visit_id,
            version=route.version,
            creation_reason=route.creation_reason,
            status=route.status,
            suggestion_source=route.suggestion_source,
            confidence=route.confidence,
            latency_ms=route.latency_ms,
            estimated_total_duration_seconds=route.estimated_total_duration_seconds,
            created_at=route.created_at,
            steps=steps_out,
            is_better=is_better,
            message=message
        )
