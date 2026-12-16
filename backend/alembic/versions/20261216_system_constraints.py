"""Create a separate catalog for SYSTEM_ADMIN constraints."""

from alembic import op
import sqlalchemy as sa


revision = "20261216_system_constraints"
down_revision = "20261215_batch_no_draft"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if not inspector.has_table("system_constraints"):
        op.create_table(
            "system_constraints",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("code", sa.String(50), nullable=False),
            sa.Column("name", sa.String(150), nullable=False),
            sa.Column("applies_to", sa.String(150), nullable=False),
            sa.Column("source", sa.String(250), nullable=False),
            sa.Column("relation_type", sa.String(30), nullable=False),
            sa.Column("target", sa.String(250), nullable=False),
            sa.Column("description", sa.String(2000), nullable=False),
            sa.Column("constraint_level", sa.String(20), nullable=False, server_default="STRICT"),
            sa.Column("status", sa.String(20), nullable=False, server_default="ACTIVE"),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_by_id", sa.String(36), sa.ForeignKey("accounts.id"), nullable=True),
        )

    index_names = {
        index["name"]
        for index in sa.inspect(bind).get_indexes("system_constraints")
    }
    if "ix_system_constraints_code" not in index_names:
        op.create_index(
            "ix_system_constraints_code", "system_constraints", ["code"], unique=True
        )


def downgrade() -> None:
    op.drop_index("ix_system_constraints_code", table_name="system_constraints")
    op.drop_table("system_constraints")
