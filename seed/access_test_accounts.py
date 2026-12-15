"""Tạo ba tài khoản mẫu để thử khóa/mở; không thay mật khẩu tài khoản đã tồn tại."""

import getpass
import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.database import SessionLocal
from app.models import Account
from app.schemas.admin import AccountCreate
from app.schemas.auth import RegisterPatientRequest
from app.services.admin_service import AdminService
from app.services.auth_service import AuthService

from seed.account_names import find_seed_account


def create_access_test_accounts(password):
    """Nhận mật khẩu mẫu, tạo bác sĩ/điều phối viên/bệnh nhân nếu thiếu; trả tên mới, lỗi nếu thiếu Admin."""
    created = []
    with SessionLocal() as db:
        actor = (
            db.query(Account).filter_by(role="SYSTEM_ADMIN", status="ACTIVE").first()
        )
        if actor is None:
            raise ValueError("Cần có Admin đang hoạt động trước khi tạo tài khoản thử.")
        if not find_seed_account(db, "doctor-lock-test"):
            AdminService(db).create_account(
                AccountCreate(
                    username="doctor-lock-test",
                    password=password,
                    full_name="Bác sĩ mẫu kiểm thử khóa",
                    role="DOCTOR",
                    license_number="DEMO-LOCK-TEST",
                ),
                actor.id,
            )
            created.append("doctor-lock-test")
        if not find_seed_account(db, "dps.le.minh.khang.test"):
            AdminService(db).create_account(
                AccountCreate(
                    username="dps.le.minh.khang.test",
                    password=password,
                    full_name="Lê Minh Khang",
                    role="COORDINATOR",
                ),
                actor.id,
            )
            created.append("dps.le.minh.khang.test")
        if not find_seed_account(db, "patient-lock-test"):
            AuthService(db).register_patient(
                RegisterPatientRequest(
                    username="patient-lock-test",
                    password=password,
                    full_name="Bệnh nhân mẫu kiểm thử khóa",
                    date_of_birth=date(2000, 1, 1),
                    gender="OTHER",
                    phone_number="DEMO-LOCK-TEST",
                )
            )
            created.append("patient-lock-test")
    return created


if __name__ == "__main__":
    created = create_access_test_accounts(
        getpass.getpass("Mật khẩu cho tài khoản thử mới (ít nhất 12 ký tự): ")
    )
    print(
        "Tài khoản mới: " + (", ".join(created) or "không có; tài khoản cũ giữ nguyên")
    )
