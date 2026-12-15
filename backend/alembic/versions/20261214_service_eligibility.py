"""Thêm bảng điều kiện đối tượng theo dịch vụ."""

import sqlalchemy as sa

from alembic import op

revision = "20261214_service_eligibility"
down_revision = "20261214_exam_stages"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """Tạo bảng liên kết dịch vụ với mô tả và điều kiện ràng buộc."""
    table = "service_eligibility_constraints"
    index = "ix_service_eligibility_constraints_exam_service_id"
    inspector = sa.inspect(op.get_bind())
    # Migration hòa giải bảng trước đó có thể đã tạo bảng từ ORM khi dựng CSDL mới.
    if not inspector.has_table(table):
        op.create_table(
            table,
            sa.Column(
                "constraint_id",
                sa.String(36),
                sa.ForeignKey("constraints.id"),
                primary_key=True,
            ),
            sa.Column(
                "exam_service_id",
                sa.String(36),
                sa.ForeignKey("exam_services.id"),
                nullable=False,
            ),
            sa.Column("condition_json", sa.JSON(), nullable=False),
        )
    if index not in {item["name"] for item in inspector.get_indexes(table)}:
        op.create_index(index, table, ["exam_service_id"])


def downgrade() -> None:
    """Gỡ bảng điều kiện đối tượng theo dịch vụ."""
    op.drop_table("service_eligibility_constraints")
