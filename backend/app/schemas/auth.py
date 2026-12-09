from datetime import UTC, date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_serializer


class LoginRequest(BaseModel):
    username: str = Field(..., description="Tên đăng nhập")
    password: str = Field(..., description="Mật khẩu")


class RegisterPatientRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    username: str = Field(min_length=1, max_length=50)
    password: str = Field(min_length=12, max_length=72)
    full_name: str = Field(min_length=1, max_length=100)
    date_of_birth: date
    gender: Literal["MALE", "FEMALE", "OTHER"]
    phone_number: str = Field(min_length=1, max_length=20)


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


class AccountResponse(BaseModel):
    staffing_warnings: list[str] = Field(default_factory=list)
    id: str
    username: str
    full_name: str
    role: str
    status: str
    public_code: str | None = None
    employee_code: str | None = None
    created_at: datetime
    last_login_at: datetime | None = None
    assigned_service_point_id: str | None = None
    acting_doctor_id: str | None = None
    acting_doctor_name: str | None = None
    authorization_id: str | None = None
    effective_service_point_id: str | None = None
    delegation_expires_at: datetime | None = None

    model_config = ConfigDict(from_attributes=True)

    @field_serializer("created_at", "last_login_at")
    def serialize_time(self, value: datetime | None) -> str | None:
        """Chuẩn hóa thời điểm sang UTC ISO 8601, giữ None nếu chưa có dữ liệu."""
        if value is None:
            return None
        return (
            value.replace(tzinfo=value.tzinfo or UTC)
            .astimezone(UTC)
            .isoformat()
            .replace("+00:00", "Z")
        )
