"""Clear approval queue state from completed or cancelled locked batches."""
from collections.abc import Sequence

from alembic import op

revision: str = "20261202_approval_cleanup"
down_revision: str | None = "20261202_batch_approval"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        """
        UPDATE company_exam_batches
        SET approval_status = 'NOT_SUBMITTED',
            approved_at = NULL,
            approved_by_id = NULL
        WHERE status IN ('COMPLETED', 'CANCELLED')
          AND approval_status = 'PENDING_APPROVAL'
        """
    )


def downgrade() -> None:
    pass
