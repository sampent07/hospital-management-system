"""Compare the connected database with ORM schema and verify relational integrity."""

import json

from sqlalchemy import and_, func, inspect, select
from sqlalchemy.engine import Engine
from sqlalchemy.schema import UniqueConstraint

from app.core.database import engine
from app.models import Base


def audit_schema(database: Engine = engine) -> dict[str, list[dict[str, object]]]:
    inspector = inspect(database)
    actual_tables = set(inspector.get_table_names())
    expected_tables = set(Base.metadata.tables)
    report: dict[str, list[dict[str, object]]] = {
        "missing_tables": [],
        "missing_columns": [],
        "missing_foreign_keys": [],
        "missing_unique_constraints": [],
        "orphaned_foreign_keys": [],
        "duplicate_unique_values": [],
        "stale_code_sequences": [],
    }

    for table_name in sorted(expected_tables - actual_tables):
        report["missing_tables"].append({"table": table_name})

    for table_name in sorted(expected_tables & actual_tables):
        model_table = Base.metadata.tables[table_name]
        actual_columns = {
            column["name"]: column for column in inspector.get_columns(table_name)
        }
        for column in model_table.columns:
            if column.name not in actual_columns:
                report["missing_columns"].append(
                    {"table": table_name, "column": column.name}
                )

        actual_fks = {
            (
                tuple(fk.get("constrained_columns") or ()),
                fk.get("referred_table"),
                tuple(fk.get("referred_columns") or ()),
            )
            for fk in inspector.get_foreign_keys(table_name)
        }
        for constraint in model_table.foreign_key_constraints:
            signature = (
                tuple(element.parent.name for element in constraint.elements),
                next(iter(constraint.elements)).column.table.name,
                tuple(element.column.name for element in constraint.elements),
            )
            if signature not in actual_fks:
                report["missing_foreign_keys"].append(
                    {
                        "table": table_name,
                        "columns": list(signature[0]),
                        "references": signature[1],
                        "reference_columns": list(signature[2]),
                    }
                )

        actual_unique = {
            tuple(item.get("column_names") or ())
            for item in inspector.get_unique_constraints(table_name)
        }
        actual_unique.update(
            tuple(index.get("column_names") or ())
            for index in inspector.get_indexes(table_name)
            if index.get("unique")
        )
        expected_unique: set[tuple[str, ...]] = set()
        for constraint in model_table.constraints:
            if isinstance(constraint, UniqueConstraint):
                expected_unique.add(tuple(column.name for column in constraint.columns))
        for index in model_table.indexes:
            if index.unique:
                expected_unique.add(tuple(column.name for column in index.columns))
        for columns in sorted(expected_unique - actual_unique):
            report["missing_unique_constraints"].append(
                {"table": table_name, "columns": list(columns)}
            )

    with database.connect() as connection:
        sequence_table = Base.metadata.tables.get("public_code_sequences")
        if sequence_table is not None and "public_code_sequences" in actual_tables:
            code_sources = (
                ("accounts", "public_code", ("AD", "BS", "DPS", "DN")),
                ("patients", "public_code", ("ID",)),
                ("visits", "display_code", ("LK",)),
                ("constraints", "display_code", ("RB",)),
                ("system_log_codes", "code", ("NK",)),
            )
            for table_name, column_name, prefixes in code_sources:
                if table_name not in actual_tables or column_name not in {
                    column["name"]
                    for column in inspector.get_columns(table_name)
                }:
                    continue
                values = connection.execute(
                    select(Base.metadata.tables[table_name].c[column_name]).where(
                        Base.metadata.tables[table_name].c[column_name].is_not(None)
                    )
                ).scalars()
                maxima = {prefix: 0 for prefix in prefixes}
                for code in values:
                    value = str(code)
                    for prefix in prefixes:
                        suffix = value[len(prefix) :] if value.startswith(prefix) else ""
                        if suffix.isdigit():
                            maxima[prefix] = max(maxima[prefix], int(suffix))
                for prefix, minimum in maxima.items():
                    current = connection.scalar(
                        select(sequence_table.c.value).where(
                            sequence_table.c.prefix == prefix
                        )
                    )
                    if current is None or current < minimum:
                        report["stale_code_sequences"].append(
                            {
                                "prefix": prefix,
                                "current": current,
                                "required_at_least": minimum,
                            }
                        )

        for table_name in sorted(expected_tables & actual_tables):
            model_table = Base.metadata.tables[table_name]
            for constraint in model_table.foreign_key_constraints:
                elements = list(constraint.elements)
                parent_table = elements[0].column.table
                if parent_table.name not in actual_tables:
                    continue
                local_columns = [element.parent for element in elements]
                remote_columns = [element.column for element in elements]
                join_condition = and_(
                    *(
                        local == remote
                        for local, remote in zip(local_columns, remote_columns)
                    )
                )
                missing_values = and_(*(column.is_not(None) for column in local_columns))
                orphan_count = connection.scalar(
                    select(func.count())
                    .select_from(model_table.outerjoin(parent_table, join_condition))
                    .where(missing_values, remote_columns[0].is_(None))
                )
                if orphan_count:
                    report["orphaned_foreign_keys"].append(
                        {
                            "table": table_name,
                            "columns": [column.name for column in local_columns],
                            "references": parent_table.name,
                            "count": int(orphan_count),
                        }
                    )

            unique_sets: set[tuple[str, ...]] = set()
            for constraint in model_table.constraints:
                if isinstance(constraint, UniqueConstraint):
                    unique_sets.add(tuple(column.name for column in constraint.columns))
            for index in model_table.indexes:
                if index.unique:
                    unique_sets.add(tuple(column.name for column in index.columns))
            for column_names in unique_sets:
                if any(name not in {column.name for column in model_table.columns} for name in column_names):
                    continue
                columns = [model_table.c[name] for name in column_names]
                duplicates = connection.execute(
                    select(*columns, func.count().label("duplicate_count"))
                    .group_by(*columns)
                    .where(and_(*(column.is_not(None) for column in columns)))
                    .having(func.count() > 1)
                    .limit(1)
                ).first()
                if duplicates:
                    report["duplicate_unique_values"].append(
                        {"table": table_name, "columns": list(column_names)}
                    )

    return report


def main() -> int:
    report = audit_schema()
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 1 if any(report.values()) else 0


if __name__ == "__main__":
    raise SystemExit(main())
