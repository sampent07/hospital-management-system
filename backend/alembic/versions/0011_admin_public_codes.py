"""Cấp mã quản trị cho tra cứu người thực hiện/đối tượng nhật ký."""

import sqlalchemy as sa

from alembic import op

revision = "0011_admin_public_codes"
down_revision = "0010_system_log_codes"
branch_labels = None
depends_on = None


def upgrade():
    """Điền mã còn thiếu trong cột hiện có, không đổi vai trò hoặc quyền."""
    connection = op.get_bind()
    value = connection.execute(
        sa.text("SELECT value FROM public_code_sequences WHERE prefix='AD'")
    ).scalar()
    if value is None:
        value = 0
        connection.execute(
            sa.text("INSERT INTO public_code_sequences(prefix,value) VALUES ('AD',0)")
        )
    ids = (
        connection.execute(
            sa.text(
                "SELECT id FROM accounts WHERE role='ADMIN' AND public_code IS NULL ORDER BY created_at,id"
            )
        )
        .scalars()
        .all()
    )
    for account_id in ids:
        while True:
            value += 1
            code = f"AD{value}"
            if not connection.execute(
                sa.text("SELECT id FROM accounts WHERE public_code=:code"),
                {"code": code},
            ).first():
                break
        connection.execute(
            sa.text("UPDATE accounts SET public_code=:code WHERE id=:id"),
            {"code": code, "id": account_id},
        )
    connection.execute(
        sa.text("UPDATE public_code_sequences SET value=:value WHERE prefix='AD'"),
        {"value": value},
    )


def downgrade():
    """Giữ mã đã cấp vì được dùng cho tra cứu lịch sử."""
