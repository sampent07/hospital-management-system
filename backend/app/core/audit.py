"""Bảo vệ nhật ký khỏi sửa/xóa qua ORM; migration bảo vệ cả SQL trực tiếp."""

from sqlalchemy import event
from sqlalchemy.orm import Session

from app.core.exceptions import PermissionDenied
from app.models.account import SystemLog
from app.models.admin import SystemLogCode
from app.models.route import RouteDecision
from app.models.staffing import DoctorTransferHistory


@event.listens_for(Session, "before_flush")
def protect_audit(session, flush_context, instances):
    """Chặn thay đổi nhật ký đã lưu; không trả dữ liệu, ném PermissionDenied."""
    for row in session.deleted:
        if isinstance(
            row, (SystemLog, SystemLogCode, RouteDecision, DoctorTransferHistory)
        ):
            raise PermissionDenied("Không được xóa nhật ký bất biến.")
    for row in session.dirty:
        if isinstance(
            row, (SystemLog, SystemLogCode, RouteDecision, DoctorTransferHistory)
        ) and session.is_modified(row):
            raise PermissionDenied("Không được sửa nhật ký bất biến.")
