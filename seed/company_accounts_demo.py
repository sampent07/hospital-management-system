"""Tạo hồ sơ doanh nghiệp mẫu, giữ nguyên tài khoản đã tồn tại. Chạy từ backend."""

import getpass
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from app.core.database import SessionLocal
from app.models import Account
from app.schemas.admin import AccountUpdate, CompanyAccountWrite, ProfileReview
from app.services.admin_service import AdminService
from app.services.company_account_service import CompanyAccountService


def load(password):
    """Nạp bốn trạng thái demo qua service; mật khẩu nhận ngoài code, không ghi log."""
    with SessionLocal() as db:
        actor = (
            db.query(Account).filter_by(role="SYSTEM_ADMIN", status="ACTIVE").first()
        )
        if actor is None:
            raise ValueError("Cần có Admin hoạt động trước khi nạp demo.")
        service = CompanyAccountService(db)
        examples = [
            ("dn.demo.online", "ONLINE", "PENDING"),
            ("dn.demo.offline", "OFFLINE", "PENDING"),
            ("dn.demo.active", "ONLINE", "ACTIVE"),
            ("dn.demo.locked", "OFFLINE", "DISABLED"),
        ]
        for index, (username, source, status) in enumerate(examples, 1):
            existing = db.query(Account).filter_by(username=username).first()
            if existing:
                print(username, existing.status, "(da ton tai, giu nguyen)")
                continue
            data = CompanyAccountWrite(
                username=username,
                password=password,
                name=f"Doanh nghiệp mẫu kiểm thử {index}",
                tax_code=f"998812340{index}",
                contact_person=f"Đại diện mẫu {index}",
                phone_number="0900000001",
                email=f"demo{index}@example.com",
                address="Địa chỉ mẫu dùng kiểm thử",
            )
            result = service.register(data, actor.id if source == "OFFLINE" else None)
            if status != "PENDING":
                service.review(
                    result["id"],
                    ProfileReview(
                        decision="APPROVED",
                        review_note="Đối chiếu hồ sơ mẫu để kiểm thử",
                    ),
                    actor.id,
                )
            if status == "DISABLED":
                account = db.query(Account).filter_by(username=username).one()
                AdminService(db).update_account(
                    account.id,
                    AccountUpdate(
                        role="COMPANY",
                        status="DISABLED",
                        disable_note="Tạm khóa tài khoản mẫu để kiểm thử mở lại",
                    ),
                    actor.id,
                )
            print(username, "ACTIVE / PENDING AUDIT" if status == "PENDING" else status)


if __name__ == "__main__":
    load(
        os.environ.get("OPD_COMPANY_DEMO_PASSWORD")
        or getpass.getpass("Mat khau demo (tu 12 ky tu): ")
    )
