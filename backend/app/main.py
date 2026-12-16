import asyncio
import logging
import uuid
from datetime import timedelta
from contextlib import asynccontextmanager
from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.exc import SQLAlchemyError
from app.core.config import settings
from app.core.exceptions import AppException, app_exception_handler
from app.core.websocket import ws_manager
from app.api.v1.api import api_router
from app.core.security import decode_access_token
from app.core.database import SessionLocal, get_utc_now
import app.models  # Đảm bảo toàn bộ models được nạp vào Base.metadata
from app.models.account import Account
from app.models.customer import Patient
from app.models.visit import Visit, VisitProgress
from app.models.account import SystemLog
from app.services.patient_service import PatientService

logger = logging.getLogger(__name__)
CANCELLED_BATCH_CLEANUP_INTERVAL_SECONDS = 60 * 60
PROGRESS_AUTO_COMPLETE_INTERVAL_SECONDS = 30


def _delete_expired_cancelled_exam_batches() -> int:
    db = SessionLocal()
    try:
        return PatientService(db).delete_expired_cancelled_exam_batches()
    finally:
        db.close()


async def _run_cancelled_batch_cleanup() -> None:
    while True:
        try:
            deleted_count = await asyncio.to_thread(_delete_expired_cancelled_exam_batches)
            if deleted_count:
                logger.info("Deleted %s expired cancelled company exam batches.", deleted_count)
        except SQLAlchemyError:
            logger.exception("Failed to delete expired cancelled company exam batches.")
        await asyncio.sleep(CANCELLED_BATCH_CLEANUP_INTERVAL_SECONDS)


def _auto_complete_expired_progresses() -> list[dict[str, str]]:
    db = SessionLocal()
    try:
        now = get_utc_now()
        cutoff = now - timedelta(seconds=settings.IN_PROGRESS_AUTO_COMPLETE_SECONDS)
        progress_rows = (
            db.query(VisitProgress)
            .filter(
                VisitProgress.status == "IN_PROGRESS",
                VisitProgress.started_at.is_not(None),
                VisitProgress.started_at <= cutoff,
            )
            .with_for_update(skip_locked=True)
            .all()
        )
        if not progress_rows:
            return []

        changed: list[dict[str, str]] = []
        visit_ids = {progress.visit_id for progress in progress_rows}
        for progress in progress_rows:
            progress.status = "COMPLETED"
            progress.completed_at = now
            progress.completion_source = "AUTO_TIMEOUT"
            progress.version += 1
            db.add(SystemLog(
                action_type="AUTO_COMPLETE_TIMEOUT",
                target_type="VISIT_PROGRESS",
                target_id=progress.id,
                details={"visit_id": progress.visit_id, "completion_source": "AUTO_TIMEOUT"},
            ))
            changed.append({"progress_id": progress.id, "visit_id": progress.visit_id,
                            "service_point_id": progress.service_point_id})
        # Phiên làm việc tắt autoflush nên phải ghi cả đợt trước khi đếm bước còn lại.
        db.flush()
        visits = (
            db.query(Visit)
            .filter(Visit.id.in_(visit_ids))
            .order_by(Visit.id)
            .with_for_update()
            .all()
        )
        unfinished_visit_ids = {
            visit_id for (visit_id,) in db.query(VisitProgress.visit_id)
            .filter(
                VisitProgress.visit_id.in_(visit_ids),
                VisitProgress.status.notin_(["COMPLETED", "CANCELLED"]),
            )
            .distinct()
        }
        for visit in visits:
            if visit.status == "IN_PROGRESS" and visit.id not in unfinished_visit_ids:
                visit.status = "COMPLETED"
                visit.completed_at = now
        db.commit()
        return changed
    except Exception:
        db.rollback()
        logger.exception("Failed to auto-complete expired consultation progress.")
        return []
    finally:
        db.close()


async def _run_progress_auto_completion() -> None:
    while True:
        try:
            changes = await asyncio.to_thread(_auto_complete_expired_progresses)
            for change in changes:
                await ws_manager.broadcast_event("visit_progress.status_changed", {
                    **change, "status": "COMPLETED", "completion_source": "AUTO_TIMEOUT",
                })
                await ws_manager.broadcast_event("queue.updated", {
                    "visit_id": change["visit_id"],
                    "service_point_id": change["service_point_id"],
                })
        except Exception:
            logger.exception("Progress auto-completion loop failed.")
        await asyncio.sleep(PROGRESS_AUTO_COMPLETE_INTERVAL_SECONDS)


