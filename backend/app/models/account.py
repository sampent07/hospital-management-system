import uuid
from datetime import datetime

from sqlalchemy import JSON, DateTime, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base, get_utc_now


def generate_uuid():
    return str(uuid.uuid4())


class Account(Base):
    __tablename__ = "accounts"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=generate_uuid)
    username: Mapped[str] = mapped_column(
        String(50), unique=True, nullable=False, index=True
    )
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)
    full_name: Mapped[str] = mapped_column(String(100), nullable=False)
    employee_code: Mapped[str | None] = mapped_column(
        String(50), nullable=True, unique=True
    )
    role: Mapped[str] = mapped_column(
        String(20), nullable=False, default="PATIENT"
    )  # ADMIN, COORDINATOR, DOCTOR, PATIENT
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="ACTIVE"
    )  # PENDING, ACTIVE, REJECTED, DISABLED, DELETED
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=get_utc_now, nullable=False
    )
    last_login_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    assigned_service_point_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("service_points.id"), nullable=True
    )

    staff_profile = relationship("StaffMember", back_populates="account", uselist=False)
    patient_profile = relationship("Patient", back_populates="account", uselist=False)


class StaffMember(Base):
    __tablename__ = "staff_members"

    id: Mapped[str] = mapped_column(
        String(36), ForeignKey("accounts.id"), primary_key=True
    )
    staff_type: Mapped[str] = mapped_column(
        String(30), nullable=False
    )  # DOCTOR, COORDINATOR, ADMIN
    phone_number: Mapped[str | None] = mapped_column(String(20), nullable=True)
    email: Mapped[str | None] = mapped_column(String(100), nullable=True)

    account = relationship("Account", back_populates="staff_profile")
    doctor_profile = relationship(
        "Doctor", back_populates="staff_member", uselist=False
    )


class Doctor(Base):
    __tablename__ = "doctors"

    id: Mapped[str] = mapped_column(
        String(36), ForeignKey("staff_members.id"), primary_key=True
    )
    specialty: Mapped[str] = mapped_column(String(100), nullable=False)
    license_number: Mapped[str] = mapped_column(String(50), nullable=False)

    staff_member = relationship("StaffMember", back_populates="doctor_profile")


class Authorization(Base):
    """Ủy quyền giữa Bác sĩ và Thư ký phòng khám."""

    __tablename__ = "authorizations"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=generate_uuid)
    doctor_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("doctors.id"), nullable=False
    )
    coordinator_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("staff_members.id"), nullable=False
    )
    scope: Mapped[str] = mapped_column(String(255), nullable=False)
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=get_utc_now
    )
    ended_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    accepted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="ACTIVE"
    )  # PENDING, ACTIVE, EXPIRED, REVOKED


class SystemLog(Base):
    """Nhật ký hệ thống bất biến - Tuyệt đối không UPDATE và không DELETE."""

    __tablename__ = "system_logs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=generate_uuid)
    actor_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("accounts.id"), nullable=True
    )
    action_type: Mapped[str] = mapped_column(
        String(50), nullable=False
    )  # CREATE, UPDATE, DELETE, LOGIN, ROLE_CHANGE...
    target_type: Mapped[str] = mapped_column(
        String(50), nullable=False
    )  # ACCOUNT, SERVICE_POINT, PACKAGE, VISIT...
    target_id: Mapped[str | None] = mapped_column(String(100), nullable=True)
    details: Mapped[object] = mapped_column(JSON, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=get_utc_now, nullable=False
    )
