"""Đặt mật khẩu thử cho dữ liệu mẫu theo yêu cầu; giữ trạng thái và quyền hiện tại."""

import getpass
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

from app.core.security import get_password_hash
from app.models import Account, SystemLog


def reset_demo_passwords(db, password, actor_id):
    """Nhận phiên DB/mật khẩu/Admin; đổi tài khoản mẫu, thu hồi phiên, trả số lượng."""
    actor = db.get(Account, actor_id)
    if actor is None or actor.role != "SYSTEM_ADMIN" or actor.status != "ACTIVE":
        raise ValueError("Cần Admin đang hoạt động.")
    if len(password) < 8 or len(password.encode("utf-8")) > 72:
        raise ValueError("Mật khẩu thử cần từ 8 ký tự đến 72 byte UTF-8.")
    accounts = (
        db.query(Account)
        .filter(Account.role.in_(["DOCTOR", "COORDINATOR", "PATIENT"]))
        .all()
    )
    # Mật khẩu dùng chung chỉ cho bộ dữ liệu mẫu đã được người dùng yêu cầu đặt lại.
    hashed = get_password_hash(password)
    for account in accounts:
        account.hashed_password = hashed
        account.session_version += 1
        db.add(
            SystemLog(
                actor_id=actor_id,
                action_type="DEMO_PASSWORD_RESET",
                target_type="accounts",
                target_id=account.id,
                details={"sample_data_only": True, "sessions_revoked": True},
            )
        )
    db.flush()
    return len(accounts)


if __name__ == "__main__":
    from app.core.database import SessionLocal

    password = getpass.getpass(
        "Mật khẩu mới cho toàn bộ tài khoản mẫu (không gồm Admin): "
    )
    with SessionLocal.begin() as db:
        actor = (
            db.query(Account).filter_by(role="SYSTEM_ADMIN", status="ACTIVE").first()
        )
        if actor is None:
            raise ValueError("Cần Admin đang hoạt động.")
        print(
            f"Đã đổi mật khẩu {reset_demo_passwords(db, password, actor.id)} tài khoản mẫu."
        )
