"""Mở rộng bảng notifications lưu tiêu đề, mức độ và thông tin chi tiết liên quan.

Revision ID: 20261202_0001
Revises:
Create Date: 2026-12-02 13:20:00.000000
"""

import sqlalchemy as sa

from alembic import op

revision = "20261202_0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "notifications" not in inspector.get_table_names():
        return
    existing = {col["name"] for col in inspector.get_columns("notifications")}
    columns = [
        (
            "title",
            sa.Column(
                "title", sa.String(length=200), nullable=False, server_default=""
            ),
        ),
        (
            "severity",
            sa.Column(
                "severity", sa.String(length=20), nullable=False, server_default="INFO"
            ),
        ),
        ("read_at", sa.Column("read_at", sa.DateTime(timezone=True), nullable=True)),
        (
            "related_entity_type",
            sa.Column("related_entity_type", sa.String(length=50), nullable=True),
        ),
        (
            "related_entity_id",
            sa.Column("related_entity_id", sa.String(length=100), nullable=True),
        ),
        (
            "metadata_json",
            sa.Column("metadata_json", sa.JSON(), nullable=False, server_default="{}"),
        ),
    ]
    for name, column in columns:
        if name not in existing:
            op.add_column("notifications", column)


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "notifications" not in inspector.get_table_names():
        return
    existing = {col["name"] for col in inspector.get_columns("notifications")}
    for name in (
        "metadata_json",
        "related_entity_id",
        "related_entity_type",
        "read_at",
        "severity",
        "title",
    ):
        if name in existing:
            op.drop_column("notifications", name)
