import uuid
import asyncio
import logging
from concurrent.futures import Future
from typing import Any

from fastapi import HTTPException, WebSocket, WebSocketDisconnect

from app.core.database import get_utc_now
from app.core.exceptions import AppException

logger = logging.getLogger(__name__)


class ConnectionManager:
    """Quản lý các kết nối WebSocket theo từng cổng người dùng."""

    def __init__(self):
        self.staff_connections: dict[WebSocket, str] = {}
        self.patient_connections: dict[WebSocket, tuple[str, str]] = {}
        self.notification_connections: dict[WebSocket, str] = {}
        self.admin_connections: dict[WebSocket, str] = {}
        self._event_loop: asyncio.AbstractEventLoop | None = None

    def bind_event_loop(self, event_loop: asyncio.AbstractEventLoop) -> None:
        self._event_loop = event_loop

    def schedule_broadcast(self, event_type: str, payload: dict[str, Any]) -> None:
        """Schedule a broadcast from synchronous services running in worker threads."""
        event_loop = self._event_loop
        if event_loop is None or event_loop.is_closed():
            logger.warning("Skipping WebSocket broadcast without an active event loop: %s", event_type)
            return

        future: Future = asyncio.run_coroutine_threadsafe(
            self.broadcast_event(event_type, payload), event_loop
        )

        def log_broadcast_failure(done: Future) -> None:
            try:
                done.result()
            except Exception:
                logger.exception("WebSocket broadcast failed: %s", event_type)

        future.add_done_callback(log_broadcast_failure)

    @staticmethod
    def require_staff_queue_access(token: str) -> None:
        """Từ chối token không hợp lệ hoặc tài khoản không có quyền xem hàng đợi."""
        from app.core.database import SessionLocal
        from app.core.permissions import require_permission, validate_account_token

        with SessionLocal() as db:
            payload, _ = validate_account_token(token, db)
            require_permission("queue:view")(payload)

    async def connect_patient(self, websocket: WebSocket, account_id: str, visit_id: str):
        """Đăng ký kênh chỉ nhận sự kiện tổng hợp hoặc thuộc lượt khám đã xác thực."""
        await websocket.accept()
        self.patient_connections[websocket] = (account_id, visit_id)

    async def connect_notifications(self, websocket: WebSocket, account_id: str):
        """Đăng ký kênh thông báo riêng tư cho một tài khoản đã xác thực."""
        await websocket.accept()
        self.notification_connections[websocket] = account_id

    def disconnect(self, websocket: WebSocket):
        self.staff_connections.pop(websocket, None)
        self.patient_connections.pop(websocket, None)
        self.notification_connections.pop(websocket, None)
        self.admin_connections.pop(websocket, None)

    async def broadcast_event(self, event_type: str, payload: dict[str, Any]):
        """Gửi sự kiện nghiệp vụ tới nhân viên và người bệnh có liên quan."""
        event_message = {
            "event_id": str(uuid.uuid4()),
            "event_type": event_type,
            "occurred_at": get_utc_now().isoformat(),
            "payload": payload,
        }

        if event_type == "notification.created":
            recipient_id = payload.get("recipient_account_id")
            disconnected_notifications = []
            for connection, account_id in list(self.notification_connections.items()):
                if account_id != recipient_id:
                    continue
                try:
                    await connection.send_json(event_message)
                except (RuntimeError, WebSocketDisconnect, OSError):
                    disconnected_notifications.append(connection)
            for connection in disconnected_notifications:
                self.disconnect(connection)
            return

        for connection, token in list(self.staff_connections.items()):
            try:
                self.require_staff_queue_access(token)
                await connection.send_json(event_message)
            except (HTTPException, AppException):
                self.disconnect(connection)
                try:
                    await connection.close(code=1008)
                except (RuntimeError, WebSocketDisconnect, OSError):
                    pass
            except (RuntimeError, WebSocketDisconnect, OSError):
                self.disconnect(connection)

        await self.broadcast_admin_event(event_type)

        disconnected_patients = []
        for connection, (_, visit_id) in list(self.patient_connections.items()):
            if event_type != "queue.updated" and payload.get("visit_id") != visit_id:
                continue
            try:
                await connection.send_json(event_message)
            except (RuntimeError, WebSocketDisconnect, OSError):
                disconnected_patients.append(connection)
        for connection in disconnected_patients:
            self.disconnect(connection)

    async def broadcast_admin_event(self, event_type: str):
        """Gửi tín hiệu làm mới tới Admin đã xác thực, không kèm dữ liệu nghiệp vụ."""
        from app.core.database import SessionLocal
        from app.core.permissions import get_current_user_payload, require_permission

        for connection, token in list(self.admin_connections.items()):
            try:
                with SessionLocal() as db:
                    payload = get_current_user_payload(token, db)
                    require_permission("dashboard:view")(payload)
                await connection.send_json(
                    {
                        "event_id": str(uuid.uuid4()),
                        "event_type": event_type,
                        "occurred_at": get_utc_now().isoformat(),
                        "payload": {},
                    }
                )
            except (
                HTTPException,
                AppException,
                RuntimeError,
                WebSocketDisconnect,
                OSError,
            ):
                self.disconnect(connection)
                try:
                    await connection.close(code=1008)
                except (RuntimeError, WebSocketDisconnect, OSError):
                    pass


ws_manager = ConnectionManager()
