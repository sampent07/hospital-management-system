"""Mã hiển thị riêng cho lượt khám và ràng buộc; giữ nguyên các liên kết cũ."""

import sqlalchemy as sa

from alembic import op

revision = "0006_display_codes"
down_revision = "0005_company_indexes"
branch_labels = None
depends_on = None


def upgrade():
    """Backfill mã ổn định theo thứ tự, tạo chỉ mục duy nhất và bộ đếm."""
    connection = op.get_bind()
    for name, prefix, width, order in (
        ("visits", "LK", 6, "check_in_at"),
        ("constraints", "RB", 3, "code"),
    ):
        op.add_column(name, sa.Column("display_code", sa.String(20), nullable=True))
        table = sa.table(
            name, sa.column("id"), sa.column(order), sa.column("display_code")
        )
        ids = (
            connection.execute(
                sa.select(table.c.id).order_by(table.c[order], table.c.id)
            )
            .scalars()
            .all()
        )
        for number, record_id in enumerate(ids, 1):
            connection.execute(
                table.update()
                .where(table.c.id == record_id)
                .values(display_code=f"{prefix}{number:0{width}d}")
            )
        sequence = sa.table(
            "public_code_sequences", sa.column("prefix"), sa.column("value")
        )
        connection.execute(sequence.insert().values(prefix=prefix, value=len(ids)))
        with op.batch_alter_table(name) as batch:
            batch.alter_column(
                "display_code", existing_type=sa.String(20), nullable=False
            )
            batch.create_index(f"ix_{name}_display_code", ["display_code"], unique=True)


def downgrade():
    """Gỡ mã hiển thị, giữ nguyên ID và mã nghiệp vụ cũ."""
    for name in ("constraints", "visits"):
        with op.batch_alter_table(name) as batch:
            batch.drop_index(f"ix_{name}_display_code")
            batch.drop_column("display_code")
    sequence = sa.table("public_code_sequences", sa.column("prefix"))
    op.get_bind().execute(sequence.delete().where(sequence.c.prefix.in_(["LK", "RB"])))
