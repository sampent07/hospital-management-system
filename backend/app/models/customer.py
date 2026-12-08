import uuid
from datetime import date, datetime

from sqlalchemy import Date, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base, get_utc_now


def generate_uuid():
    return str(uuid.uuid4())


class Patient(Base):
    """Thông tin bệnh nhân."""

    __tablename__ = "patients"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=generate_uuid)
    account_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("accounts.id"), nullable=True
    )
    full_name: Mapped[str] = mapped_column(String(100), nullable=False)
    date_of_birth: Mapped[date] = mapped_column(Date, nullable=False)
    gender: Mapped[str] = mapped_column(
        String(10), nullable=False
    )  # MALE, FEMALE, OTHER
    marital_status: Mapped[str | None] = mapped_column(
        String(20), nullable=True
    )  # SINGLE, MARRIED, DIVORCED
    phone_number: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    email: Mapped[str | None] = mapped_column(String(100), nullable=True)
    address: Mapped[str | None] = mapped_column(Text, nullable=True)
    id_card_number: Mapped[str | None] = mapped_column(
        String(30), nullable=True, index=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=get_utc_now, nullable=False
    )

    account = relationship("Account", back_populates="patient_profile")
    visits = relationship("Visit", back_populates="patient")
    medical_records = relationship("MedicalRecord", back_populates="patient")


class Company(Base):
    """Khách hàng Doanh nghiệp."""

    __tablename__ = "companies"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=generate_uuid)
    code: Mapped[str] = mapped_column(
        String(50), unique=True, nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    tax_code: Mapped[str] = mapped_column(String(50), nullable=False)
    contact_person: Mapped[str | None] = mapped_column(String(100), nullable=True)
    phone_number: Mapped[str | None] = mapped_column(String(20), nullable=True)
    email: Mapped[str | None] = mapped_column(String(100), nullable=True)
    address: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="ACTIVE")

    package_registrations = relationship(
        "CompanyPackageRegistration", back_populates="company"
    )


class CompanyPackageRegistration(Base):
    """Doanh nghiệp đăng ký gói khám cho nhân viên."""

    __tablename__ = "company_package_registrations"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=generate_uuid)
    company_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("companies.id"), nullable=False
    )
    package_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("packages.id"), nullable=False
    )
    target_group: Mapped[str] = mapped_column(String(100), nullable=False)
    quantity_registered: Mapped[int] = mapped_column(Integer, nullable=False)
    registered_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=get_utc_now, nullable=False
    )
    valid_from: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    valid_to: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="ACTIVE")

    company = relationship("Company", back_populates="package_registrations")
    package = relationship("Package")


class Appointment(Base):
    """Lịch hẹn khám."""

    __tablename__ = "appointments"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=generate_uuid)
    patient_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("patients.id"), nullable=False
    )
    package_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("packages.id"), nullable=True
    )
    appointment_time: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    appointment_type: Mapped[str] = mapped_column(
        String(30), nullable=False, default="FIRST_VISIT"
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="SCHEDULED"
    )  # SCHEDULED, CONFIRMED, CHECKED_IN, CANCELLED


class MedicalRecord(Base):
    """Hồ sơ bệnh án cơ bản."""

    __tablename__ = "medical_records"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=generate_uuid)
    patient_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("patients.id"), nullable=False
    )
    medical_history: Mapped[str | None] = mapped_column(Text, nullable=True)
    family_history: Mapped[str | None] = mapped_column(Text, nullable=True)
    allergies: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=get_utc_now, nullable=False
    )

    patient = relationship("Patient", back_populates="medical_records")
