"""API riêng Ban điều hành; quyền kỹ thuật không được truy cập."""

from datetime import date
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.permissions import require_permission
from app.core.websocket import ws_manager
from app.schemas.admin import ProfileReview, RecordFilters, RecordPage
from app.schemas.management import BusinessSummary, CapacityRow, ReviewReason
from app.services.admin_service import AdminService
from app.services.company_online_service import CompanyOnlineService
from app.services.management_service import ManagementService

router = APIRouter(prefix="/management", tags=["Ban điều hành"])
Database = Annotated[Session, Depends(get_db)]
Reviewer = Annotated[dict, Depends(require_permission("company_package:approve"))]


@router.get(
    "/business-summary",
    response_model=BusinessSummary,
    dependencies=[Depends(require_permission("dashboard:business_view"))],
)
def summary(db: Database, start_date: date | None = None, end_date: date | None = None):
    """Tổng hợp kỳ báo cáo kinh tế và công suất từ dữ liệu đã lưu."""
    return ManagementService(db).summary(start_date, end_date)


@router.get("/company-packages", response_model=RecordPage)
def requests(
    db: Database,
    actor: Reviewer,
    status: str = "PENDING_APPROVAL",
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
):
    """Liệt kê yêu cầu duyệt gói doanh nghiệp đang chờ."""
    return AdminService(db).list_records(
        "company-requests",
        RecordFilters(
            status="PENDING" if status == "PENDING_APPROVAL" else status,
            page=page,
            page_size=page_size,
        ),
    )


@router.get("/company-packages/{request_id}/capacity", response_model=list[CapacityRow])
def capacity(request_id: str, db: Database, actor: Reviewer):
    """Đối chiếu tải của gói với lịch phòng trước khi ra quyết định."""
    return ManagementService(db).request_capacity(request_id)


@router.post("/company-packages/{request_id}/approve")
def approve(
    request_id: str,
    request: ReviewReason,
    db: Database,
    actor: Reviewer,
    tasks: BackgroundTasks,
):
    """Duyệt nguyên tử một yêu cầu, ghi người duyệt và lý do; chống duyệt lặp."""
    result = CompanyOnlineService(db).review(
        request_id,
        ProfileReview(decision="APPROVED", review_note=request.reason),
        actor["sub"],
    )
    tasks.add_task(ws_manager.broadcast_admin_event, "admin.updated")
    return result


@router.post("/company-packages/{request_id}/reject")
def reject(
    request_id: str,
    request: ReviewReason,
    db: Database,
    actor: Reviewer,
    tasks: BackgroundTasks,
):
    """Từ chối yêu cầu kèm lý do, giữ nguyên lịch sử."""
    result = CompanyOnlineService(db).review(
        request_id,
        ProfileReview(decision="REJECTED", review_note=request.reason),
        actor["sub"],
    )
    tasks.add_task(ws_manager.broadcast_admin_event, "admin.updated")
    return result
