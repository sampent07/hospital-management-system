from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.permissions import require_patient_flow
from app.schemas.common import MessageResponse
from app.schemas.route import (
    RouteDecisionRequest,
    RouteRecalculateRequest,
    RouteResponse,
)
from app.services.route_service import RouteService

router = APIRouter(prefix="/routes", tags=["Lộ trình thông minh"])


@router.get("/visits/{visit_id}/current", response_model=RouteResponse | None)
def get_current_route(
    visit_id: str,
    payload: Annotated[dict, Depends(require_patient_flow)],
    db: Annotated[Session, Depends(get_db)],
):
    """Trả lộ trình đang áp dụng hoặc null nếu lượt chưa có lộ trình."""
    return RouteService(db).get_current_route(visit_id, payload["sub"])


@router.post(
    "/visits/{visit_id}/initial",
    response_model=RouteResponse,
    summary="Sinh lộ trình ban đầu khi bắt đầu khám",
)
async def generate_initial_route(
    visit_id: str,
    payload: Annotated[dict, Depends(require_patient_flow)],
    db: Annotated[Session, Depends(get_db)],
):
    service = RouteService(db)
    service.assert_actor_can_access_visit(visit_id, payload.get("sub"))
    return await service.calculate_or_recalculate_route(
        visit_id, is_initial=True, actor_id=payload.get("sub")
    )


@router.post(
    "/visits/{visit_id}/recalculate",
    response_model=RouteResponse,
    summary="Yêu cầu tính lại lộ trình tối ưu",
)
async def recalculate_route(
    visit_id: str,
    req: RouteRecalculateRequest,
    payload: Annotated[dict, Depends(require_patient_flow)],
    db: Annotated[Session, Depends(get_db)],
):
    """Tính lại lộ trình theo yêu cầu của bệnh nhân hoặc nhân viên hỗ trợ.

    Chỉ đề xuất lộ trình mới nếu tiết kiệm >= 3 phút và đúng ràng buộc.
    """
    service = RouteService(db)
    service.assert_actor_can_access_visit(visit_id, payload.get("sub"))
    return await service.calculate_or_recalculate_route(
        visit_id,
        is_initial=False,
        actor_id=payload.get("sub"),
        is_proxy=req.is_proxy_action,
    )


@router.post(
    "/{route_id}/decision",
    response_model=MessageResponse,
    summary="Ghi nhận quyết định lộ trình của bệnh nhân",
)
def decide_route(
    route_id: str,
    req: RouteDecisionRequest,
    payload: Annotated[dict, Depends(require_patient_flow)],
    db: Annotated[Session, Depends(get_db)],
):
    """Bệnh nhân xác nhận chấp nhận lộ trình mới (ACCEPTED_NEW) hoặc giữ lộ trình cũ (KEPT_EXISTING).

    Quyết định được lưu vào bảng nhật ký bất biến.
    """
    service = RouteService(db)
    service.record_decision(route_id, req, actor_id=payload.get("sub"))
    return MessageResponse(
        success=True,
        message=f"Đã ghi nhận quyết định '{req.decision_type}' thành công.",
    )
