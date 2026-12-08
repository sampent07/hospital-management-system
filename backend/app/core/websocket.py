import uuid
from typing import Any

from fastapi import HTTPException, WebSocket, WebSocketDisconnect

from app.core.database import get_utc_now
from app.core.exceptions import AppException


class ConnectionManager:
    """Quản lý các kết nối WebSocket thời gian thực."""

    def __init__(self):
        # Lưu các kết nối đang hoạt động: {client_id: WebSocket}
        self.active_connections: list[WebSocket] = []
        self.admin_connections: dict[WebSocket, str] = {}

    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.append(websocket)

    def disconnect(self, websocket: WebSocket):
        if websocket in self.active_connections:
            self.active_connections.remove(websocket)

    async def broadcast_event(self, event_type: str, payload: dict[str, Any]):
        """Phát sự kiện thời gian thực theo đúng chuẩn quy định trong BACKEND.md.

        Tên sự kiện: đối_tượng.hành_động (ví dụ: queue.updated, visit_progress.status_changed)
        """
        event_message = {
            "event_id": str(uuid.uuid4()),
            "event_type": event_type,
            "occurred_at": get_utc_now().isoformat(),
            "payload": payload,
        }

        # Gửi tới các client đang kết nối
        disconnected = []
        for connection in self.active_connections:
            try:
                await connection.send_json(event_message)
            except (RuntimeError, WebSocketDisconnect, OSError):
                disconnected.append(connection)

        for dead_conn in disconnected:
            self.disconnect(dead_conn)
        await self.broadcast_admin_event(event_type)

    async def broadcast_admin_event(self, event_type: str):
        """Gửi tín hiệu làm mới cho Admin đã xác thực; không gửi thông tin bệnh nhân."""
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
                self.admin_connections.pop(connection, None)
                try:
                    await connection.close(code=1008)
                except (RuntimeError, WebSocketDisconnect, OSError):
                    continue


ws_manager = ConnectionManager()
