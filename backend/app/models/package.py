import uuid
from decimal import Decimal

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


def generate_uuid():
    return str(uuid.uuid4())


class PackageTier(Base):
    """Cấp độ gói khám (Cơ bản, Tiêu chuẩn, Nâng cao, VIP)."""

    __tablename__ = "package_tiers"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=generate_uuid)
    code: Mapped[str] = mapped_column(
        String(50), unique=True, nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    tier_order = Column(Integer, nullable=False, default=1)

    max_services = Column(Integer, nullable=True)
    required_service_ids = Column(
        JSON, nullable=False, default=list, server_default="[]"
    )
    excluded_service_ids = Column(
        JSON, nullable=False, default=list, server_default="[]"
    )
    __table_args__ = (
        CheckConstraint(
            "max_services IS NULL OR max_services > 0", name="ck_tier_max_services"
        ),
    )
    packages = relationship("Package", back_populates="tier")


class Package(Base):
    """Gói khám."""

    __tablename__ = "packages"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=generate_uuid)
    code: Mapped[str] = mapped_column(
        String(50), unique=True, nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    package_type: Mapped[str] = mapped_column(
        String(50), nullable=False, default="INDIVIDUAL"
    )  # INDIVIDUAL, ENTERPRISE
    target_group: Mapped[str | None] = mapped_column(
        String(100), nullable=True
    )  # Mọi đối tượng, Nữ, Nam...
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    base_price: Mapped[Decimal] = mapped_column(
        Numeric(12, 2), nullable=False, default=0
    )
    package_tier_id = Column(String(36), ForeignKey("package_tiers.id"), nullable=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="ACTIVE")

    tier = relationship("PackageTier", back_populates="packages")
    service_items = relationship(
        "PackageServiceItem", back_populates="package", cascade="all, delete-orphan"
    )


class PackageServiceItem(Base):
    """Liên kết Gói khám và Dịch vụ khám kèm theo."""

    __tablename__ = "package_service_items"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=generate_uuid)
    package_id = Column(String(36), ForeignKey("packages.id"), nullable=False)
    exam_service_id = Column(String(36), ForeignKey("exam_services.id"), nullable=False)
    is_mandatory = Column(Boolean, nullable=False, default=True)

    package = relationship("Package", back_populates="service_items")
    exam_service = relationship("ExamService")


class Constraint(Base):
    """Bảng ràng buộc nghiệp vụ (Khám theo dữ liệu, không hardcode)."""

    __tablename__ = "constraints"
    stage_level = Column(Integer, nullable=True)
    parallel_group = Column(String(50), nullable=True)
    updated_by_id = Column(String(36), ForeignKey("accounts.id"), nullable=True)
    updated_at = Column(DateTime(timezone=True), nullable=True)
    __table_args__ = (
        CheckConstraint(
            "stage_level IS NULL OR stage_level BETWEEN 1 AND 3",
            name="ck_constraint_stage",
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=generate_uuid)
    code: Mapped[str] = mapped_column(
        String(50), unique=True, nullable=False, index=True
    )
    display_code = Column(String(20), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    constraint_level = Column(
        String(20), nullable=False, default="STRICT"
    )  # STRICT, WARNING
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="ACTIVE")


class PackageConstraint(Base):
    """Ràng buộc giữa các gói khám (Loại trừ, phải đi kèm, bao gồm)."""

    __tablename__ = "package_constraints"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=generate_uuid)
    constraint_id = Column(String(36), ForeignKey("constraints.id"), nullable=False)
    source_package_id = Column(String(36), ForeignKey("packages.id"), nullable=False)
    target_package_id = Column(String(36), ForeignKey("packages.id"), nullable=False)
    relation_type = Column(String(30), nullable=False)  # MUTEX, REQUIRED, INCLUDES


class PackageTierConstraint(Base):
    """Ràng buộc giữa gói khám và cấp độ."""

    __tablename__ = "package_tier_constraints"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=generate_uuid)
    constraint_id = Column(String(36), ForeignKey("constraints.id"), nullable=False)
    package_id = Column(String(36), ForeignKey("packages.id"), nullable=False)
    package_tier_id = Column(String(36), ForeignKey("package_tiers.id"), nullable=False)
    relation_type = Column(String(30), nullable=False)
    condition_json = Column(JSON, nullable=True)


class StepConstraint(Base):
    """Ràng buộc thứ tự/phụ thuộc giữa các bước khám (Dịch vụ trước -> Dịch vụ sau)."""

    __tablename__ = "step_constraints"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=generate_uuid)
    constraint_id = Column(String(36), ForeignKey("constraints.id"), nullable=False)
    prior_service_id = Column(
        String(36), ForeignKey("exam_services.id"), nullable=False
    )
    later_service_id = Column(
        String(36), ForeignKey("exam_services.id"), nullable=False
    )
    relation_type = Column(
        String(30), nullable=False, default="PRECEDES"
    )  # PRECEDES, MUTEX, FASTING_REQUIRED
