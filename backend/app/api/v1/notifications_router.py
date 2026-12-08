from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.permissions import require_any_permission
from app.schemas.notifications import (
    MarkAllReadResponse,
    NotificationListResponse,
    NotificationResponse,
    UnreadCountResponse,
)
from app.services.notifications_service import NotificationsService

router = APIRouter(prefix="/notifications", tags=["Thông báo (Notifications)"])


@router.get(
    "",
    response_model=NotificationListResponse,
    summary="Lấy danh sách thông báo của tài khoản hiện tại",
)
def list_my_notifications(
    unread_only: bool = Query(False, description="Chỉ lấy thông báo chưa đọc"),
    notification_type: Optional[str] = Query(None, description="Lọc theo mã loại thông báo"),
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    payload: dict = Depends(
        require_any_permission("notification:view", "notification:self_view")
    ),
    db: Session = Depends(get_db),
):
    """Trả danh sách thông báo phân trang của tài khoản đang đăng nhập."""
    return NotificationsService(db).list_notifications(
        account_id=payload["sub"],
        unread_only=unread_only,
        notification_type=notification_type,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/unread-count",
    response_model=UnreadCountResponse,
    summary="Đếm số thông báo chưa đọc",
)
def get_unread_count(
    payload: dict = Depends(
        require_any_permission("notification:view", "notification:self_view")
    ),
    db: Session = Depends(get_db),
):
    """Trả số lượng thông báo chưa đọc để hiển thị badge trên biểu tượng chuông."""
    return NotificationsService(db).get_unread_count(payload["sub"])


@router.post(
    "/read-all",
    response_model=MarkAllReadResponse,
    summary="Đánh dấu đã đọc tất cả thông báo",
)
def mark_all_notifications_read(
    payload: dict = Depends(
        require_any_permission("notification:view", "notification:self_view")
    ),
    db: Session = Depends(get_db),
):
    """Đánh dấu toàn bộ thông báo chưa đọc của người dùng là đã đọc."""
    return NotificationsService(db).mark_all_as_read(payload["sub"])


@router.get(
    "/{notification_id}",
    response_model=NotificationResponse,
    summary="Xem chi tiết thông báo và thông tin liên quan",
)
def get_notification_detail(
    notification_id: str,
    payload: dict = Depends(
        require_any_permission("notification:view", "notification:self_view")
    ),
    db: Session = Depends(get_db),
):
    """Trả chi tiết một thông báo của chính người dùng."""
    return NotificationsService(db).get_notification_detail(
        notification_id=notification_id,
        account_id=payload["sub"],
    )


@router.post(
    "/{notification_id}/read",
    response_model=NotificationResponse,
    summary="Đánh dấu một thông báo đã đọc",
)
@router.put(
    "/{notification_id}/read",
    response_model=NotificationResponse,
    summary="Đánh dấu một thông báo đã đọc (PUT alias)",
)
def mark_notification_read(
    notification_id: str,
    payload: dict = Depends(
        require_any_permission("notification:view", "notification:self_view")
    ),
    db: Session = Depends(get_db),
):
    """Đánh dấu đã đọc một thông báo thuộc về người dùng."""
    return NotificationsService(db).mark_as_read(
        notification_id=notification_id,
        account_id=payload["sub"],
    )
