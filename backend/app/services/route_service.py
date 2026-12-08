from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_utc_now
from app.core.exceptions import AppException, ResourceNotFound
from app.core.websocket import ws_manager
from app.integrations.ai_client import ai_client
from app.models.route import Route, RouteDecision, RouteStep
from app.models.visit import Visit, VisitProgress
from app.repositories.route_repository import RouteRepository
from app.repositories.visit_repository import ProgressRepository
from app.schemas.route import RouteDecisionRequest, RouteResponse, RouteStepResponse
from app.services.notifications_service import NotificationsService
from app.services.queue_service import QueueService


class RouteService:
    def __init__(self, db: Session):
        self.db = db
        self.route_repo = RouteRepository(db)
        self.progress_repo = ProgressRepository(db)
        self.queue_service = QueueService(db)

    async def calculate_or_recalculate_route(
        self,
        visit_id: str,
        is_initial: bool = False,
        actor_id: str | None = None,
        is_proxy: bool = False,
    ) -> RouteResponse:
        """Tính toán lộ trình tối ưu cho lượt khám (Initial hoặc Recalculate).

        Quy tắc:
        - Chỉ đề xuất lộ trình mới khi tiết kiệm >= ROUTE_MIN_IMPROVEMENT_MINUTES (3 phút).
        - Nếu không tốt hơn, trả thông báo 'Lộ trình hiện tại đã tối ưu'.
        - Tự động dùng fallback khi AI quá hạn / lỗi.
        """
        visit = (
            self.db.query(Visit)
            .filter((Visit.id == visit_id) | (Visit.visit_code == visit_id))
            .first()
        )
        if not visit:
            raise ResourceNotFound("Visit", visit_id)

        # Lấy các dịch vụ chưa hoàn thành
        uncompleted_items = (
            self.db.query(VisitProgress)
            .filter(
                VisitProgress.visit_id == visit.id,
                VisitProgress.status.in_(["NOT_STARTED", "WAITING"]),
            )
            .all()
        )
        if not uncompleted_items:
            raise AppException(
                code="ALL_SERVICES_COMPLETED",
                message="Tất cả các dịch vụ của lượt khám đã hoàn thành.",
            )

        # Lấy chỉ số hàng đợi hiện tại
        queue_summaries = self.queue_service.get_all_queue_summaries()
        queue_metrics = {
            qs.service_point_id: {
                "waiting_count": qs.waiting_count,
                "in_progress_count": qs.in_progress_count,
                "estimated_wait_seconds": qs.estimated_wait_seconds,
                "avg_service_duration_seconds": qs.avg_service_duration_seconds,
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

        # Gọi AI Service (hoặc tự động dùng heuristic fallback nếu lỗi/timeout)
        ai_result = await ai_client.infer_next_step_or_route(
            patient_state={"visit_id": visit_id, "is_priority": visit.is_priority},
            valid_activities=valid_activities,
            queue_metrics=queue_metrics,
        )

        active_route = self.route_repo.get_active_route_for_visit(visit.id)
        current_est_seconds = (
            active_route.estimated_total_duration_seconds if active_route else 999999
        )
        new_est_seconds = ai_result.get("estimated_total_duration_seconds", 0)

        # Kiểm tra ngưỡng cải thiện ROUTE_MIN_IMPROVEMENT_MINUTES (3 phút = 180s)
        savings_seconds = current_est_seconds - new_est_seconds
        min_improvement_seconds = settings.ROUTE_MIN_IMPROVEMENT_MINUTES * 60

        if (
            active_route
            and not is_initial
            and savings_seconds < min_improvement_seconds
        ):
            # Không có lộ trình tốt hơn!
            return self._build_route_response(
                active_route,
                is_better=False,
                message=f"Lộ trình hiện tại đã tối ưu (Phương án mới chỉ tiết kiệm {max(0, savings_seconds // 60)} phút, dưới ngưỡng tối thiểu {settings.ROUTE_MIN_IMPROVEMENT_MINUTES} phút).",
            )

        # Tạo bản ghi Route mới
        new_version = self.route_repo.next_version(visit.id)
        new_route = Route(
            visit_id=visit.id,
            version=new_version,
            creation_reason="INITIAL" if is_initial else "RECALC_REQUEST",
            status="ACTIVE"
            if is_initial and not active_route
            else "PROPOSED",  # Đề xuất mới
            suggestion_source=ai_result.get("suggestion_source", "HEURISTIC_FALLBACK"),
            confidence=ai_result.get("confidence", 0.8),
            latency_ms=ai_result.get("latency_ms", 10),
            estimated_total_duration_seconds=new_est_seconds,
        )
        self.db.add(new_route)
        self.db.flush()

        # Tạo RouteSteps
        for step_data in ai_result.get("steps", []):
            service_id = step_data["service_id"]
            vp = next(
                (
                    item
                    for item in uncompleted_items
                    if item.exam_service_id == service_id
                ),
                None,
            )
            if not vp:
                continue

            r_step = RouteStep(
                route_id=new_route.id,
                visit_progress_id=vp.id,
                step_order=step_data["step_order"],
                estimated_wait_seconds=step_data["estimated_wait_seconds"],
                estimated_service_seconds=step_data["estimated_service_seconds"],
            )
            self.db.add(r_step)

        self.db.commit()

        # Phát sự kiện Realtime
        await ws_manager.broadcast_event(
            "route.proposed" if not is_initial else "route.applied",
            {
                "visit_id": visit_id,
                "route_id": new_route.id,
                "version": new_route.version,
            },
        )

        response = self.get_route_by_id(new_route.id)
        self._notify_route_calculated(
            visit, new_route, response, is_initial, savings_seconds
        )
        return response

    def _notify_route_calculated(
        self,
        visit: Visit,
        route: Route,
        response: RouteResponse,
        is_initial: bool,
        savings_seconds: int,
    ) -> None:
        """Gửi thông báo khi sinh lộ trình ban đầu hoặc đề xuất lộ trình mới tối ưu hơn."""
        patient = visit.patient
        if not patient or not patient.account_id:
            return
        notif = NotificationsService(self.db)
        first_step = response.steps[0] if response.steps else None
        meta = {
            "visit_id": visit.id,
            "visit_code": visit.visit_code,
            "route_id": route.id,
            "version": route.version,
            "suggestion_source": route.suggestion_source,
            "estimated_total_duration_seconds": route.estimated_total_duration_seconds,
            "steps_count": len(response.steps),
            "first_room": first_step.room_number if first_step else None,
            "first_service_point": first_step.service_point_name
            if first_step
            else None,
            "recommended_tab": "journey",
        }
        if is_initial:
            notif.dispatch_notifications(
                recipient_account_ids=[patient.account_id],
                notification_type="ROUTE_APPLIED",
                title=f"Lộ trình khám #{route.version} đã sẵn sàng",
                content=(
                    f"Lộ trình gồm {len(response.steps)} bước cho lượt khám {visit.visit_code} "
                    f"(ước lượng {max(1, route.estimated_total_duration_seconds // 60)} phút)."
                ),
                severity="SUCCESS",
                channel="WEBSOCKET",
                related_entity_type="ROUTE",
                related_entity_id=route.id,
                metadata=meta,
            )
            return
        savings_mins = max(1, savings_seconds // 60)
        notif.dispatch_notifications(
            recipient_account_ids=[patient.account_id],
            notification_type="ROUTE_PROPOSED",
            title=f"Có lộ trình mới nhanh hơn ~{savings_mins} phút!",
            content=(
                f"Hệ thống đề xuất lộ trình phiên bản #{route.version} giúp tiết kiệm khoảng "
                f"{savings_mins} phút cho lượt khám {visit.visit_code}. Vui lòng xác nhận."
            ),
            severity="INFO",
            channel="WEBSOCKET",
            related_entity_type="ROUTE",
            related_entity_id=route.id,
            metadata={**meta, "savings_minutes": savings_mins},
        )

    def record_decision(
        self, route_id: str, req: RouteDecisionRequest, actor_id: str
    ) -> None:
        """Ghi nhận quyết định bất biến của bệnh nhân (hoặc nhân viên thao tác hộ)."""
        route = self.route_repo.get_by_id(route_id)
        if not route:
            raise ResourceNotFound("Route", route_id)

        if req.decision_type not in {"ACCEPTED_NEW", "KEPT_EXISTING"}:
            raise AppException(code="INVALID_DECISION", message="Invalid decision")
        if route.status != "PROPOSED" or self.route_repo.has_decision(route.id):
            raise AppException(
                code="ROUTE_ALREADY_DECIDED",
                message="Route is no longer pending",
                status_code=409,
            )
        if self.route_repo.newer_route_exists(route):
            raise AppException(
                code="STALE_ROUTE", message="A newer proposal exists", status_code=409
            )
        decision = RouteDecision(
            route_id=route_id,
            visit_id=route.visit_id,
            decision_type=req.decision_type,
            decided_by_id=actor_id,
            is_proxy_action=req.is_proxy_action,
            decided_at=get_utc_now(),
        )
        self.db.add(decision)

        if req.decision_type == "ACCEPTED_NEW":
            # Đánh dấu các lộ trình cũ là REPLACED
            self.db.query(Route).filter(
                Route.visit_id == route.visit_id,
                Route.id != route_id,
                Route.status == "ACTIVE",
            ).update({"status": "REPLACED"})
            route.status = "ACTIVE"
        elif req.decision_type == "KEPT_EXISTING":
            route.status = "REJECTED"

        self.db.commit()
        self._notify_route_decision(
            route, req.decision_type, req.is_proxy_action, actor_id
        )

    def _notify_route_decision(
        self, route: Route, decision_type: str, is_proxy_action: bool, actor_id: str
    ) -> None:
        """Gửi thông báo xác nhận quyết định chọn lộ trình của bệnh nhân/điều phối viên."""
        visit = self.db.query(Visit).filter(Visit.id == route.visit_id).first()
        if not visit:
            return
        patient = visit.patient
        notif = NotificationsService(self.db)
        accepted = decision_type == "ACCEPTED_NEW"
        meta = {
            "visit_id": visit.id,
            "visit_code": visit.visit_code,
            "route_id": route.id,
            "version": route.version,
            "decision_type": decision_type,
            "is_proxy_action": is_proxy_action,
            "patient_name": patient.full_name if patient else None,
        }
        if patient and patient.account_id:
            notif.dispatch_notifications(
                recipient_account_ids=[patient.account_id],
                notification_type="ROUTE_DECISION",
                title="Đã áp dụng lộ trình mới"
                if accepted
                else "Đã giữ lộ trình hiện tại",
                content=(
                    f"Lộ trình phiên bản #{route.version} cho lượt khám {visit.visit_code} "
                    f"đã được {'áp dụng' if accepted else 'từ chối, giữ nguyên lộ trình cũ'}."
                ),
                severity="SUCCESS" if accepted else "INFO",
                related_entity_type="ROUTE",
                related_entity_id=route.id,
                metadata={**meta, "recommended_tab": "journey"},
            )
        if accepted and not is_proxy_action:
            coords = notif.role_recipients(["COORDINATOR"], exclude_ids=[actor_id])
            notif.dispatch_notifications(
                recipient_account_ids=coords,
                notification_type="ROUTE_DECISION",
                title=f"Bệnh nhân vừa đổi sang lộ trình #{route.version}",
                content=f"{patient.full_name if patient else 'Bệnh nhân'} ({visit.visit_code}) đã xác nhận lộ trình mới.",
                severity="INFO",
                related_entity_type="ROUTE",
                related_entity_id=route.id,
                metadata={**meta, "recommended_tab": "my-service-point"},
            )

    def get_route_by_id(self, route_id: str) -> RouteResponse:
        route = self.route_repo.get_by_id(route_id)
        if not route:
            raise ResourceNotFound("Route", route_id)
        return self._build_route_response(route)

    def current_route(self, visit_id: str) -> RouteResponse | None:
        """Trả lộ trình đã xác nhận của lượt khám; không lấy đề xuất chưa duyệt."""
        from app.repositories.visit_repository import VisitRepository

        visit = VisitRepository(self.db).get_visit_with_details(visit_id)
        if not visit:
            raise ResourceNotFound("Visit", visit_id)
        route = self.route_repo.get_active_route_for_visit(visit.id)
        return self._build_route_response(route) if route else None

    def _build_route_response(
        self, route: Route, is_better: bool = True, message: str | None = None
    ) -> RouteResponse:
        steps_out = []
        for st in route.steps:
            vp = (
                self.db.query(VisitProgress)
                .filter(VisitProgress.id == st.visit_progress_id)
                .first()
            )
            exam_serv = vp.exam_service if vp else None
            sp = vp.service_point if vp else None
            steps_out.append(
                RouteStepResponse(
                    id=st.id,
                    visit_progress_id=st.visit_progress_id,
                    step_order=st.step_order,
                    service_id=vp.exam_service_id if vp else "",
                    service_name=exam_serv.name if exam_serv else "",
                    service_point_id=vp.service_point_id if vp else "",
                    service_point_name=sp.name if sp else "",
                    room_number=sp.room_number if sp else "",
                    status=vp.status if vp else "NOT_STARTED",
                    estimated_wait_seconds=st.estimated_wait_seconds,
                    estimated_service_seconds=st.estimated_service_seconds,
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
            message=message,
        )
