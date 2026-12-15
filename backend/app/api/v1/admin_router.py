"""API quản trị; mọi nghiệp vụ và truy vấn nằm ngoài router."""

from datetime import date
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, Query, Response
from pydantic import JsonValue
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.permissions import require_admin_resource, require_permission
from app.core.websocket import ws_manager
from app.models import ServicePoint
from app.schemas.admin import (
    AccountCreate,
    AccountUpdate,
    CatalogWrite,
    DashboardResponse,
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
from app.services.admin_service import AdminService
from app.services.company_account_service import CompanyAccountService
from app.services.company_online_service import CompanyOnlineService
from app.services.notification_service import NotificationService
from app.services.profile_service import ProfileService
from app.services.staffing_service import StaffingService

router = APIRouter(
    prefix="/admin",
    tags=["Quản trị"],
    dependencies=[Depends(require_admin_resource)],
)
Database = Annotated[Session, Depends(get_db)]
Actor = Annotated[dict, Depends(require_permission("admin:access"))]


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
def settings_list(db: Database):
    """Trả cấu hình công khai, không nhận tham số và không trả secret."""
    return AdminService(db).list_settings()


@router.put("/settings/{key}", response_model=dict[str, JsonValue])
def setting_update(
    key: str, request: SettingWrite, db: Database, actor: Actor, tasks: BackgroundTasks
):
    """Nhận khóa và giá trị; trả cấu hình đã lưu, ném lỗi khi giá trị bị cấm."""
    result = AdminService(db).update_setting(key, request.value, actor["sub"])
    tasks.add_task(ws_manager.broadcast_admin_event, "admin.updated")
    return result


@router.post("/constraints/validate", response_model=ValidationResponse)
def validate_constraints(db: Database):
    """Kiểm tra toàn bộ ràng buộc; trả kết quả và các xung đột, không ghi dữ liệu."""
    return AdminService(db).validate_constraints()


@router.post("/accounts", response_model=AccountResponse, status_code=201)
def account_create(
    request: AccountCreate, db: Database, actor: Actor, tasks: BackgroundTasks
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
    actor: Actor,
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
    actor: Actor,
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
def room_coverage(point_id: str, db: Database):
    """Trả định biên và cảnh báo thiếu bác sĩ của đúng điểm khám."""
    service = StaffingService(db)
    service.admin.get(ServicePoint, point_id)
    return service.room_coverage([point_id])[0]


@router.get("/staffing-catalog", response_model=dict[str, JsonValue])
def staffing_catalog(db: Database):
    """Trả danh mục bằng/chuyên ngành và mapping đã cấu hình cho Admin."""
    return StaffingService(db).repo.catalog()


@router.get(
    "/doctors/{doctor_id}/professional-profile", response_model=ProfessionalProfileWrite
)
def professional_profile(doctor_id: str, db: Database):
    """Trả văn bằng và phạm vi đang lưu của bác sĩ; không tự xác minh dữ liệu cũ."""
    return StaffingService(db).repo.profile(doctor_id)


@router.post("/doctor-eligibility", response_model=list[EligibilityRoom])
def doctor_eligibility(request: EligibilityPreview, db: Database):
    """Xem trước điều kiện phòng từ bản nháp; không lưu hoặc cấp quyền."""
    return StaffingService(db).eligibility(
        request.doctor_id, request.profile, request.license_number or None
    )


@router.get(
    "/service-points/{point_id}/staff", response_model=list[dict[str, JsonValue]]
)
def room_staff(point_id: str, db: Database):
    """Trả nhân sự hoạt động đang phân công tại phòng, gồm bác sĩ và điều phối viên."""
    return StaffingService(db).repo.room_staff(point_id)


@router.get("/doctors/{doctor_id}/transfers", response_model=RecordPage)
def transfer_history(
    doctor_id: str,
    db: Database,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
):
    """Trả lịch sử điều chuyển bất biến, có phân trang."""
    return StaffingService(db).repo.history(doctor_id, page, page_size)


@router.get("/doctors/{doctor_id}/schedules", response_model=RecordPage)
def doctor_schedules(
    doctor_id: str,
    db: Database,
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
    doctor_id: str, request: ScheduleWrite, db: Database, actor: Actor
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
    actor: Actor,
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
    """Admin duyệt/từ chối tài khoản doanh nghiệp một lần, ghi quyết định và thời điểm."""
    result = CompanyAccountService(db).review(request_id, request, actor["sub"])
    tasks.add_task(ws_manager.broadcast_admin_event, "admin.updated")
    return result


@router.get("/{resource}", response_model=RecordPage)
def list_records(
    resource: str,
    db: Database,
    filters: Annotated[RecordFilters, Query()],
    actor: Actor,
):
    """Nhận bộ lọc; trả danh sách phân trang hoặc lỗi danh mục không tồn tại."""
    return AdminService(db).list_records(resource, filters, actor["role"])


@router.post("/{resource}", response_model=dict[str, JsonValue], status_code=201)
def create_record(
    resource: str,
    request: CatalogWrite,
    db: Database,
    actor: Actor,
    tasks: BackgroundTasks,
):
    """Nhận danh mục mới; trả bản ghi, ném lỗi ràng buộc hoặc mã trùng."""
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
    result = AdminService(db).save_catalog(resource, request, actor["sub"], record_id)
    tasks.add_task(ws_manager.broadcast_admin_event, "admin.updated")
    return result
