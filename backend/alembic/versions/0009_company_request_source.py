"""Phân biệt hồ sơ tài khoản doanh nghiệp online và tiếp nhận tại quầy."""

import sqlalchemy as sa

from alembic import op

revision = "0009_company_request_source"
down_revision = "0008_company_accounts"
branch_labels = None
depends_on = None


def upgrade():
    """Thêm nguồn, giữ yêu cầu online hiện có."""
    with op.batch_alter_table("company_account_requests") as batch:
        batch.add_column(
            sa.Column("source", sa.String(10), nullable=False, server_default="ONLINE")
        )
        batch.create_check_constraint(
            "ck_company_account_source", "source IN ('ONLINE', 'OFFLINE')"
        )


def downgrade():
    """Gỡ trường nguồn."""
    with op.batch_alter_table("company_account_requests") as batch:
        batch.drop_constraint("ck_company_account_source", type_="check")
        batch.drop_column("source")
