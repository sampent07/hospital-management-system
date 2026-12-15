"""Hợp đồng API quản trị; là nguồn sinh kiểu dữ liệu TypeScript."""

import re
from datetime import UTC, date, datetime
from typing import Annotated, Literal

from app.schemas.staffing import ProfessionalProfileWrite
from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    JsonValue,
    SecretStr,
    field_validator,
    model_validator,
)

Name = Annotated[str, Field(min_length=1, max_length=150)]
Identifier = Annotated[str, Field(min_length=1, max_length=36)]
Status = Literal["ACTIVE", "DISABLED"]


class WriteModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class NamedWrite(WriteModel):
    change_reason: str | None = Field(default=None, min_length=3, max_length=1000)
    code: str = Field(min_length=1, max_length=50, pattern=r"^[A-Za-z0-9_-]+$")
    name: Name


class ServicePointWrite(NamedWrite):
    kind: Literal["service-points"]
    name: str = Field(min_length=1, max_length=100)
    room_number: str | None = Field(default=None, max_length=50)
    resource_count: int = Field(ge=1, le=10000)
    queue_capacity: int = Field(ge=1, le=100000)
    avg_service_duration_seconds: int | None = Field(default=None, ge=1, le=86400)
    result_wait_duration_seconds: int = Field(default=0, ge=0, le=604800)
    status: Status = "ACTIVE"


class ExamServiceWrite(NamedWrite):
    kind: Literal["exam-services"]
    stage_level: int | None = Field(default=None, ge=1, le=3)
    parallel_group: str | None = Field(default=None, max_length=50)
    category: str = Field(min_length=1, max_length=50)
    description: str | None = Field(default=None, max_length=2000)
    default_service_point_id: Identifier
    has_result_waiting: bool = False
    status: Status = "ACTIVE"


class TierWrite(NamedWrite):
    kind: Literal["package-tiers"]
    name: str = Field(min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=2000)
    tier_order: int = Field(ge=1, le=1000)
    max_services: int | None = Field(default=None, ge=1, le=1000)
    required_service_ids: list[Identifier] = Field(default_factory=list, max_length=1000)
    excluded_service_ids: list[Identifier] = Field(default_factory=list, max_length=1000)


class PackageWrite(NamedWrite):
    kind: Literal["packages"]
    package_type: Literal["INDIVIDUAL", "ENTERPRISE"]
    target_group: str | None = Field(default=None, max_length=100)
    description: str | None = Field(default=None, max_length=2000)
    base_price: float = Field(gt=0, le=9999999999, allow_inf_nan=False)
    package_tier_id: Identifier
    service_ids: list[Identifier] = Field(min_length=1, max_length=1000)
    status: Status = "ACTIVE"


class CompanyWrite(NamedWrite):
    kind: Literal["companies"]
    name: str = Field(min_length=1, max_length=200)
    tax_code: str = Field(pattern=r"^[0-9]{10}(-[0-9]{3})?$")
    contact_person: str | None = Field(default=None, max_length=100)
    phone_number: str | None = Field(default=None, max_length=20)
    email: str | None = Field(default=None, max_length=100)
    address: str | None = Field(default=None, max_length=2000)
    status: Status = "ACTIVE"
    change_reason: str | None = Field(default=None, min_length=3, max_length=1000)
    tax_correction_confirmed: bool = False
    expected_tax_code: str | None = Field(default=None, max_length=50)

    @field_validator("email")
    @classmethod
    def validate_email(cls, value):
        """Kiểm tra định dạng email liên hệ; không kiểm tra hộp thư qua mạng."""
        if value and not re.fullmatch(r"[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+", value):
            raise ValueError("Email không đúng định dạng.")
        return value or None

    @field_validator("phone_number")
    @classmethod
    def validate_phone(cls, value):
        """Kiểm tra số liên hệ, cho phép dấu cộng và dấu phân cách dễ đọc."""
        if value and (
            not re.fullmatch(r"\+?[0-9 ()-]+", value)
            or not 9 <= len(re.sub(r"\D", "", value)) <= 15
        ):
            raise ValueError("Số điện thoại cần từ 9 đến 15 chữ số.")
        return value or None


class RegistrationWrite(WriteModel):
    change_reason: str | None = Field(default=None, min_length=3, max_length=1000)
    kind: Literal["registrations"]
    company_id: Identifier
    package_id: Identifier
    target_group: str = Field(min_length=1, max_length=100)
    quantity_registered: int = Field(ge=1, le=1000000)
    valid_from: datetime
    valid_to: datetime
    status: Status = "ACTIVE"

    @model_validator(mode="after")
    def validate_dates(self):
        """Kiểm tra ngày hợp đồng; trả bản ghi hợp lệ hoặc ValueError."""
        if not self.valid_from.tzinfo or not self.valid_to.tzinfo:
            raise ValueError("Thời gian phải có múi giờ.")
        if self.valid_to <= self.valid_from:
            raise ValueError("Ngày kết thúc phải sau ngày bắt đầu.")
        self.valid_from = self.valid_from.astimezone(UTC)
        self.valid_to = self.valid_to.astimezone(UTC)
        return self


