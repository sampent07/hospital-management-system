"""Thông báo trong ứng dụng, luôn giới hạn theo chủ tài khoản."""

from app.core.exceptions import ResourceNotFound
from app.models import Account, Notification
from app.repositories.admin_repository import record_dict


class NotificationRepository:
    def __init__(self, db):
        self.db = db

    def list_for(self, account_id, page, size):
        """Trả trang thông báo và số chưa đọc của đúng người nhận."""
        query = self.db.query(Notification).filter_by(recipient_account_id=account_id)
        return {
            "items": [
                record_dict(r)
                for r in query.order_by(Notification.created_at.desc(), Notification.id)
                .offset((page - 1) * size)
                .limit(size)
            ],
            "total": query.count(),
            "unread_count": query.filter_by(is_read=False).count(),
            "page": page,
            "page_size": size,
        }

    def get_owned(self, notification_id, account_id):
        """Lấy thông báo thuộc chủ tài khoản; lỗi 404 khi thiếu hoặc khác chủ."""
        row = (
            self.db.query(Notification)
            .filter_by(id=notification_id, recipient_account_id=account_id)
            .first()
        )
        if row is None:
            raise ResourceNotFound("Thông báo", notification_id)
        return row

    def add_for_admins(self, content, notification_type="PROFILE_REQUEST"):
        """Thêm thông báo hồ sơ cho Admin đang hoạt động trong transaction hiện tại."""
        self.db.add_all(
            [
                Notification(
                    recipient_account_id=a.id,
                    notification_type=notification_type,
                    content=content,
                )
                for a in self.db.query(Account).filter_by(
                    role="HOSPITAL_MANAGER"
                    if notification_type == "COMPANY_REQUEST"
                    else "SYSTEM_ADMIN",
                    status="ACTIVE",
                )
            ]
        )
