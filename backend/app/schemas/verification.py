"""Hợp đồng xác thực trực tiếp trong môi trường dữ liệu mẫu."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, SecretStr


class VerificationReceipt(BaseModel):
    id: str
    status: Literal["UNVERIFIED"] = "UNVERIFIED"
    expires_at: datetime
    demo_code: str | None = None


class VerifyWrite(BaseModel):
    model_config = ConfigDict(extra="forbid")
    challenge_id: str
    code: str = Field(pattern=r"^\d{6}$")


class AccountChangeWrite(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    current_password: SecretStr
    purpose: Literal["PASSWORD", "PHONE", "EMAIL", "REPRESENTATIVE", "LINK_PATIENT"]
    value: str = Field(min_length=1, max_length=150)
    identity: str | None = Field(default=None, max_length=30)


class ResendWrite(BaseModel):
    username: str
    password: SecretStr
