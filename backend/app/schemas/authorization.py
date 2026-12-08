from datetime import datetime

from pydantic import BaseModel, Field


class AuthorizationCreate(BaseModel):
    coordinator_id: str = Field(..., description="ID tài khoản Thư ký được ủy quyền")
    scope: str = Field(
        "FULL_DOCTOR_REPRESENTATION", description="Toàn quyền đại diện bác sĩ"
    )
    ended_at: datetime | None = Field(
        None, description="Thời điểm hết hiệu lực ủy quyền (UTC)"
    )


class CoordinatorOption(BaseModel):
    id: str
    full_name: str


class AuthorizationResponse(BaseModel):
    id: str
    doctor_id: str
    doctor_name: str
    coordinator_id: str
    coordinator_name: str
    scope: str
    started_at: datetime
    ended_at: datetime | None = None
    accepted_at: datetime | None = None
    status: str  # PENDING, ACTIVE, EXPIRED, REVOKED

    class Config:
        from_attributes = True
