from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends
from pydantic import JsonValue
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.permissions import get_current_user_payload, require_permission
from app.core.websocket import ws_manager
from app.repositories.account_repository import AccountRepository
from app.repositories.admin_repository import AdminRepository
from app.schemas.admin import ProfileChangeWrite
from app.schemas.auth import (
    AccountResponse,
    LoginRequest,
    RegisterPatientRequest,
    RegisterStaffRequest,
    TokenResponse,
)
from app.schemas.verification import (
    AccountChangeWrite,
    ResendWrite,
    VerificationReceipt,
    VerifyWrite,
)
from app.services.auth_service import AuthService
from app.services.profile_service import ProfileService
from app.services.verification_service import VerificationService

router = APIRouter(prefix="/auth", tags=["Xác thực & Tài khoản"])


@router.post("/register-patient", response_model=VerificationReceipt, status_code=201)
def register_patient(
    request: RegisterPatientRequest, db: Annotated[Session, Depends(get_db)]
):
    """Nhận đăng ký của bệnh nhân; trả tài khoản PATIENT, lỗi nếu dữ liệu không hợp lệ."""
    return VerificationService(db).register_patient(request)


@router.post("/verify")
def verify_registration(request: VerifyWrite, db: Annotated[Session, Depends(get_db)]):
    """Nhập mã kích hoạt tài khoản; không cấp quyền khi mã sai/hết hạn/đã dùng."""
    return VerificationService(db).verify(request)


@router.post("/verification/resend", response_model=VerificationReceipt)
def resend_verification(request: ResendWrite, db: Annotated[Session, Depends(get_db)]):
    """Cấp lại mã cho đăng ký chưa xác thực sau khi kiểm tra mật khẩu và thời gian chờ."""
    return VerificationService(db).resend(request)


@router.post("/changes", response_model=VerificationReceipt)
def request_account_change(
    request: AccountChangeWrite,
    db: Annotated[Session, Depends(get_db)],
    actor: Annotated[dict, Depends(get_current_user_payload)],
):
    """Yêu cầu thay đổi thông tin bằng mật khẩu hiện tại và OTP."""
    return VerificationService(db).request_change(actor["sub"], request)


@router.post("/changes/verify")
def verify_account_change(
    request: VerifyWrite,
    db: Annotated[Session, Depends(get_db)],
    actor: Annotated[dict, Depends(get_current_user_payload)],
):
    """Áp dụng thay đổi đã xác thực và thu hồi phiên cũ."""
    return VerificationService(db).verify(request, actor["sub"])


@router.post("/login", response_model=TokenResponse, summary="Đăng nhập hệ thống")
def login(req: LoginRequest, db: Annotated[Session, Depends(get_db)]):
    """Xác thực người dùng và cấp JWT Bearer token."""
    service = AuthService(db)
    return service.authenticate_user(req)


@router.post(
    "/register-staff",
    response_model=AccountResponse,
    summary="Đăng ký tài khoản nhân viên",
)
def register_staff(req: RegisterStaffRequest, db: Annotated[Session, Depends(get_db)]):
    """Nhân viên tự đăng ký tài khoản (Bác sĩ hoặc Thư ký)."""
    service = AuthService(db)
    account = service.register_staff(req)
    return account


@router.get(
    "/me", response_model=AccountResponse, summary="Xem thông tin tài khoản hiện tại"
)
def get_current_user(
    payload: Annotated[dict, Depends(get_current_user_payload)],
    db: Annotated[Session, Depends(get_db)],
):
    repo = AccountRepository(db)
    user = repo.get_by_id(payload.get("sub"))
    return user


@router.post("/logout", status_code=204)
def logout(
    payload: Annotated[dict, Depends(get_current_user_payload)],
    db: Annotated[Session, Depends(get_db)],
):
    """Nhận phiên hiện tại; thu hồi phiên, không trả dữ liệu; lỗi khi chưa xác thực."""
    AuthService(db).logout(payload["sub"])


@router.get("/profile", response_model=dict[str, JsonValue])
def own_profile(
    db: Annotated[Session, Depends(get_db)],
    actor: Annotated[dict, Depends(require_permission("profile:request"))],
):
    """Trả hồ sơ của nhân viên hiện tại; lỗi nếu không đủ quyền."""
    return AdminRepository(db).staff_details(actor["sub"])


@router.get("/profile-requests", response_model=list[dict[str, JsonValue]])
def own_profile_requests(
    db: Annotated[Session, Depends(get_db)],
    actor: Annotated[dict, Depends(require_permission("profile:request"))],
):
    """Trả lịch sử yêu cầu của nhân viên hiện tại; lỗi nếu không đủ quyền."""
    return AdminRepository(db).own_requests(actor["sub"])


@router.post("/profile-requests", response_model=dict[str, JsonValue], status_code=201)
def submit_profile_change(
    request: ProfileChangeWrite,
    db: Annotated[Session, Depends(get_db)],
    actor: Annotated[dict, Depends(require_permission("profile:request"))],
    tasks: BackgroundTasks,
):
    """Nhận hồ sơ đề nghị; trả yêu cầu chờ duyệt, lỗi nếu không hợp lệ."""
    result = ProfileService(db).submit(actor["sub"], request)
    tasks.add_task(ws_manager.broadcast_admin_event, "admin.updated")
    return result
