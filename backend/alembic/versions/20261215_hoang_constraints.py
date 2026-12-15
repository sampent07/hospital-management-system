"""Lưu mức dịch vụ, nhóm song song và giới hạn thành phần gói."""

import sqlalchemy as sa

from alembic import op

revision = "20261215_hoang_constraints"
down_revision = "20261209_staff_notify"
branch_labels = None
depends_on = None


def _add_missing(table: str, columns: tuple[sa.Column, ...]) -> None:
    """Bổ sung cột còn thiếu vì migration hòa giải có thể đã tạo cột từ ORM."""
    existing = {item["name"] for item in sa.inspect(op.get_bind()).get_columns(table)}
    for column in columns:
        if column.name not in existing:
            op.add_column(table, column)


def _check_missing(table: str, name: str, expression: str) -> None:
    """Thêm CHECK khi cột đã có nhưng ràng buộc chưa tồn tại."""
    existing = {
        item.get("name")
        for item in sa.inspect(op.get_bind()).get_check_constraints(table)
    }
    if name not in existing:
        with op.batch_alter_table(table) as batch:
            batch.create_check_constraint(name, expression)


def upgrade() -> None:
    """Thêm cấu hình và audit ràng buộc, giữ nguyên mọi gói hiện có."""
    _add_missing(
        "package_tiers",
        (
            sa.Column("max_services", sa.Integer(), nullable=True),
            sa.Column(
                "required_service_ids", sa.JSON(), nullable=False, server_default="[]"
            ),
            sa.Column(
                "excluded_service_ids", sa.JSON(), nullable=False, server_default="[]"
            ),
        ),
    )
    _check_missing(
        "package_tiers",
        "ck_tier_max_services",
        "max_services IS NULL OR max_services > 0",
    )

    _add_missing(
        "constraints",
        (
            sa.Column("stage_level", sa.Integer(), nullable=True),
            sa.Column("parallel_group", sa.String(50), nullable=True),
            sa.Column("updated_by_id", sa.String(36), nullable=True),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
        ),
    )
    foreign_keys = {
        item.get("name")
        for item in sa.inspect(op.get_bind()).get_foreign_keys("constraints")
    }
    if "fk_constraint_updater" not in foreign_keys:
        with op.batch_alter_table("constraints") as batch:
            batch.create_foreign_key(
                "fk_constraint_updater", "accounts", ["updated_by_id"], ["id"]
            )
    _check_missing(
        "constraints",
        "ck_constraint_stage",
        "stage_level IS NULL OR stage_level BETWEEN 1 AND 3",
    )

    _add_missing(
        "exam_services",
        (
            sa.Column("stage_level", sa.Integer(), nullable=True),
            sa.Column("parallel_group", sa.String(50), nullable=True),
        ),
    )
    _check_missing(
        "exam_services",
        "ck_exam_service_stage",
        "stage_level IS NULL OR stage_level BETWEEN 1 AND 3",
    )


def downgrade() -> None:
    """Gỡ cấu hình mới; không sửa gói hoặc nhật ký cũ."""
    with op.batch_alter_table("exam_services") as batch:
        batch.drop_constraint("ck_exam_service_stage", type_="check")
        batch.drop_column("parallel_group")
        batch.drop_column("stage_level")
    with op.batch_alter_table("constraints") as batch:
        batch.drop_constraint("ck_constraint_stage", type_="check")
        batch.drop_constraint("fk_constraint_updater", type_="foreignkey")
        batch.drop_column("updated_at")
        batch.drop_column("updated_by_id")
        batch.drop_column("parallel_group")
        batch.drop_column("stage_level")
    with op.batch_alter_table("package_tiers") as batch:
        batch.drop_constraint("ck_tier_max_services", type_="check")
        batch.drop_column("excluded_service_ids")
        batch.drop_column("required_service_ids")
        batch.drop_column("max_services")
