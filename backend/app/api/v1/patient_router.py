from datetime import date
from typing import List, Optional
from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.database import get_utc_now
from app.models.account import SystemLog
from app.core.permissions import require_permission
from app.repositories.route_repository import RouteRepository
from app.schemas.patient import (
    AppointmentCreateRequest,
    AppointmentResponse,
    CheckInRequest,
    HealthRecordTabResponse,
    ImagingPacsItemResponse,
    LabResultItemResponse,
    LinkPatientByCodeRequest,
    PackageRegistrationCreate,
    PackageRegistrationResponse,
    PatientLookupRequest,
    PatientPackageApprovalResponse,
    PatientProfileCreate,
    PatientProfileResponse,
    PatientProfileUpdate,
    CompanySummaryResponse,
    CompanyProfileOtpUpdateRequest,
    CompanyProfileChangeRequestResponse,
    CompanyJoinCodeResponse,
    CompanyJoinRequest,
    CompanyConsentUpdateRequest,
    CompanyMemberListItem,
    CompanyMemberProxyCreateRequest,
    HealthSummaryResponse,
    HealthSummaryCreateRequest,
    CompanyExamBatchCreate,
    CompanyExamBatchUpdate,
    CompanyExamBatchResponse,
    CompanyBatchPatientItem,
    CompanyPackageOption,
    CompanyPackageInvoiceResponse,
    CompanyPackageOrderRequest,
    BatchAssignPatientsRequest,
    CompanyMemberRejectRequest,
    CompanyBatchUnlockRequest,
    CompanyBatchAppointmentRequest,
    NotificationResponse,
    PatientCompanyBatchSummary,
)
from app.schemas.route import RouteResponse
from app.schemas.queue import PatientQueueSummary
from app.schemas.visit import VisitResponse
from app.services.patient_service import PatientService
from app.services.route_service import RouteService
from app.services.queue_service import QueueService
from app.services.package_service import PackageService
from app.core.exceptions import ResourceNotFound, PermissionDenied
from app.models.customer import Company, CompanyBatchPatient, CompanyExamBatch, MedicalRecord, Patient
from app.models.visit import VisitProgress

router = APIRouter(tags=["Nghiệp vụ bệnh nhân"])
# v2.0 - profiles endpoints added


class StaffMedicalRecordCreate(BaseModel):
    medical_history: str | None = None
    family_history: str | None = None
    allergies: str | None = None


class CompanyCsvImportRequest(BaseModel):
    batch_id: str
    csv: str


class ConfirmArrivalRequest(BaseModel):
    room_verify_code: str


@router.get("/patients", response_model=List[PatientProfileResponse])
def search_patients_for_staff(
    q: str = Query("", min_length=1, max_length=100),
    payload: dict = Depends(require_permission("patient:manage")),
    db: Session = Depends(get_db),
):
    """Tìm hồ sơ theo tên, số điện thoại, CCCD hoặc mã bệnh nhân cho quầy tiếp nhận."""
    term = f"%{q.strip()}%"
    return (
        db.query(Patient)
        .filter(
            (Patient.full_name.ilike(term))
            | (Patient.phone_number.ilike(term))
            | (Patient.id_card_number.ilike(term))
            | (Patient.patient_code.ilike(term))
        )
        .order_by(Patient.full_name.asc())
        .limit(25)
        .all()
    )


@router.post("/patients/me/visits/{visit_id}/progress/{progress_id}/confirm-arrival")
def confirm_visit_progress_arrival(visit_id: str, progress_id: str, req: ConfirmArrivalRequest,
    payload: dict = Depends(require_permission("account:self_view")), db: Session = Depends(get_db)):
    from app.models.visit import Visit
    progress = db.query(VisitProgress).join(Visit).filter(
        VisitProgress.id == progress_id, VisitProgress.visit_id == visit_id,
        Visit.patient_id.in_(db.query(Patient.id).filter(Patient.account_id == payload["sub"]))
    ).with_for_update().first()
    if not progress:
        raise ResourceNotFound("VisitProgress", progress_id)
    if progress.status != "WAITING":
        from app.core.exceptions import AppException
        raise AppException("PROGRESS_NOT_WAITING", "Chỉ xác nhận khi dịch vụ đang chờ.", 409)
    expected = progress.service_point.room_verify_code if progress.service_point else None
    if not expected or req.room_verify_code.strip().upper() != expected.upper():
        from app.core.exceptions import AppException
        raise AppException("INVALID_ROOM_CODE", "Mã xác nhận phòng không chính xác.", 400)
    if progress.patient_arrived_at:
        return {"progress_id": progress_id, "status": progress.status, "patient_arrived_at": progress.patient_arrived_at}
    waiting_count = db.query(VisitProgress.id).filter(
        VisitProgress.service_point_id == progress.service_point_id,
        VisitProgress.status == "WAITING",
        VisitProgress.patient_arrived_at.is_not(None),
    ).count()
    if progress.service_point and waiting_count >= progress.service_point.queue_capacity:
        from app.core.exceptions import AppException
        raise AppException("QUEUE_FULL", "Hàng chờ tại phòng đã đủ sức chứa. Hãy hỏi nhân viên hỗ trợ.", 409)
    now = get_utc_now()
    progress.patient_arrived_at = now
    progress.queued_at = now
    progress.version += 1
    db.add(SystemLog(actor_id=payload["sub"], action_type="PATIENT_ROOM_CHECK_IN",
        target_type="VISIT_PROGRESS", target_id=progress.id,
        details={"visit_id": visit_id, "service_point_id": progress.service_point_id}))
    db.commit()
    from app.core.websocket import ws_manager
    ws_manager.schedule_broadcast("patient.arrived", {"visit_id": visit_id, "progress_id": progress_id})
    ws_manager.schedule_broadcast("queue.updated", {"service_point_id": progress.service_point_id})
    return {"progress_id": progress_id, "status": progress.status, "patient_arrived_at": progress.patient_arrived_at}


