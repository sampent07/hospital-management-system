"""Remove the redundant draft state from company exam batches."""

from alembic import op
import sqlalchemy as sa


revision = "20261215_batch_no_draft"
down_revision = "20261215_batch_capacity_overlap"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(sa.text(
        "UPDATE company_exam_batches "
        "SET status = 'CONFIRMED', confirmed_at = COALESCE(confirmed_at, created_at) "
        "WHERE status = 'DRAFT'"
    ))


def downgrade() -> None:
    # Normalizing legacy workflow data is intentionally not reversed.
    pass
