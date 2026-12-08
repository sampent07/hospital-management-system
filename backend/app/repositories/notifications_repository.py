from datetime import datetime
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.models.account import Account
from app.models.clinical import Notification


class NotificationsRepository:
    """Nơi duy nhất thực hiện truy vấn CSDL cho bảng thông báo."""

    def __init__(self, db: Session):
        self.db = db

    def list_for_account(
        self,
        account_id: str,
        unread_only: bool = False,
        notification_type: Optional[str] = None,
        limit: int = 20,
        offset: int = 0,
    ) -> List[Notification]:
        """Lấy danh sách thông báo của một tài khoản theo thứ tự mới nhất trước."""
        query = self.db.query(Notification).filter(
            Notification.recipient_account_id == account_id
        )
        if unread_only:
            query = query.filter(Notification.is_read.is_(False))
        if notification_type:
            query = query.filter(Notification.notification_type == notification_type)
        return (
            query.order_by(Notification.created_at.desc())
            .offset(offset)
            .limit(limit)
            .all()
        )

    def count_for_account(
        self,
        account_id: str,
        unread_only: bool = False,
        notification_type: Optional[str] = None,
    ) -> int:
        """Đếm tổng số thông báo khớp bộ lọc của một tài khoản."""
        query = self.db.query(Notification).filter(
            Notification.recipient_account_id == account_id
        )
        if unread_only:
            query = query.filter(Notification.is_read.is_(False))
        if notification_type:
            query = query.filter(Notification.notification_type == notification_type)
        return query.count()

    def count_unread(self, account_id: str) -> int:
        """Đếm số thông báo chưa đọc của tài khoản."""
        return (
            self.db.query(Notification)
            .filter(
                Notification.recipient_account_id == account_id,
                Notification.is_read.is_(False),
            )
            .count()
        )

    def get_by_id_for_account(
        self, notification_id: str, account_id: str
    ) -> Optional[Notification]:
        """Lấy chi tiết thông báo theo ID, luôn lọc theo chủ sở hữu."""
        return (
            self.db.query(Notification)
            .filter(
                Notification.id == notification_id,
                Notification.recipient_account_id == account_id,
            )
            .first()
        )

    def mark_all_as_read(self, account_id: str, read_at: datetime) -> int:
        """Đánh dấu toàn bộ thông báo chưa đọc của tài khoản là đã đọc."""
        updated = (
            self.db.query(Notification)
            .filter(
                Notification.recipient_account_id == account_id,
                Notification.is_read.is_(False),
            )
            .update(
                {"is_read": True, "read_at": read_at},
                synchronize_session=False,
            )
        )
        return int(updated or 0)

    def create_notification(
        self,
        recipient_account_id: str,
        notification_type: str,
        title: str,
        content: str,
        severity: str = "INFO",
        channel: str = "IN_APP",
        related_entity_type: Optional[str] = None,
        related_entity_id: Optional[str] = None,
        metadata_json: Optional[Dict[str, Any]] = None,
    ) -> Notification:
        """Tạo bản ghi thông báo mới trong session."""
        item = Notification(
            recipient_account_id=recipient_account_id,
            notification_type=notification_type,
            title=title,
            content=content,
            severity=severity,
            channel=channel,
            status="SENT",
            is_read=False,
            related_entity_type=related_entity_type,
            related_entity_id=related_entity_id,
            metadata_json=metadata_json or {},
        )
        self.db.add(item)
        return item

    def get_active_account_ids_by_roles(self, roles: List[str]) -> List[str]:
        """Tìm danh sách ID tài khoản đang hoạt động theo vai trò."""
        rows = (
            self.db.query(Account.id)
            .filter(Account.role.in_(roles), Account.status == "ACTIVE")
            .all()
        )
        return [row[0] for row in rows]

    def get_staff_ids_for_service_point(self, service_point_id: str) -> List[str]:
        """Tìm nhân viên đang hoạt động được phân công tại điểm dịch vụ."""
        rows = (
            self.db.query(Account.id)
            .filter(
                Account.assigned_service_point_id == service_point_id,
                Account.role.in_(["DOCTOR", "COORDINATOR"]),
                Account.status == "ACTIVE",
            )
            .all()
        )
        return [row[0] for row in rows]
