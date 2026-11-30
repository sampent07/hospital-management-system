from fastapi import APIRouter, Depends
from typing import List
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.permissions import get_current_user_payload, require_permission
from app.services.auth_service import AuthService
from app.schemas.auth import LoginRequest, TokenResponse, RegisterStaffRequest, AccountResponse
from app.schemas.patient import (
    PatientRegistrationRequest, PatientRegistrationResponse, PatientVerificationRequest,
    CompanyRegistrationRequest, CompanyRegistrationResponse,
)
from app.services.patient_service import PatientService
from app.repositories.account_repository import AccountRepository

router = APIRouter(prefix="/auth", tags=["Xác thực & Tài khoản"])


@router.post("/login", response_model=TokenResponse, summary="Đăng nhập hệ thống")
def login(req: LoginRequest, db: Session = Depends(get_db)):
    """Xác thực người dùng và cấp JWT Bearer token."""
    service = AuthService(db)
    return service.authenticate_user(req)


@router.post("/register-staff", response_model=AccountResponse, summary="Đăng ký tài khoản nhân viên")
def register_staff(req: RegisterStaffRequest, db: Session = Depends(get_db)):
    """Nhân viên tự đăng ký tài khoản (Bác sĩ hoặc Thư ký)."""
    service = AuthService(db)
    account = service.register_staff(req)
    return account


@router.post("/register-patient", response_model=PatientRegistrationResponse, summary="Đăng ký demo tài khoản bệnh nhân")
def register_patient(req: PatientRegistrationRequest, db: Session = Depends(get_db)):
    """Tạo hồ sơ bệnh nhân chờ xác nhận bằng mã demo, không gửi SMS/email."""
    return PatientService(db).register(req)


@router.post("/verify-patient", response_model=TokenResponse, summary="Xác nhận demo tài khoản bệnh nhân")
def verify_patient(req: PatientVerificationRequest, db: Session = Depends(get_db)):
    """Xác nhận mã demo và cấp phiên cho tài khoản bệnh nhân."""
    return PatientService(db).verify_registration(req)


@router.get("/me", response_model=AccountResponse, summary="Xem thông tin tài khoản hiện tại")
def get_current_user(
    payload: dict = Depends(get_current_user_payload),
    db: Session = Depends(get_db)
):
    repo = AccountRepository(db)
    user = repo.get_by_id(payload.get("sub"))
    return user


@router.post("/register-company", response_model=CompanyRegistrationResponse, summary="Đăng ký tài khoản Doanh nghiệp")
def register_company(req: CompanyRegistrationRequest, db: Session = Depends(get_db)):
    """Tạo tài khoản quản trị Doanh nghiệp — cần Admin duyệt trước khi sử dụng."""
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
