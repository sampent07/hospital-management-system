"""Add hospital approval workflow for enterprise exam batches.

Revision ID: 20261202_batch_approval
Revises: 20261202_company_join_codes
Create Date: 2026-12-02
"""
from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20261202_batch_approval"
down_revision: str | None = "20261202_company_join_codes"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "company_exam_batches",
        sa.Column("approval_status", sa.String(length=30), nullable=False, server_default="NOT_SUBMITTED"),
    )
    op.add_column(
        "company_exam_batches",
        sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "company_exam_batches",
        sa.Column("approved_by_id", sa.String(length=36), nullable=True),
    )
    with op.batch_alter_table("company_exam_batches") as batch_op:
        batch_op.create_foreign_key(
            "fk_company_exam_batches_approved_by_id_accounts",
            "accounts",
            ["approved_by_id"],
            ["id"],
        )
    op.execute(
        """
        UPDATE company_exam_batches
        SET approval_status = 'PENDING_APPROVAL'
        WHERE is_locked = true
          AND status NOT IN ('COMPLETED', 'CANCELLED')
        """
    )


def downgrade() -> None:
    with op.batch_alter_table("company_exam_batches") as batch_op:
        batch_op.drop_constraint(
            "fk_company_exam_batches_approved_by_id_accounts",
            type_="foreignkey",
        )
    op.drop_column("company_exam_batches", "approved_by_id")
    op.drop_column("company_exam_batches", "approved_at")
    op.drop_column("company_exam_batches", "approval_status")
