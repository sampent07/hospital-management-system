"""API báo cáo chỉ dành cho Ban điều hành bệnh viện."""

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.permissions import require_permission
from app.schemas.management import BusinessSummary
from app.services.management_service import ManagementService

router = APIRouter(prefix="/management", tags=["Ban điều hành"])
Database = Annotated[Session, Depends(get_db)]
Manager = Annotated[dict, Depends(require_permission("dashboard:business_view"))]


@router.get("/business-summary", response_model=BusinessSummary)
def business_summary(
    db: Database,
    _actor: Manager,
    start_date: date | None = None,
    end_date: date | None = None,
):
    """Trả chỉ số hợp đồng, lượt gói cá nhân đã thanh toán và sức chứa lịch khám."""
    return ManagementService(db).summary(start_date, end_date)
