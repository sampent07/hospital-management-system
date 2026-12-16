from datetime import date
from typing import Annotated, List, Dict, Any, Literal
from fastapi import APIRouter, BackgroundTasks, Depends, Query, Response
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.exceptions import PermissionDenied
from app.core.permissions import ROLE_PERMISSIONS, require_permission
from app.core.websocket import ws_manager
from app.models import Company, ServicePoint
from app.schemas.admin import (
    AccountCreate,
    AccountUpdate,
    CatalogWrite,
    DashboardResponse,
    JsonValue,
    NotificationPage,
    ProfileReview,
    RecordFilters,
    RecordPage,
    SettingWrite,
    ValidationResponse,
)
from app.schemas.auth import AccountResponse
from app.schemas.staffing import (
    EligibilityPreview,
    EligibilityRoom,
    ProfessionalProfileWrite,
    RoomCoverage,
    ScheduleStatusWrite,
    ScheduleWrite,
)
from app.schemas.patient import (
    CompanyBatchPatientItem,
    CompanyExamBatchResponse,
    CompanyProfileChangeRejectRequest,
    CompanyProfileChangeRequestResponse,
    CompanySummaryResponse,
)
from app.services.patient_service import PatientService
from app.services.admin_service import AdminService
from app.services.company_online_service import CompanyOnlineService
from app.services.notification_service import NotificationService
from app.services.profile_service import ProfileService
from app.services.staffing_service import StaffingService

router = APIRouter(
    prefix="/admin",
    tags=["Quản trị"],
    dependencies=[Depends(require_permission("dashboard:view"))],
)
Database = Annotated[Session, Depends(get_db)]
Actor = Annotated[dict, Depends(require_permission("dashboard:view"))]
StaffActor = Annotated[dict, Depends(require_permission("staff:manage"))]


def _check_service_catalog_access(resource: str, actor: dict, *, write: bool) -> None:
    if resource not in {"service-points", "exam-services"}:
        return
    permissions = ROLE_PERMISSIONS.get(actor.get("role", ""), set())
    if write:
        required = {"service:manage"}
    elif resource == "service-points":
        # System administrators may select an existing point when assigning staff.
        required = {"service:view", "service:manage", "service:reference"}
    else:
        required = {"service:view", "service:manage"}
    if not permissions.intersection(required):
        action = "quản lý" if write else "xem"
        raise PermissionDenied(f"Vai trò này không có quyền {action} danh mục dịch vụ.")


def _check_staff_resource_access(resource: str, actor: dict) -> None:
    if resource in {"accounts", "profile-requests"} and "staff:manage" not in ROLE_PERMISSIONS.get(actor.get("role", ""), set()):
        raise PermissionDenied("Chỉ Ban Điều Hành được quyền quản lý hồ sơ nhân sự bệnh viện.")


def _check_role_resource_access(resource: str, actor: dict, *, write: bool) -> None:
    role = actor.get("role")
    permissions = ROLE_PERMISSIONS.get(role, set())
    if resource == "constraints" and "constraint:business_manage" not in permissions:
        raise PermissionDenied("Ràng buộc gói/dịch vụ chỉ thuộc quyền Ban Điều Hành.")
    if resource == "system-constraints" and "constraint:system_manage" not in permissions:
        raise PermissionDenied("Ràng buộc hệ thống chỉ thuộc quyền Quản trị Hệ thống.")
    if resource == "companies":
        if not permissions.intersection({"company:manage", "company:system_manage"}):
            raise PermissionDenied("Vai trò này không được xem doanh nghiệp.")
        if write and "company:system_manage" not in permissions:
            raise PermissionDenied("Chỉ Quản trị Hệ thống được khóa, mở khóa hoặc xóa doanh nghiệp.")


def _check_company_status_only(resource: str, request: CatalogWrite, record_id: str | None, db: Session, actor: dict) -> None:
    if resource != "companies" or actor.get("role") != "SYSTEM_ADMIN":
        return
    if not record_id:
        raise PermissionDenied("Doanh nghiệp phải đăng ký và xác minh OTP; Admin không tạo pháp nhân thay doanh nghiệp.")
    row = db.get(Company, record_id)
    if row is None:
        return
    for field in ("code", "name", "tax_code", "contact_person", "phone_number", "email", "address"):
        if getattr(request, field) != getattr(row, field):
            raise PermissionDenied("Quản trị Hệ thống chỉ được đổi trạng thái doanh nghiệp; thông tin pháp nhân được xác nhận qua OTP.")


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


