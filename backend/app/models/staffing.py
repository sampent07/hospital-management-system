"""Bằng cấp có cấu trúc, điều kiện phòng và lịch sử phân công nhân sự."""

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
)

from app.core.database import Base, get_utc_now
from app.models.account import generate_uuid


class DegreeType(Base):
    __tablename__ = "degree_types"
    id = Column(String(36), primary_key=True, default=generate_uuid)
    code = Column(String(30), nullable=False, unique=True)
    name = Column(String(100), nullable=False)


class Specialty(Base):
    __tablename__ = "specialties"
    id = Column(String(36), primary_key=True, default=generate_uuid)
    code = Column(String(30), nullable=False, unique=True)
    name = Column(String(150), nullable=False)


class SpecialtyDegreeType(Base):
    __tablename__ = "specialty_degree_types"
    specialty_id = Column(String(36), ForeignKey("specialties.id"), primary_key=True)
    degree_type_id = Column(String(36), ForeignKey("degree_types.id"), primary_key=True)


class SpecialtyRoom(Base):
    __tablename__ = "specialty_rooms"
    specialty_id = Column(String(36), ForeignKey("specialties.id"), primary_key=True)
    service_point_id = Column(
        String(36), ForeignKey("service_points.id"), primary_key=True
    )


class RoomStaffRequirement(Base):
    __tablename__ = "room_staff_requirements"
    service_point_id = Column(
        String(36), ForeignKey("service_points.id"), primary_key=True
    )
    room_kind = Column(String(20), nullable=False)
    required_title = Column(String(30), nullable=False)
    requires_technical_verification = Column(Boolean, nullable=False, default=False)


class DoctorProfessionalProfile(Base):
    __tablename__ = "doctor_professional_profiles"
    doctor_id = Column(String(36), ForeignKey("doctors.id"), primary_key=True)
    professional_title = Column(String(30), nullable=False, default="DOCTOR")
    license_status = Column(String(20), nullable=False, default="PENDING")
    verification_note = Column(String(1000), nullable=False, default="")
    verified_by_id = Column(String(36), ForeignKey("accounts.id"))
    verified_at = Column(DateTime(timezone=True))
    version = Column(Integer, nullable=False, default=0)


class DoctorDegree(Base):
    __tablename__ = "doctor_degrees"
    id = Column(String(36), primary_key=True, default=generate_uuid)
    doctor_id = Column(String(36), ForeignKey("doctors.id"), nullable=False, index=True)
    degree_type_id = Column(String(36), ForeignKey("degree_types.id"), nullable=False)
    specialty_id = Column(String(36), ForeignKey("specialties.id"), nullable=False)
    diploma_number = Column(String(100), nullable=False)
    institution = Column(String(200), nullable=False)
    graduation_year = Column(Integer, nullable=False)
    verification_status = Column(String(20), nullable=False, default="PENDING")
    verification_note = Column(String(1000), nullable=False, default="")
    verified_by_id = Column(String(36), ForeignKey("accounts.id"))
    verified_at = Column(DateTime(timezone=True))
    is_active = Column(Boolean, nullable=False, default=True)
    __table_args__ = (UniqueConstraint("doctor_id", "diploma_number"),)


class DoctorPracticeScope(Base):
    __tablename__ = "doctor_practice_scopes"
    doctor_id = Column(String(36), ForeignKey("doctors.id"), primary_key=True)
    service_point_id = Column(
        String(36), ForeignKey("service_points.id"), primary_key=True
    )
    verification_status = Column(String(20), nullable=False, default="PENDING")
    technical_verified = Column(Boolean, nullable=False, default=False)
    verification_note = Column(String(1000), nullable=False, default="")
    verified_by_id = Column(String(36), ForeignKey("accounts.id"))
    verified_at = Column(DateTime(timezone=True))


class DoctorWorkSchedule(Base):
    __tablename__ = "doctor_work_schedules"
    id = Column(String(36), primary_key=True, default=generate_uuid)
    doctor_id = Column(String(36), ForeignKey("doctors.id"), nullable=False, index=True)
    service_point_id = Column(
        String(36), ForeignKey("service_points.id"), nullable=False
    )
    starts_at = Column(DateTime(timezone=True), nullable=False)
    ends_at = Column(DateTime(timezone=True), nullable=False)
    status = Column(String(20), nullable=False, default="SCHEDULED")
    created_by_id = Column(String(36), ForeignKey("accounts.id"), nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=get_utc_now)
    __table_args__ = (
        CheckConstraint("ends_at > starts_at", name="ck_doctor_schedule_period"),
    )


class DoctorTransferHistory(Base):
    __tablename__ = "doctor_transfer_history"
    id = Column(String(36), primary_key=True, default=generate_uuid)
    doctor_id = Column(String(36), ForeignKey("doctors.id"), nullable=False, index=True)
    previous_point_id = Column(String(36), ForeignKey("service_points.id"))
    new_point_id = Column(String(36), ForeignKey("service_points.id"))
    reason = Column(String(1000), nullable=False)
    actor_id = Column(String(36), ForeignKey("accounts.id"), nullable=False)
    occurred_at = Column(DateTime(timezone=True), nullable=False, default=get_utc_now)
