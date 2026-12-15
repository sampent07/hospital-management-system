"""Nạp seed nguyên tử; schema phải được chuẩn bị bằng Alembic trước."""

import json
import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

from app.core.database import SessionLocal
from app.core.security import get_password_hash
from app.models import (
    Account,
    Doctor,
    ExamService,
    Package,
    PackageServiceItem,
    PackageTier,
    Patient,
    ServicePoint,
    StaffMember,
    SystemLog,
)


def insert_catalog(db, model, rows):
    """Thêm bản ghi thiếu theo ID; xung đột mã sẽ rollback cả lần nạp."""
    for row in rows:
        if db.get(model, row["id"]) is None:
            db.add(model(**row))
    db.flush()


def insert_packages(db, rows):
    """Tạo gói cùng dịch vụ, không sửa gói đã tồn tại hoặc JSON đầu vào."""
    for original in rows:
        if db.get(Package, original["id"]) is not None:
            continue
        row = dict(original)
        services = row.pop("services", [])
        package = Package(**row)
        db.add(package)
        db.flush()
        db.add_all(
            [
                PackageServiceItem(
                    package_id=package.id, exam_service_id=service_id, is_mandatory=True
                )
                for service_id in dict.fromkeys(services)
            ]
        )
    db.flush()


def insert_accounts(db, rows):
    """Tạo tài khoản thiếu và hồ sơ; không đổi mật khẩu tài khoản có sẵn."""
    for original in rows:
        if db.get(Account, original["id"]) is not None:
            continue
        row = dict(original)
        password = row.pop("password")
        specialty = row.pop("specialty", None)
        license_number = row.pop("license_number", None)
        if row["role"] == "ADMIN":
            row["role"] = "SYSTEM_ADMIN"
        account = Account(hashed_password=get_password_hash(password), **row)
        db.add(account)
        db.flush()
        if account.role in {
            "DOCTOR",
            "COORDINATOR",
            "SYSTEM_ADMIN",
            "HOSPITAL_MANAGER",
        }:
            db.add(StaffMember(id=account.id, staff_type=account.role))
            db.flush()
            if account.role == "DOCTOR":
                db.add(
                    Doctor(
                        id=account.id,
                        specialty=specialty or "Đa khoa",
                        license_number=license_number or "CCHN-001",
                    )
                )
        db.add(
            SystemLog(
                actor_id=account.id,
                action_type="ACCOUNT_CREATE",
                target_type="accounts",
                target_id=account.id,
                details={"source": "shared_seed", "role": account.role},
            )
        )
    db.flush()


def load_seed_data(seed_file=None, session_factory=None):
    """Nạp JSON trong một transaction; lỗi dữ liệu hoàn tác toàn bộ lần nạp.

    Nhận đường dẫn và session factory tùy chọn để kiểm thử độc lập. Không tạo schema,
    không ghi đè tài khoản/danh mục hiện có và không in mật khẩu.
    """
    source = (
        Path(seed_file) if seed_file else Path(__file__).with_name("seed_data.json")
    )
    data = json.loads(source.read_text(encoding="utf-8"))
    factory = session_factory or SessionLocal
    with factory() as db, db.begin():
        insert_catalog(db, ServicePoint, data["service_points"])
        insert_catalog(db, ExamService, data["exam_services"])
        insert_catalog(db, PackageTier, data["package_tiers"])
        insert_packages(db, data["packages"])
        insert_accounts(db, data["accounts"])
        patients = [
            dict(row, date_of_birth=date.fromisoformat(row["date_of_birth"]))
            for row in data["patients"]
        ]
        insert_catalog(db, Patient, patients)
    print("Nạp dữ liệu mẫu thành công; giữ nguyên các bản ghi đã có.")


if __name__ == "__main__":
    load_seed_data()
