"""API công khai tiếp nhận yêu cầu doanh nghiệp, không cấp quyền quản trị."""

from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.permissions import require_permission
from app.core.websocket import ws_manager
from app.schemas.admin import CompanyOnlineReceipt, CompanyOnlineWrite, RecordPage
from app.services.company_online_service import CompanyOnlineService

router = APIRouter(prefix="/company-online", tags=["Đăng ký doanh nghiệp"])
Database = Annotated[Session, Depends(get_db)]


@router.get("/packages", response_model=RecordPage)
def packages(
    db: Database, page: int = Query(1, ge=1), page_size: int = Query(100, ge=1, le=100)
):
    """Trả gói doanh nghiệp công khai, phân trang và không chứa dữ liệu khách hàng."""
    return CompanyOnlineService(db).repo.enterprise_packages(page, page_size)


@router.post("/requests", response_model=CompanyOnlineReceipt, status_code=201)
def submit(
    request: CompanyOnlineWrite,
    db: Database,
    tasks: BackgroundTasks,
    actor: Annotated[dict, Depends(require_permission("company_package:approve"))],
):
    """Tiếp nhận đăng ký chưa duyệt; trả mã biên nhận, lỗi nếu dữ liệu không hợp lệ."""
    result = CompanyOnlineService(db).submit(request)
    tasks.add_task(ws_manager.broadcast_admin_event, "admin.updated")
    return result