class SystemHealthResponse(BaseModel):
    database: Literal["HEALTHY", "UNAVAILABLE"]
    ai_service: Literal["HEALTHY", "UNAVAILABLE"]
    admin_websocket_connections: int
    checked_at: datetime


class ConstraintWrite(NamedWrite):
    kind: Literal["constraints"]
    stage_level: int | None = Field(default=None, ge=1, le=3)
    parallel_group: str | None = Field(default=None, max_length=50)
    description: str = Field(min_length=1, max_length=2000)
    constraint_level: Literal["STRICT", "WARNING"] = "STRICT"
    scope: Literal["PACKAGE", "TIER", "STEP", "STEP_PACKAGE"]
    relation_type: Literal[
        "MUTEX", "REQUIRED", "INCLUDES", "PRECEDES", "ALLOWED", "EXCLUDED"
    ]
    source_id: Identifier
    target_id: Identifier
    package_tier_id: Identifier | None = None
    status: Status = "ACTIVE"


CatalogWrite = Annotated[
    ServicePointWrite
    | ExamServiceWrite
    | TierWrite
    | PackageWrite
    | CompanyWrite
    | RegistrationWrite
    | ConstraintWrite,
    Field(discriminator="kind"),
]


class AccountUpdate(WriteModel):
    disable_note: str | None = Field(default=None, min_length=3, max_length=1000)
    professional_profile: ProfessionalProfileWrite | None = None
    transfer_reason: str | None = Field(default=None, min_length=3, max_length=1000)
    role: Literal["DOCTOR", "COORDINATOR", "PATIENT", "COMPANY"]
    status: Literal["ACTIVE", "DISABLED", "DELETED"]
    assigned_service_point_id: Identifier | None = None
    full_name: str | None = Field(default=None, min_length=1, max_length=100)
    specialty: str | None = Field(default=None, min_length=1, max_length=100)
    license_number: str | None = Field(default=None, min_length=1, max_length=50)
    degree_name: str | None = Field(default=None, min_length=1, max_length=150)
    qualified_service_point_ids: list[Identifier] | None = None


class AccountCreate(WriteModel):
    professional_profile: ProfessionalProfileWrite | None = None
    transfer_reason: str | None = Field(default=None, min_length=3, max_length=1000)
    username: str = Field(min_length=1, max_length=50)
    full_name: str = Field(min_length=1, max_length=100)
    password: SecretStr
    role: Literal["DOCTOR", "COORDINATOR", "PATIENT"]
    status: Literal["ACTIVE"] = "ACTIVE"
    employee_code: str | None = Field(default=None, max_length=50)
    assigned_service_point_id: Identifier | None = None
    date_of_birth: date | None = None
    gender: Literal["MALE", "FEMALE", "OTHER"] | None = None
    phone_number: str | None = Field(default=None, min_length=1, max_length=20)
    specialty: str | None = Field(default=None, min_length=1, max_length=100)
    license_number: str | None = Field(default=None, min_length=1, max_length=50)
    degree_name: str | None = Field(default=None, min_length=1, max_length=150)
    qualified_service_point_ids: list[Identifier] | None = None

    @model_validator(mode="after")
    def validate_patient(self):
        """Yêu cầu hồ sơ tối thiểu khi tạo bệnh nhân; trả dữ liệu hoặc ValueError."""
        if self.role == "PATIENT" and not all(
            (self.date_of_birth, self.gender, self.phone_number)
        ):
            raise ValueError("Bệnh nhân cần ngày sinh, giới tính và số điện thoại.")
        if self.role == "DOCTOR" and not self.license_number:
            raise ValueError("Bác sĩ cần chuyên khoa và mã chứng chỉ hành nghề.")
        return self

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: SecretStr) -> SecretStr:
        """Kiểm tra mật khẩu mới; trả secret hoặc ValueError khi vượt giới hạn bcrypt."""
        password = value.get_secret_value()
        if len(password) < 12 or len(password.encode("utf-8")) > 72:
            raise ValueError(
                "Mật khẩu mới cần ít nhất 12 ký tự và tối đa 72 byte UTF-8."
            )
        return value


class RecordFilters(WriteModel):
    scope: Literal["", "STEP", "PACKAGE", "TIER", "STEP_PACKAGE", "PACKAGE_RULES"] = ""
    source: Literal["", "ONLINE", "OFFLINE"] = ""
    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=20, ge=1, le=100)
    search: str = Field(default="", max_length=150)
    status: str = Field(default="", max_length=20)
    role: Literal["", "ADMIN", "DOCTOR", "COORDINATOR", "PATIENT"] = ""
    service_point_id: str = Field(default="", max_length=36)
    company_id: str = Field(default="", max_length=36)
    visit_kind: Literal["", "INDIVIDUAL", "ENTERPRISE"] = ""
    package_id: str = Field(default="", max_length=36)
    actor_id: str = Field(default="", max_length=36)
    action_type: str = Field(default="", max_length=50)
    start_date: date | None = None
    end_date: date | None = None


