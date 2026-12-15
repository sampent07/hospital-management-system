"""Yêu cầu xác thực một lần, không lưu mã OTP hoặc mật khẩu dạng rõ."""

from sqlalchemy import JSON, Column, DateTime, ForeignKey, Integer, String

from app.core.database import Base, get_utc_now
from app.models.account import generate_uuid


class VerificationChallenge(Base):
    __tablename__ = "verification_challenges"
    id = Column(String(36), primary_key=True, default=generate_uuid)
    account_id = Column(
        String(36), ForeignKey("accounts.id"), nullable=False, index=True
    )
    purpose = Column(String(30), nullable=False)
    code_digest = Column(String(64), nullable=False)
    payload = Column(JSON, nullable=False, default=dict)
    session_version = Column(Integer, nullable=False)
    attempts = Column(Integer, nullable=False, default=0)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    consumed_at = Column(DateTime(timezone=True))
    created_at = Column(DateTime(timezone=True), nullable=False, default=get_utc_now)
