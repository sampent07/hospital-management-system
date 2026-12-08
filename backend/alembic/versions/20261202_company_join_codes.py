"""Add one-time company membership invitation codes.

Revision ID: 20261202_company_join_codes
Revises: 20261202_company_profile_changes
Create Date: 2026-12-02
"""
import sqlalchemy as sa

from alembic import op

revision = "20261202_company_join_codes"
down_revision = "20261202_company_profile_changes"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    table_name = "company_join_codes"
    inspector = sa.inspect(bind)
    if table_name not in inspector.get_table_names():
        op.create_table(
            table_name,
            sa.Column("id", sa.String(length=36), primary_key=True),
            sa.Column("company_id", sa.String(length=36), sa.ForeignKey("companies.id"), nullable=False),
            sa.Column("code_hash", sa.String(length=64), nullable=False),
            sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        )
    elif bind.dialect.name == "postgresql":
        op.alter_column(
            table_name,
            "created_at",
            existing_type=sa.DateTime(timezone=True),
            server_default=sa.func.now(),
        )

    indexes = {index["name"] for index in sa.inspect(bind).get_indexes(table_name)}
    for name, columns, unique in (
        ("ix_company_join_codes_company_id", ["company_id"], False),
        ("ix_company_join_codes_code_hash", ["code_hash"], True),
        ("ix_company_join_codes_expires_at", ["expires_at"], False),
    ):
        if name not in indexes:
            op.create_index(name, table_name, columns, unique=unique)


def downgrade() -> None:
    op.drop_index("ix_company_join_codes_expires_at", table_name="company_join_codes")
    op.drop_index("ix_company_join_codes_code_hash", table_name="company_join_codes")
    op.drop_index("ix_company_join_codes_company_id", table_name="company_join_codes")
    op.drop_table("company_join_codes")
