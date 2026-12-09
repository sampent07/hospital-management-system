"""Tài khoản doanh nghiệp chờ Admin duyệt và liên kết quyền sở hữu."""

import sqlalchemy as sa

from alembic import op

revision = "0008_company_accounts"
down_revision = "0007_company_online"
branch_labels = None
depends_on = None


def upgrade():
    """Thêm liên kết và yêu cầu đăng ký; giữ nguyên mọi tài khoản hiện có."""
    with op.batch_alter_table("accounts") as batch:
        batch.add_column(sa.Column("company_id", sa.String(36), nullable=True))
        batch.create_foreign_key(
            "fk_accounts_company", "companies", ["company_id"], ["id"]
        )
    with op.batch_alter_table("company_online_requests") as batch:
        batch.add_column(sa.Column("company_id", sa.String(36), nullable=True))
        batch.create_foreign_key(
            "fk_online_company", "companies", ["company_id"], ["id"]
        )
        batch.create_index("ix_company_online_requests_company_id", ["company_id"])
    op.create_table(
        "company_account_requests",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column(
            "account_id",
            sa.String(36),
            sa.ForeignKey("accounts.id"),
            nullable=False,
            unique=True,
        ),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("tax_code", sa.String(50), nullable=False),
        sa.Column("contact_person", sa.String(100), nullable=False),
        sa.Column("phone_number", sa.String(20), nullable=False),
        sa.Column("email", sa.String(100), nullable=False),
        sa.Column("address", sa.Text()),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("reviewed_at", sa.DateTime(timezone=True)),
        sa.Column("reviewed_by_id", sa.String(36), sa.ForeignKey("accounts.id")),
        sa.Column("review_note", sa.String(1000)),
        sa.CheckConstraint(
            "status IN ('PENDING', 'APPROVED', 'REJECTED')",
            name="ck_company_account_request_status",
        ),
    )
    op.create_index(
        "ix_company_account_requests_status", "company_account_requests", ["status"]
    )


def downgrade():
    """Gỡ phần bổ sung khi chủ dự án chủ động rollback."""
    op.drop_table("company_account_requests")
    with op.batch_alter_table("company_online_requests") as batch:
        batch.drop_index("ix_company_online_requests_company_id")
        batch.drop_constraint("fk_online_company", type_="foreignkey")
        batch.drop_column("company_id")
    with op.batch_alter_table("accounts") as batch:
        batch.drop_constraint("fk_accounts_company", type_="foreignkey")
        batch.drop_column("company_id")
