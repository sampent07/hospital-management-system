import asyncio
import uuid

from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.api import api_router
from app.core.config import settings
from app.core.exceptions import AppException, app_exception_handler
from app.core.websocket import ws_manager

# Schema được quản lý bởi Alembic; khởi động API không tự thay đổi CSDL.

app = FastAPI(
    title=settings.PROJECT_NAME,
    openapi_url=f"{settings.API_V1_STR}/openapi.json",
    docs_url=f"{settings.API_V1_STR}/docs",
    redoc_url=f"{settings.API_V1_STR}/redoc",
    description="Hệ thống điều phối khám chữa bệnh thông minh (Smart OPD Orchestration Platform)",
    version="1.0.0",
)

# Cấu hình CORS
if settings.BACKEND_CORS_ORIGINS:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.BACKEND_CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )


# Đăng ký Exception Handler toàn cục
async def handle_app_exception(request: Request, exc: Exception):
    """Đưa ngoại lệ nghiệp vụ qua handler chuẩn sau khi FastAPI phân loại."""
    if not isinstance(exc, AppException):
        raise exc
    return await app_exception_handler(request, exc)


app.add_exception_handler(AppException, handle_app_exception)

# Đăng ký Router API v1
app.include_router(api_router, prefix=settings.API_V1_STR)

WS_AUTH_TIMEOUT_SECONDS = 10


@app.websocket("/ws/admin")
async def admin_events(websocket: WebSocket):
    """Xác thực Admin bằng khung đầu tiên; gửi sự kiện không chứa dữ liệu cá nhân."""
    from app.core.database import SessionLocal
    from app.core.permissions import get_current_user_payload, require_permission

    await websocket.accept()
    try:
        message = await asyncio.wait_for(
            websocket.receive_json(), WS_AUTH_TIMEOUT_SECONDS
        )
        if not isinstance(message, dict) or not isinstance(message.get("token"), str):
            raise TypeError("Invalid authentication frame")
        token = message.get("token", "")
        with SessionLocal() as db:
            payload = get_current_user_payload(token, db)
            require_permission("admin:access")(payload)
        ws_manager.admin_connections[websocket] = token
        from app.core.database import get_utc_now

        await websocket.send_json(
            {
                "event_id": str(uuid.uuid4()),
                "event_type": "admin.connected",
                "occurred_at": get_utc_now().isoformat(),
                "payload": {},
            }
        )
        while True:
            await websocket.receive_text()
    except (TimeoutError, HTTPException, AppException, ValueError, TypeError):
        await websocket.close(code=1008)
    except WebSocketDisconnect:
        pass
    finally:
        ws_manager.admin_connections.pop(websocket, None)


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    """Kênh WebSocket thời gian thực thông báo trạng thái hàng đợi và lộ trình."""
    await ws_manager.connect(websocket)
    try:
        while True:
            # Nhận ping/heartbeat từ client
            await websocket.receive_text()
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)
    except (RuntimeError, OSError):
        ws_manager.disconnect(websocket)


@app.get("/")
def root():
    return {
        "message": "Chào mừng đến với Smart OPD Orchestration Platform API",
        "docs": f"{settings.API_V1_STR}/docs",
        "health": f"{settings.API_V1_STR}/health",
    }