class RecordPage(BaseModel):
    items: list[dict[str, JsonValue]]
    total: int
    page: int
    page_size: int


class SettingWrite(WriteModel):
    value: float = Field(gt=0, allow_inf_nan=False)


class DashboardResponse(BaseModel):
    selected_date: date | None = None
    visits: RecordPage | None = None
    start_date: date
    end_date: date
    timezone: str
    generated_at: datetime
    total_visits: int
    completed_visits: int
    active_visits: int
    pending_profile_changes: int
    active_staff: int
    waiting_patients: int
    serving_patients: int
    full_points: int
    completion_rate: float
    visit_statuses: list["VisitStatusSummary"]
    package_registrations: int
    service_point_id: str | None = None
    avg_stay_minutes: float | None
    avg_wait_minutes: float | None
    trend: list[dict[str, JsonValue]]
    queues: list[dict[str, JsonValue]]


class VisitStatusSummary(BaseModel):
    status: Literal["COMPLETED", "IN_PROGRESS", "REGISTERED", "CANCELLED"]
    count: int
    percentage: float


class ValidationResponse(BaseModel):
    valid: bool
    issues: list[str]


class ProfileChangeWrite(WriteModel):
    full_name: str = Field(min_length=1, max_length=100)
    phone_number: str | None = Field(default=None, max_length=20)
    email: str | None = Field(default=None, max_length=100)
    specialty: str | None = Field(default=None, max_length=100)
    license_number: str | None = Field(default=None, max_length=50)
    degree_name: str | None = Field(default=None, max_length=150)


class ProfileReview(WriteModel):
    decision: Literal["APPROVED", "REJECTED"]
    review_note: str = Field(min_length=1, max_length=1000)


class NotificationPage(RecordPage):
    unread_count: int


class CompanyOnlineWrite(WriteModel):
    name: str = Field(min_length=1, max_length=200)
    tax_code: str = Field(pattern=r"^[0-9]{10}(-[0-9]{3})?$")
    contact_person: str = Field(min_length=1, max_length=100)
    phone_number: str = Field(min_length=9, max_length=20)
    email: str = Field(min_length=3, max_length=100)
    address: str | None = Field(default=None, max_length=2000)
    package_id: Identifier
    target_group: str = Field(min_length=1, max_length=100)
    quantity_registered: int = Field(ge=1, le=1000000)
    valid_from: datetime
    valid_to: datetime

    @field_validator("email")
    @classmethod
    def email_format(cls, value):
        """Kiểm tra email theo cùng quy tắc dữ liệu doanh nghiệp."""
        return CompanyWrite.validate_email(value)

    @field_validator("phone_number")
    @classmethod
    def phone_format(cls, value):
        """Kiểm tra số liên hệ theo quy tắc doanh nghiệp."""
        return CompanyWrite.validate_phone(value)

    @model_validator(mode="after")
    def dates(self):
        """Yêu cầu múi giờ và khoảng khám hợp lệ."""
        RegistrationWrite(
            kind="registrations",
            company_id="validation",
            **self.model_dump(
                include={
                    "package_id",
                    "target_group",
                    "quantity_registered",
                    "valid_from",
                    "valid_to",
                }
            ),
        )
        self.valid_from = self.valid_from.astimezone(UTC)
        self.valid_to = self.valid_to.astimezone(UTC)
        return self


class CompanyOnlineReceipt(BaseModel):
    id: str
    status: Literal["PENDING"]


class CompanyAccountWrite(WriteModel):
    username: str = Field(min_length=1, max_length=50)
    password: SecretStr
    name: str = Field(min_length=1, max_length=200)
    tax_code: str = Field(pattern=r"^[0-9]{10}(-[0-9]{3})?$")
    contact_person: str = Field(min_length=1, max_length=100)
    phone_number: str = Field(min_length=9, max_length=20)
    email: str = Field(min_length=3, max_length=100)
    address: str | None = Field(default=None, max_length=2000)

    @field_validator("password")
    @classmethod
    def password_valid(cls, value):
        """Áp dụng chính sách mật khẩu đăng ký của hệ thống, không lưu mật khẩu thô."""
        return AccountCreate.validate_password(value)

    @field_validator("email")
    @classmethod
    def email_valid(cls, value):
        """Kiểm tra email liên hệ doanh nghiệp."""
        return CompanyWrite.validate_email(value)

    @field_validator("phone_number")
    @classmethod
    def phone_valid(cls, value):
        """Kiểm tra số điện thoại liên hệ doanh nghiệp."""
        return CompanyWrite.validate_phone(value)


class CompanyAccountProfile(BaseModel):
    account: dict[str, JsonValue]
    company: dict[str, JsonValue]
