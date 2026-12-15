"""Yêu cầu xác nhận tại phòng khám của chính bệnh nhân."""

from pydantic import BaseModel, ConfigDict, Field


class RoomProofWrite(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    room_proof: str = Field(min_length=4, max_length=128)
