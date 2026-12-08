"""Hợp đồng hồ sơ chuyên môn và phân công; frontend dùng kiểu sinh từ OpenAPI."""

from datetime import UTC, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.core.database import get_utc_now


class RoomCoverage(BaseModel):
    service_point_id: str
    required_doctors: int
    active_doctors: int
    qualified_doctors: int
    missing_doctors: int
    staffing_warning: str | None = None
    staffing_configured: bool
    resource_count: int


Verification = Literal["PENDING", "VERIFIED", "REJECTED"]


class StaffingWrite(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class DegreeWrite(StaffingWrite):
    id: str | None = None
    degree_type_id: str
    specialty_id: str
    diploma_number: str = Field(min_length=1, max_length=100)
    institution: str = Field(min_length=1, max_length=200)
    graduation_year: int = Field(ge=1900)
    verification_status: Verification = "PENDING"
    verification_note: str = Field(default="", max_length=1000)

    @model_validator(mode="after")
    def verify_fields(self):
        """Kiểm tra năm và căn cứ xác minh; trả văn bằng hoặc ValueError."""
        if self.graduation_year > get_utc_now().year:
            raise ValueError("Năm tốt nghiệp không được ở tương lai.")
        if self.verification_status == "VERIFIED" and not self.verification_note:
            raise ValueError("Cần ghi căn cứ xác minh văn bằng.")
        return self


class ScopeWrite(StaffingWrite):
    service_point_id: str
    verification_status: Verification = "PENDING"
    technical_verified: bool = False
    verification_note: str = Field(default="", max_length=1000)

    @model_validator(mode="after")
    def verify_note(self):
        """Phạm vi/năng lực đã xác minh phải có căn cứ; lỗi nếu thiếu."""
        if (
            self.verification_status == "VERIFIED" or self.technical_verified
        ) and not self.verification_note:
            raise ValueError("Cần ghi căn cứ xác minh phạm vi/năng lực kỹ thuật.")
        return self


class ProfessionalProfileWrite(StaffingWrite):
    professional_title: Literal["DOCTOR", "OTHER"] = "DOCTOR"
    license_status: Verification = "PENDING"
    verification_note: str = Field(default="", max_length=1000)
    version: int = Field(default=0, ge=0)
    degrees: list[DegreeWrite] = Field(default_factory=list, max_length=50)
    practice_scopes: list[ScopeWrite] = Field(default_factory=list, max_length=200)

    @model_validator(mode="after")
    def unique_entries(self):
        """Chặn văn bằng/phạm vi trùng và xác minh thiếu căn cứ."""
        if self.license_status == "VERIFIED" and not self.verification_note:
            raise ValueError("Cần ghi căn cứ xác minh giấy phép hành nghề.")
        for entries in (
            [d.diploma_number for d in self.degrees],
            [d.id for d in self.degrees if d.id],
            [s.service_point_id for s in self.practice_scopes],
        ):
            if len(entries) != len(set(entries)):
                raise ValueError(
                    "Không được nhập trùng văn bằng hoặc phạm vi hành nghề."
                )
        return self


class EligibilityPreview(StaffingWrite):
    doctor_id: str | None = None
    profile: ProfessionalProfileWrite | None = None
    license_number: str = Field(default="", max_length=50)


class EligibilityRoom(BaseModel):
    id: str
    name: str
    room_kind: str
    state: Literal["ELIGIBLE", "LOCKED", "PENDING"]
    reason: str


class ScheduleWrite(StaffingWrite):
    service_point_id: str
    starts_at: datetime
    ends_at: datetime

    @model_validator(mode="after")
    def valid_period(self):
        """Yêu cầu mốc có múi giờ và khoảng hợp lệ, lỗi nếu sai."""
        if (
            not self.starts_at.tzinfo
            or not self.ends_at.tzinfo
            or self.ends_at <= self.starts_at
        ):
            raise ValueError("Lịch cần múi giờ và thời điểm kết thúc sau bắt đầu.")
        # SQLite bỏ thông tin offset khi lưu; chuẩn hóa trước để không lệch lịch.
        self.starts_at = self.starts_at.astimezone(UTC)
        self.ends_at = self.ends_at.astimezone(UTC)
        return self


class ScheduleStatusWrite(StaffingWrite):
    status: Literal["COMPLETED", "CANCELLED"]
