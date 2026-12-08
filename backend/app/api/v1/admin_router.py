from typing import List, Dict, Any
from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.exceptions import PermissionDenied
from app.core.permissions import require_permission
from app.models.account import Account, SystemLog
from app.models.service import ServicePoint
from app.models.visit import Visit, VisitProgress
from app.schemas.auth import AccountResponse
from app.schemas.patient import (
    CompanyBatchPatientItem,
    CompanyExamBatchResponse,
    CompanyProfileChangeRejectRequest,
    CompanyProfileChangeRequestResponse,
    CompanySummaryResponse,
)
from app.services.patient_service import PatientService

router = APIRouter(prefix="/admin", tags=["Quản trị viên (Admin)"])


@router.get(
    "/company-exam-batches/pending",
    response_model=List[CompanyExamBatchResponse],
    summary="Danh sách đợt khám doanh nghiệp chờ duyệt",
)
def list_pending_company_exam_batches(
    payload: dict = Depends(require_permission("company:manage")),
    db: Session = Depends(get_db),
):
    """Trả về các đợt khám doanh nghiệp đang khóa và chờ duyệt."""
    return PatientService(db).list_pending_company_exam_batches()


@router.get(
    "/company-exam-batches/pending/{batch_id}/patients",
    response_model=List[CompanyBatchPatientItem],
    summary="Danh sách nhân viên của đợt khám chờ duyệt",
)
def list_pending_company_exam_batch_patients(
    batch_id: str,
    payload: dict = Depends(require_permission("company:manage")),
    db: Session = Depends(get_db),
):
    """Trả về danh sách nhân viên để admin kiểm tra trước khi duyệt đợt."""
    return PatientService(db).list_company_batch_patients_for_approval(batch_id)


@router.post(
    "/company-exam-batches/{batch_id}/approve",
    response_model=CompanyExamBatchResponse,
    summary="Duyệt đợt khám doanh nghiệp",
)
def approve_company_exam_batch(
    batch_id: str,
    payload: dict = Depends(require_permission("company:manage")),
    db: Session = Depends(get_db),
):
    """Duyệt đợt khám đang khóa và chờ duyệt."""
    return PatientService(db).approve_company_exam_batch(payload["sub"], batch_id)


@router.get(
    "/company-profile-change-requests/pending",
    response_model=List[CompanyProfileChangeRequestResponse],
    summary="Danh sách yêu cầu thay đổi hồ sơ doanh nghiệp chờ duyệt",
)
def list_pending_company_profile_change_requests(
    payload: dict = Depends(require_permission("company:manage")),
    db: Session = Depends(get_db),
):
    return PatientService(db).list_pending_company_profile_change_requests()


@router.post(
    "/company-profile-change-requests/{request_id}/approve",
    response_model=CompanySummaryResponse,
    summary="Duyệt yêu cầu thay đổi hồ sơ doanh nghiệp",
)
def approve_company_profile_change_request(
    request_id: str,
    payload: dict = Depends(require_permission("company:manage")),
    db: Session = Depends(get_db),
):
    return PatientService(db).approve_company_profile_change_request(payload["sub"], request_id)


@router.post(
    "/company-profile-change-requests/{request_id}/demo-approve",
    response_model=CompanySummaryResponse,
    summary="Duyệt giả lập yêu cầu thay đổi hồ sơ doanh nghiệp (chỉ chế độ demo)",
)
def demo_approve_company_profile_change_request(
    request_id: str,
    payload: dict = Depends(require_permission("company:manage")),
    db: Session = Depends(get_db),
):
    if not settings.DEMO_MODE:
        raise PermissionDenied("Chức năng duyệt giả lập chỉ khả dụng trong chế độ demo.")
    return PatientService(db).approve_company_profile_change_request(payload["sub"], request_id)


@router.post(
    "/company-profile-change-requests/{request_id}/reject",
    response_model=CompanyProfileChangeRequestResponse,
    summary="Từ chối yêu cầu thay đổi hồ sơ doanh nghiệp",
)
def reject_company_profile_change_request(
    request_id: str,
    req: CompanyProfileChangeRejectRequest,
    payload: dict = Depends(require_permission("company:manage")),
    db: Session = Depends(get_db),
):
    return PatientService(db).reject_company_profile_change_request(payload["sub"], request_id, req)


@router.get("/accounts", response_model=List[AccountResponse], summary="Quản lý danh sách tài khoản")
def list_accounts(
    payload: dict = Depends(require_permission("account:manage")),
    db: Session = Depends(get_db)
):
    accounts = db.query(Account).all()
    return accounts


@router.put("/accounts/{account_id}/role", response_model=AccountResponse, summary="Thay đổi vai trò và gán điểm dịch vụ")
def update_account_role(
    account_id: str,
    new_role: str,
    service_point_id: str = None,
    payload: dict = Depends(require_permission("account:manage")),
    db: Session = Depends(get_db)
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
    return acc


@router.get("/dashboard-stats", summary="Thống kê Dashboard toàn viện")
def get_dashboard_stats(
    payload: dict = Depends(require_permission("dashboard:view")),
    db: Session = Depends(get_db)
):
    total_visits = db.query(Visit).count()
    completed_visits = db.query(Visit).filter(Visit.status == "COMPLETED").count()
    active_visits = db.query(Visit).filter(Visit.status.in_(["REGISTERED", "IN_PROGRESS"])).count()
    total_service_points = db.query(ServicePoint).filter(ServicePoint.status == "ACTIVE").count()

    return {
        "total_visits_today": total_visits,
        "completed_visits": completed_visits,
        "active_visits": active_visits,
        "active_service_points": total_service_points,
        "avg_stay_duration_minutes": 45  # Ước lượng mẫu
    }
