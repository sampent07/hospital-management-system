"""Tách quản trị kỹ thuật/điều hành và bổ sung cấu hình ràng buộc."""

import uuid
from datetime import UTC, datetime

import sqlalchemy as sa

from alembic import op

revision = "0012_management_roles"
down_revision = "0011_admin_public_codes"
branch_labels = None
depends_on = None


def upgrade():
    """Giữ ID/lịch sử; thu hồi phiên Admin cũ và bổ sung audit chuyển vai trò."""
    with op.batch_alter_table("package_tiers") as batch:
        batch.add_column(sa.Column("max_services", sa.Integer(), nullable=True))
        batch.add_column(
            sa.Column(
                "required_service_ids", sa.JSON(), nullable=False, server_default="[]"
            )
        )
        batch.add_column(
            sa.Column(
                "excluded_service_ids", sa.JSON(), nullable=False, server_default="[]"
            )
        )
        batch.create_check_constraint(
            "ck_tier_max_services", "max_services IS NULL OR max_services > 0"
        )
    with op.batch_alter_table("constraints") as batch:
        batch.add_column(sa.Column("stage_level", sa.Integer(), nullable=True))
        batch.add_column(sa.Column("parallel_group", sa.String(50), nullable=True))
        batch.add_column(sa.Column("updated_by_id", sa.String(36), nullable=True))
        batch.add_column(
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True)
        )
        batch.create_foreign_key(
            "fk_constraint_updater", "accounts", ["updated_by_id"], ["id"]
        )
        batch.create_check_constraint(
            "ck_constraint_stage", "stage_level IS NULL OR stage_level BETWEEN 1 AND 3"
        )
    op.add_column(
        "company_package_registrations",
        sa.Column("agreed_unit_price", sa.Numeric(12, 2), nullable=True),
    )
    op.add_column(
        "visits", sa.Column("package_price", sa.Numeric(12, 2), nullable=True)
    )
    conn = op.get_bind()
    ids = (
        conn.execute(sa.text("SELECT id FROM accounts WHERE role='ADMIN'"))
        .scalars()
        .all()
    )
    logs = sa.table(
        "system_logs",
        sa.column("id"),
        sa.column("actor_id"),
        sa.column("action_type"),
        sa.column("target_type"),
        sa.column("target_id"),
        sa.column("details", sa.JSON()),
        sa.column("created_at", sa.DateTime(timezone=True)),
    )
    for account_id in ids:
        conn.execute(
            sa.text(
                "UPDATE accounts SET role='SYSTEM_ADMIN', session_version=session_version+1 WHERE id=:id"
            ),
            {"id": account_id},
        )
        conn.execute(
            sa.text("UPDATE staff_members SET staff_type='SYSTEM_ADMIN' WHERE id=:id"),
            {"id": account_id},
        )
        log_id = str(uuid.uuid4())
        conn.execute(
            logs.insert().values(
                id=log_id,
                actor_id=None,
                action_type="ROLE_CHANGE",
                target_type="accounts",
                target_id=account_id,
                details={
                    "before": {"role": "ADMIN"},
                    "after": {"role": "SYSTEM_ADMIN"},
                    "reason": "Migration 0012 theo xác nhận tách vai trò",
                },
                created_at=datetime.now(UTC),
            )
        )
        conn.execute(
            sa.text("UPDATE public_code_sequences SET value=value+1 WHERE prefix='NK'")
        )
        number = conn.execute(
            sa.text("SELECT value FROM public_code_sequences WHERE prefix='NK'")
        ).scalar_one()
        conn.execute(
            sa.text("INSERT INTO system_log_codes(log_id,code) VALUES (:id,:code)"),
            {"id": log_id, "code": f"NK{number:06d}"},
        )


def downgrade():
    """Không tự gộp quyền và xóa cấu hình nghiệp vụ đã dùng."""
    raise RuntimeError("Khôi phục bằng bản sao lưu đã kiểm tra; không tự gộp vai trò.")