@router.post("/patients", response_model=PatientProfileResponse, status_code=201)
def create_patient_at_reception(
    req: PatientProfileCreate,
    payload: dict = Depends(require_permission("patient:manage")),
    db: Session = Depends(get_db),
):
    """Tạo hồ sơ bệnh nhân tại quầy, không tự tạo tài khoản đăng nhập."""
    existing = db.query(Patient).filter(Patient.phone_number == req.phone_number).first()
    if existing:
        from app.core.exceptions import ConstraintViolation

        raise ConstraintViolation("Số điện thoại đã gắn với hồ sơ bệnh nhân hiện có.")
    if req.id_card_number:
        existing = db.query(Patient).filter(Patient.id_card_number == req.id_card_number).first()
        if existing:
            from app.core.exceptions import ConstraintViolation

            raise ConstraintViolation("CCCD đã gắn với hồ sơ bệnh nhân hiện có.")
    patient = Patient(
        full_name=req.full_name.strip(),
        date_of_birth=req.date_of_birth,
        gender=req.gender,
        marital_status=req.marital_status,
        phone_number=req.phone_number.strip(),
        country=req.country,
        email=req.email,
        address=req.address,
        id_card_number=req.id_card_number,
        creator_type="PATIENT",
        is_account_owner=False,
    )
    db.add(patient)
    db.commit()
    db.refresh(patient)
    return patient


@router.get("/patients/me", response_model=PatientProfileResponse, summary="Xem hồ sơ của tôi")
def get_my_profile(
    payload: dict = Depends(require_permission("account:self_view")),
    db: Session = Depends(get_db),
):
    """Trả hồ sơ gắn với tài khoản hiện tại, không nhận patient ID từ client."""
    return PatientService(db).get_profile(payload["sub"])


@router.get("/patients/{patient_id}")
def get_patient_for_staff(
    patient_id: str,
    payload: dict = Depends(require_permission("patient:manage")),
    db: Session = Depends(get_db),
):
    patient = db.query(Patient).filter(Patient.id == patient_id).first()
    if not patient:
        raise ResourceNotFound("Patient", patient_id)
    data = PatientProfileResponse.model_validate(patient).model_dump()
    data["medical_records"] = [
        {
            "id": row.id,
            "patient_id": row.patient_id,
            "medical_history": row.medical_history,
            "family_history": row.family_history,
            "allergies": row.allergies,
            "created_at": row.created_at,
        }
        for row in db.query(MedicalRecord)
        .filter(MedicalRecord.patient_id == patient_id)
        .order_by(MedicalRecord.created_at.asc())
        .all()
    ]
    return data


@router.put("/patients/{patient_id}", response_model=PatientProfileResponse)
def update_patient_for_staff(
    patient_id: str,
    req: PatientProfileUpdate,
    payload: dict = Depends(require_permission("patient:manage")),
    db: Session = Depends(get_db),
):
    patient = db.query(Patient).filter(Patient.id == patient_id).first()
    if not patient:
        raise ResourceNotFound("Patient", patient_id)
    for field, value in req.model_dump(exclude_unset=True).items():
        setattr(patient, field, value)
    db.commit()
    db.refresh(patient)
    return patient


@router.post("/patients/{patient_id}/medical-records", status_code=201)
def add_patient_medical_record(
    patient_id: str,
    req: StaffMedicalRecordCreate,
    payload: dict = Depends(require_permission("patient:manage")),
    db: Session = Depends(get_db),
):
    if not db.query(Patient.id).filter(Patient.id == patient_id).first():
        raise ResourceNotFound("Patient", patient_id)
    record = MedicalRecord(patient_id=patient_id, **req.model_dump())
    db.add(record)
    db.commit()
    db.refresh(record)
    return record


@router.get("/patients/me/queues", response_model=List[PatientQueueSummary], summary="Hàng đợi tổng hợp không định danh")
def get_patient_queues(
    payload: dict = Depends(require_permission("queue:self_view")),
    db: Session = Depends(get_db),
):
    """Chỉ trả số lượng và thời gian ước tính, không trả thông tin bệnh nhân khác."""
    return QueueService(db).get_patient_queue_summaries()


@router.get("/patients/me/profiles", response_model=List[PatientProfileResponse], summary="Danh sách hồ sơ của tôi")
def list_my_profiles(
    payload: dict = Depends(require_permission("account:self_view")),
    db: Session = Depends(get_db),
):
    """Liệt kê toàn bộ hồ sơ người bệnh thuộc quản lý của tài khoản hiện tại."""
    return PatientService(db).list_profiles(payload["sub"])


@router.post("/patients/me/profiles", response_model=PatientProfileResponse, status_code=201, summary="Tạo hồ sơ người bệnh mới")
def create_my_profile(
    req: PatientProfileCreate,
    payload: dict = Depends(require_permission("account:self_update")),
    db: Session = Depends(get_db),
):
    """Tạo hồ sơ bệnh nhân mới gắn vào tài khoản."""
    return PatientService(db).create_profile(payload["sub"], req)


@router.post("/patients/me/link-by-code", response_model=PatientProfileResponse, summary="Liên kết hồ sơ bằng mã người bệnh")
def link_profile_by_code(
    req: LinkPatientByCodeRequest,
    payload: dict = Depends(require_permission("account:self_update")),
    db: Session = Depends(get_db),
):
    """Liên kết hồ sơ cũ bằng mã trên phiếu khám hoặc đơn thuốc."""
    return PatientService(db).link_by_code(payload["sub"], req)


@router.post("/patients/me/lookup", response_model=List[PatientProfileResponse], summary="Tìm kiếm hồ sơ theo thông tin cá nhân")
def lookup_patient_profiles(
    req: PatientLookupRequest,
    payload: dict = Depends(require_permission("account:self_view")),
    db: Session = Depends(get_db),
):
    """Tra cứu hồ sơ đã từng khám theo Họ tên, SĐT, Giới tính hoặc CCCD."""
    return PatientService(db).lookup_profiles(payload["sub"], req)


@router.patch("/patients/me", response_model=PatientProfileResponse, summary="Cập nhật hồ sơ của tôi")
def update_my_profile(
    req: PatientProfileUpdate,
    payload: dict = Depends(require_permission("account:self_update")),
    db: Session = Depends(get_db),
):
    """Cập nhật các trường hồ sơ của chính bệnh nhân đang đăng nhập."""
    return PatientService(db).update_profile(payload["sub"], req)


@router.patch("/patients/me/profiles/{patient_id}", response_model=PatientProfileResponse, summary="Cập nhật hồ sơ người thân")
def update_relative_profile(
    patient_id: str,
    req: PatientProfileUpdate,
    payload: dict = Depends(require_permission("account:self_update")),
    db: Session = Depends(get_db),
):
    """Cập nhật thông tin hồ sơ người thân (is_account_owner=False) trong cùng tài khoản."""
    return PatientService(db).update_relative_profile(payload["sub"], patient_id, req)


@router.delete("/patients/me/profiles/{patient_id}", status_code=204, summary="Xóa hồ sơ người thân")
def delete_relative_profile(
    patient_id: str,
    payload: dict = Depends(require_permission("account:self_update")),
    db: Session = Depends(get_db),
):
    """Xóa hồ sơ người thân khỏi tài khoản. Không được xóa hồ sơ chính chủ."""
    PatientService(db).delete_relative_profile(payload["sub"], patient_id)



