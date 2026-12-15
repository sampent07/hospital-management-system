from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.permissions import (
    get_current_user_payload,
    require_patient_flow,
    require_permission,
)
from app.schemas.visit import (
    StatusTransitionRequest,
    VisitCreateRequest,
    VisitProgressResponse,
    VisitResponse,
)
from app.services.visit_service import VisitService

router = APIRouter(prefix="/visits", tags=["Lượt khám & Tiến độ dịch vụ"])


@router.post(
    "", response_model=VisitResponse, summary="Tiếp nhận bệnh nhân / Tạo lượt khám mới"
)
def create_visit(
    req: VisitCreateRequest,
    payload: Annotated[dict, Depends(require_patient_flow)],
    db: Annotated[Session, Depends(get_db)],
):
    service = VisitService(db)
    visit = service.create_visit(req, creator_id=payload.get("sub"))
    return visit


@router.get(
    "/{visit_id}",
    response_model=VisitResponse,
    summary="Xem chi tiết lượt khám và tiến độ",
)
def get_visit_detail(
    visit_id: str,
    db: Annotated[Session, Depends(get_db)],
    actor: Annotated[dict, Depends(get_current_user_payload)],
):
    service = VisitService(db)
    return service.get_visit_for_actor(visit_id, actor)


@router.put(
    "/progress/{progress_id}/status",
    response_model=VisitProgressResponse,
    summary="Cập nhật trạng thái dịch vụ",
)
async def update_progress_status(
    progress_id: str,
    req: StatusTransitionRequest,
    payload: Annotated[dict, Depends(require_permission("progress:update_status"))],
    db: Annotated[Session, Depends(get_db)],
):
    """Chuyển trạng thái dịch vụ (NOT_STARTED -> WAITING -> IN_PROGRESS -> COMPLETED).

    Yêu cầu gửi expected_version để kiểm tra Optimistic Locking.
    """
    service = VisitService(db)
    progress = await service.update_progress_status(
        progress_id, req, actor_id=payload.get("sub")
    )
    return progress


@router.post(
    "/progress/{progress_id}/undo",
    response_model=VisitProgressResponse,
    summary="Hoàn tác trạng thái dịch vụ trong 60s",
)
async def undo_progress_status(
    progress_id: str,
    payload: Annotated[dict, Depends(require_permission("progress:undo"))],
    db: Annotated[Session, Depends(get_db)],
):
    service = VisitService(db)
    return await service.undo_status_transition(
        progress_id, actor_id=payload.get("sub")
    )
