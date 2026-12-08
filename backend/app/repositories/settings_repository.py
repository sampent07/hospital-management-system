"""Đọc cấu hình đã lưu, dùng chung giữa các tiến trình API."""

from app.core.config import settings
from app.core.database import SessionLocal
from app.models.admin import SystemSetting


def configured_value(key: str):
    """Nhận tên cấu hình; trả giá trị DB hoặc mặc định; lỗi CSDL được truyền lên."""
    with SessionLocal() as db:
        row = db.get(SystemSetting, key)
        return row.value if row else getattr(settings, key)