@router.get("/patients/me/package-registrations", response_model=List[PackageRegistrationResponse], summary="Danh sách đăng ký gói của tôi")
def list_my_package_registrations(
    payload: dict = Depends(require_permission("package:self_view")),
    db: Session = Depends(get_db),
):
    """Liệt kê các đăng ký gói cá nhân của tài khoản hiện tại."""
    return PatientService(db).list_package_registrations(payload["sub"])


@router.post("/patients/me/package-registrations", response_model=PackageRegistrationResponse, status_code=201, summary="Đăng ký gói khám")
def create_my_package_registration(
    req: PackageRegistrationCreate,
    payload: dict = Depends(require_permission("package_registration:self_create")),
    db: Session = Depends(get_db),
):
    """Đăng ký một gói cá nhân để điều phối viên duyệt."""
    return PatientService(db).create_package_registration(payload["sub"], req)


@router.post("/package-registrations/{registration_id}/approve", response_model=PackageRegistrationResponse, summary="Điều phối viên duyệt đăng ký gói")
def approve_package_registration(
    registration_id: str,
    payload: dict = Depends(require_permission("package_registration:approve")),
    db: Session = Depends(get_db),
):
    """Duyệt đăng ký gói cá nhân và mở bước thanh toán demo."""
    return PatientService(db).approve_package_registration(registration_id, payload["sub"])


@router.get("/package-registrations/pending", response_model=List[PatientPackageApprovalResponse], summary="Đăng ký gói đang chờ duyệt")
def list_pending_package_registrations(
    payload: dict = Depends(require_permission("package_registration:approve")),
    db: Session = Depends(get_db),
):
    """Cung cấp danh sách chờ duyệt cho quy trình nhân viên/điều phối viên."""
    return PatientService(db).list_pending_package_registrations()


@router.post("/patients/me/package-registrations/{registration_id}/pay-demo", response_model=PackageRegistrationResponse, summary="Xác nhận thanh toán demo")
def complete_demo_payment(
    registration_id: str,
    payload: dict = Depends(require_permission("package_registration:self_pay")),
    db: Session = Depends(get_db),
):
    """Ghi nhận thành công giả lập; không kết nối cổng hay thu tiền thật."""
    return PatientService(db).complete_demo_payment(payload["sub"], registration_id)


@router.get("/patients/me/appointments", response_model=List[AppointmentResponse], summary="Danh sách lịch hẹn của tôi")
def list_my_appointments(
    payload: dict = Depends(require_permission("appointment:self_manage")),
    db: Session = Depends(get_db),
):
    """Liệt kê lịch hẹn thuộc tài khoản hiện tại."""
    return PatientService(db).list_appointments(payload["sub"])


@router.post("/patients/me/appointments", response_model=AppointmentResponse, status_code=201, summary="Đặt lịch khám theo gói đã thanh toán")
def create_my_appointment(
    req: AppointmentCreateRequest,
    payload: dict = Depends(require_permission("appointment:self_manage")),
    db: Session = Depends(get_db),
):
    """Tạo lịch hẹn và mã dùng chung cho nhập tay hoặc QR."""
    return PatientService(db).create_appointment(payload["sub"], req)


@router.post("/patients/me/appointments/check-in", response_model=VisitResponse, summary="Check-in bằng mã hẹn hoặc QR")
def check_in_appointment(
    req: CheckInRequest,
    payload: dict = Depends(require_permission("appointment:self_manage")),
    db: Session = Depends(get_db),
):
    """Kiểm tra quyền sở hữu và tạo tối đa một visit cho lịch hẹn."""
    return PatientService(db).check_in(payload["sub"], req.appointment_code)


@router.get("/patients/me/visits", response_model=List[VisitResponse], summary="Lượt khám của tôi")
def list_my_visits(
    payload: dict = Depends(require_permission("visit:self_view")),
    db: Session = Depends(get_db),
):
    """Liệt kê lượt khám của hồ sơ bệnh nhân đang đăng nhập."""
    return PatientService(db).list_visits(payload["sub"])


@router.get("/patients/me/visits/{visit_id}", response_model=VisitResponse, summary="Chi tiết lượt khám của tôi")
def get_my_visit(
    visit_id: str,
    payload: dict = Depends(require_permission("visit:self_view")),
    db: Session = Depends(get_db),
):
    """Trả chi tiết lượt khám sau khi kiểm tra chủ sở hữu."""
    return PatientService(db).get_owned_visit(payload["sub"], visit_id)


@router.get("/patients/me/visits/{visit_id}/active-route", response_model=RouteResponse, summary="Lộ trình đang áp dụng của tôi")
def get_my_active_route(
    visit_id: str,
    payload: dict = Depends(require_permission("visit:self_view")),
    db: Session = Depends(get_db),
):
    """Trả lộ trình đang áp dụng của lượt khám thuộc bệnh nhân hiện tại."""
    PatientService(db).get_owned_visit(payload["sub"], visit_id)
    route = RouteRepository(db).get_active_route_for_visit(visit_id)
    if not route:
        raise ResourceNotFound("ActiveRoute", visit_id)
    return RouteService(db)._build_route_response(route)


@router.post("/patients/me/visits/{visit_id}/start-route", response_model=RouteResponse, summary="Tạo lộ trình ban đầu")
async def start_my_route(
    visit_id: str,
    payload: dict = Depends(require_permission("visit:self_view")),
    db: Session = Depends(get_db),
):
    """Tạo lộ trình ban đầu cho visit của bệnh nhân hiện tại."""
    PatientService(db).get_owned_visit(payload["sub"], visit_id)
    return await RouteService(db).calculate_or_recalculate_route(
        visit_id, is_initial=True, actor_id=payload["sub"]
    )


# ==========================================
# CÁC ENDPOINT CHO HỒ SƠ SỨC KHỎE (HEALTH RECORDS)
# ==========================================

