from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, ConfigDict, Field


class NotificationResponse(BaseModel):
    """Dữ liệu thông báo trả về cho giao diện chuông thông báo và xem chi tiết."""

    model_config = ConfigDict(from_attributes=True, populate_by_name=True)

    id: str
    recipient_account_id: str
    notification_type: str
    title: str
    content: str
    severity: str
    channel: str
    status: str
    is_read: bool
    read_at: Optional[datetime] = None
    related_entity_type: Optional[str] = None
    related_entity_id: Optional[str] = None
    metadata: Dict[str, Any] = Field(default_factory=dict, validation_alias="metadata_json")
    created_at: datetime


class NotificationListResponse(BaseModel):
    """Danh sách thông báo có phân trang và số lượng chưa đọc."""

    items: List[NotificationResponse]
    total: int
    unread_count: int
    limit: int
    offset: int


class UnreadCountResponse(BaseModel):
    """Số lượng thông báo chưa đọc của tài khoản hiện tại."""

    unread_count: int


class MarkAllReadResponse(BaseModel):
    """Kết quả đánh dấu đã đọc toàn bộ thông báo."""

    updated_count: int
