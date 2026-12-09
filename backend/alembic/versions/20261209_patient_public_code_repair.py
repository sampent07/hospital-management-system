"""Repair the missing patient public code on stamped databases.

Revision ID: 20261209_patient_public_code
Revises: 20261209_account_company_link
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261209_patient_public_code"
down_revision: str | None = "20261209_account_company_link"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    columns = {column["name"] for column in sa.inspect(bind).get_columns("patients")}
    if "public_code" not in columns:
        op.add_column("patients", sa.Column("public_code", sa.String(30), nullable=True))

    indexes = {index["name"] for index in sa.inspect(bind).get_indexes("patients")}
    if "uq_patients_public_code" not in indexes:
        op.create_index(
            "uq_patients_public_code", "patients", ["public_code"], unique=True
        )


def downgrade() -> None:
    # Preserve codes assigned after the repair if an operator downgrades.
    pass
