"""Đọc thông báo có kiểm soát chủ sở hữu và nhật ký."""

from app.models import SystemLog
from app.repositories.notification_repository import NotificationRepository


class NotificationService:
    def __init__(self, db):
        self.db = db
        self.repo = NotificationRepository(db)

    def mark_read(self, notification_id, actor_id):
        """Đánh dấu đã đọc; trả kết quả, lỗi nếu không thuộc người thực hiện."""
        try:
            row = self.repo.get_owned(notification_id, actor_id)
            if not row.is_read:
                row.is_read = True
                self.db.add(
                    SystemLog(
                        actor_id=actor_id,
                        action_type="NOTIFICATION_READ",
                        target_type="notifications",
                        target_id=row.id,
                        details={"is_read": True},
                    )
                )
            self.db.commit()
            return {"is_read": True}
        except Exception:
            self.db.rollback()
            raise
