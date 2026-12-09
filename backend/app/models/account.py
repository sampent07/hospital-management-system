import uuid
from datetime import datetime

from sqlalchemy import JSON, Column, DateTime, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base, get_utc_now


def generate_uuid():
    return str(uuid.uuid4())


class Account(Base):
    __tablename__ = "accounts"
    __table_args__ = (Index("uq_accounts_public_code", "public_code", unique=True),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=generate_uuid)
    username: Mapped[str] = mapped_column(
        String(50), unique=True, nullable=False, index=True
    )
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)
    public_code: Mapped[str | None] = mapped_column(String(30))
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
    session_version: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    assigned_service_point_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("service_points.id"), nullable=True
    )

    company_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("companies.id"), nullable=True
    )

    staff_profile = relationship("StaffMember", back_populates="account", uselist=False)
    patient_profile = relationship("Patient", back_populates="account", uselist=False)


class StaffMember(Base):
    __tablename__ = "staff_members"

    id = Column(String(36), ForeignKey("accounts.id"), primary_key=True)
    staff_type = Column(String(30), nullable=False)  # DOCTOR, COORDINATOR, ADMIN
    phone_number = Column(String(20), nullable=True)
    email = Column(String(100), nullable=True)

    account = relationship("Account", back_populates="staff_profile")
    doctor_profile = relationship(
        "Doctor", back_populates="staff_member", uselist=False
    )


class Doctor(Base):
    __tablename__ = "doctors"

    id = Column(String(36), ForeignKey("staff_members.id"), primary_key=True)
    specialty = Column(String(100), nullable=False)
    license_number = Column(String(50), nullable=False)
    degree_name = Column(String(150), nullable=True)
    academic_title = Column(String(50), nullable=True, default="BS. CK1")
    avatar_url = Column(String(255), nullable=True)
    education = Column(Text, nullable=True)
    experience = Column(Text, nullable=True)
    memberships = Column(Text, nullable=True)
    schedule_summary = Column(String(200), nullable=True)

    staff_member = relationship("StaffMember", back_populates="doctor_profile")


class Authorization(Base):
    """Ủy quyền giữa Bác sĩ và Thư ký phòng khám."""

    __tablename__ = "authorizations"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    doctor_id = Column(String(36), ForeignKey("doctors.id"), nullable=False)
    coordinator_id = Column(String(36), ForeignKey("staff_members.id"), nullable=False)
    scope = Column(String(255), nullable=False)
    started_at = Column(DateTime(timezone=True), nullable=False, default=get_utc_now)
    ended_at = Column(DateTime(timezone=True), nullable=True)
    accepted_at = Column(DateTime(timezone=True), nullable=True)
    status = Column(
        String(20), nullable=False, default="ACTIVE"
    )  # PENDING, ACTIVE, EXPIRED, REVOKED


class SystemLog(Base):
    """Nhật ký hệ thống bất biến - Tuyệt đối không UPDATE và không DELETE."""

    __tablename__ = "system_logs"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    actor_id = Column(String(36), ForeignKey("accounts.id"), nullable=True)
    action_type = Column(
        String(50), nullable=False
    )  # CREATE, UPDATE, DELETE, LOGIN, ROLE_CHANGE...
    target_type = Column(
        String(50), nullable=False
    )  # ACCOUNT, SERVICE_POINT, PACKAGE, VISIT...
    target_id = Column(String(100), nullable=True)
    details = Column(JSON, nullable=False, default=dict)
    created_at = Column(DateTime(timezone=True), default=get_utc_now, nullable=False)
