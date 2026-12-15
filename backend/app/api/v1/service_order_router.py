"""API bác sĩ chỉ định dịch vụ bổ sung cho lượt khám."""

from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.permissions import require_permission
from app.schemas.visit import VisitProgressResponse
from app.services.service_order_service import ServiceOrderService

router = APIRouter(prefix="/service-orders", tags=["Chỉ định dịch vụ (Bác sĩ)"])


class DoctorServiceOrderRequest(BaseModel):
    visit_id: str
    service_ids: list[str] = Field(..., min_length=1)


@router.post(
    "",
    response_model=list[VisitProgressResponse],
    summary="Bác sĩ chỉ định dịch vụ khám bổ sung",
)
def order_additional_services(
    req: DoctorServiceOrderRequest,
    payload: Annotated[dict, Depends(require_permission("service_order:create"))],
    db: Annotated[Session, Depends(get_db)],
):
    """Kiểm tra và thêm dịch vụ bác sĩ chỉ định; trả tiến độ mới hoặc lỗi nghiệp vụ."""
    return ServiceOrderService(db).add_services(
        req.visit_id, req.service_ids, payload["sub"]
    )
