"""Thêm khóa/mở đợt khám (CompanyExamBatch) và hồ sơ chính chủ duy nhất (Patient is_account_owner).

Revision ID: 20261130_batch_lock_owner
Revises: 20261129_company_batches
Create Date: 2026-11-30 15:15:00
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = "20261130_batch_lock_owner"
down_revision: Union[str, None] = "20261129_company_batches"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    # 1. Thêm cột is_account_owner cho patients
    patient_columns = [col["name"] for col in inspector.get_columns("patients")]
    if "is_account_owner" not in patient_columns:
        op.add_column(
            "patients",
            sa.Column("is_account_owner", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        )
        # Tự động gán is_account_owner = true cho hồ sơ đầu tiên của mỗi tài khoản
        op.execute(
            """
            UPDATE patients
            SET is_account_owner = true
            WHERE id IN (
                SELECT id
                FROM (
                    SELECT id, ROW_NUMBER() OVER (
                        PARTITION BY account_id
                        ORDER BY created_at ASC, id ASC
                    ) AS owner_rank
                    FROM patients
                    WHERE account_id IS NOT NULL
                ) ranked_patients
                WHERE owner_rank = 1
            )
            """
        )

    # 2. Thêm các cột khóa đợt cho company_exam_batches
    batch_columns = [col["name"] for col in inspector.get_columns("company_exam_batches")]
    if "is_locked" not in batch_columns:
        op.add_column(
            "company_exam_batches",
            sa.Column("is_locked", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        )
    if "locked_at" not in batch_columns:
        op.add_column(
            "company_exam_batches",
            sa.Column("locked_at", sa.DateTime(timezone=True), nullable=True),
        )
    if "unlocked_at" not in batch_columns:
        op.add_column(
            "company_exam_batches",
            sa.Column("unlocked_at", sa.DateTime(timezone=True), nullable=True),
        )
    if "unlock_reason" not in batch_columns:
        op.add_column(
            "company_exam_batches",
            sa.Column("unlock_reason", sa.Text(), nullable=True),
        )


def downgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    batch_columns = [col["name"] for col in inspector.get_columns("company_exam_batches")]
    if "unlock_reason" in batch_columns:
        op.drop_column("company_exam_batches", "unlock_reason")
    if "unlocked_at" in batch_columns:
        op.drop_column("company_exam_batches", "unlocked_at")
    if "locked_at" in batch_columns:
        op.drop_column("company_exam_batches", "locked_at")
    if "is_locked" in batch_columns:
        op.drop_column("company_exam_batches", "is_locked")

    patient_columns = [col["name"] for col in inspector.get_columns("patients")]
    if "is_account_owner" in patient_columns:
        op.drop_column("patients", "is_account_owner")
