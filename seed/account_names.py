"""Đổi tên đăng nhập dữ liệu mẫu theo họ tên, giữ liên kết seed bằng ID bất biến."""

import hashlib
import re
import sys
import unicodedata
from pathlib import Path
from uuid import uuid4

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

from app.models import Account, SystemLog

MAX_USERNAME_LENGTH = 50
ACCOUNT_ROLES = ("DOCTOR", "COORDINATOR", "PATIENT")
RENAME_ACTION = "ACCOUNT_USERNAME_RENAME"


def _matches_name(username, base):
    suffix = re.search(r"\.\d+$", username)
    return username == base or bool(
        suffix
        and username
        == base[: MAX_USERNAME_LENGTH - len(suffix[0])].rstrip(".") + suffix[0]
    )


def username_base(full_name):
    """Chuyển họ tên thành tên đăng nhập không dấu, bỏ chức danh và nhãn mẫu cuối."""
    name = full_name.casefold().replace("đ", "d")
    name = "".join(
        c for c in unicodedata.normalize("NFKD", name) if not unicodedata.combining(c)
    )
    name = re.sub(r"\s*[·–—]\s*mau(?:\s+\d+)?\s*$", "", name)
    name = re.sub(r"^(?:bs\.?|bac si|dieu phoi vien|dieu phoi|benh nhan)\s+", "", name)
    name = re.sub(r"[^a-z0-9]+", ".", name).strip(".")
    return (name or "tai.khoan")[:MAX_USERNAME_LENGTH].rstrip(".")


def find_seed_account(db, original_username):
    """Tìm tài khoản seed đã đổi tên qua audit; không dùng tên cũ để đăng nhập."""
    current = db.query(Account).filter_by(username=original_username).first()
    if current:
        return current
    digest = hashlib.sha256(original_username.encode()).hexdigest()
    record = (
        db.query(SystemLog)
        .filter(
            SystemLog.action_type == RENAME_ACTION,
            SystemLog.details["previous_username_sha256"].as_string() == digest,
        )
        .order_by(SystemLog.created_at.desc())
        .first()
    )
    return db.get(Account, record.target_id) if record else None


def rename_account_usernames(db, actor_id):
    """Lập tên duy nhất theo họ tên và cập nhật cùng audit; caller quản lý transaction."""
    actor = db.get(Account, actor_id)
    if not actor or actor.role != "SYSTEM_ADMIN" or actor.status != "ACTIVE":
        raise ValueError("Cần Admin đang hoạt động để đổi tên đăng nhập mẫu.")
    accounts = db.query(Account).order_by(Account.created_at, Account.id).all()
    targets = [a for a in accounts if a.role in ACCOUNT_ROLES]
    bases = {a.id: username_base(a.full_name) for a in targets}
    stable = {a.id for a in targets if _matches_name(a.username, bases[a.id])}
    used = {
        a.username.casefold()
        for a in accounts
        if a.role not in ACCOUNT_ROLES or a.id in stable
    }
    changes = []
    for account in targets:
        if account.id in stable:
            continue
        base = bases[account.id]
        candidate, suffix = base, 2
        while candidate.casefold() in used:
            tail = f".{suffix}"
            candidate = base[: MAX_USERNAME_LENGTH - len(tail)].rstrip(".") + tail
            suffix += 1
        used.add(candidate.casefold())
        changes.append(
            {
                "id": account.id,
                "public_code": account.public_code,
                "role": account.role,
                "full_name": account.full_name,
                "previous_username": account.username,
                "username": candidate,
            }
        )
        account.username = "rename-" + uuid4().hex
    # Tên tạm tránh vi phạm UNIQUE khi hai tài khoản hoán đổi tên trong cùng lần đổi.
    db.flush()
    by_id = {a.id: a for a in targets}
    for change in changes:
        by_id[change["id"]].username = change["username"]
        db.add(
            SystemLog(
                actor_id=actor_id,
                action_type=RENAME_ACTION,
                target_type="accounts",
                target_id=change["id"],
                details={
                    "fields": ["username"],
                    "source": "name_based_sample_usernames",
                    "previous_username_sha256": hashlib.sha256(
                        change["previous_username"].encode()
                    ).hexdigest(),
                },
            )
        )
    db.flush()
    return changes


if __name__ == "__main__":
    import csv
    from datetime import UTC, datetime

    from app.core.database import SessionLocal

    with SessionLocal.begin() as db:
        actor = (
            db.query(Account).filter_by(role="SYSTEM_ADMIN", status="ACTIVE").first()
        )
        if actor is None:
            raise ValueError("Chưa có Admin đang hoạt động.")
        changes = rename_account_usernames(db, actor.id)
    destination = Path(__file__).resolve().parents[1] / ".qa-admin.local"
    destination.mkdir(exist_ok=True)
    if changes:
        path = destination / f"account-usernames-{datetime.now(UTC):%Y%m%dT%H%M%SZ}.csv"
        with path.open("w", encoding="utf-8-sig", newline="") as output:
            writer = csv.DictWriter(output, fieldnames=list(changes[0]))
            writer.writeheader()
            writer.writerows(changes)
    print(f"Renamed accounts: {len(changes)}")
