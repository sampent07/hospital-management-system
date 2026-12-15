"""API tín hiệu bệnh nhân tại phòng và mã phòng cho nhân viên."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.permissions import require_permission
from app.core.websocket import ws_manager
from app.schemas.patient_signal import RoomProofWrite
from app.services.patient_signal_service import PatientSignalService

router = APIRouter(tags=["Xác nhận bước khám"])
Db = Annotated[Session, Depends(get_db)]
PatientActor = Annotated[dict, Depends(require_permission("visit:self_view"))]
StaffActor = Annotated[dict, Depends(require_permission("progress:update_status"))]


@router.get("/patients/me/visits")
def own_visits(
    db: Db,
    actor: PatientActor,
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=50),
):
    """Liệt kê lượt khám và tín hiệu của hồ sơ thuộc tài khoản hiện tại."""
    return PatientSignalService(db).patient_visits(actor["sub"], page, page_size)


@router.get("/service-points/{service_point_id}/room-proof")
def room_proof(service_point_id: str, db: Db, actor: StaffActor):
    """Cấp QR và PIN của phòng cho nhân viên đang phục vụ."""
    return PatientSignalService(db).room_proof(actor["sub"], service_point_id)


async def submit_signal(db, actor_id, visit_id, progress_id, request, kind):
    """Lưu tín hiệu và thông báo phòng khám sau commit."""
    result = PatientSignalService(db).signal(
        actor_id, visit_id, progress_id, request.room_proof, kind
    )
    await ws_manager.broadcast_event("visit_progress.patient_signal", result)
    return result


@router.post("/patients/me/visits/{visit_id}/progress/{progress_id}/confirm-arrival")
async def confirm_arrival(
    visit_id: str,
    progress_id: str,
    request: RoomProofWrite,
    db: Db,
    actor: PatientActor,
):
    """Bệnh nhân báo đã có mặt khi bước đang WAITING, không đổi trạng thái chuyên môn."""
    return await submit_signal(
        db, actor["sub"], visit_id, progress_id, request, "ARRIVED"
    )


@router.post("/patients/me/visits/{visit_id}/progress/{progress_id}/report-done")
async def report_done(
    visit_id: str,
    progress_id: str,
    request: RoomProofWrite,
    db: Db,
    actor: PatientActor,
):
    """Bệnh nhân nhắc đã khám xong; chỉ nhân viên được ghi COMPLETED."""
    return await submit_signal(
        db, actor["sub"], visit_id, progress_id, request, "REPORTED_DONE"
    )
