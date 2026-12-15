"""Direct verification challenges; preserve legacy activation without claiming verification."""

import sqlalchemy as sa

from alembic import op

revision = "0013_direct_verification"
down_revision = "0012_management_roles"
branch_labels = None
depends_on = None


def upgrade():
    for table in ("accounts", "companies"):
        op.add_column(
            table,
            sa.Column(
                "verification_level",
                sa.String(30),
                nullable=False,
                server_default="UNVERIFIED",
            ),
        )
    op.create_table(
        "verification_challenges",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column(
            "account_id", sa.String(36), sa.ForeignKey("accounts.id"), nullable=False
        ),
        sa.Column("purpose", sa.String(30), nullable=False),
        sa.Column("code_digest", sa.String(64), nullable=False),
        sa.Column("payload", sa.JSON(), nullable=False),
        sa.Column("session_version", sa.Integer(), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("consumed_at", sa.DateTime(timezone=True)),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index(
        "ix_verification_challenges_account_id",
        "verification_challenges",
        ["account_id"],
    )


def downgrade():
    raise RuntimeError("Restore a reviewed backup to preserve verification history.")