@router.get("/patients/me/health-records", response_model=HealthRecordTabResponse, summary="Hồ sơ sức khỏe theo 3 Tab")
def get_my_health_records(
    patient_id: Optional[str] = Query(None, description="ID hồ sơ bệnh nhân cần xem (mặc định là hồ sơ chính)"),
    tab: str = Query("outpatient", description="Tab cần xem: outpatient, inpatient, health_checkup"),
    from_date: Optional[date] = Query(None, description="Lọc từ ngày (YYYY-MM-DD)"),
    to_date: Optional[date] = Query(None, description="Lọc đến ngày (YYYY-MM-DD)"),
    payload: dict = Depends(require_permission("account:self_view")),
    db: Session = Depends(get_db),
):
    """Lấy danh sách các đợt khám/điều trị tương ứng với 3 tab: Khám bệnh, Nhập viện, Khám sức khỏe."""
    return PatientService(db).get_health_records(
        account_id=payload["sub"],
        patient_id=patient_id,
        tab=tab,
        from_date=from_date,
        to_date=to_date,
    )


@router.get("/patients/me/lab-results", response_model=List[LabResultItemResponse], summary="Kết quả xét nghiệm cận lâm sàng")
def get_my_lab_results(
    patient_id: Optional[str] = Query(None, description="ID hồ sơ bệnh nhân cần xem"),
    payload: dict = Depends(require_permission("account:self_view")),
    db: Session = Depends(get_db),
):
    """Lấy toàn bộ kết quả xét nghiệm (máu, nước tiểu, sinh hóa...) của hồ sơ bệnh nhân."""
    return PatientService(db).get_lab_results(account_id=payload["sub"], patient_id=patient_id)


@router.get("/patients/me/imaging-pacs", response_model=List[ImagingPacsItemResponse], summary="Hình ảnh chụp chẩn đoán hình ảnh (PACS)")
def get_my_imaging_pacs(
    patient_id: Optional[str] = Query(None, description="ID hồ sơ bệnh nhân cần xem"),
    payload: dict = Depends(require_permission("account:self_view")),
    db: Session = Depends(get_db),
):
    """Lấy toàn bộ kết quả chẩn đoán hình ảnh PACS (X-Quang, Siêu âm, CT, MRI)."""
    return PatientService(db).get_imaging_pacs(account_id=payload["sub"], patient_id=patient_id)


@router.get("/patients/me/medical-history", summary="Thông tin hồ sơ và tiền sử bệnh lý")
def get_my_medical_history(
    patient_id: Optional[str] = Query(None, description="ID hồ sơ bệnh nhân cần xem"),
    payload: dict = Depends(require_permission("account:self_view")),
    db: Session = Depends(get_db),
):
    """Lấy thông tin hành chính, thẻ BHYT và tiền sử bệnh án của hồ sơ bệnh nhân."""
    return PatientService(db).get_patient_medical_history(account_id=payload["sub"], patient_id=patient_id)


# =========================================================================
# ENDPOINTS DOANH NGHIỆP & TÓM TẮT SỨC KHỎE (ERD MỚI)
# =========================================================================

@router.get("/companies", response_model=List[CompanySummaryResponse], summary="Tra cứu danh sách doanh nghiệp")
def list_companies(
    search: Optional[str] = Query(None, description="Từ khóa tìm kiếm theo tên, mã hoặc mã số thuế"),
    db: Session = Depends(get_db),
):
    """Bệnh nhân tra cứu doanh nghiệp để đăng ký gia nhập."""
    return PatientService(db).list_companies(search=search)


@router.post("/patients/me/company/join", response_model=PatientProfileResponse, summary="Gửi yêu cầu gia nhập doanh nghiệp")
def join_company(
    req: CompanyJoinRequest,
    patient_id: Optional[str] = Query(None, description="ID hồ sơ bệnh nhân"),
    payload: dict = Depends(require_permission("account:self_view")),
    db: Session = Depends(get_db),
):
    """Bệnh nhân yêu cầu tham gia doanh nghiệp và chọn quyền chia sẻ tóm tắt sức khỏe."""
    return PatientService(db).request_join_company(account_id=payload["sub"], patient_id=patient_id, req=req)


@router.patch("/patients/me/company/consent", response_model=PatientProfileResponse, summary="Cập nhật quyền chia sẻ tóm tắt sức khỏe")
def update_company_consent(
    req: CompanyConsentUpdateRequest,
    patient_id: Optional[str] = Query(None, description="ID hồ sơ bệnh nhân"),
    payload: dict = Depends(require_permission("account:self_view")),
    db: Session = Depends(get_db),
):
    """Bệnh nhân chủ động bật/tắt quyền chia sẻ tóm tắt sức khỏe cho doanh nghiệp."""
    return PatientService(db).update_company_health_share_consent(account_id=payload["sub"], patient_id=patient_id, req=req)


@router.post("/patients/me/company/leave", response_model=PatientProfileResponse, summary="Rời khỏi doanh nghiệp")
def leave_company(
    patient_id: Optional[str] = Query(None, description="ID hồ sơ bệnh nhân"),
    payload: dict = Depends(require_permission("account:self_view")),
    db: Session = Depends(get_db),
):
    """Bệnh nhân rời khỏi doanh nghiệp và hủy chia sẻ dữ liệu tóm tắt sức khỏe."""
    return PatientService(db).leave_company(account_id=payload["sub"], patient_id=patient_id)


# --- Endpoints Quản lý Doanh nghiệp & Đoàn khám ---

def _check_company_access(company_id: str, payload: dict, db: Session):
    role = payload.get("role")
    if role in ["ADMIN", "COORDINATOR"]:
        return
    comp = db.query(Company).filter(Company.id == company_id, Company.account_id == payload["sub"]).first()
    if not comp:
        raise PermissionDenied("Bạn không có quyền quản lý doanh nghiệp này.")


@router.get("/patients/me/managed-company", response_model=Optional[CompanySummaryResponse], summary="Doanh nghiệp do tài khoản này đại diện")
def get_my_managed_company(
    payload: dict = Depends(require_permission("account:self_view")),
    db: Session = Depends(get_db),
):
    """Lấy thông tin công ty mà tài khoản hiện tại đại diện/quản lý (nếu có)."""
    return PatientService(db).get_managed_company(payload["sub"])


@router.post(
    "/companies/{company_id}/join-codes",
    response_model=CompanyJoinCodeResponse,
    summary="Tạo mã tham gia doanh nghiệp dùng một lần",
)
def create_company_join_code(
    company_id: str,
    payload: dict = Depends(require_permission("account:self_view")),
    db: Session = Depends(get_db),
):
    """Tạo mã chỉ hiển thị ngay lúc tạo, có hiệu lực 10 phút và chỉ dùng một lần."""
    _check_company_access(company_id, payload, db)
    return PatientService(db).create_company_join_code(actor_id=payload["sub"], company_id=company_id)


