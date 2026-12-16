"""Add configurable service stage and parallel group metadata."""

from alembic import op
import sqlalchemy as sa


revision = "20261214_exam_stages"
down_revision = "20261216_system_constraints"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    existing = {column["name"] for column in sa.inspect(bind).get_columns("exam_services")}
    if "stage_level" not in existing:
        op.add_column("exam_services", sa.Column("stage_level", sa.Integer(), nullable=False, server_default="2"))
    if "parallel_group" not in existing:
        op.add_column("exam_services", sa.Column("parallel_group", sa.String(length=80), nullable=True))


def downgrade() -> None:
    bind = op.get_bind()
    existing = {column["name"] for column in sa.inspect(bind).get_columns("exam_services")}
    if "parallel_group" in existing:
        op.drop_column("exam_services", "parallel_group")
    if "stage_level" in existing:
        op.drop_column("exam_services", "stage_level")
