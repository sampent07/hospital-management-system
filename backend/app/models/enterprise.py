"""Thành viên, đợt khám, suất phân bổ và khung giờ tiếp nhận doanh nghiệp."""

from sqlalchemy import (
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base, get_utc_now
from app.models.account import generate_uuid


class CompanyMember(Base):
    __tablename__ = "company_members"
    id = Column(String(36), primary_key=True, default=generate_uuid)
    company_id = Column(
        String(36), ForeignKey("companies.id"), nullable=False, index=True
    )
    patient_id = Column(String(36), ForeignKey("patients.id"), nullable=False)
    employee_code = Column(String(50), nullable=False)
    department = Column(String(150), nullable=False, default="")
    status = Column(String(20), nullable=False, default="ACTIVE")
    __table_args__ = (
        UniqueConstraint("company_id", "patient_id"),
        UniqueConstraint("company_id", "employee_code"),
    )


class CompanyExamBatch(Base):
    __tablename__ = "company_exam_batches"
    id = Column(String(36), primary_key=True, default=generate_uuid)
    registration_id = Column(
        String(36),
        ForeignKey("company_package_registrations.id"),
        nullable=False,
        index=True,
    )
    name = Column(String(150), nullable=False)
    valid_from = Column(DateTime(timezone=True), nullable=False)
    valid_to = Column(DateTime(timezone=True), nullable=False)
    status = Column(String(20), nullable=False, default="ACTIVE")
    created_at = Column(DateTime(timezone=True), nullable=False, default=get_utc_now)
    __table_args__ = (CheckConstraint("valid_to > valid_from", name="ck_batch_period"),)


class EnterpriseBookingSlot(Base):
    __tablename__ = "enterprise_booking_slots"
    id = Column(String(36), primary_key=True, default=generate_uuid)
    starts_at = Column(DateTime(timezone=True), nullable=False, unique=True)
    ends_at = Column(DateTime(timezone=True), nullable=False)
    capacity = Column(Integer, nullable=False)
    booked_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    status = Column(String(20), nullable=False, default="ACTIVE")
    __table_args__ = (
        CheckConstraint("ends_at > starts_at", name="ck_slot_period"),
        CheckConstraint(
            "capacity > 0 AND booked_count >= 0 AND booked_count <= capacity",
            name="ck_slot_capacity",
        ),
    )


class CompanyBatchPatient(Base):
    __tablename__ = "company_batch_patients"
    id = Column(String(36), primary_key=True, default=generate_uuid)
    batch_id = Column(
        String(36), ForeignKey("company_exam_batches.id"), nullable=False, index=True
    )
    registration_id = Column(
        String(36), ForeignKey("company_package_registrations.id"), nullable=False
    )
    patient_id = Column(
        String(36), ForeignKey("patients.id"), nullable=False, index=True
    )
    status = Column(String(20), nullable=False, default="AVAILABLE")
    appointment_id = Column(String(36), ForeignKey("appointments.id"), unique=True)
    slot_id = Column(String(36), ForeignKey("enterprise_booking_slots.id"))
    visit_id = Column(String(36), ForeignKey("visits.id"), unique=True)
    checkin_token = Column(String(64), unique=True)
    version = Column(Integer, nullable=False, default=0)
    __table_args__ = (
        UniqueConstraint("registration_id", "patient_id"),
        CheckConstraint(
            "status IN ('AVAILABLE','BOOKED','USED','EXPIRED')",
            name="ck_assignment_status",
        ),
    )


class PatientProfileLink(Base):
    __tablename__ = "patient_profile_links"
    id = Column(String(36), primary_key=True, default=generate_uuid)
    account_id = Column(
        String(36), ForeignKey("accounts.id"), nullable=False, index=True
    )
    patient_id = Column(
        String(36), ForeignKey("patients.id"), nullable=False, unique=True
    )
    relationship_label = Column(
        String(100), nullable=False, default="Hồ sơ đã xác thực"
    )
