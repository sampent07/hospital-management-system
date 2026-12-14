from fastapi import APIRouter, BackgroundTasks, Depends
from typing import Annotated, List
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.exceptions import ResourceNotFound
from app.core.permissions import get_current_user_payload, require_permission
from app.core.websocket import ws_manager
from app.services.auth_service import AuthService
from app.schemas.auth import LoginRequest, TokenResponse, RegisterStaffRequest, AccountResponse
from app.schemas.patient import (
    PatientRegistrationRequest, PatientRegistrationResponse, PatientVerificationRequest,
    CompanyRegistrationRequest, CompanyRegistrationResponse,
)
from app.services.patient_service import PatientService
from app.repositories.account_repository import AccountRepository
from app.repositories.admin_repository import AdminRepository
from app.schemas.admin import JsonValue, ProfileChangeWrite
from app.services.auth_service import AuthService
from app.services.profile_service import ProfileService

router = APIRouter(prefix="/auth", tags=["Xác thực & Tài khoản"])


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


@router.post("/register-patient", response_model=PatientRegistrationResponse, summary="Đăng ký tài khoản bệnh nhân")
def register_patient(req: PatientRegistrationRequest, db: Session = Depends(get_db)):
    """Tạo tài khoản bệnh nhân và cấp OTP theo cấu hình gửi email hoặc demo."""
    return PatientService(db).register(req)


@router.post("/verify-patient", response_model=TokenResponse, summary="Xác nhận tài khoản bệnh nhân")
def verify_patient(req: PatientVerificationRequest, db: Session = Depends(get_db)):
    """Xác nhận OTP và cấp phiên cho tài khoản bệnh nhân."""
    return PatientService(db).verify_registration(req)


@router.post("/verify-company", response_model=TokenResponse, summary="Xác nhận OTP và kích hoạt tài khoản doanh nghiệp")
def verify_company(req: PatientVerificationRequest, db: Session = Depends(get_db)):
    account = AccountRepository(db).get_by_username(req.username)
    if not account or account.role != "COMPANY":
        raise ResourceNotFound("CompanyAccount", req.username)
    return PatientService(db).verify_registration(req)


@router.get("/me", response_model=AccountResponse, summary="Xem thông tin tài khoản hiện tại")
def get_current_user(
    payload: Annotated[dict, Depends(get_current_user_payload)],
    db: Annotated[Session, Depends(get_db)],
):
    repo = AccountRepository(db)
    user = repo.get_by_id(payload.get("sub"))
    if payload.get("acting_doctor_id"):
        doctor = repo.get_by_id(payload["acting_doctor_id"])
        user.acting_doctor_id = payload["acting_doctor_id"]
        user.acting_doctor_name = doctor.full_name if doctor else None
        user.authorization_id = payload.get("authorization_id")
        user.delegation_expires_at = payload.get("delegation_expires_at")
        user.effective_service_point_id = (
            doctor.assigned_service_point_id if doctor else None
        )
    return user


@router.post("/register-company", response_model=CompanyRegistrationResponse, summary="Đăng ký tài khoản Doanh nghiệp")
def register_company(req: CompanyRegistrationRequest, db: Session = Depends(get_db)):
    """Tạo tài khoản doanh nghiệp; cấp OTP qua email hoặc chế độ demo theo cấu hình."""
    return PatientService(db).register_company(req)


@router.get("/pending-companies", summary="Danh sách doanh nghiệp chờ duyệt")
def list_pending_companies(
    payload: dict = Depends(require_permission("admin:manage")),
    db: Session = Depends(get_db),
):
    """Admin xem danh sách tài khoản doanh nghiệp chờ duyệt."""
    return PatientService(db).list_pending_company_registrations()


@router.post("/pending-companies/{account_id}/approve", summary="Duyệt đăng ký doanh nghiệp")
def approve_company(
    account_id: str,
    payload: dict = Depends(require_permission("admin:manage")),
    db: Session = Depends(get_db),
):
    """Admin duyệt tài khoản doanh nghiệp."""
    return PatientService(db).approve_company_registration(payload["sub"], account_id)


@router.post("/pending-companies/{account_id}/reject", summary="Từ chối đăng ký doanh nghiệp")
def reject_company(
    account_id: str,
    payload: dict = Depends(require_permission("admin:manage")),
    db: Session = Depends(get_db),
):
    """Admin từ chối đăng ký doanh nghiệp."""
    return PatientService(db).reject_company_registration(payload["sub"], account_id)


@router.get("/profile-requests", response_model=list[dict[str, JsonValue]])
def own_profile_requests(
    db: Annotated[Session, Depends(get_db)],
    actor: Annotated[dict, Depends(require_permission("profile:request"))],
):
    """Trả lịch sử yêu cầu hồ sơ của nhân viên hiện tại."""
    return AdminRepository(db).own_requests(actor["sub"])


@router.post(
    "/profile-requests", response_model=dict[str, JsonValue], status_code=201
)
def submit_profile_change(
    request: ProfileChangeWrite,
    db: Annotated[Session, Depends(get_db)],
    actor: Annotated[dict, Depends(require_permission("profile:request"))],
    tasks: BackgroundTasks,
):
    """Gửi yêu cầu cập nhật hồ sơ để Admin xem xét."""
    result = ProfileService(db).submit(actor["sub"], request)
    tasks.add_task(ws_manager.broadcast_admin_event, "admin.updated")
    return result
