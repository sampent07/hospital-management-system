"""Add staff notification detail fields used by the staff portal."""

from alembic import op
import sqlalchemy as sa

revision = "20261209_staff_notify"
down_revision = "20261209_reconcile_columns"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "notifications" not in inspector.get_table_names():
        return
    existing = {column["name"] for column in inspector.get_columns("notifications")}
    columns = (
        ("title", sa.Column("title", sa.String(200), nullable=False, server_default="")),
        ("severity", sa.Column("severity", sa.String(20), nullable=False, server_default="INFO")),
        ("read_at", sa.Column("read_at", sa.DateTime(timezone=True), nullable=True)),
        ("related_entity_type", sa.Column("related_entity_type", sa.String(50), nullable=True)),
        ("related_entity_id", sa.Column("related_entity_id", sa.String(100), nullable=True)),
        ("metadata_json", sa.Column("metadata_json", sa.JSON(), nullable=False, server_default="{}")),
    )
    for name, column in columns:
        if name not in existing:
            op.add_column("notifications", column)


def downgrade() -> None:
    # Keep user notification history and added fields during rollback.
    pass
