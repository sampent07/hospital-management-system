"""Mã hiển thị, phạm vi chuyên môn và duyệt cập nhật hồ sơ."""

from datetime import UTC, datetime
from uuid import uuid4

import sqlalchemy as sa

from alembic import op

revision = "0003_admin_profiles"
down_revision = "0002_admin"
branch_labels = None
depends_on = None


def upgrade():
    """Bổ sung schema, cấp mã cho dữ liệu cũ và chuyển cơ chế duyệt hồ sơ."""
    for table in ("accounts", "patients"):
        op.add_column(table, sa.Column("public_code", sa.String(30), nullable=True))
        op.create_index(f"uq_{table}_public_code", table, ["public_code"], unique=True)
    op.add_column("doctors", sa.Column("degree_name", sa.String(150), nullable=True))
    with op.batch_alter_table("visit_progress") as batch:
        batch.add_column(
            sa.Column("responsible_doctor_id", sa.String(36), nullable=True)
        )
        batch.create_foreign_key(
            "fk_progress_responsible_doctor",
            "doctors",
            ["responsible_doctor_id"],
            ["id"],
        )
    op.create_table(
        "public_code_sequences",
        sa.Column("prefix", sa.String(10), primary_key=True),
        sa.Column("value", sa.Integer(), nullable=False),
    )
    op.create_table(
        "doctor_qualifications",
        sa.Column(
            "doctor_id", sa.String(36), sa.ForeignKey("doctors.id"), primary_key=True
        ),
        sa.Column(
            "service_point_id",
            sa.String(36),
            sa.ForeignKey("service_points.id"),
            primary_key=True,
        ),
    )
    op.create_table(
        "profile_change_requests",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column(
            "account_id", sa.String(36), sa.ForeignKey("accounts.id"), nullable=False
        ),
        sa.Column("changes", sa.JSON(), nullable=False),
        sa.Column("original", sa.JSON(), nullable=False),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column(
            "pending_account_id",
            sa.String(36),
            sa.ForeignKey("accounts.id"),
            unique=True,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("reviewed_at", sa.DateTime(timezone=True)),
        sa.Column("reviewed_by_id", sa.String(36), sa.ForeignKey("accounts.id")),
        sa.Column("review_note", sa.String(1000)),
    )
    db = op.get_bind()
    db.execute(
        sa.text(
            "UPDATE visit_progress SET responsible_doctor_id=performed_by_id WHERE performed_by_id IN (SELECT id FROM doctors)"
        )
    )
    for role, prefix in (("DOCTOR", "BS"), ("COORDINATOR", "DPS")):
        rows = db.execute(
            sa.text("SELECT id FROM accounts WHERE role=:role ORDER BY created_at, id"),
            {"role": role},
        ).all()
        for index, row in enumerate(rows, 1):
            db.execute(
                sa.text("UPDATE accounts SET public_code=:code WHERE id=:id"),
                {"code": f"{prefix}{index}", "id": row.id},
            )
        db.execute(
            sa.text(
                "INSERT INTO public_code_sequences(prefix, value) VALUES (:prefix, :value)"
            ),
            {"prefix": prefix, "value": len(rows)},
        )
    patients = db.execute(
        sa.text("SELECT id, account_id FROM patients ORDER BY created_at, id")
    ).all()
    for index, row in enumerate(patients, 1):
        data = {"code": f"ID{index}", "id": row.id}
        db.execute(sa.text("UPDATE patients SET public_code=:code WHERE id=:id"), data)
        if row.account_id:
            db.execute(
                sa.text("UPDATE accounts SET public_code=:code WHERE id=:id"),
                {**data, "id": row.account_id},
            )
    db.execute(
        sa.text(
            "INSERT INTO public_code_sequences(prefix, value) VALUES ('ID', :value)"
        ),
        {"value": len(patients)},
    )
    # Tài khoản đang chờ tạo được kích hoạt theo quy tắc mới; lưu audit, không sửa nhật ký cũ.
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
    pending = db.execute(
        sa.text(
            "SELECT id FROM accounts WHERE role IN ('DOCTOR','COORDINATOR') AND status='PENDING'"
        )
    ).all()
    for row in pending:
        db.execute(
            logs.insert().values(
                id=str(uuid4()),
                actor_id=None,
                action_type="ACCOUNT_UPDATE",
                target_type="accounts",
                target_id=row.id,
                details={
                    "source": revision,
                    "before": {"status": "PENDING"},
                    "after": {"status": "ACTIVE"},
                },
                created_at=datetime.now(UTC),
            )
        )
    db.execute(
        sa.text(
            "UPDATE accounts SET status='ACTIVE', session_version=session_version+1 WHERE role IN ('DOCTOR','COORDINATOR') AND status='PENDING'"
        )
    )


def downgrade():
    """Gỡ các trường mới; không hoàn tác lịch sử hay trạng thái tài khoản."""
    with op.batch_alter_table("visit_progress") as batch:
        batch.drop_constraint("fk_progress_responsible_doctor", type_="foreignkey")
        batch.drop_column("responsible_doctor_id")
    op.drop_table("profile_change_requests")
    op.drop_table("doctor_qualifications")
    op.drop_table("public_code_sequences")
    op.drop_column("doctors", "degree_name")
    for table in ("patients", "accounts"):
        op.drop_index(f"uq_{table}_public_code", table_name=table)
        op.drop_column(table, "public_code")