@router.get(
    "/companies/{company_id}/profile-change-request",
    response_model=Optional[CompanyProfileChangeRequestResponse],
    summary="Lấy trạng thái yêu cầu thay đổi hồ sơ doanh nghiệp",
)
def get_company_profile_change_request(
    company_id: str,
    payload: dict = Depends(require_permission("account:self_view")),
    db: Session = Depends(get_db),
):
    _check_company_access(company_id, payload, db)
    return PatientService(db).get_latest_company_profile_change_request(company_id)


@router.post("/companies/{company_id}/profile-verification", summary="Cấp OTP xác nhận cập nhật hồ sơ doanh nghiệp")
def request_company_profile_otp(company_id: str,
    payload: dict = Depends(require_permission("account:self_view")), db: Session = Depends(get_db)):
    _check_company_access(company_id, payload, db)
    return PatientService(db).issue_company_profile_otp(payload["sub"], company_id)


@router.patch("/companies/{company_id}/profile", response_model=CompanySummaryResponse,
             summary="Cập nhật hồ sơ doanh nghiệp sau khi xác thực OTP")
def update_company_profile_with_otp(company_id: str, req: CompanyProfileOtpUpdateRequest,
    payload: dict = Depends(require_permission("account:self_view")), db: Session = Depends(get_db)):
    _check_company_access(company_id, payload, db)
    return PatientService(db).update_company_profile_with_otp(payload["sub"], company_id, req)


@router.get("/companies/{company_id}/members", response_model=List[CompanyMemberListItem], summary="Danh sách nhân viên doanh nghiệp")
def get_company_members(
    company_id: str,
    status: Optional[str] = Query(None, description="Lọc theo trạng thái: CHO_DUYET, DA_THAM_GIA"),
    payload: dict = Depends(require_permission("account:self_view")),
    db: Session = Depends(get_db),
):
    """Nhân viên hoặc đại diện doanh nghiệp xem danh sách nhân viên."""
    _check_company_access(company_id, payload, db)
    return PatientService(db).list_company_members(company_id=company_id, status=status)


@router.post("/companies/{company_id}/members/{patient_id}/approve", summary="Duyệt nhân viên gia nhập doanh nghiệp")
def approve_company_member(
    company_id: str,
    patient_id: str,
    payload: dict = Depends(require_permission("account:self_view")),
    db: Session = Depends(get_db),
):
    """Duyệt hồ sơ nhân viên vào công ty."""
    _check_company_access(company_id, payload, db)
    PatientService(db).approve_company_member(actor_id=payload["sub"], company_id=company_id, patient_id=patient_id)
    return {"message": "Duyệt nhân viên thành công"}


@router.post("/companies/{company_id}/members/{patient_id}/reject", summary="Từ chối yêu cầu gia nhập")
def reject_company_member(
    company_id: str,
    patient_id: str,
    req: Optional[CompanyMemberRejectRequest] = None,
    payload: dict = Depends(require_permission("account:self_view")),
    db: Session = Depends(get_db),
):
    """Từ chối yêu cầu gia nhập công ty (D03)."""
    _check_company_access(company_id, payload, db)
    PatientService(db).reject_company_member(actor_id=payload["sub"], company_id=company_id, patient_id=patient_id, req=req)
    return {"message": "Đã từ chối yêu cầu gia nhập"}


@router.delete("/companies/{company_id}/members/{patient_id}", summary="Xóa nhân viên khỏi doanh nghiệp")
def remove_company_member(
    company_id: str,
    patient_id: str,
    payload: dict = Depends(require_permission("account:self_view")),
    db: Session = Depends(get_db),
):
    """Xóa nhân viên khỏi danh sách công ty (D04.3)."""
    _check_company_access(company_id, payload, db)
    PatientService(db).remove_company_member(actor_id=payload["sub"], company_id=company_id, patient_id=patient_id)
    return {"message": "Đã xóa nhân viên khỏi doanh nghiệp"}


@router.post("/companies/{company_id}/members/proxy", response_model=PatientProfileResponse, summary="Doanh nghiệp tạo hộ nhân viên")
def create_proxy_member(
    company_id: str,
    req: CompanyMemberProxyCreateRequest,
    payload: dict = Depends(require_permission("account:self_view")),
    db: Session = Depends(get_db),
):
    """Doanh nghiệp tạo hộ nhân viên chưa dùng app. Mặc định cờ chia sẻ sức khỏe = False."""
    _check_company_access(company_id, payload, db)
    return PatientService(db).create_proxy_company_member(actor_id=payload["sub"], company_id=company_id, req=req)


# --- Endpoints Quản lý Đợt khám Doanh nghiệp (D05, D06, D07) ---

@router.get("/companies/{company_id}/packages", response_model=List[CompanyPackageOption], summary="Gói khám đoàn của doanh nghiệp")
def get_company_packages(
    company_id: str,
    payload: dict = Depends(require_permission("account:self_view")),
    db: Session = Depends(get_db),
):
    """Lấy danh sách các gói khám đoàn doanh nghiệp đang sở hữu để chọn khi tạo đợt khám."""
    _check_company_access(company_id, payload, db)
    return PatientService(db).list_company_packages(company_id=company_id)


@router.post("/companies/{company_id}/packages", summary="Gửi yêu cầu đăng ký gói khám đoàn")
def order_company_package(
    company_id: str,
    req: CompanyPackageOrderRequest,
    payload: dict = Depends(require_permission("account:self_view")),
    db: Session = Depends(get_db),
):
    """Doanh nghiệp đặt mua gói khám đoàn mới."""
    _check_company_access(company_id, payload, db)
    return PatientService(db).order_company_package(actor_id=payload["sub"], company_id=company_id, req=req)


@router.get("/companies/{company_id}/package-requests", summary="Yêu cầu gói khám doanh nghiệp")
def list_company_package_requests(company_id: str,
    payload: dict = Depends(require_permission("account:self_view")), db: Session = Depends(get_db)):
    from app.models.customer import CompanyOnlineRequest
    _check_company_access(company_id, payload, db)
    rows = db.query(CompanyOnlineRequest).filter(CompanyOnlineRequest.company_id == company_id).order_by(
        CompanyOnlineRequest.created_at.desc()).all()
    return [{"id": row.id, "package_id": row.package_id, "target_group": row.target_group,
             "quantity_registered": row.quantity_registered, "valid_from": row.valid_from,
             "valid_to": row.valid_to, "status": "PENDING_APPROVAL" if row.status == "PENDING" else row.status,
             "review_note": row.review_note, "created_at": row.created_at} for row in rows]


