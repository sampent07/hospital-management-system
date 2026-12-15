"""Dữ liệu đợt khám và đặt lịch; khoảng thời gian luôn có múi giờ."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, model_validator


class BatchWrite(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    registration_id: str
    name: str = Field(min_length=1, max_length=150)
    valid_from: datetime
    valid_to: datetime

    @model_validator(mode="after")
    def dates(self):
        if (
            not self.valid_from.tzinfo
            or not self.valid_to.tzinfo
            or self.valid_to <= self.valid_from
        ):
            raise ValueError(
                "Khoảng khám cần có múi giờ và ngày kết thúc sau ngày bắt đầu."
            )
        return self


class AssignWrite(BaseModel):
    patient_ids: list[str] = Field(min_length=1, max_length=1000)


class CsvImportWrite(BaseModel):
    content: str = Field(max_length=1000000)
    preview: bool = True
    batch_id: str | None = None


class BookWrite(BaseModel):
    slot_id: str
    expected_version: int = Field(ge=0)


class CancelBookingWrite(BaseModel):
    expected_version: int = Field(ge=0)


class CheckinWrite(BaseModel):
    token: str = Field(min_length=20, max_length=64)


class SlotWrite(BaseModel):
    starts_at: datetime
    ends_at: datetime
    capacity: int = Field(ge=1, le=10000)

    @model_validator(mode="after")
    def dates(self):
        if (
            not self.starts_at.tzinfo
            or not self.ends_at.tzinfo
            or self.ends_at <= self.starts_at
        ):
            raise ValueError(
                "Khung giờ cần có múi giờ và thời điểm kết thúc sau bắt đầu."
            )
        return self
