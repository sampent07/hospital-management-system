import uuid
from datetime import datetime

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base, get_utc_now


def generate_uuid():
    return str(uuid.uuid4())


class ExamResult(Base):
    """Kết quả khám cận lâm sàng / chẩn đoán hình ảnh."""

    __tablename__ = "exam_results"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=generate_uuid)
    visit_progress_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("visit_progress.id"), nullable=False
    )
    result_content: Mapped[str] = mapped_column(Text, nullable=False)
    attachment_url: Mapped[str | None] = mapped_column(String(255), nullable=True)
    recorded_by_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("accounts.id"), nullable=False
    )
    recorded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=get_utc_now, nullable=False
    )


class Diagnosis(Base):
    """Chẩn đoán bệnh của Bác sĩ."""

    __tablename__ = "diagnoses"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=generate_uuid)
    visit_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("visits.id"), nullable=False
    )
    doctor_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("doctors.id"), nullable=False
    )
    icd10_code: Mapped[str | None] = mapped_column(String(20), nullable=True)
    diagnosis_description: Mapped[str] = mapped_column(Text, nullable=False)
    diagnosed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=get_utc_now, nullable=False
    )


class TreatmentPlan(Base):
    """Kế hoạch điều trị."""

    __tablename__ = "treatment_plans"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=generate_uuid)
    visit_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("visits.id"), nullable=False
    )
    doctor_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("doctors.id"), nullable=False
    )
    plan_content: Mapped[str] = mapped_column(Text, nullable=False)
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=get_utc_now, nullable=False
    )
    estimated_duration_days: Mapped[int | None] = mapped_column(Integer, nullable=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="ACTIVE")


class Prescription(Base):
    """Đơn thuốc."""

    __tablename__ = "prescriptions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=generate_uuid)
    visit_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("visits.id"), nullable=False
    )
    doctor_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("doctors.id"), nullable=False
    )
    prescribed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=get_utc_now, nullable=False
    )
    doctor_advice: Mapped[str | None] = mapped_column(Text, nullable=True)

    items = relationship(
        "PrescriptionItem", back_populates="prescription", cascade="all, delete-orphan"
    )


class PrescriptionItem(Base):
    """Chi tiết từng loại thuốc trong đơn."""

    __tablename__ = "prescription_items"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=generate_uuid)
    prescription_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("prescriptions.id"), nullable=False
    )
    drug_name: Mapped[str] = mapped_column(String(150), nullable=False)
    dosage: Mapped[str] = mapped_column(String(50), nullable=False)
    unit: Mapped[str] = mapped_column(String(20), nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    usage_instructions: Mapped[str] = mapped_column(Text, nullable=False)

    prescription = relationship("Prescription", back_populates="items")


class Conclusion(Base):
    """Kết luận lượt khám."""

    __tablename__ = "conclusions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=generate_uuid)
    visit_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("visits.id"), nullable=False
    )
    doctor_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("doctors.id"), nullable=False
    )
    conclusion_text: Mapped[str] = mapped_column(Text, nullable=False)
    doctor_recommendation: Mapped[str | None] = mapped_column(Text, nullable=True)
    concluded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=get_utc_now, nullable=False
    )


class Notification(Base):
    """Thông báo gửi tới bệnh nhân hoặc nhân viên."""

    __tablename__ = "notifications"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=generate_uuid)
    recipient_account_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("accounts.id"), nullable=False, index=True
    )
    notification_type: Mapped[str] = mapped_column(
        String(50), nullable=False
    )  # QUEUE_TURN, ROUTE_PROPOSED, RESULT_READY...
    title: Mapped[str] = mapped_column(String(200), nullable=False, default="")
    content: Mapped[str] = mapped_column(Text, nullable=False)
    severity: Mapped[str] = mapped_column(
        String(20), nullable=False, default="INFO"
    )  # INFO, SUCCESS, WARNING, URGENT
    channel: Mapped[str] = mapped_column(
        String(20), nullable=False, default="IN_APP"
    )  # IN_APP, SMS_MOCK, WEBSOCKET
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="SENT")
    is_read: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    read_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    related_entity_type: Mapped[str | None] = mapped_column(String(50), nullable=True)
    related_entity_id: Mapped[str | None] = mapped_column(String(100), nullable=True)
    metadata_json: Mapped[object] = mapped_column(JSON, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=get_utc_now, nullable=False
    )

    __table_args__ = (
        Index(
            "idx_notifications_recipient_read_created",
            "recipient_account_id",
            "is_read",
            "created_at",
        ),
    )