@router.get("/dashboard-stats", response_model=DashboardResponse)
def dashboard(
    db: Database,
    start_date: date | None = None,
    end_date: date | None = None,
    days: int = Query(1, ge=1, le=367),
    service_point_id: str | None = Query(None, max_length=36),
    selected_date: date | None = None,
    status: Literal["", "REGISTERED", "IN_PROGRESS", "COMPLETED", "CANCELLED"] = "",
    page: int = Query(1, ge=1),
    page_size: int = Query(12, ge=1, le=100),
):
    """Nhận khoảng ngày; trả thống kê, ném lỗi nếu khoảng ngày không hợp lệ."""
    return AdminService(db).dashboard(
        start_date,
        end_date,
        days,
        service_point_id,
        selected_date,
        status,
        page,
        page_size,
    )


@router.get("/reports.csv", response_class=Response)
def report(
    db: Database,
    start_date: date | None = None,
    end_date: date | None = None,
    days: int = Query(1, ge=1, le=367),
    service_point_id: str | None = Query(None, max_length=36),
    selected_date: date | None = None,
    status: Literal["", "REGISTERED", "IN_PROGRESS", "COMPLETED", "CANCELLED"] = "",
    page: int = Query(1, ge=1),
    page_size: int = Query(12, ge=1, le=100),
):
    """Nhận khoảng ngày; trả CSV thống kê, ném lỗi nếu khoảng ngày sai."""
    return Response(
        AdminService(db).export_report(
            start_date,
            end_date,
            days,
            service_point_id,
            selected_date,
            status,
            page,
            page_size,
        ),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="opd-report.csv"'},
    )


@router.get("/notifications", response_model=NotificationPage)
def notifications(
    db: Database,
    actor: Actor,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
):
    """Trả thông báo riêng của Admin hiện tại và số chưa đọc."""
    return NotificationService(db).repo.list_for(actor["sub"], page, page_size)


@router.put("/notifications/{notification_id}/read", response_model=dict[str, bool])
def read_notification(notification_id: str, db: Database, actor: Actor):
    """Đánh dấu thông báo của chính mình đã đọc; lỗi nếu khác người nhận."""
    return NotificationService(db).mark_read(notification_id, actor["sub"])


@router.get("/company-visits.csv", response_class=Response)
def company_report(db: Database, filters: Annotated[RecordFilters, Query()]):
    """Xuất thống kê tiến độ khám theo doanh nghiệp; không suy diễn kết quả sức khỏe."""
    return Response(
        AdminService(db).export_company_visits(filters),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="company-visits.csv"'},
    )


@router.get("/settings", response_model=list[dict[str, JsonValue]])
def settings_list(
    db: Database, _actor: Annotated[dict, Depends(require_permission("system:config"))]
):
    """Trả cấu hình công khai, không nhận tham số và không trả secret."""
    return AdminService(db).list_settings()


@router.put("/settings/{key}", response_model=dict[str, JsonValue])
def setting_update(
    key: str, request: SettingWrite, db: Database,
    actor: Annotated[dict, Depends(require_permission("system:config"))],
    tasks: BackgroundTasks,
):
    """Nhận khóa và giá trị; trả cấu hình đã lưu, ném lỗi khi giá trị bị cấm."""
    result = AdminService(db).update_setting(key, request.value, actor["sub"])
    tasks.add_task(ws_manager.broadcast_admin_event, "admin.updated")
    return result


@router.post("/constraints/validate", response_model=ValidationResponse)
def validate_constraints(
    db: Database, _actor: Annotated[dict, Depends(require_permission("constraint:business_manage"))]
):
    """Kiểm tra toàn bộ ràng buộc; trả kết quả và các xung đột, không ghi dữ liệu."""
    return AdminService(db).validate_constraints()


@router.post("/accounts", response_model=AccountResponse, status_code=201)
def account_create(
    request: AccountCreate, db: Database, actor: StaffActor, tasks: BackgroundTasks
):
    """Nhận tài khoản mới; trả hồ sơ an toàn, ném lỗi trùng hoặc phân quyền."""
    result = AdminService(db).create_account(request, actor["sub"])
    tasks.add_task(ws_manager.broadcast_admin_event, "admin.updated")
    return result