@router.get(
    "/companies/{company_id}/invoices",
    response_model=List[CompanyPackageInvoiceResponse],
    summary="Lịch sử hóa đơn gói khám doanh nghiệp",
)
def get_company_package_invoices(
    company_id: str,
    payload: dict = Depends(require_permission("account:self_view")),
    db: Session = Depends(get_db),
):
    """Chỉ trả hóa đơn thuộc doanh nghiệp mà tài khoản hiện tại được phép truy cập."""
    _check_company_access(company_id, payload, db)
    return PatientService(db).list_company_package_invoices(company_id=company_id)


@router.post("/companies/{company_id}/batches", response_model=CompanyExamBatchResponse, summary="Tạo đợt khám mới")
def create_batch(
    company_id: str,
    req: CompanyExamBatchCreate,
    payload: dict = Depends(require_permission("account:self_view")),
    db: Session = Depends(get_db),
):
    """Tạo đợt khám mới (D05)."""
    _check_company_access(company_id, payload, db)
    return PatientService(db).create_exam_batch(actor_id=payload["sub"], company_id=company_id, req=req)


@router.get("/companies/{company_id}/batches", response_model=List[CompanyExamBatchResponse], summary="Danh sách đợt khám của doanh nghiệp")
def list_batches(
    company_id: str,
    payload: dict = Depends(require_permission("account:self_view")),
    db: Session = Depends(get_db),
):
    """Danh sách đợt khám và tiến độ thời gian thực (D06, D07)."""
    _check_company_access(company_id, payload, db)
    return PatientService(db).list_exam_batches(company_id=company_id)


@router.get("/companies/{company_id}/batches/{batch_id}", response_model=CompanyExamBatchResponse, summary="Chi tiết đợt khám")
def get_batch(
    company_id: str,
    batch_id: str,
    payload: dict = Depends(require_permission("account:self_view")),
    db: Session = Depends(get_db),
):
    """Chi tiết đợt khám kèm các chỉ số tiến độ: Tổng số NV, Đã khám, Vắng mặt (D07)."""
    _check_company_access(company_id, payload, db)
    return PatientService(db).get_exam_batch(company_id=company_id, batch_id=batch_id)


@router.patch("/companies/{company_id}/batches/{batch_id}", response_model=CompanyExamBatchResponse, summary="Chỉnh sửa đợt khám")
def update_batch(
    company_id: str,
    batch_id: str,
    req: CompanyExamBatchUpdate,
    payload: dict = Depends(require_permission("account:self_view")),
    db: Session = Depends(get_db),
):
    """Chỉnh sửa thông tin đợt khám trước ngày bắt đầu (D06.1)."""
    _check_company_access(company_id, payload, db)
    return PatientService(db).update_exam_batch(actor_id=payload["sub"], company_id=company_id, batch_id=batch_id, req=req)


@router.post("/companies/{company_id}/batches/{batch_id}/cancel", response_model=CompanyExamBatchResponse, summary="Hủy đợt khám")
def cancel_batch(
    company_id: str,
    batch_id: str,
    payload: dict = Depends(require_permission("account:self_view")),
    db: Session = Depends(get_db),
):
    """Hủy đợt khám trước khi bắt đầu (D06.2)."""
    _check_company_access(company_id, payload, db)
    return PatientService(db).cancel_exam_batch(actor_id=payload["sub"], company_id=company_id, batch_id=batch_id)


@router.post("/companies/{company_id}/batches/{batch_id}/lock", response_model=CompanyExamBatchResponse, summary="Khóa đợt khám")
def lock_batch(
    company_id: str,
    batch_id: str,
    payload: dict = Depends(require_permission("account:self_view")),
    db: Session = Depends(get_db),
):
    """Doanh nghiệp khóa đợt khám để chốt danh sách nhân viên tham gia."""
    _check_company_access(company_id, payload, db)
    return PatientService(db).lock_exam_batch(actor_id=payload["sub"], company_id=company_id, batch_id=batch_id)


@router.post("/companies/{company_id}/batches/{batch_id}/unlock", response_model=CompanyExamBatchResponse, summary="Mở lại đợt khám")
def unlock_batch(
    company_id: str,
    batch_id: str,
    req: CompanyBatchUnlockRequest,
    payload: dict = Depends(require_permission("account:self_view")),
    db: Session = Depends(get_db),
):
    """Doanh nghiệp mở lại đợt khám đã khóa (yêu cầu cung cấp lý do mở lại)."""
    _check_company_access(company_id, payload, db)
    return PatientService(db).unlock_exam_batch(actor_id=payload["sub"], company_id=company_id, batch_id=batch_id, req=req)



@router.post("/companies/{company_id}/batches/{batch_id}/assign", response_model=List[CompanyBatchPatientItem], summary="Gán nhân viên vào đợt khám")
def assign_patients(
    company_id: str,
    batch_id: str,
    req: BatchAssignPatientsRequest,
    payload: dict = Depends(require_permission("account:self_view")),
    db: Session = Depends(get_db),
):
    """Gán danh sách nhân viên vào đợt khám (D05)."""
    _check_company_access(company_id, payload, db)
    return PatientService(db).assign_patients_to_batch(actor_id=payload["sub"], company_id=company_id, batch_id=batch_id, req=req)


@router.post("/companies/{company_id}/batches/{batch_id}/assign-all", response_model=List[CompanyBatchPatientItem], summary="Gán toàn bộ nhân viên vào đợt khám")
def assign_all_patients(
    company_id: str,
    batch_id: str,
    payload: dict = Depends(require_permission("account:self_view")),
    db: Session = Depends(get_db),
):
    _check_company_access(company_id, payload, db)
    batch = db.query(CompanyExamBatch).filter(
        CompanyExamBatch.id == batch_id,
        CompanyExamBatch.company_id == company_id,
    ).first()
    if not batch:
        raise ResourceNotFound("CompanyExamBatch", batch_id)
    already_assigned_ids = [row[0] for row in db.query(CompanyBatchPatient.patient_id)
        .join(CompanyExamBatch, CompanyExamBatch.id == CompanyBatchPatient.batch_id)
        .filter(
            CompanyExamBatch.company_package_registration_id == batch.company_package_registration_id,
            CompanyExamBatch.status != "CANCELLED",
        ).distinct().all()]
    patient_query = db.query(Patient.id).filter(
        Patient.company_id == company_id,
        Patient.company_join_status == "DA_THAM_GIA",
    )
    if already_assigned_ids:
        patient_query = patient_query.filter(~Patient.id.in_(already_assigned_ids))
    patient_ids = [row[0] for row in patient_query.all()]
    if not patient_ids:
        return PatientService(db).list_batch_patients(company_id=company_id, batch_id=batch_id)
    return PatientService(db).assign_patients_to_batch(
        actor_id=payload["sub"], company_id=company_id, batch_id=batch_id,
        req=BatchAssignPatientsRequest(patient_ids=patient_ids),
    )


