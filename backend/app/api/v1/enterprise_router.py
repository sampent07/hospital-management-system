"""API chủ sở hữu doanh nghiệp, bệnh nhân và tiếp nhận đợt khám."""

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.permissions import require_permission
from app.repositories.admin_repository import record_dict
from app.schemas.enterprise import (
    AssignWrite,
    BatchWrite,
    BookWrite,
    CancelBookingWrite,
    CheckinWrite,
    CsvImportWrite,
    SlotWrite,
)
from app.services.enterprise_service import EnterpriseService

router = APIRouter(tags=["Đợt khám doanh nghiệp"])
Db = Annotated[Session, Depends(get_db)]
CompanyActor = Annotated[dict, Depends(require_permission("company:self_manage"))]
PatientActor = Annotated[dict, Depends(require_permission("package:self_view"))]
Manager = Annotated[dict, Depends(require_permission("company_package:approve"))]


@router.get("/companies/{company_id}/members")
def members(
    company_id: str,
    db: Db,
    actor: CompanyActor,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
):
    """Xem danh sách thành viên thuộc doanh nghiệp, có phân trang."""
    service = EnterpriseService(db)
    service.owner(actor["sub"], company_id)
    query = service.repo.members(company_id)
    return {
        "items": [
            dict(record_dict(m), full_name=p.full_name, public_code=p.public_code)
            for m, p in query.offset((page - 1) * page_size).limit(page_size)
        ],
        "total": query.count(),
        "page": page,
        "page_size": page_size,
    }


@router.post("/companies/{company_id}/members/import-csv")
def import_members(
    company_id: str, request: CsvImportWrite, db: Db, actor: CompanyActor
):
    """Xem trước hoặc nhập CSV, không ghi dòng sai hoặc hồ sơ ngoài doanh nghiệp."""
    return EnterpriseService(db).import_csv(actor["sub"], company_id, request)


@router.get("/companies/{company_id}/batches")
def batches(
    company_id: str,
    db: Db,
    actor: CompanyActor,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
):
    """Liệt kê đợt khám của doanh nghiệp đang đăng nhập."""
    service = EnterpriseService(db)
    service.owner(actor["sub"], company_id)
    return service.page(service.repo.batches(company_id), page, page_size)


@router.post("/companies/{company_id}/batches", status_code=201)
def create_batch(company_id: str, request: BatchWrite, db: Db, actor: CompanyActor):
    """Mở đợt khám từ đăng ký đã được duyệt."""
    return EnterpriseService(db).create_batch(actor["sub"], company_id, request)


@router.post("/companies/{company_id}/batches/{batch_id}/assign-all")
def assign_all(company_id: str, batch_id: str, db: Db, actor: CompanyActor):
    """Gán toàn bộ nhân viên nếu không vượt suất được duyệt."""
    return EnterpriseService(db).assign(actor["sub"], company_id, batch_id)


@router.post("/companies/{company_id}/batches/{batch_id}/assign")
def assign(
    company_id: str, batch_id: str, request: AssignWrite, db: Db, actor: CompanyActor
):
    """Gán các thành viên được chọn trong doanh nghiệp."""
    return EnterpriseService(db).assign(
        actor["sub"], company_id, batch_id, request.patient_ids
    )


@router.get("/patients/me/enterprise-packages")
def packages(
    db: Db,
    actor: PatientActor,
    status: Literal["AVAILABLE", "BOOKED", "USED", "EXPIRED"] | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
):
    """Bốn tab suất khám doanh nghiệp thuộc hồ sơ được xác thực của bệnh nhân."""
    return EnterpriseService(db).patient_packages(actor["sub"], status, page, page_size)


@router.get("/patients/me/enterprise-packages/{assignment_id}/available-schedules")
def schedules(
    assignment_id: str,
    db: Db,
    actor: PatientActor,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
):
    """Lịch còn chỗ do bệnh viện cấu hình trong khoảng đợt khám."""
    return EnterpriseService(db).schedules(actor["sub"], assignment_id, page, page_size)


@router.get("/patients/me/enterprise-packages/{assignment_id}/checkin-qr")
def checkin_qr(assignment_id: str, db: Db, actor: PatientActor):
    """Trả ảnh QR cho lịch chưa tiếp nhận của chính bệnh nhân."""
    return EnterpriseService(db).checkin_qr(actor["sub"], assignment_id)


@router.post("/patients/me/enterprise-packages/{assignment_id}/book")
def book(assignment_id: str, request: BookWrite, db: Db, actor: PatientActor):
    """Bệnh nhân giữ chỗ và nhận mã check-in, không vượt sức chứa."""
    return EnterpriseService(db).book(actor["sub"], assignment_id, request)


@router.patch("/patients/me/enterprise-packages/{assignment_id}/reschedule")
def reschedule(assignment_id: str, request: BookWrite, db: Db, actor: PatientActor):
    """Đổi lịch trước check-in, trả chỗ cũ trong cùng transaction."""
    return EnterpriseService(db).book(
        actor["sub"], assignment_id, request, reschedule=True
    )


@router.post("/patients/me/enterprise-packages/{assignment_id}/cancel-booking")
def cancel(
    assignment_id: str, request: CancelBookingWrite, db: Db, actor: PatientActor
):
    """Hủy lịch chưa sử dụng và trả suất về khả dụng."""
    return EnterpriseService(db).cancel(actor["sub"], assignment_id, request)


@router.post("/enterprise/check-in")
def checkin(
    request: CheckinWrite,
    db: Db,
    actor: Annotated[dict, Depends(require_permission("visit:receive"))],
):
    """Nhân viên xác nhận mã của lịch hẹn để tiếp nhận lượt khám."""
    return EnterpriseService(db).checkin(actor["sub"], request.token)


@router.get("/management/booking-slots")
def slots(
    db: Db,
    actor: Manager,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
):
    """Xem các khung tiếp nhận và số chỗ đã đặt."""
    return EnterpriseService(db).list_slots(page, page_size)


@router.post("/management/booking-slots", status_code=201)
def create_slot(request: SlotWrite, db: Db, actor: Manager):
    """Ban điều hành mở khung tiếp nhận có sức chứa cụ thể."""
    return EnterpriseService(db).create_slot(actor["sub"], request)
