"""Lưu đăng ký doanh nghiệp online tách biệt đợt khám đã được duyệt."""

import sqlalchemy as sa

from alembic import op

revision = "0007_company_online"
down_revision = "0006_display_codes"
branch_labels = None
depends_on = None


def upgrade():
    """Tạo bảng yêu cầu, không thay đổi dữ liệu doanh nghiệp hiện có."""
    op.create_table(
        "company_online_requests",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("tax_code", sa.String(50), nullable=False),
        sa.Column("contact_person", sa.String(100), nullable=False),
        sa.Column("phone_number", sa.String(20), nullable=False),
        sa.Column("email", sa.String(100), nullable=False),
        sa.Column("address", sa.Text(), nullable=True),
        sa.Column(
            "package_id", sa.String(36), sa.ForeignKey("packages.id"), nullable=False
        ),
        sa.Column("target_group", sa.String(100), nullable=False),
        sa.Column("quantity_registered", sa.Integer(), nullable=False),
        sa.Column("valid_from", sa.DateTime(timezone=True), nullable=False),
        sa.Column("valid_to", sa.DateTime(timezone=True), nullable=False),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("reviewed_at", sa.DateTime(timezone=True)),
        sa.Column("reviewed_by_id", sa.String(36), sa.ForeignKey("accounts.id")),
        sa.Column("review_note", sa.String(1000)),
        sa.Column(
            "registration_id",
            sa.String(36),
            sa.ForeignKey("company_package_registrations.id"),
            unique=True,
        ),
        sa.CheckConstraint("quantity_registered > 0", name="ck_online_quantity"),
        sa.CheckConstraint("valid_to > valid_from", name="ck_online_dates"),
        sa.CheckConstraint(
            "status IN ('PENDING', 'APPROVED', 'REJECTED')", name="ck_online_status"
        ),
    )
    op.create_index(
        "ix_company_online_requests_status", "company_online_requests", ["status"]
    )


def downgrade():
    """Gỡ bảng yêu cầu khi chủ dự án chủ động rollback migration."""
    op.drop_table("company_online_requests")