@router.post("/companies/{company_id}/members/import-csv", response_model=List[CompanyBatchPatientItem], summary="Nhập nhân viên từ CSV và gán vào đợt")
def import_company_members_csv(company_id: str, req: CompanyCsvImportRequest,
    payload: dict = Depends(require_permission("account:self_view")), db: Session = Depends(get_db)):
    import csv
    import io
    _check_company_access(company_id, payload, db)
    reader = csv.DictReader(io.StringIO(req.csv.lstrip("\ufeff")))
    normalized_headers = {h.strip().lower() for h in (reader.fieldnames or [])}
    required = {"employee_code", "full_name", "phone_number", "date_of_birth", "gender"}
    if not reader.fieldnames or not required.issubset(normalized_headers):
        from app.core.exceptions import ConstraintViolation
        raise ConstraintViolation("CSV cần có cột employee_code, full_name, phone_number, date_of_birth và gender.")
    code_header = next(h for h in reader.fieldnames if h.strip().lower() == "employee_code")
    full_name_header = next(h for h in reader.fieldnames if h.strip().lower() == "full_name")
    phone_header = next(h for h in reader.fieldnames if h.strip().lower() == "phone_number")
    dob_header = next(h for h in reader.fieldnames if h.strip().lower() == "date_of_birth")
    gender_header = next(h for h in reader.fieldnames if h.strip().lower() == "gender")
    id_header = next((h for h in reader.fieldnames if h.strip().lower() == "id_card_number"), None)
    department_header = next((h for h in reader.fieldnames if h.strip().lower() == "department"), None)
    imported = [row for row in reader if row.get(code_header, "").strip()]
    codes = [row[code_header].strip() for row in imported]
    if len(set(codes)) != len(codes):
        from app.core.exceptions import ConstraintViolation
        raise ConstraintViolation("CSV có mã nhân viên bị trùng.")
    patients = db.query(Patient).filter(Patient.company_id == company_id).all()
    from app.core.exceptions import ConstraintViolation
    other_company_codes = [p for p in db.query(Patient).filter(Patient.employee_code.in_(codes)).all()
                           if p.company_id != company_id]
    if other_company_codes:
        raise ConstraintViolation("Một số mã nhân viên đã được ghi nhận ở doanh nghiệp khác.")
    by_code = {p.employee_code.strip(): p for p in patients if p.employee_code}
    code_to_id = {code: member.id for code, member in by_code.items()}
    for row in imported:
        code = row[code_header].strip()
        full_name = row[full_name_header].strip()
        phone = row[phone_header].strip()
        if not full_name or not phone:
            raise ConstraintViolation(f"Thiếu họ tên hoặc số điện thoại tại dòng {reader.line_num}.")
        member = by_code.get(code)
        if member:
            if full_name.casefold() != member.full_name.strip().casefold() or \
                    "".join(filter(str.isdigit, phone)) != "".join(filter(str.isdigit, member.phone_number)):
                raise ConstraintViolation(f"Thông tin tên hoặc số điện thoại không khớp mã nhân viên {code}.")
            if member.company_join_status != "DA_THAM_GIA":
                member.company_join_status = "DA_THAM_GIA"
                member.company_joined_at = get_utc_now()
            continue
        from datetime import date as date_type
        try:
            dob = date_type.fromisoformat(row[dob_header].strip())
        except ValueError as exc:
            raise ConstraintViolation(f"Ngày sinh không hợp lệ tại dòng CSV của {code} (dùng YYYY-MM-DD).") from exc
        gender = row[gender_header].strip().upper()
        if gender not in {"MALE", "FEMALE", "OTHER"}:
            raise ConstraintViolation(f"Giới tính không hợp lệ tại dòng CSV của {code}.")
        member = Patient(
            full_name=full_name, phone_number=phone, date_of_birth=dob, gender=gender,
            id_card_number=(row.get(id_header) or "").strip() or None if id_header else None,
            employee_code=code,
            department=(row.get(department_header) or "").strip() or None if department_header else None,
            company_id=company_id, company_join_status="DA_THAM_GIA", company_joined_at=get_utc_now(),
            is_health_share_consented=False, creator_type="COMPANY", account_id=None,
        )
        db.add(member)
        db.flush()
        by_code[code] = member
        code_to_id[code] = member.id
    if not codes:
        return []
    return PatientService(db).assign_patients_to_batch(payload["sub"], company_id, req.batch_id,
        BatchAssignPatientsRequest(patient_ids=[code_to_id[code] for code in codes]))


@router.get("/companies/{company_id}/batches/{batch_id}/patients", response_model=List[CompanyBatchPatientItem], summary="Danh sách nhân viên trong đợt khám")
def list_batch_patients(
    company_id: str,
    batch_id: str,
    payload: dict = Depends(require_permission("account:self_view")),
    db: Session = Depends(get_db),
):
    """Danh sách nhân viên tham gia đợt khám (PHANBODOTKHAM)."""
    _check_company_access(company_id, payload, db)
    return PatientService(db).list_batch_patients(company_id=company_id, batch_id=batch_id)


@router.delete("/companies/{company_id}/batches/{batch_id}/patients/{patient_id}", summary="Xóa nhân viên khỏi đợt khám")
def remove_patient_from_batch(
    company_id: str,
    batch_id: str,
    patient_id: str,
    payload: dict = Depends(require_permission("account:self_view")),
    db: Session = Depends(get_db),
):
    """Xóa nhân viên khỏi đợt khám trước khi khám (D06.1)."""
    _check_company_access(company_id, payload, db)
    PatientService(db).remove_patient_from_batch(actor_id=payload["sub"], company_id=company_id, batch_id=batch_id, patient_id=patient_id)
    return {"message": "Đã xóa nhân viên khỏi đợt khám"}


@router.get("/companies/{company_id}/health-summaries", response_model=List[HealthSummaryResponse], summary="Báo cáo tóm tắt sức khỏe đoàn")
def get_company_health_summaries(
    company_id: str,
    payload: dict = Depends(require_permission("account:self_view")),
    db: Session = Depends(get_db),
):
    """Doanh nghiệp xem tóm tắt sức khỏe (chỉ hiển thị nhân viên đã tham gia và đồng ý chia sẻ)."""
    _check_company_access(company_id, payload, db)
    return PatientService(db).get_company_health_summaries(company_id=company_id)


