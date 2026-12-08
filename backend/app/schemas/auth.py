from datetime import datetime

from pydantic import BaseModel, Field


class LoginRequest(BaseModel):
    username: str = Field(..., description="Tên đăng nhập")
    password: str = Field(..., description="Mật khẩu")


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    role: str
    username: str
    full_name: str
    account_id: str


class RegisterStaffRequest(BaseModel):
    username: str
    password: str
    full_name: str
    employee_code: str
    staff_type: str = Field(..., description="DOCTOR hoặc COORDINATOR")
    specialty: str | None = None
    license_number: str | None = None
    phone_number: str | None = None
    email: str | None = None


class ProfileUpdateRequest(BaseModel):
    full_name: str | None = None
    phone_number: str | None = None
    email: str | None = None


class AccountResponse(BaseModel):
    acting_doctor_id: str | None = None
    acting_doctor_name: str | None = None
    authorization_id: str | None = None
    effective_service_point_id: str | None = None
    delegation_expires_at: datetime | None = None
    id: str
    username: str
    full_name: str
    role: str
    status: str
    employee_code: str | None = None
    created_at: datetime
    last_login_at: datetime | None = None
    assigned_service_point_id: str | None = None
    phone_number: str | None = None
    email: str | None = None
    specialty: str | None = None
    license_number: str | None = None

    class Config:
        from_attributes = True
