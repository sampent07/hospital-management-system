import uuid

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


def generate_uuid():
    return str(uuid.uuid4())


class ServicePoint(Base):
    """Điểm dịch vụ (phòng khám, phòng xét nghiệm, chụp chiếu, lễ tân)."""

    __tablename__ = "service_points"
    room_verify_code: Mapped[str | None] = mapped_column(
        String(64), nullable=True, unique=True
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=generate_uuid)
    code: Mapped[str] = mapped_column(
        String(50), unique=True, nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    room_number: Mapped[str | None] = mapped_column(String(50), nullable=True)
    resource_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=1
    )  # Số bàn khám / bác sĩ đồng thời
    avg_service_duration_seconds: Mapped[int] = mapped_column(
        Integer, nullable=False, default=600
    )  # Thời gian phục vụ TB (10 phút)
    queue_capacity: Mapped[int] = mapped_column(
        Integer, nullable=False, default=50
    )  # Sức chứa hàng đợi tối đa
    result_wait_duration_seconds: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0
    )  # Thời gian chờ kết quả
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="ACTIVE")

    exam_services = relationship("ExamService", back_populates="default_service_point")


class ExamService(Base):
    """Dịch vụ khám (trước đây gọi là hoạt động khám)."""

    __tablename__ = "exam_services"
    stage_level = Column(Integer, nullable=True)
    parallel_group = Column(String(50), nullable=True)
    __table_args__ = (
        CheckConstraint(
            "stage_level IS NULL OR stage_level BETWEEN 1 AND 3",
            name="ck_exam_service_stage",
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=generate_uuid)
    code: Mapped[str] = mapped_column(
        String(50), unique=True, nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    category = Column(
        String(50), nullable=False
    )  # Lâm sàng, Cận lâm sàng, Xét nghiệm...
    description = Column(Text, nullable=True)
    has_result_waiting = Column(Boolean, nullable=False, default=False)
    default_service_point_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("service_points.id"), nullable=False
    )
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="ACTIVE")

    default_service_point = relationship("ServicePoint", back_populates="exam_services")
