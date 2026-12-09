"""Add ORM columns omitted by previously stamped migration histories.

Revision ID: 20261209_reconcile_columns
Revises: 20261209_reconcile_tables
Create Date: 2026-12-09
"""

from collections.abc import Sequence
import sqlalchemy as sa
from alembic import op

from app.models import Base

revision: str = "20261209_reconcile_columns"
down_revision: str | None = "20261209_reconcile_tables"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _has_rows(bind, table: sa.Table) -> bool:
    return bind.execute(sa.select(sa.literal(1)).select_from(table).limit(1)).first() is not None


def _default_value(default):
    value = default.arg
    if not callable(value):
        return value
    try:
        return value()
    except TypeError:
        return value(None)


def _backfill_python_default(bind, table: sa.Table, column: sa.Column) -> None:
    primary_key = list(table.primary_key.columns)
    if not primary_key:
        raise RuntimeError(f"Cannot backfill {table.name}.{column.name} without a primary key")
    rows = bind.execute(
        sa.select(*primary_key).where(table.c[column.name].is_(None))
    ).all()
    for row in rows:
        key_filter = sa.and_(
            *(key_column == row[index] for index, key_column in enumerate(primary_key))
        )
        bind.execute(
            table.update()
            .where(key_filter)
            .values({column.name: _default_value(column.default)})
        )


def _backfill_visit_display_codes(bind, visits: sa.Table) -> None:
    sequence = Base.metadata.tables["public_code_sequences"]
    current = bind.execute(
        sa.select(sequence.c.value).where(sequence.c.prefix == "LK")
    ).scalar_one_or_none()
    next_number = current or 0
    order_columns = [visits.c.check_in_at] if "check_in_at" in visits.c else []
    order_columns.append(visits.c.id)
    visit_ids = bind.execute(sa.select(visits.c.id).order_by(*order_columns)).scalars()
    for visit_id in visit_ids:
        next_number += 1
        bind.execute(
            visits.update()
            .where(visits.c.id == visit_id)
            .values(display_code=f"LK{next_number:06d}")
        )
    existing = bind.execute(
        sa.select(sequence.c.value).where(sequence.c.prefix == "LK")
    ).scalar_one_or_none()
    if existing is None:
        bind.execute(sequence.insert().values(prefix="LK", value=next_number))
    elif existing < next_number:
        bind.execute(
            sequence.update()
            .where(sequence.c.prefix == "LK")
            .values(value=next_number)
        )


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())
    missing_columns: list[tuple[sa.Table, sa.Column]] = []
    for table in Base.metadata.tables.values():
        if table.name not in existing_tables:
            continue
        existing = {column["name"] for column in inspector.get_columns(table.name)}
        missing_columns.extend(
            (table, column) for column in table.columns if column.name not in existing
        )

    # Do not invent values for required legacy data. Stop before changing
    # anything and report all such columns together for an explicit repair.
    unfillable = []
    for table, column in missing_columns:
        is_visit_code = table.name == "visits" and column.name == "display_code"
        if column.primary_key or column.nullable or column.server_default or column.default or is_visit_code:
            continue
        if _has_rows(bind, table):
            unfillable.append(f"{table.name}.{column.name}")
    if unfillable:
        raise RuntimeError(
            "Cannot safely reconcile required columns with existing rows and no default: "
            + ", ".join(unfillable)
        )

    for table, column in missing_columns:
        has_rows = _has_rows(bind, table)
        needs_python_backfill = bool(
            has_rows and not column.nullable and not column.server_default and column.default
        )
        needs_visit_code_backfill = bool(
            has_rows and table.name == "visits" and column.name == "display_code"
        )
        added_column = column._copy()
        if needs_python_backfill or needs_visit_code_backfill:
            added_column.nullable = True
        op.add_column(table.name, added_column)

        if needs_python_backfill or needs_visit_code_backfill:
            if needs_visit_code_backfill:
                _backfill_visit_display_codes(bind, table)
            else:
                _backfill_python_default(bind, table, column)
            if bind.dialect.name == "sqlite":
                with op.batch_alter_table(table.name) as batch:
                    batch.alter_column(
                        column.name,
                        existing_type=column.type,
                        nullable=False,
                    )
            else:
                op.alter_column(
                    table.name,
                    column.name,
                    existing_type=column.type,
                    nullable=False,
                )


def downgrade() -> None:
    # Do not drop reconciled data columns during downgrade.
    pass
