from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.permissions import effective_doctor, require_permission
from app.schemas.visit import VisitProgressResponse

router = APIRouter(prefix="/service-orders", tags=["Chỉ định dịch vụ (Bác sĩ)"])


class DoctorServiceOrderRequest(BaseModel):
    visit_id: str
    package_id: str | None = None
    service_ids: list[str] = Field(
        default_factory=list,
        description="Danh sách mã ID dịch vụ khám được bác sĩ chỉ định thêm",
    )


@router.post(
    "",
    response_model=list[VisitProgressResponse],
    summary="Bác sĩ chỉ định dịch vụ khám bổ sung",
)
def order_additional_services(
    req: DoctorServiceOrderRequest,
    payload: dict = Depends(require_permission("service_order:create")),
    db: Session = Depends(get_db),
):
    """CHỈ ĐỊNH DỊCH VỤ - ĐẶC QUYỀN DUY NHẤT CỦA BÁC SĨ (DOCTOR).

    Tạo các tiến độ dịch vụ mới với nguồn là DOCTOR_ORDER.
    """
    from app.services.order_service import OrderService

    return OrderService(db).order_services(
        req.visit_id, req.service_ids, req.package_id, effective_doctor(payload)
    )
