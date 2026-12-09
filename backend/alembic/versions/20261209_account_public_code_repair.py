"""Repair the account public code column when earlier migrations were stamped.

Revision ID: 20261209_account_public_code
Revises: 20261208_current_orm_schema
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261209_account_public_code"
down_revision: str | None = "20261208_current_orm_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "public_code" not in {
        column["name"] for column in inspector.get_columns("accounts")
    }:
        op.add_column("accounts", sa.Column("public_code", sa.String(30), nullable=True))

    index_name = "uq_accounts_public_code"
    indexes = {index["name"] for index in sa.inspect(bind).get_indexes("accounts")}
    if index_name not in indexes:
        op.create_index(index_name, "accounts", ["public_code"], unique=True)


def downgrade() -> None:
    bind = op.get_bind()
    indexes = {index["name"] for index in sa.inspect(bind).get_indexes("accounts")}
    if "uq_accounts_public_code" in indexes:
        op.drop_index("uq_accounts_public_code", table_name="accounts")
    columns = {column["name"] for column in sa.inspect(bind).get_columns("accounts")}
    if "public_code" in columns:
        op.drop_column("accounts", "public_code")
