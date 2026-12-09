"""Create ORM tables omitted by previously stamped migration histories.

Revision ID: 20261209_reconcile_tables
Revises: 20261209_patient_public_code
Create Date: 2026-12-09
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa

from app.models import Base

revision: str = "20261209_reconcile_tables"
down_revision: str | None = "20261209_patient_public_code"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Some databases were stamped at a later revision without all historical
    # DDL having run. Create only ORM tables that are actually absent; existing
    # tables and their data are left untouched.
    bind = op.get_bind()
    Base.metadata.create_all(bind=bind, checkfirst=True)
    _repair_code_sequences(bind)


def _repair_code_sequences(bind) -> None:
    metadata = Base.metadata
    inspector = sa.inspect(bind)
    sequence = metadata.tables["public_code_sequences"]
    sources = (
        ("accounts", "public_code", ("AD", "BS", "DPS", "DN")),
        ("patients", "public_code", ("ID",)),
        ("visits", "display_code", ("LK",)),
        ("constraints", "display_code", ("RB",)),
        ("system_log_codes", "code", ("NK",)),
    )
    for table_name, column_name, prefixes in sources:
        table = metadata.tables[table_name]
        if table_name not in inspector.get_table_names() or column_name not in {
            column["name"] for column in inspector.get_columns(table_name)
        }:
            continue
        codes = bind.execute(
            sa.select(table.c[column_name]).where(table.c[column_name].is_not(None))
        ).scalars()
        maxima = {prefix: 0 for prefix in prefixes}
        for code in codes:
            value = str(code)
            for prefix in prefixes:
                suffix = value[len(prefix):] if value.startswith(prefix) else ""
                if suffix.isdigit():
                    maxima[prefix] = max(maxima[prefix], int(suffix))
        for prefix, minimum in maxima.items():
            current = bind.execute(
                sa.select(sequence.c.value).where(sequence.c.prefix == prefix)
            ).scalar_one_or_none()
            if current is None:
                bind.execute(sequence.insert().values(prefix=prefix, value=minimum))
            elif current < minimum:
                bind.execute(
                    sequence.update()
                    .where(sequence.c.prefix == prefix)
                    .values(value=minimum)
                )


def downgrade() -> None:
    # This is a repair migration. Automatically dropping tables could destroy
    # data written after the repair.
    pass
