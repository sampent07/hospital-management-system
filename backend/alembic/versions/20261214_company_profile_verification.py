"""Add one-time OTP storage for company profile updates."""

from alembic import op
import sqlalchemy as sa

revision = "20261214_company_profile_otp"
down_revision = "20261209_staff_notify"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    if "company_profile_verifications" in sa.inspect(bind).get_table_names():
        return
    op.create_table(
        "company_profile_verifications",
        sa.Column("company_id", sa.String(length=36), nullable=False),
        sa.Column("code_hash", sa.String(length=255), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["company_id"], ["companies.id"]),
        sa.PrimaryKeyConstraint("company_id"),
    )


def downgrade() -> None:
    # Keep verification records when rolling back application code.
    pass
