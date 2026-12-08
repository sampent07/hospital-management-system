"""Mã tra cứu nhật ký riêng, giữ nguyên nhật ký hiện có."""

import sqlalchemy as sa

from alembic import op

revision = "0010_system_log_codes"
down_revision = "0009_company_request_source"
branch_labels = None
depends_on = None


def upgrade():
    """Thêm ánh xạ, cấp mã lịch sử theo thời gian và UUID để thứ tự xác định."""
    table = op.create_table(
        "system_log_codes",
        sa.Column(
            "log_id", sa.String(36), sa.ForeignKey("system_logs.id"), primary_key=True
        ),
        sa.Column("code", sa.String(30), nullable=False, unique=True),
    )
    connection = op.get_bind()
    ids = (
        connection.execute(
            sa.text("SELECT id FROM system_logs ORDER BY created_at, id")
        )
        .scalars()
        .all()
    )
    for start in range(0, len(ids), 500):
        connection.execute(
            table.insert(),
            [
                {"log_id": value, "code": f"NK{index:06d}"}
                for index, value in enumerate(ids[start : start + 500], start + 1)
            ],
        )
    connection.execute(
        sa.text(
            "INSERT INTO public_code_sequences (prefix, value) VALUES ('NK', :value)"
        ),
        {"value": len(ids)},
    )


def downgrade():
    """Gỡ ánh xạ và bộ đếm, giữ nhật ký gốc."""
    op.drop_table("system_log_codes")
    op.execute("DELETE FROM public_code_sequences WHERE prefix = 'NK'")
