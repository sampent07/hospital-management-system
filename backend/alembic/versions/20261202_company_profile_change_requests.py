"""Add approval workflow for enterprise profile changes.

Revision ID: 20261202_company_profile_changes
Revises: 20261130_batch_lock_owner
Create Date: 2026-12-02
"""
from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20261202_company_profile_changes"
down_revision: str | None = "20261130_batch_lock_owner"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    table_name = "company_profile_change_requests"
    inspector = sa.inspect(bind)
    if table_name not in inspector.get_table_names():
        op.create_table(
            table_name,
            sa.Column("id", sa.String(length=36), primary_key=True),
            sa.Column("company_id", sa.String(length=36), sa.ForeignKey("companies.id"), nullable=False),
            sa.Column("contact_person", sa.String(length=100), nullable=True),
            sa.Column("phone_number", sa.String(length=20), nullable=True),
            sa.Column("email", sa.String(length=100), nullable=True),
            sa.Column("address", sa.Text(), nullable=True),
            sa.Column("status", sa.String(length=30), nullable=False, server_default="PENDING_APPROVAL"),
            sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("reviewed_by_id", sa.String(length=36), sa.ForeignKey("accounts.id"), nullable=True),
            sa.Column("rejection_reason", sa.Text(), nullable=True),
        )
    elif bind.dialect.name == "postgresql":
        op.alter_column(
            table_name,
            "status",
            existing_type=sa.String(length=30),
            server_default=sa.text("'PENDING_APPROVAL'"),
        )
        op.alter_column(
            table_name,
            "submitted_at",
            existing_type=sa.DateTime(timezone=True),
            server_default=sa.func.now(),
        )

    indexes = {index["name"] for index in sa.inspect(bind).get_indexes(table_name)}
    for name, columns in (
        ("ix_company_profile_change_requests_company_id", ["company_id"]),
        ("ix_company_profile_change_requests_status", ["status"]),
    ):
        if name not in indexes:
            op.create_index(name, table_name, columns)


def downgrade() -> None:
    op.drop_index("ix_company_profile_change_requests_status", table_name="company_profile_change_requests")
    op.drop_index("ix_company_profile_change_requests_company_id", table_name="company_profile_change_requests")
    op.drop_table("company_profile_change_requests")
