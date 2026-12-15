"""Đăng ký, xác thực trực tiếp và hậu kiểm tài khoản doanh nghiệp."""

from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.permissions import require_permission
from app.core.websocket import ws_manager
from app.schemas.admin import (
    CompanyAccountProfile,
    CompanyAccountWrite,
    CompanyOnlineReceipt,
    CompanyOnlineWrite,
    RecordPage,
)
from app.schemas.verification import VerificationReceipt
from app.services.company_account_service import CompanyAccountService
from app.services.verification_service import VerificationService

router = APIRouter(prefix="/company-account", tags=["Tài khoản doanh nghiệp"])
Database = Annotated[Session, Depends(get_db)]
Actor = Annotated[dict, Depends(require_permission("company:self_manage"))]


@router.post("/register", response_model=VerificationReceipt, status_code=201)
def register(
    request: CompanyAccountWrite,
    db: Database,
    tasks: BackgroundTasks,
):
    """Tạo tài khoản chưa xác thực; trả mã một lần, chưa cấp token."""
    result = VerificationService(db).register_company(request)
    tasks.add_task(ws_manager.broadcast_admin_event, "admin.updated")
    return result


@router.post("/register-offline", response_model=VerificationReceipt, status_code=201)
def register_offline(
    request: CompanyAccountWrite,
    db: Database,
    tasks: BackgroundTasks,
    actor: Annotated[dict, Depends(require_permission("company:audit"))],
):
    """Tiếp nhận tại quầy; yêu cầu nhập mã xác thực trước khi kích hoạt."""
    result = VerificationService(db).register_company(request, actor["sub"])
    tasks.add_task(ws_manager.broadcast_admin_event, "admin.updated")
    return result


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