@router.post("/health-summaries/publish", response_model=HealthSummaryResponse, summary="Bác sĩ công bố tóm tắt sức khỏe")
def publish_health_summary(
    req: HealthSummaryCreateRequest,
    payload: dict = Depends(require_permission("order:create")),
    db: Session = Depends(get_db),
):
    """Bác sĩ kết luận tạo tóm tắt sức khỏe sau đợt khám đoàn."""
    return PatientService(db).publish_health_summary(actor_id=payload["sub"], req=req)


# --- Thông báo & Lịch đợt khám doanh nghiệp cho Bệnh nhân cá nhân ---

@router.get("/patients/me/notifications", response_model=List[NotificationResponse], summary="Danh sách thông báo của tôi")
@router.get("/patient/notifications", response_model=List[NotificationResponse], summary="Danh sách thông báo của tôi (alias)")
def get_my_notifications(
    payload: dict = Depends(require_permission("account:self_view")),
    db: Session = Depends(get_db),
):
    """Bệnh nhân nhận danh sách thông báo (đợt khám, kết quả, hàng đợi...)."""
    return PatientService(db).list_notifications(account_id=payload["sub"])


@router.post("/patients/me/notifications/{notification_id}/read", summary="Đánh dấu thông báo đã đọc")
@router.post("/patient/notifications/{notification_id}/read", summary="Đánh dấu thông báo đã đọc (alias)")
def mark_notification_read(
    notification_id: str,
    payload: dict = Depends(require_permission("account:self_view")),
    db: Session = Depends(get_db),
):
    """Bệnh nhân đánh dấu đã đọc thông báo."""
    PatientService(db).mark_notification_as_read(account_id=payload["sub"], notification_id=notification_id)
    return {"message": "Đã đánh dấu thông báo đã đọc"}


@router.post("/patients/me/notifications/read-all", summary="Đánh dấu tất cả thông báo đã đọc")
@router.post("/patient/notifications/read-all", summary="Đánh dấu tất cả thông báo đã đọc (alias)")
def mark_all_notifications_read(
    payload: dict = Depends(require_permission("account:self_view")),
    db: Session = Depends(get_db),
):
    """Đánh dấu toàn bộ thông báo chưa đọc của tài khoản hiện tại là đã đọc."""
    updated_count = PatientService(db).mark_all_notifications_as_read(account_id=payload["sub"])
    return {"message": "Đã đánh dấu tất cả thông báo đã đọc", "updated_count": updated_count}


@router.get("/patients/me/enterprise-packages", response_model=List[PatientCompanyBatchSummary], summary="Các suất gói khám doanh nghiệp của tôi")
@router.get("/patients/me/company-batches", response_model=List[PatientCompanyBatchSummary], summary="Các đợt khám doanh nghiệp tôi tham gia")
@router.get("/patient/company-batches", response_model=List[PatientCompanyBatchSummary], summary="Các đợt khám doanh nghiệp tôi tham gia (alias)")
def get_my_company_batches(
    status: Optional[str] = Query(None, description="AVAILABLE, BOOKED, USED hoặc EXPIRED"),
    payload: dict = Depends(require_permission("account:self_view")),
    db: Session = Depends(get_db),
):
    """Bệnh nhân xem danh sách đợt khám doanh nghiệp mà mình được phân bổ tham gia."""
    rows = PatientService(db).list_my_company_batches(account_id=payload["sub"])
    return [row for row in rows if not status or row.assignment_status == status.upper()]


@router.post(
    "/patients/me/enterprise-packages/{assignment_id}/book",
    response_model=AppointmentResponse,
    summary="Đặt lịch cho suất khám doanh nghiệp",
)
@router.post(
    "/patients/me/company-batches/{assignment_id}/appointments",
    response_model=AppointmentResponse,
    summary="Đặt hoặc đổi lịch cho suất khám doanh nghiệp",
)
def book_company_batch_appointment(
    assignment_id: str,
    req: CompanyBatchAppointmentRequest,
    payload: dict = Depends(require_permission("appointment:self_manage")),
    db: Session = Depends(get_db),
):
    return PatientService(db).book_company_batch_appointment(payload["sub"], assignment_id, req)


@router.patch("/patients/me/enterprise-packages/{assignment_id}/reschedule", response_model=AppointmentResponse)
def reschedule_enterprise_package(assignment_id: str, req: CompanyBatchAppointmentRequest,
    payload: dict = Depends(require_permission("appointment:self_manage")), db: Session = Depends(get_db)):
    return PatientService(db).book_company_batch_appointment(payload["sub"], assignment_id, req)


@router.get("/patients/me/enterprise-packages/{assignment_id}/available-schedules")
def enterprise_package_schedules(assignment_id: str, month: Optional[str] = Query(None),
    payload: dict = Depends(require_permission("account:self_view")), db: Session = Depends(get_db)):
    from app.models.customer import CompanyBatchPatient, CompanyExamBatch
    assignment = db.query(CompanyBatchPatient).join(CompanyExamBatch).filter(
        CompanyBatchPatient.id == assignment_id,
        CompanyExamBatch.id == CompanyBatchPatient.batch_id,
    ).first()
    patient = db.query(Patient).filter(Patient.account_id == payload["sub"], Patient.is_account_owner.is_(True)).first()
    if not assignment or not patient or assignment.patient_id != patient.id:
        raise ResourceNotFound("CompanyBatchAssignment", assignment_id)
    registration = assignment.batch.package_registration
    response = PackageService(db).get_available_schedules_for_package(registration.package_id, month)
    response.days = [day for day in response.days if assignment.batch.start_date.isoformat() <= day.date <= assignment.batch.end_date.isoformat()
                     and registration.valid_from.date().isoformat() <= day.date <= registration.valid_to.date().isoformat()]
    return response


@router.post(
    "/patients/me/enterprise-packages/{assignment_id}/cancel-booking",
    summary="Hủy lịch suất khám doanh nghiệp",
)
@router.delete(
    "/patients/me/enterprise-packages/{assignment_id}/cancel-booking",
    summary="Hủy lịch suất khám doanh nghiệp",
)
@router.delete(
    "/patients/me/company-batches/{assignment_id}/appointments",
    summary="Thu hồi lịch hẹn doanh nghiệp trước check-in",
)
def cancel_company_batch_appointment(
    assignment_id: str,
    payload: dict = Depends(require_permission("appointment:self_manage")),
    db: Session = Depends(get_db),
):
    PatientService(db).cancel_company_batch_appointment(payload["sub"], assignment_id)
    return {"message": "Đã thu hồi lịch hẹn. Suất khám đã trở lại trạng thái còn khả dụng."}






