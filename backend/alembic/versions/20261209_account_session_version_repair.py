"""Repair the missing account session version column on stamped databases.

Revision ID: 20261209_account_session_version
Revises: 20261209_account_public_code
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261209_account_session_version"
down_revision: str | None = "20261209_account_public_code"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    columns = {column["name"] for column in sa.inspect(bind).get_columns("accounts")}
    if "session_version" not in columns:
        op.add_column(
            "accounts",
            sa.Column(
                "session_version",
                sa.Integer(),
                nullable=False,
                server_default="0",
            ),
        )


def downgrade() -> None:
    columns = {column["name"] for column in sa.inspect(op.get_bind()).get_columns("accounts")}
    if "session_version" in columns:
        op.drop_column("accounts", "session_version")
