import logging
from collections.abc import Iterable
from typing import Any

from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.database import get_utc_now
from app.core.exceptions import ResourceNotFound
from app.core.websocket import ws_manager
from app.models.clinical import Notification
from app.repositories.notifications_repository import NotificationsRepository
from app.schemas.notifications import (
    MarkAllReadResponse,
    NotificationListResponse,
    NotificationResponse,
    UnreadCountResponse,
)

logger = logging.getLogger("notifications")


class NotificationsService:
    """Dịch vụ quản lý và phát thông báo nghiệp vụ theo thời gian thực."""

    def __init__(self, db: Session):
        self.db = db
        self.repo = NotificationsRepository(db)

    def list_notifications(
        self,
        account_id: str,
        unread_only: bool = False,
        notification_type: str | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> NotificationListResponse:
        """Lấy danh sách thông báo phân trang và số chưa đọc cho tài khoản hiện tại.

        Args:
            account_id: ID tài khoản người nhận đang đăng nhập.
            unread_only: Chỉ lọc thông báo chưa đọc nếu True.
            notification_type: Lọc theo mã loại thông báo nếu có.
            limit: Số lượng phần tử tối đa mỗi trang.
            offset: Vị trí bắt đầu phân trang.

        Returns:
            NotificationListResponse chứa danh sách, tổng số và số chưa đọc.
        """
        items = self.repo.list_for_account(
            account_id=account_id,
            unread_only=unread_only,
            notification_type=notification_type,
            limit=limit,
            offset=offset,
        )
        total = self.repo.count_for_account(
            account_id=account_id,
            unread_only=unread_only,
            notification_type=notification_type,
        )
        unread_count = self.repo.count_unread(account_id)
        return NotificationListResponse(
            items=[NotificationResponse.model_validate(item) for item in items],
            total=total,
            unread_count=unread_count,
            limit=limit,
            offset=offset,
        )

    def get_unread_count(self, account_id: str) -> UnreadCountResponse:
        """Lấy số thông báo chưa đọc của tài khoản hiện tại."""
        return UnreadCountResponse(unread_count=self.repo.count_unread(account_id))

    def get_notification_detail(
        self, notification_id: str, account_id: str
    ) -> NotificationResponse:
        """Lấy thông tin chi tiết một thông báo thuộc về tài khoản hiện tại.

        Raises:
            ResourceNotFound: nếu thông báo không tồn tại hoặc thuộc người khác.
        """
        item = self.repo.get_by_id_for_account(notification_id, account_id)
        if not item:
            raise ResourceNotFound("Notification", notification_id)
        return NotificationResponse.model_validate(item)

    def mark_as_read(
        self, notification_id: str, account_id: str
    ) -> NotificationResponse:
        """Đánh dấu một thông báo là đã đọc.

        Raises:
            ResourceNotFound: nếu thông báo không tồn tại hoặc thuộc người khác.
        """
        item = self.repo.get_by_id_for_account(notification_id, account_id)
        if not item:
            raise ResourceNotFound("Notification", notification_id)
        if not item.is_read:
            item.is_read = True
            item.read_at = get_utc_now()
            self.db.commit()
            self.db.refresh(item)
        return NotificationResponse.model_validate(item)

    def mark_all_as_read(self, account_id: str) -> MarkAllReadResponse:
        """Đánh dấu tất cả thông báo chưa đọc của tài khoản là đã đọc."""
        updated = self.repo.mark_all_as_read(account_id, get_utc_now())
        self.db.commit()
        return MarkAllReadResponse(updated_count=updated)

    def dispatch_notifications(
        self,
        recipient_account_ids: Iterable[str],
        notification_type: str,
        title: str,
        content: str,
        severity: str = "INFO",
        channel: str = "IN_APP",
        related_entity_type: str | None = None,
        related_entity_id: str | None = None,
        metadata: dict[str, Any] | None = None,
    ) -> list[Notification]:
        """Tạo thông báo sau khi nghiệp vụ chính đã commit và phát sự kiện WebSocket.

        Lỗi phát thông báo được ghi log và không làm hỏng nghiệp vụ chính (backend/AGENTS.md).
        """
        unique_recipients = list(
            dict.fromkeys(acc_id for acc_id in recipient_account_ids if acc_id)
        )
        if not unique_recipients:
            return []

        created_items: list[Notification] = []
        try:
            for recipient_id in unique_recipients:
                created_items.append(
                    self.repo.create_notification(
                        recipient_account_id=recipient_id,
                        notification_type=notification_type,
                        title=title,
                        content=content,
                        severity=severity,
                        channel=channel,
                        related_entity_type=related_entity_type,
                        related_entity_id=related_entity_id,
                        metadata_json=metadata or {},
                    )
                )
            self.db.commit()
            for item in created_items:
                self.db.refresh(item)
        except SQLAlchemyError as exc:
            self.db.rollback()
            logger.warning(
                "Không thể lưu thông báo %s: %s", notification_type, type(exc).__name__
            )
            return []

        for item in created_items:
            try:
                ws_manager.schedule_broadcast(
                    "notification.created",
                    {
                        "notification_id": item.id,
                        "recipient_account_id": item.recipient_account_id,
                        "notification_type": item.notification_type,
                        "title": item.title,
                        "severity": item.severity,
                        "is_read": item.is_read,
                        "created_at": item.created_at.isoformat(),
                    },
                )
            except RuntimeError as exc:
                logger.warning(
                    "Không thể phát WebSocket thông báo %s: %s",
                    item.id,
                    type(exc).__name__,
                )

        return created_items

    def role_recipients(
        self, roles: list[str], exclude_ids: list[str] | None = None
    ) -> list[str]:
        """Lấy danh sách tài khoản đang hoạt động theo vai trò, loại trừ danh sách chỉ định."""
        excluded = set(exclude_ids or [])
        return [
            acc_id
            for acc_id in self.repo.get_active_account_ids_by_roles(roles)
            if acc_id not in excluded
        ]

    def service_point_staff_recipients(
        self, service_point_id: str | None, exclude_ids: list[str] | None = None
    ) -> list[str]:
        """Lấy nhân viên phụ trách điểm dịch vụ, loại trừ người tự thao tác nếu cần."""
        if not service_point_id:
            return []
        excluded = set(exclude_ids or [])
        return [
            acc_id
            for acc_id in self.repo.get_staff_ids_for_service_point(service_point_id)
            if acc_id not in excluded
        ]
