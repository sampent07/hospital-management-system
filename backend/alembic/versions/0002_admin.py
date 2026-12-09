"""Bổ sung phiên tài khoản, cấu hình và bảo vệ nhật ký."""

import sqlalchemy as sa

from alembic import op

revision = "0002_admin"
down_revision = "0001_baseline"
branch_labels = None
depends_on = None


def upgrade():
    """Nâng schema và tạo trigger bất biến; không thay đổi dữ liệu nghiệp vụ cũ."""
    op.add_column(
        "accounts",
        sa.Column("session_version", sa.Integer(), nullable=False, server_default="0"),
    )
    op.create_table(
        "system_settings",
        sa.Column("key", sa.String(100), primary_key=True),
        sa.Column("value", sa.JSON(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "updated_by_id", sa.String(36), sa.ForeignKey("accounts.id"), nullable=False
        ),
    )
    op.create_table(
        "step_package_constraints",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column(
            "constraint_id",
            sa.String(36),
            sa.ForeignKey("constraints.id"),
            nullable=False,
        ),
        sa.Column(
            "exam_service_id",
            sa.String(36),
            sa.ForeignKey("exam_services.id"),
            nullable=False,
        ),
        sa.Column(
            "package_id", sa.String(36), sa.ForeignKey("packages.id"), nullable=False
        ),
        sa.Column("package_tier_id", sa.String(36), sa.ForeignKey("package_tiers.id")),
        sa.Column("relation_type", sa.String(30), nullable=False),
    )
    dialect = op.get_bind().dialect.name
    if dialect == "postgresql":
        op.execute(
            "CREATE FUNCTION prevent_audit_change() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'Audit records are immutable'; END; $$ LANGUAGE plpgsql"
        )
    # Tên bảng và thao tác là hằng nội bộ, không nhận từ đầu vào người dùng.
    for table in ("system_logs", "route_decisions"):
        if dialect == "postgresql":
            op.execute(
                f"CREATE TRIGGER {table}_immutable BEFORE UPDATE OR DELETE ON {table} FOR EACH ROW EXECUTE FUNCTION prevent_audit_change()"
            )
        elif dialect == "sqlite":
            for action in ("UPDATE", "DELETE"):
                op.execute(
                    f"CREATE TRIGGER {table}_no_{action.lower()} BEFORE {action} ON {table} BEGIN SELECT RAISE(ABORT, 'Audit records are immutable'); END"
                )


def downgrade():
    """Gỡ cấu trúc Admin khi rollback migration; cần sao lưu trước khi chạy."""
    dialect = op.get_bind().dialect.name
    for table in ("system_logs", "route_decisions"):
        if dialect == "postgresql":
            op.execute(f"DROP TRIGGER {table}_immutable ON {table}")
        elif dialect == "sqlite":
            for action in ("update", "delete"):
                op.execute(f"DROP TRIGGER {table}_no_{action}")
    if dialect == "postgresql":
        op.execute("DROP FUNCTION prevent_audit_change()")
    op.drop_table("step_package_constraints")
    op.drop_table("system_settings")
    op.drop_column("accounts", "session_version")