@asynccontextmanager
async def lifespan(_: FastAPI):
    ws_manager.bind_event_loop(asyncio.get_running_loop())
    cleanup_task = asyncio.create_task(
        _run_cancelled_batch_cleanup(),
        name="cancelled-company-exam-batch-cleanup",
    )
    auto_completion_task = asyncio.create_task(
        _run_progress_auto_completion(), name="visit-progress-auto-completion"
    )
    try:
        yield
    finally:
        cleanup_task.cancel()
        auto_completion_task.cancel()
        try:
            await cleanup_task
        except asyncio.CancelledError:
            pass
        try:
            await auto_completion_task
        except asyncio.CancelledError:
            pass

# Schema được quản lý bởi Alembic; khởi động API không tự thay đổi CSDL.

app = FastAPI(
    title=settings.PROJECT_NAME,
    openapi_url=f"{settings.API_V1_STR}/openapi.json",
    docs_url=f"{settings.API_V1_STR}/docs",
    redoc_url=f"{settings.API_V1_STR}/redoc",
    lifespan=lifespan,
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
app.add_exception_handler(AppException, app_exception_handler)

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
            require_permission("dashboard:view")(payload)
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
    """Xác thực khung đầu tiên trước khi đăng ký nhận sự kiện hàng đợi."""
    await websocket.accept()
    try:
        message = await asyncio.wait_for(websocket.receive_json(), WS_AUTH_TIMEOUT_SECONDS)
        if not isinstance(message, dict) or not isinstance(message.get("token"), str):
            raise TypeError("Invalid authentication frame")
        token = message["token"]
        ws_manager.require_staff_queue_access(token)
        await websocket.send_json({
            "event_id": str(uuid.uuid4()),
            "event_type": "staff.connected",
            "occurred_at": get_utc_now().isoformat(),
            "payload": {},
        })
        ws_manager.staff_connections[websocket] = token
        while True:
            # Nhận ping/heartbeat từ client
            await websocket.receive_text()
    except (TimeoutError, HTTPException, AppException, ValueError, TypeError):
        await websocket.close(code=1008)
    except (WebSocketDisconnect, RuntimeError, OSError):
        pass
    finally:
        ws_manager.disconnect(websocket)


@app.websocket("/ws/notifications")
async def notification_websocket_endpoint(websocket: WebSocket):
    """Realtime notification channel scoped to the authenticated account."""
    token = websocket.query_params.get("token")
    payload = decode_access_token(token) if token else None
    if not payload:
        await websocket.close(code=4401)
        return

    account_id = payload.get("sub")
    db = SessionLocal()
    try:
        account = db.query(Account).filter(
            Account.id == account_id,
            Account.status == "ACTIVE",
        ).first()
        if not account:
            await websocket.close(code=4403)
            return
    finally:
        db.close()

    await ws_manager.connect_notifications(websocket, account_id)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)
    except Exception:
        ws_manager.disconnect(websocket)


@app.websocket("/ws/patient")
async def patient_websocket_endpoint(websocket: WebSocket):
    """Kênh realtime của bệnh nhân; chỉ nhận queue tổng hợp và lượt khám sở hữu."""
    token = websocket.query_params.get("token")
    visit_id = websocket.query_params.get("visit_id")
    payload = decode_access_token(token) if token else None
    if not payload or payload.get("role") != "PATIENT" or not visit_id:
        await websocket.close(code=4401)
        return

    db = SessionLocal()
    try:
        account = db.query(Account).filter(
            Account.id == payload.get("sub"), Account.role == "PATIENT", Account.status == "ACTIVE"
        ).first()
        owns_visit = db.query(Visit.id).join(Patient, Patient.id == Visit.patient_id).filter(
            Visit.id == visit_id, Patient.account_id == payload.get("sub")
        ).first()
        if not account or not owns_visit:
            await websocket.close(code=4403)
            return
    finally:
        db.close()

    await ws_manager.connect_patient(websocket, payload["sub"], visit_id)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)
    except Exception:
        ws_manager.disconnect(websocket)


@app.get("/")
def root():
    return {
        "message": "Chào mừng đến với Smart OPD Orchestration Platform API",
        "docs": f"{settings.API_V1_STR}/docs",
        "health": f"{settings.API_V1_STR}/health",
    }
