"""Bảo vệ mã số thuế duy nhất và tăng tốc lọc lượt khám; không đổi dữ liệu cũ."""

from alembic import op

revision = "0005_company_indexes"
down_revision = "0004_staffing"
branch_labels = None
depends_on = None


def upgrade():
    """Tạo chỉ mục; CSDL có mã số thuế trùng cần xử lý trước khi nâng cấp."""
    op.create_index("uq_companies_tax_code", "companies", ["tax_code"], unique=True)
    op.create_index("ix_visits_status_check_in", "visits", ["status", "check_in_at"])
    op.create_index("ix_visits_check_in", "visits", ["check_in_at"])
    op.create_index(
        "ix_visits_company_registration", "visits", ["company_registration_id"]
    )


def downgrade():
    """Chỉ gỡ chỉ mục; giữ nguyên doanh nghiệp, hợp đồng và lượt khám."""
    for name in (
        "ix_visits_company_registration",
        "ix_visits_check_in",
        "ix_visits_status_check_in",
    ):
        op.drop_index(name, table_name="visits")
    op.drop_index("uq_companies_tax_code", table_name="companies")
