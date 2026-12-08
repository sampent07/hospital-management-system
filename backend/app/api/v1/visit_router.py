from app.core.permissions import effective_doctor
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from typing import List, Optional
from app.core.database import get_db
from app.core.permissions import require_permission, get_current_user_payload
from app.services.visit_service import VisitService
from app.schemas.visit import (
    VisitCreateRequest,
    VisitResponse,
    VisitProgressResponse,
    StatusTransitionRequest,
)
from app.schemas.common import MessageResponse

router = APIRouter(prefix="/visits", tags=["Lượt khám & Tiến độ dịch vụ"])

@router.get("/current-consultation", response_model=VisitProgressResponse | None)
def current_consultation(payload: dict = Depends(require_permission("service_order:create")), db: Session = Depends(get_db)):
    """Lấy tiến độ đang khám do chính bác sĩ bắt đầu; không chọn bệnh nhân tùy ý."""
    return VisitService(db).current_consultation(effective_doctor(payload))


@router.get("", response_model=List[VisitResponse], summary="Xem danh sách lượt khám")
def list_visits(
    status: Optional[str] = Query(None, description="Lọc theo trạng thái lượt khám"),
    patient_id: Optional[str] = Query(None, description="Lọc theo ID bệnh nhân"),
    limit: int = Query(50, ge=1, le=100),
    payload: dict = Depends(require_permission("visit:view")),
    db: Session = Depends(get_db)
):
    service = VisitService(db)
    return service.visit_repo.list_visits(status=status, patient_id=patient_id, limit=limit)


@router.post("", response_model=VisitResponse, summary="Tiếp nhận bệnh nhân / Tạo lượt khám mới")
def create_visit(
    req: VisitCreateRequest,
    payload: dict = Depends(require_permission("visit:receive")),
    db: Session = Depends(get_db)
):
    service = VisitService(db)
    visit = service.create_visit(req, creator_id=payload.get("sub"))
    return visit


@router.get("/{visit_id}", response_model=VisitResponse, summary="Xem chi tiết lượt khám và tiến độ")
def get_visit_detail(
    visit_id: str,
    payload: dict = Depends(require_permission("visit:view")),
    db: Session = Depends(get_db),
):
    service = VisitService(db)
    visit = service.visit_repo.get_visit_with_details(visit_id)
    if not visit:
        from app.core.exceptions import ResourceNotFound
        raise ResourceNotFound("Visit", visit_id)
    return visit


@router.put("/progress/{progress_id}/status", response_model=VisitProgressResponse, summary="Cập nhật trạng thái dịch vụ")
async def update_progress_status(
    progress_id: str,
    req: StatusTransitionRequest,
    payload: dict = Depends(require_permission("progress:update_status")),
    db: Session = Depends(get_db)
):
    """Chuyển trạng thái dịch vụ (NOT_STARTED -> WAITING -> IN_PROGRESS -> COMPLETED).
    
    Yêu cầu gửi expected_version để kiểm tra Optimistic Locking.
    """
    service = VisitService(db)
    if payload.get("acting_doctor_id"):
        req.is_proxy_action = True
    progress = await service.update_progress_status(
        progress_id,
        req,
        actor_id=effective_doctor(payload)
    )
    return progress


@router.post("/progress/{progress_id}/undo", response_model=VisitProgressResponse, summary="Hoàn tác trạng thái dịch vụ trong 60s")
async def undo_progress_status(
    progress_id: str,
    payload: dict = Depends(require_permission("progress:undo")),
    db: Session = Depends(get_db)
):
    service = VisitService(db)
    return await service.undo_status_transition(progress_id, actor_id=effective_doctor(payload))
