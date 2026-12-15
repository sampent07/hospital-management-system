"""Store patient signals separately from clinical progress status."""

import sqlalchemy as sa

from alembic import op

revision = "0016_patient_progress_signals"
down_revision = "0015_service_stages"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("visit_progress") as batch:
        batch.add_column(
            sa.Column("patient_arrived_at", sa.DateTime(timezone=True), nullable=True)
        )
        batch.add_column(
            sa.Column(
                "patient_reported_done_at", sa.DateTime(timezone=True), nullable=True
            )
        )


def downgrade():
    raise RuntimeError("Restore a reviewed backup to preserve patient signal history.")
