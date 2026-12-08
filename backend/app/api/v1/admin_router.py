from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.permissions import require_permission
from app.models.account import Account
from app.models.service import ServicePoint
from app.models.visit import Visit
from app.schemas.auth import AccountResponse
from app.services.auth_service import AuthService

router = APIRouter(prefix="/admin", tags=["Quản trị viên (Admin)"])


class ProfileDecisionRequest(BaseModel):
    approve: bool


class AssignmentRequest(BaseModel):
    service_point_id: str


@router.get("/profile-requests")
def profile_requests(
    payload: dict = Depends(require_permission("account:manage")),
    db: Session = Depends(get_db),
):
    """Lấy yêu cầu thay đổi hồ sơ để Admin xét duyệt."""
    return AuthService(db).list_profile_requests()


@router.post("/profile-requests/{request_id}/decision")
def profile_decision(
    request_id: str,
    req: ProfileDecisionRequest,
    payload: dict = Depends(require_permission("account:manage")),
    db: Session = Depends(get_db),
):
    """Chấp nhận hoặc từ chối yêu cầu; trả lỗi nếu đã duyệt."""
    return AuthService(db).decide_profile_request(
        request_id, req.approve, payload["sub"]
    )


@router.put("/accounts/{account_id}/service-point", response_model=AccountResponse)
async def assign_point(
    account_id: str,
    req: AssignmentRequest,
    payload: dict = Depends(require_permission("account:manage")),
    db: Session = Depends(get_db),
):
    """Phân công phòng cho bác sĩ; ghi nhật ký thay đổi."""
    result = AuthService(db).assign_service_point(
        account_id, req.service_point_id, payload["sub"]
    )
    from app.core.websocket import ws_manager

    await ws_manager.broadcast_event(
        "staff.assignment_changed", {"account_id": account_id}
    )
    return result


@router.get(
    "/accounts",
    response_model=list[AccountResponse],
    summary="Quản lý danh sách tài khoản",
)
def list_accounts(
    payload: dict = Depends(require_permission("account:manage")),
    db: Session = Depends(get_db),
):
    accounts = db.query(Account).all()
    return accounts


@router.put(
    "/accounts/{account_id}/role",
    response_model=AccountResponse,
    summary="Thay đổi vai trò và gán điểm dịch vụ",
)
def update_account_role(
    account_id: str,
    new_role: str,
    service_point_id: str | None = None,
    payload: dict = Depends(require_permission("account:manage")),
    db: Session = Depends(get_db),
):
    acc = db.query(Account).filter(Account.id == account_id).first()
    if not acc:
        from app.core.exceptions import ResourceNotFound

        raise ResourceNotFound("Account", account_id)

    acc.role = new_role
    if service_point_id:
        acc.assigned_service_point_id = service_point_id

    db.commit()
    db.refresh(acc)
    if service_point_id:
        sp = db.query(ServicePoint).filter(ServicePoint.id == service_point_id).first()
        from app.services.notifications_service import NotificationsService

        NotificationsService(db).dispatch_notifications(
            recipient_account_ids=[acc.id],
            notification_type="SERVICE_POINT_ASSIGNED",
            title="Cập nhật vai trò & điểm phụ trách",
            content=f"Vai trò của bạn là {new_role}"
            + (f", phụ trách {sp.name} ({sp.room_number or sp.code})." if sp else "."),
            severity="INFO",
            related_entity_type="SERVICE_POINT" if sp else "ACCOUNT",
            related_entity_id=sp.id if sp else acc.id,
            metadata={
                "role": new_role,
                "service_point_id": sp.id if sp else None,
                "service_point_name": sp.name if sp else None,
                "room_number": sp.room_number if sp else None,
                "recommended_tab": "my-service-point",
            },
        )
    return acc


@router.get("/dashboard-stats", summary="Thống kê Dashboard toàn viện")
def get_dashboard_stats(
    payload: dict = Depends(require_permission("dashboard:view")),
    db: Session = Depends(get_db),
):
    total_visits = db.query(Visit).count()
    completed_visits = db.query(Visit).filter(Visit.status == "COMPLETED").count()
    active_visits = (
        db.query(Visit).filter(Visit.status.in_(["REGISTERED", "IN_PROGRESS"])).count()
    )
    total_service_points = (
        db.query(ServicePoint).filter(ServicePoint.status == "ACTIVE").count()
    )

    return {
        "total_visits_today": total_visits,
        "completed_visits": completed_visits,
        "active_visits": active_visits,
        "active_service_points": total_service_points,
        "avg_stay_duration_minutes": 45,  # Ước lượng mẫu
    }
