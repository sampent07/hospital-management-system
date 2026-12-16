"""Dữ liệu cấu hình quản trị và ràng buộc bước khám theo gói."""

from datetime import datetime
from typing import Any

from sqlalchemy import JSON, DateTime, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base, get_utc_now
from app.models.account import generate_uuid


class SystemLogCode(Base):
    """Mã tra cứu ổn định, tách khỏi nội dung nhật ký bất biến."""

    __tablename__ = "system_log_codes"
    log_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("system_logs.id"), primary_key=True
    )
    code: Mapped[str] = mapped_column(String(30), nullable=False, unique=True)


class PublicCodeSequence(Base):
    __tablename__ = "public_code_sequences"
    prefix: Mapped[str] = mapped_column(String(10), primary_key=True)
    value: Mapped[int] = mapped_column(Integer, nullable=False, default=0)


class DoctorQualification(Base):
    __tablename__ = "doctor_qualifications"
    doctor_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("doctors.id"), primary_key=True
    )
    service_point_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("service_points.id"), primary_key=True
    )


class ProfileChangeRequest(Base):
    __tablename__ = "profile_change_requests"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=generate_uuid)
    account_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("accounts.id"), nullable=False
    )
    changes: Mapped[dict] = mapped_column(JSON, nullable=False)
    original: Mapped[dict] = mapped_column(JSON, nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="PENDING")
    pending_account_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("accounts.id")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=get_utc_now, nullable=False
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    reviewed_by_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("accounts.id")
    )
    review_note: Mapped[str | None] = mapped_column(String(1000))
    __table_args__ = (UniqueConstraint("pending_account_id"),)


class SystemSetting(Base):
    __tablename__ = "system_settings"
    key: Mapped[str] = mapped_column(String(100), primary_key=True)
    value: Mapped[Any] = mapped_column(JSON, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=get_utc_now, nullable=False
    )
    updated_by_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("accounts.id"), nullable=False
    )


class SystemConstraint(Base):
    """Ràng buộc cấp hệ thống, tách biệt với ràng buộc gói/dịch vụ."""

    __tablename__ = "system_constraints"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=generate_uuid)
    code: Mapped[str] = mapped_column(String(50), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    applies_to: Mapped[str] = mapped_column(String(150), nullable=False)
    source: Mapped[str] = mapped_column(String(250), nullable=False)
    relation_type: Mapped[str] = mapped_column(String(30), nullable=False)
    target: Mapped[str] = mapped_column(String(250), nullable=False)
    description: Mapped[str] = mapped_column(String(2000), nullable=False)
    constraint_level: Mapped[str] = mapped_column(String(20), nullable=False, default="STRICT")
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="ACTIVE")
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=get_utc_now, onupdate=get_utc_now, nullable=False
    )
    updated_by_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("accounts.id"))


class StepPackageConstraint(Base):
    __tablename__ = "step_package_constraints"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=generate_uuid)
    constraint_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("constraints.id"), nullable=False
    )
    exam_service_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("exam_services.id"), nullable=False
    )
    package_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("packages.id"), nullable=False
    )
    package_tier_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("package_tiers.id"), nullable=True
    )
    relation_type: Mapped[str] = mapped_column(String(30), nullable=False)
