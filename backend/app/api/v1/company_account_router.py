"""Đăng ký tài khoản công khai và cổng doanh nghiệp sau khi Admin duyệt."""

from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.exceptions import PermissionDenied
from app.core.permissions import require_permission
from app.core.websocket import ws_manager
from app.schemas.admin import (
    CompanyAccountProfile,
    CompanyAccountWrite,
    CompanyOnlineReceipt,
    CompanyOnlineWrite,
    RecordPage,
)
from app.services.company_account_service import CompanyAccountService

router = APIRouter(prefix="/company-account", tags=["Tài khoản doanh nghiệp"])
Database = Annotated[Session, Depends(get_db)]
Actor = Annotated[dict, Depends(require_permission("company:self_manage"))]


@router.post("/register", response_model=CompanyOnlineReceipt, status_code=201)
def register(
    request: CompanyAccountWrite,
    db: Database,
    tasks: BackgroundTasks,
):
    """Từ chối luồng đăng ký cũ; doanh nghiệp đăng ký qua OTP ở /auth/register-company."""
    raise PermissionDenied("Luồng đăng ký cũ đã đóng. Doanh nghiệp đăng ký và xác minh OTP tại /auth/register-company.")


@router.post("/register-offline", response_model=CompanyOnlineReceipt, status_code=201)
def register_offline(
    request: CompanyAccountWrite,
    db: Database,
    tasks: BackgroundTasks,
    actor: Annotated[dict, Depends(require_permission("dashboard:view"))],
):
    """Không tiếp nhận đăng ký doanh nghiệp qua Admin; yêu cầu doanh nghiệp xác minh OTP."""
    raise PermissionDenied("Không tiếp nhận đăng ký doanh nghiệp qua Admin. Hãy dùng luồng OTP tại /auth/register-company.")


@router.get("/me", response_model=CompanyAccountProfile)
def profile(db: Database, actor: Actor):
    """Trả hồ sơ tài khoản/doanh nghiệp của chính người gọi."""
    return CompanyAccountService(db).profile(actor["sub"])


@router.get("/registrations", response_model=RecordPage)
def registrations(
    db: Database,
    actor: Actor,
    page: int = Query(1, ge=1),
    page_size: int = Query(12, ge=1, le=100),
):
    """Liệt kê đợt khám chỉ thuộc doanh nghiệp đang đăng nhập."""
    return CompanyAccountService(db).list_owned(actor["sub"], page, page_size)


@router.get("/package-requests", response_model=RecordPage)
def requests(
    db: Database,
    actor: Actor,
    page: int = Query(1, ge=1),
    page_size: int = Query(12, ge=1, le=100),
):
    """Liệt kê yêu cầu gói khám thuộc chính doanh nghiệp."""
    return CompanyAccountService(db).list_owned(actor["sub"], page, page_size, True)


@router.post("/package-requests", response_model=CompanyOnlineReceipt, status_code=201)
def request_package(
    request: CompanyOnlineWrite, db: Database, actor: Actor, tasks: BackgroundTasks
):
    """Gửi yêu cầu gói cho công ty đã liên kết; không nhận quyền sở hữu từ client."""
    result = CompanyAccountService(db).request_package(actor["sub"], request)
    tasks.add_task(ws_manager.broadcast_admin_event, "admin.updated")
    return result