@router.put("/accounts/{account_id}", response_model=AccountResponse)
def account_update(
    account_id: str,
    request: AccountUpdate,
    db: Database,
    actor: StaffActor,
    tasks: BackgroundTasks,
):
    """Nhận thay đổi tài khoản; trả tài khoản, ném lỗi phân quyền hoặc trạng thái."""
    result = AdminService(db).update_account(account_id, request, actor["sub"])
    tasks.add_task(ws_manager.broadcast_admin_event, "admin.updated")
    return result


@router.get("/visits/{visit_id}", response_model=dict[str, JsonValue])
def visit_detail(visit_id: str, db: Database):
    """Nhận ID lượt khám; trả tiến độ/lộ trình chỉ đọc hoặc lỗi không tìm thấy."""
    return AdminService(db).repo.visit_detail(visit_id)


@router.get("/decisions/{decision_id}", response_model=dict[str, JsonValue])
def decision_detail(decision_id: str, db: Database):
    """Nhận ID; trả quyết định và đủ bước lộ trình, lỗi khi không tìm thấy."""
    return AdminService(db).repo.decision_detail(decision_id)


@router.put("/profile-requests/{request_id}", response_model=dict[str, JsonValue])
def review_profile(
    request_id: str,
    request: ProfileReview,
    db: Database,
    actor: StaffActor,
    tasks: BackgroundTasks,
):
    """Nhận quyết định duyệt; trả yêu cầu, ném lỗi quyền hoặc xung đột."""
    result = ProfileService(db).review(request_id, request, actor["sub"])
    tasks.add_task(ws_manager.broadcast_admin_event, "admin.updated")
    return result


@router.get("/log-actors", response_model=RecordPage)
def log_actors(
    db: Database, page: int = Query(1, ge=1), page_size: int = Query(100, ge=1, le=100)
):
    """Nhận phân trang; trả ID/tên người trong nhật ký, ném lỗi nếu chưa có quyền xem."""
    return AdminService(db).repo.log_actors(page, page_size)


@router.get("/service-points/{point_id}/coverage", response_model=RoomCoverage)
def room_coverage(
    point_id: str,
    db: Database,
    payload: dict = Depends(require_permission("service:view")),
):
    """Trả định biên và cảnh báo thiếu bác sĩ của đúng điểm khám."""
    service = StaffingService(db)
    service.admin.get(ServicePoint, point_id)
    return service.room_coverage([point_id])[0]


@router.get("/staffing-catalog", response_model=dict[str, JsonValue])
def staffing_catalog(db: Database, actor: StaffActor):
    """Trả danh mục bằng/chuyên ngành và mapping đã cấu hình cho Admin."""
    return StaffingService(db).repo.catalog()


@router.get(
    "/doctors/{doctor_id}/professional-profile", response_model=ProfessionalProfileWrite
)
def professional_profile(doctor_id: str, db: Database, actor: StaffActor):
    """Trả văn bằng và phạm vi đang lưu của bác sĩ; không tự xác minh dữ liệu cũ."""
    return StaffingService(db).repo.profile(doctor_id)


@router.post("/doctor-eligibility", response_model=list[EligibilityRoom])
def doctor_eligibility(request: EligibilityPreview, db: Database, actor: StaffActor):
    """Xem trước điều kiện phòng từ bản nháp; không lưu hoặc cấp quyền."""
    return StaffingService(db).eligibility(
        request.doctor_id, request.profile, request.license_number or None
    )


@router.get(
    "/service-points/{point_id}/staff", response_model=list[dict[str, JsonValue]]
)
def room_staff(
    point_id: str,
    db: Database,
    payload: dict = Depends(require_permission("service:view")),
):
    """Trả nhân sự hoạt động đang phân công tại phòng, gồm bác sĩ và điều phối viên."""
    return StaffingService(db).repo.room_staff(point_id)


@router.get("/doctors/{doctor_id}/transfers", response_model=RecordPage)
def transfer_history(
    doctor_id: str,
    db: Database,
    actor: StaffActor,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
):
    """Trả lịch sử điều chuyển bất biến, có phân trang."""
    return StaffingService(db).repo.history(doctor_id, page, page_size)


@router.get("/doctors/{doctor_id}/schedules", response_model=RecordPage)
def doctor_schedules(
    doctor_id: str,
    db: Database,
    actor: StaffActor,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
):
    """Trả lịch làm việc phục vụ kiểm tra xung đột trước khi chuyển phòng."""
    return StaffingService(db).repo.schedules(doctor_id, page, page_size)


