"""Service stages and room verification codes, without inferring clinical rules."""

import sqlalchemy as sa

from alembic import op

revision = "0015_service_stages"
down_revision = "0014_enterprise_batches"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("service_points") as batch:
        batch.add_column(sa.Column("room_verify_code", sa.String(64), nullable=True))
        batch.create_unique_constraint(
            "uq_service_points_room_verify", ["room_verify_code"]
        )
    with op.batch_alter_table("exam_services") as batch:
        batch.add_column(sa.Column("stage_level", sa.Integer(), nullable=True))
        batch.add_column(sa.Column("parallel_group", sa.String(50), nullable=True))
        batch.create_check_constraint(
            "ck_exam_service_stage",
            "stage_level IS NULL OR stage_level BETWEEN 1 AND 3",
        )


def downgrade():
    raise RuntimeError("Restore a reviewed backup to preserve service configuration.")
