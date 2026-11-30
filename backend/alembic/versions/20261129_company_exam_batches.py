"""Thêm thực thể đợt khám doanh nghiệp (DOTKHAMDOANHNGHIEP) và phân bổ nhân sự (PHANBODOTKHAM).

Revision ID: 20261129_company_exam_batches
Revises: 20261129_company_membership_health_summary
Create Date: 2026-11-29 19:18:00
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = "20261129_company_batches"
down_revision: Union[str, None] = "20261129_comp_membership"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Thêm các cột cho Patient
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    patient_columns = [col["name"] for col in inspector.get_columns("patients")]

    if "employee_code" not in patient_columns:
        op.add_column("patients", sa.Column("employee_code", sa.String(50), nullable=True))
        op.create_index("ix_patients_employee_code", "patients", ["employee_code"])

    if "department" not in patient_columns:
        op.add_column("patients", sa.Column("department", sa.String(100), nullable=True))

    if "rejection_reason" not in patient_columns:
        op.add_column("patients", sa.Column("rejection_reason", sa.Text(), nullable=True))

    # 2. Tạo bảng company_exam_batches (DOTKHAMDOANHNGHIEP)
    tables = inspector.get_table_names()
    if "company_exam_batches" not in tables:
        op.create_table(
            "company_exam_batches",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("company_id", sa.String(36), sa.ForeignKey("companies.id"), nullable=False),
            sa.Column("company_package_registration_id", sa.String(36), sa.ForeignKey("company_package_registrations.id"), nullable=False),
            sa.Column("batch_code", sa.String(50), unique=True, nullable=False),
            sa.Column("name", sa.String(200), nullable=False),
            sa.Column("start_date", sa.Date(), nullable=False),
            sa.Column("end_date", sa.Date(), nullable=False),
            sa.Column("general_notes", sa.Text(), nullable=True),
            sa.Column("status", sa.String(20), nullable=False, server_default="DRAFT"),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.Column("confirmed_at", sa.DateTime(timezone=True), nullable=True),
        )
        op.create_index("ix_company_exam_batches_company_id", "company_exam_batches", ["company_id"])
        op.create_index("ix_company_exam_batches_registration_id", "company_exam_batches", ["company_package_registration_id"])
        op.create_index("ix_company_exam_batches_batch_code", "company_exam_batches", ["batch_code"])

    # 3. Tạo bảng company_batch_patients (PHANBODOTKHAM)
    if "company_batch_patients" not in tables:
        op.create_table(
            "company_batch_patients",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("batch_id", sa.String(36), sa.ForeignKey("company_exam_batches.id", ondelete="CASCADE"), nullable=False),
            sa.Column("patient_id", sa.String(36), sa.ForeignKey("patients.id"), nullable=False),
            sa.Column("status", sa.String(20), nullable=False, server_default="ASSIGNED"),
            sa.Column("assigned_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.UniqueConstraint("batch_id", "patient_id", name="uq_batch_patient"),
        )
        op.create_index("ix_company_batch_patients_batch_id", "company_batch_patients", ["batch_id"])
        op.create_index("ix_company_batch_patients_patient_id", "company_batch_patients", ["patient_id"])


def downgrade() -> None:
    op.drop_table("company_batch_patients")
    op.drop_table("company_exam_batches")
    op.drop_index("ix_patients_employee_code", table_name="patients")
    op.drop_column("patients", "rejection_reason")
    op.drop_column("patients", "department")
    op.drop_column("patients", "employee_code")