@router.post(
    "/doctors/{doctor_id}/schedules",
    response_model=dict[str, JsonValue],
    status_code=201,
)
def create_doctor_schedule(
    doctor_id: str, request: ScheduleWrite, db: Database, actor: StaffActor
):
    """Tạo lịch có kiểm tra chuyên môn và trùng thời gian; lỗi không ghi dữ liệu."""
    return StaffingService(db).save_schedule(doctor_id, request, actor["sub"])


@router.put(
    "/doctors/{doctor_id}/schedules/{schedule_id}", response_model=dict[str, JsonValue]
)
def close_doctor_schedule(
    doctor_id: str,
    schedule_id: str,
    request: ScheduleStatusWrite,
    db: Database,
    actor: StaffActor,
):
    """Đóng/hủy lịch đã xử lý, ghi audit để có thể điều chuyển tiếp."""
    return StaffingService(db).save_schedule(
        doctor_id, request, actor["sub"], schedule_id
    )


@router.put("/company-requests/{request_id}", response_model=dict[str, JsonValue])
def review_company(
    request_id: str,
    request: ProfileReview,
    db: Database,
    actor: Actor,
    tasks: BackgroundTasks,
):
    """Duyệt đăng ký doanh nghiệp một lần; tạo đợt khám khi chấp thuận."""
    result = CompanyOnlineService(db).review(request_id, request, actor["sub"])
    tasks.add_task(ws_manager.broadcast_admin_event, "admin.updated")
    return result


@router.put(
    "/company-account-requests/{request_id}", response_model=dict[str, JsonValue]
)
def review_company_account(
    request_id: str,
    request: ProfileReview,
    db: Database,
    actor: Actor,
    tasks: BackgroundTasks,
):
    """Đăng ký doanh nghiệp được kích hoạt bằng OTP; không còn bước duyệt tài khoản."""
    raise PermissionDenied("Không duyệt đăng ký doanh nghiệp. OTP hợp lệ sẽ kích hoạt tài khoản trực tiếp.")


@router.get("/{resource}", response_model=RecordPage)
def list_records(
    resource: str,
    db: Database,
    filters: Annotated[RecordFilters, Query()],
    actor: Actor,
):
    """Nhận bộ lọc; trả danh sách phân trang hoặc lỗi danh mục không tồn tại."""
    _check_staff_resource_access(resource, actor)
    _check_role_resource_access(resource, actor, write=False)
    _check_service_catalog_access(resource, actor, write=False)
    result = AdminService(db).list_records(resource, filters)
    if resource == "companies" and actor.get("role") == "HOSPITAL_MANAGER":
        result["items"] = [
            {key: item.get(key) for key in ("id", "code", "name", "status")}
            for item in result["items"]
        ]
    return result


@router.post("/{resource}", response_model=dict[str, JsonValue], status_code=201)
def create_record(
    resource: str,
    request: CatalogWrite,
    db: Database,
    actor: Actor,
    tasks: BackgroundTasks,
):
    """Nhận danh mục mới; trả bản ghi, ném lỗi ràng buộc hoặc mã trùng."""
    _check_staff_resource_access(resource, actor)
    _check_role_resource_access(resource, actor, write=True)
    _check_company_status_only(resource, request, None, db, actor)
    _check_service_catalog_access(resource, actor, write=True)
    result = AdminService(db).save_catalog(resource, request, actor["sub"])
    tasks.add_task(ws_manager.broadcast_admin_event, "admin.updated")
    return result


@router.put("/{resource}/{record_id}", response_model=dict[str, JsonValue])
def update_record(
    resource: str,
    record_id: str,
    request: CatalogWrite,
    db: Database,
    actor: Actor,
    tasks: BackgroundTasks,
):
    """Nhận danh mục sửa; trả bản ghi hoặc lỗi ràng buộc/tham chiếu."""
    _check_staff_resource_access(resource, actor)
    _check_role_resource_access(resource, actor, write=True)
    _check_company_status_only(resource, request, record_id, db, actor)
    _check_service_catalog_access(resource, actor, write=True)
    result = AdminService(db).save_catalog(resource, request, actor["sub"], record_id)
    tasks.add_task(ws_manager.broadcast_admin_event, "admin.updated")
    return result
