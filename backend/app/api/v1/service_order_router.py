from typing import List
from pydantic import BaseModel, Field
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.permissions import require_permission
from app.schemas.package import ExamServiceItemResponse
from app.schemas.visit import VisitProgressResponse
from app.services.order_service import OrderService

router = APIRouter(prefix="/service-orders", tags=["Chỉ định dịch vụ (Bác sĩ)"])


class DoctorServiceOrderRequest(BaseModel):
    visit_id: str
    service_ids: List[str] = Field(..., min_items=1, description="Danh sách mã ID dịch vụ khám được bác sĩ chỉ định thêm")
    package_id: str | None = None


@router.get("/available-services", response_model=list[ExamServiceItemResponse])
def list_available_services(
    offset: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=100),
    payload: dict = Depends(require_permission("service_order:create")),
    db: Session = Depends(get_db),
):
    """Lấy danh mục chỉ định, bao gồm dịch vụ chưa thuộc gói nào."""
    return OrderService(db).list_available_services(payload["sub"], offset, limit)


@router.post("", response_model=List[VisitProgressResponse], summary="Bác sĩ chỉ định dịch vụ khám bổ sung")
def order_additional_services(
    req: DoctorServiceOrderRequest,
    payload: dict = Depends(require_permission("service_order:create")),
    db: Session = Depends(get_db)
):
    """CHỈ ĐỊNH DỊCH VỤ - ĐẶC QUYỀN DUY NHẤT CỦA BÁC SĨ (DOCTOR).
    
    Tạo các tiến độ dịch vụ mới với nguồn là DOCTOR_ORDER.
    """
    return OrderService(db).order_services(
        visit_id=req.visit_id,
        service_ids=req.service_ids,
        package_id=req.package_id,
        actor_id=payload["sub"],
    )
