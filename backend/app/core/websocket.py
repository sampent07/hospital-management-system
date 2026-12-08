import asyncio
import uuid
from typing import Any, Dict, List, Optional

from fastapi import WebSocket

from app.core.database import get_utc_now


class ConnectionManager:
    """Quản lý các kết nối WebSocket thời gian thực."""

    def __init__(self):
        # Lưu các kết nối đang hoạt động
        self.active_connections: List[WebSocket] = []
        self._loop: Optional[asyncio.AbstractEventLoop] = None

    async def connect(self, websocket: WebSocket):
        self._loop = asyncio.get_running_loop()
        await websocket.accept()
        self.active_connections.append(websocket)

    def disconnect(self, websocket: WebSocket):
        if websocket in self.active_connections:
            self.active_connections.remove(websocket)

    async def broadcast_event(self, event_type: str, payload: Dict[str, Any]):
        """Phát sự kiện thời gian thực theo đúng chuẩn quy định trong backend/AGENTS.md.

        Tên sự kiện: đối_tượng.hành_động (ví dụ: queue.updated, notification.created)
        """
        event_message = {
            "event_id": str(uuid.uuid4()),
            "event_type": event_type,
            "occurred_at": get_utc_now().isoformat(),
            "payload": payload,
        }

        disconnected = []
        for connection in self.active_connections:
            try:
                await connection.send_json(event_message)
            except Exception:
                disconnected.append(connection)

        for dead_conn in disconnected:
            self.disconnect(dead_conn)

    def schedule_broadcast(self, event_type: str, payload: Dict[str, Any]) -> None:
        """Phát sự kiện không chặn luồng từ cả ngữ cảnh đồng bộ lẫn bất đồng bộ."""
        if not self.active_connections:
            return
        try:
            running_loop = asyncio.get_running_loop()
            running_loop.create_task(self.broadcast_event(event_type, payload))
            return
        except RuntimeError:
            pass

        if self._loop and self._loop.is_running():
            self._loop.call_soon_threadsafe(
                asyncio.create_task,
                self.broadcast_event(event_type, payload),
            )


ws_manager = ConnectionManager()
