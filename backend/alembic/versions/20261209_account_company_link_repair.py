"""Repair the missing company link on stamped account tables.

Revision ID: 20261209_account_company_link
Revises: 20261209_account_session_version
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261209_account_company_link"
down_revision: str | None = "20261209_account_session_version"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    columns = {column["name"] for column in inspector.get_columns("accounts")}
    if "company_id" not in columns:
        op.add_column("accounts", sa.Column("company_id", sa.String(36), nullable=True))

    foreign_keys = {
        (tuple(foreign_key.get("constrained_columns") or ()), foreign_key.get("referred_table"))
        for foreign_key in sa.inspect(bind).get_foreign_keys("accounts")
    }
    if (("company_id",), "companies") not in foreign_keys:
        with op.batch_alter_table("accounts") as batch:
            batch.create_foreign_key(
                "fk_accounts_company", "companies", ["company_id"], ["id"]
            )


def downgrade() -> None:
    # Keep repaired data and schema during downgrade; dropping this link could
    # orphan existing enterprise accounts.
    pass
