import uuid
from datetime import datetime

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base, get_utc_now


def generate_uuid():
    return str(uuid.uuid4())


class Visit(Base):
    """Lượt khám bệnh nhân."""

    __tablename__ = "visits"
    __table_args__ = (
        Index("ix_visits_status_check_in", "status", "check_in_at"),
        Index("ix_visits_check_in", "check_in_at"),
        Index("ix_visits_company_registration", "company_registration_id"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=generate_uuid)
    visit_code: Mapped[str] = mapped_column(
        String(50), unique=True, nullable=False, index=True
    )
    display_code: Mapped[str] = mapped_column(
        String(20), unique=True, nullable=False, index=True
    )
    patient_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("patients.id"), nullable=False
    )
    package_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("packages.id"), nullable=True
    )
    company_registration_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("company_package_registrations.id"), nullable=True
    )
    package_price = Column(Numeric(12, 2), nullable=True)
    visit_type: Mapped[str] = mapped_column(
        String(30), nullable=False, default="PACKAGE"
    )  # PACKAGE, SYMPTOM_ORDER
    reception_channel: Mapped[str] = mapped_column(
        String(30), nullable=False, default="COUNTER"
    )  # KIOSK, COUNTER, APP
    is_priority: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False
    )  # Bệnh nhân ưu tiên
    queue_number: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="REGISTERED"
    )  # REGISTERED, IN_PROGRESS, COMPLETED, CANCELLED
    check_in_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=get_utc_now, nullable=False
    )
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_by_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("accounts.id"), nullable=True
    )

    patient = relationship("Patient", back_populates="visits")
    package = relationship("Package")
    progress_items = relationship(
        "VisitProgress", back_populates="visit", cascade="all, delete-orphan"
    )
    routes = relationship("Route", back_populates="visit", cascade="all, delete-orphan")


class VisitProgress(Base):
    """Tiến độ dịch vụ của lượt khám (Vòng đời: NOT_STARTED -> WAITING -> IN_PROGRESS -> COMPLETED).

    Có cột `version` cho khóa lạc quan (optimistic lock) chống race condition.
    """

    __tablename__ = "visit_progress"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=generate_uuid)
    visit_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("visits.id"), nullable=False, index=True
    )
    exam_service_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("exam_services.id"), nullable=False, index=True
    )
    service_point_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("service_points.id"), nullable=False, index=True
    )
    service_source: Mapped[str] = mapped_column(
        String(20), nullable=False, default="PACKAGE"
    )  # PACKAGE, DOCTOR_ORDER
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="NOT_STARTED", index=True
    )  # NOT_STARTED, WAITING, IN_PROGRESS, COMPLETED
    assigned_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=get_utc_now, nullable=False
    )
    queued_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, index=True
    )
    started_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    patient_arrived_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    patient_reported_done_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    performed_by_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("accounts.id"), nullable=True
    )
    responsible_doctor_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("doctors.id"), nullable=True
    )
    is_proxy_action: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False
    )
    version: Mapped[int] = mapped_column(
        Integer, nullable=False, default=1
    )  # Optimistic Locking!

    visit = relationship("Visit", back_populates="progress_items")
    exam_service = relationship("ExamService")
    service_point = relationship("ServicePoint")

    __table_args__ = (
        Index(
            "idx_progress_service_status_queued",
            "service_point_id",
            "status",
            "queued_at",
        ),
    )
