from datetime import date, datetime, timezone
from decimal import Decimal
from typing import List, Optional
from pydantic import BaseModel, ConfigDict, Field, field_validator


class PatientRegistrationRequest(BaseModel):
    username: str = Field(min_length=3, max_length=50)
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=1, max_length=100)
    date_of_birth: date
    gender: str = Field(pattern="^(MALE|FEMALE|OTHER)$")
    marital_status: Optional[str] = Field(default=None, pattern="^(SINGLE|MARRIED|DIVORCED)$")
    phone_number: str = Field(min_length=7, max_length=20)
    email: str = Field(min_length=3, max_length=100, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    address: Optional[str] = None

    @field_validator("date_of_birth")
    @classmethod
    def validate_birth_date(cls, value: date) -> date:
        if value >= datetime.now(timezone.utc).date():
            raise ValueError("Ngày sinh phải trước ngày hiện tại.")
        return value


class PatientRegistrationResponse(BaseModel):
    account_id: str
    username: str
    verification_required: bool
    demo_verification_code: Optional[str] = None
    email: Optional[str] = None
    expires_at: datetime


class CompanyRegistrationRequest(BaseModel):
    """Đăng ký tài khoản doanh nghiệp và xác nhận trực tiếp bằng OTP."""
    username: str = Field(min_length=3, max_length=50)
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=1, max_length=100, description="Họ tên người đại diện")
    phone_number: str = Field(min_length=7, max_length=20)
    email: str = Field(min_length=3, max_length=100, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    company_name: str = Field(min_length=1, max_length=200, description="Tên doanh nghiệp")
    tax_code: str = Field(
        min_length=10,
        max_length=14,
        pattern=r"^[0-9]{10}(-[0-9]{3})?$",
        description="Mã số thuế (10 chữ số hoặc 10 chữ số-3 chữ số chi nhánh)",
    )
    company_address: str = Field(min_length=1, max_length=255, description="Địa chỉ doanh nghiệp")


class CompanyRegistrationResponse(BaseModel):
    account_id: str
    username: str
    company_name: str
    verification_required: bool
    demo_verification_code: Optional[str] = None
    email: Optional[str] = None
    expires_at: datetime
    status: str
    message: str


class PatientVerificationRequest(BaseModel):
    username: str
    code: str = Field(min_length=6, max_length=6, pattern="^[0-9]{6}$")


class PatientProfileResponse(BaseModel):
    id: str
    account_id: Optional[str] = None
    patient_code: str
    full_name: str
    date_of_birth: date
    gender: str
    marital_status: Optional[str] = None
    phone_number: str
    country: Optional[str] = None
    email: Optional[str] = None
    address: Optional[str] = None
    id_card_number: Optional[str] = None
    created_at: Optional[datetime] = None

    # Doanh nghiệp & Chia sẻ sức khỏe
    is_account_owner: bool = False
    company_id: Optional[str] = None
    company_name: Optional[str] = None
    company_join_status: Optional[str] = None  # CHO_DUYET, DA_THAM_GIA, TU_CHOI, DA_ROI
    company_joined_at: Optional[datetime] = None
    rejection_reason: Optional[str] = None
    is_health_share_consented: bool = False
    creator_type: str = "PATIENT"

    model_config = ConfigDict(from_attributes=True)


class PatientProfileCreate(BaseModel):
    full_name: str = Field(min_length=1, max_length=100)
    date_of_birth: date
    gender: str = Field(pattern="^(MALE|FEMALE|OTHER)$")
    phone_number: str = Field(min_length=7, max_length=20)
    id_card_number: Optional[str] = Field(default=None, max_length=30)
    country: Optional[str] = Field(default="Việt Nam", max_length=100)
    email: Optional[str] = Field(default=None, max_length=100)
    address: Optional[str] = None
    marital_status: Optional[str] = Field(default=None, pattern="^(SINGLE|MARRIED|DIVORCED)$")

    @field_validator("date_of_birth")
    @classmethod
    def validate_birth_date(cls, value: date) -> date:
        if value >= datetime.now(timezone.utc).date():
            raise ValueError("Ngày sinh phải trước ngày hiện tại.")
        return value


class LinkPatientByCodeRequest(BaseModel):
    patient_code: str = Field(min_length=3, max_length=50)


class PatientLookupRequest(BaseModel):
    last_name: Optional[str] = None
    first_name: Optional[str] = None
    full_name: Optional[str] = None
    phone_number: str = Field(min_length=7, max_length=20)
    gender: Optional[str] = Field(default=None, pattern="^(MALE|FEMALE|OTHER)$")
    country: Optional[str] = "Việt Nam"
    id_card_number: Optional[str] = None


class PatientProfileUpdate(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=1, max_length=100)
    date_of_birth: Optional[date] = None
    gender: Optional[str] = Field(default=None, pattern="^(MALE|FEMALE|OTHER)$")
    marital_status: Optional[str] = Field(default=None, pattern="^(SINGLE|MARRIED|DIVORCED)$")
    phone_number: Optional[str] = Field(default=None, min_length=7, max_length=20)
    email: Optional[str] = Field(default=None, max_length=100)
    address: Optional[str] = None
    id_card_number: Optional[str] = Field(default=None, max_length=30)


class PackageRegistrationCreate(BaseModel):
    package_id: str


class PackageRegistrationResponse(BaseModel):
    id: str
    patient_id: str
    package_id: str
    package_name: str
    price_snapshot: Decimal
    status: str
    requested_at: datetime
    reviewed_by_id: Optional[str] = None
    reviewed_at: Optional[datetime] = None
    paid_at: Optional[datetime] = None
    payment_method: Optional[str] = None


class PatientPackageApprovalResponse(BaseModel):
    id: str
    patient_id: str
    patient_name: str
    package_id: str
    package_name: str
    price_snapshot: Decimal
    status: str
    requested_at: datetime


class AppointmentCreateRequest(BaseModel):
    package_registration_id: Optional[str] = None
    patient_id: Optional[str] = None
    package_id: Optional[str] = None
    doctor_schedule_id: Optional[str] = None
    appointment_time: datetime
    notes: Optional[str] = None


class DoctorScheduleSlotResponse(BaseModel):
    id: str
    doctor_id: str
    doctor_name: str
    specialty: str
    service_point_id: str
    room_number: Optional[str] = None
    room_name: Optional[str] = None
    work_date: date
    start_time: str
    end_time: str
    max_slots: int
    current_booked: int
    remaining_slots: int
    status: str  # AVAILABLE, FULL, OFF, CANCELLED

    model_config = ConfigDict(from_attributes=True)


class DayAvailabilityResponse(BaseModel):
    date: str  # YYYY-MM-DD
    status: str  # AVAILABLE (Xanh), FULL (Vàng), UNAVAILABLE (Xám)
    total_slots: int
    remaining_slots: int
    slots: List[DoctorScheduleSlotResponse] = []


class PackageAvailableSchedulesResponse(BaseModel):
    package_id: str
    package_name: str
    month: str  # YYYY-MM
    days: List[DayAvailabilityResponse]


class AppointmentResponse(BaseModel):
    id: str
    patient_id: str
    patient_name: Optional[str] = None
    package_id: Optional[str] = None
    package_name: Optional[str] = None
    doctor_id: Optional[str] = None
    doctor_name: Optional[str] = None
    specialty: Optional[str] = None
    room_number: Optional[str] = None
    room_name: Optional[str] = None
    doctor_schedule_id: Optional[str] = None
    appointment_time: datetime
    appointment_type: str
    appointment_code: str
    qr_payload: str
    status: str  # CONFIRMED, CHECKED_IN (Đã dùng), EXPIRED (Hết hạn), CANCELLED (Đã hủy)

    model_config = ConfigDict(from_attributes=True)


class CheckInRequest(BaseModel):
    appointment_code: str = Field(min_length=8, max_length=40)


class CompanyAppointmentReceptionItem(BaseModel):
    appointment_id: str
    appointment_code: str
    appointment_time: datetime
    patient_id: str
    patient_name: str
    employee_code: Optional[str] = None
    department: Optional[str] = None
    company_name: str
    package_name: str
    status: str


# ==========================================
# CÁC SCHEMA CHO HỒ SƠ SỨC KHỎE (HEALTH RECORDS)
# ==========================================

class PrescriptionItemDetail(BaseModel):
    id: str
    drug_name: str
    dosage: str
    unit: str
    quantity: int
    usage_instructions: str

    model_config = ConfigDict(from_attributes=True)


class PrescriptionDetail(BaseModel):
    id: str
    prescribed_at: datetime
    doctor_name: Optional[str] = None
    doctor_advice: Optional[str] = None
    items: List[PrescriptionItemDetail] = []

    model_config = ConfigDict(from_attributes=True)


class ServiceOrderItemDetail(BaseModel):
    id: str
    service_code: str
    service_name: str
    category: str
    service_point_name: Optional[str] = None
    room_number: Optional[str] = None
    status: str
    completed_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class MedicalCertificateDetail(BaseModel):
    id: str
    certificate_type: Optional[str] = None
    conclusion_text: str
    doctor_name: Optional[str] = None
    doctor_recommendation: Optional[str] = None
    health_rating: Optional[str] = None
    concluded_at: datetime

    model_config = ConfigDict(from_attributes=True)


class InvoiceDetail(BaseModel):
    id: str
    invoice_code: str
    payer_name: str
    payer_phone: Optional[str] = None
    total_amount: Decimal
    payment_status: str
    payment_method: Optional[str] = None
    issued_at: datetime
    description: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class HealthRecordOutpatientItem(BaseModel):
    """Mục đợt khám bệnh ngoại trú (Tab 1: Khám bệnh)."""
    visit_id: str
    visit_code: str
    visit_date: datetime
    doctor_name: Optional[str] = None
    department_name: Optional[str] = None
    diagnosis: Optional[str] = None
    icd10_code: Optional[str] = None
    prescription: Optional[PrescriptionDetail] = None
    service_orders: List[ServiceOrderItemDetail] = []
    certificate: Optional[MedicalCertificateDetail] = None
    invoice: Optional[InvoiceDetail] = None


class HealthRecordInpatientItem(BaseModel):
    """Mục đợt điều trị nội trú (Tab 2: Nhập viện)."""
    visit_id: str
    visit_code: str
    department_name: str
    admission_date: datetime
    discharge_date: Optional[datetime] = None
    admission_days: int
    admission_reason: Optional[str] = None
    diagnosis_admission: Optional[str] = None
    diagnosis_discharge: Optional[str] = None
    treatment_summary: Optional[str] = None
    lab_results_count: int = 0
    discharge_certificate: Optional[MedicalCertificateDetail] = None
    invoice: Optional[InvoiceDetail] = None


class HealthRecordCheckupItem(BaseModel):
    """Mục đợt khám sức khỏe định kỳ / đoàn (Tab 3: Khám sức khỏe)."""
    visit_id: str
    visit_code: str
    checkup_date: datetime
    package_name: str
    company_name: Optional[str] = None
    health_rating: Optional[str] = None
    conclusion: Optional[str] = None
    doctor_recommendations: Optional[str] = None
    services: List[ServiceOrderItemDetail] = []
    certificate: Optional[MedicalCertificateDetail] = None
    invoice: Optional[InvoiceDetail] = None


class HealthRecordTabResponse(BaseModel):
    """Dữ liệu trả về cho 3 Tab hồ sơ sức khỏe kèm bộ lọc thời gian."""
    patient: PatientProfileResponse
    tab: str  # outpatient, inpatient, health_checkup
    from_date: Optional[date] = None
    to_date: Optional[date] = None
    total_count: int
    outpatient_records: List[HealthRecordOutpatientItem] = []
    inpatient_records: List[HealthRecordInpatientItem] = []
    checkup_records: List[HealthRecordCheckupItem] = []


class LabResultItemResponse(BaseModel):
    """Mục kết quả cận lâm sàng."""
    id: str
    visit_code: str
    test_name: str
    category: str
    test_value: Optional[str] = None
    reference_range: Optional[str] = None
    unit: Optional[str] = None
    is_abnormal: bool = False
    recorded_at: datetime
    result_content: Optional[str] = None
    attachment_url: Optional[str] = None
    service_point_name: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class ImagingPacsItemResponse(BaseModel):
    """Mục hình ảnh chụp PACS (X-Quang, CT, MRI, Siêu âm)."""
    id: str
    visit_code: str
    service_name: str
    modality: str  # XR, US, CT, MR
    body_part: str
    recorded_at: datetime
    result_content: str
    image_urls: List[str] = []
    doctor_name: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


# =========================================================================
# SCHEMAS DOANH NGHIỆP & TÓM TẮT SỨC KHỎE (ERD MỚI)
# =========================================================================

class CompanySummaryResponse(BaseModel):
    id: str
    code: str
    name: str
    tax_code: str
    contact_person: Optional[str] = None
    phone_number: Optional[str] = None
    email: Optional[str] = None
    address: Optional[str] = None
    status: str

    model_config = ConfigDict(from_attributes=True)


class CompanyProfileUpdateRequest(BaseModel):
    """Cập nhật thông tin pháp nhân và người đại diện (D02)."""
    contact_person: Optional[str] = Field(default=None, max_length=100)
    phone_number: Optional[str] = Field(default=None, max_length=20)
    email: Optional[str] = Field(default=None, max_length=100)
    address: Optional[str] = Field(default=None, max_length=255)


class CompanyProfileOtpUpdateRequest(CompanyProfileUpdateRequest):
    otp_code: str = Field(min_length=6, max_length=6)


class CompanyProfileChangeRequestResponse(BaseModel):
    id: str
    company_id: str
    company_name: str
    contact_person: Optional[str] = None
    phone_number: Optional[str] = None
    email: Optional[str] = None
    address: Optional[str] = None
    status: str
    submitted_at: datetime
    reviewed_at: Optional[datetime] = None
    rejection_reason: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class CompanyProfileChangeRejectRequest(BaseModel):
    rejection_reason: str = Field(min_length=1, max_length=500)


class CompanyJoinCodeResponse(BaseModel):
    code: str
    expires_at: datetime


class CompanyJoinRequest(BaseModel):
    """Bệnh nhân gửi yêu cầu gia nhập Doanh nghiệp."""
    company_id: str
    invite_code: str = Field(min_length=16, max_length=16, pattern="^[A-Fa-f0-9]{16}$")
    employee_code: Optional[str] = Field(default=None, max_length=50, description="Mã nhân viên nội bộ")
    department: Optional[str] = Field(default=None, max_length=100, description="Phòng ban")
    consent_share_health: bool = Field(default=True, description="Đồng ý chia sẻ tóm tắt sức khỏe")

    @field_validator("invite_code", mode="before")
    @classmethod
    def normalize_invite_code(cls, value: str) -> str:
        if isinstance(value, str):
            return value.strip().upper()
        return value


class CompanyConsentUpdateRequest(BaseModel):
    """Bệnh nhân cập nhật quyền chia sẻ tóm tắt sức khỏe."""
    is_health_share_consented: bool


class CompanyMemberRejectRequest(BaseModel):
    """Lý do từ chối yêu cầu gia nhập (D03)."""
    rejection_reason: str = Field(min_length=1, max_length=255)


class CompanyMemberProxyCreateRequest(BaseModel):
    """Doanh nghiệp tạo hộ hồ sơ cho nhân viên chưa dùng app."""
    full_name: str = Field(min_length=1, max_length=100)
    date_of_birth: date
    gender: str = Field(pattern="^(MALE|FEMALE|OTHER)$")
    phone_number: str = Field(min_length=7, max_length=20)
    id_card_number: Optional[str] = Field(default=None, max_length=30)
    employee_code: Optional[str] = Field(default=None, max_length=50)
    department: Optional[str] = Field(default=None, max_length=100)
    email: Optional[str] = Field(default=None, max_length=100)
    address: Optional[str] = None

    @field_validator("date_of_birth")
    @classmethod
    def validate_birth_date(cls, value: date) -> date:
        if value >= datetime.now(timezone.utc).date():
            raise ValueError("Ngày sinh phải trước ngày hiện tại.")
        return value


class CompanyMemberListItem(BaseModel):
    """Thông tin nhân viên trong doanh nghiệp."""
    patient_id: str
    patient_code: str
    employee_code: Optional[str] = None
    department: Optional[str] = None
    full_name: str
    date_of_birth: date
    gender: str
    phone_number: str
    email: Optional[str] = None
    company_join_status: str
    company_joined_at: Optional[datetime] = None
    rejection_reason: Optional[str] = None
    is_health_share_consented: bool
    creator_type: str

    model_config = ConfigDict(from_attributes=True)


# ==========================================
# CÁC SCHEMA CHO ĐỢT KHÁM DOANH NGHIỆP (DOTKHAMDOANHNGHIEP)
# ==========================================

class CompanyExamBatchCreate(BaseModel):
    """Doanh nghiệp tạo đợt khám mới (D05)."""
    name: str = Field(min_length=2, max_length=200, description="Tên đợt khám")
    company_package_registration_id: str = Field(description="ID gói khám đoàn đã đăng ký")
    start_date: date = Field(description="Từ ngày")
    end_date: date = Field(description="Đến ngày")
    max_quantity: Optional[int] = Field(default=None, ge=1, description="Số nhân viên tối đa của đợt")
    overlap_reason: Optional[str] = Field(default=None, min_length=5, max_length=1000)
    general_notes: Optional[str] = None

    @field_validator("end_date")
    @classmethod
    def validate_dates(cls, v: date, info) -> date:
        start = info.data.get("start_date")
        if start and v < start:
            raise ValueError("Ngày kết thúc đợt khám phải sau hoặc bằng ngày bắt đầu.")
        return v


class CompanyExamBatchUpdate(BaseModel):
    """Chỉnh sửa thông tin đợt khám (D06.1)."""
    name: Optional[str] = Field(default=None, max_length=200)
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    max_quantity: Optional[int] = Field(default=None, ge=1)
    overlap_reason: Optional[str] = Field(default=None, min_length=5, max_length=1000)
    general_notes: Optional[str] = None
    status: Optional[str] = Field(default=None, pattern="^(CONFIRMED|IN_PROGRESS|COMPLETED|CANCELLED)$")


class BatchAssignPatientsRequest(BaseModel):
    """Gán danh sách nhân viên vào đợt khám (D05)."""
    patient_ids: List[str] = Field(min_length=1)


class CompanyBatchPatientItem(BaseModel):
    """Thông tin nhân viên trong đợt khám (PHANBODOTKHAM)."""
    id: str
    patient_id: str
    patient_code: str
    employee_code: Optional[str] = None
    department: Optional[str] = None
    full_name: str
    phone_number: str
    gender: str
    date_of_birth: date
    status: str  # ASSIGNED, BOOKED, CHECKED_IN, COMPLETED, ABSENT
    assigned_at: datetime
    is_health_share_consented: bool

    model_config = ConfigDict(from_attributes=True)


class CompanyExamBatchResponse(BaseModel):
    """Chi tiết đợt khám doanh nghiệp (DOTKHAMDOANHNGHIEP) kèm các thuộc tính dẫn xuất."""
    id: str
    company_id: str
    company_name: Optional[str] = None
    company_package_registration_id: str
    package_name: Optional[str] = None
    batch_code: str
    name: str
    start_date: date
    end_date: date
    max_quantity: int
    overlap_reason: Optional[str] = None
    general_notes: Optional[str] = None
    status: str
    is_locked: bool = False
    approval_status: str = "NOT_SUBMITTED"
    approved_at: Optional[datetime] = None
    approved_by_id: Optional[str] = None
    locked_at: Optional[datetime] = None
    unlocked_at: Optional[datetime] = None
    unlock_reason: Optional[str] = None
    created_at: datetime
    confirmed_at: Optional[datetime] = None

    # 3 Thuộc tính dẫn xuất theo ERD (D07)
    total_patients: int = Field(default=0, description="[TongSoNhanVien]")
    completed_patients: int = Field(default=0, description="[SoDaKham]")
    absent_patients: int = Field(default=0, description="[SoVang]")
    pending_patients: int = Field(default=0, description="Chưa khám (ASSIGNED + BOOKED + CHECKED_IN)")

    model_config = ConfigDict(from_attributes=True)


class CompanyPackageOption(BaseModel):
    """Gói khám doanh nghiệp đang sở hữu để chọn khi tạo đợt khám."""
    registration_id: str
    package_id: str
    package_name: str
    target_group: str
    quantity_registered: int
    quantity_used: int
    quantity_reserved: int = 0
    quantity_available: int
    valid_from: datetime
    valid_to: datetime
    status: str

    model_config = ConfigDict(from_attributes=True)


class CompanyPackageInvoiceResponse(BaseModel):
    """Hóa đơn nội bộ ghi nhận thông tin đăng ký gói của doanh nghiệp."""
    id: str
    invoice_code: str
    company_id: str
    company_name_snapshot: str
    company_tax_code_snapshot: str
    company_package_registration_id: str
    package_name_snapshot: str
    target_group: str
    quantity: int
    unit_price: Decimal
    total_amount: Decimal
    registered_at: datetime
    valid_from: datetime
    valid_to: datetime
    price_is_estimated: bool

    model_config = ConfigDict(from_attributes=True)


class CompanyPackageOrderRequest(BaseModel):
    """Doanh nghiệp đăng ký mua gói khám sức khỏe đoàn."""
    package_id: str
    quantity: int = Field(ge=1, description="Số lượng nhân viên đăng ký")
    target_group: Optional[str] = Field(default=None, description="Nhóm đối tượng áp dụng")
    max_quantity: Optional[int] = Field(default=None, ge=1, description="Hạn mức tối đa")
    valid_from: Optional[datetime] = None
    valid_to: Optional[datetime] = None


class HealthSummaryResponse(BaseModel):
    """Tóm tắt sức khỏe nhân viên (TOMTATSUCKHOE)."""
    id: str
    patient_id: str
    patient_code: str
    patient_name: str
    company_id: str
    company_name: str
    visit_id: Optional[str] = None
    visit_code: Optional[str] = None
    health_classification: str  # LOAI_1 -> LOAI_5
    need_followup: bool
    need_specialist_exam: bool
    general_notes: Optional[str] = None
    publish_status: str
    published_at: datetime

    model_config = ConfigDict(from_attributes=True)


class HealthSummaryCreateRequest(BaseModel):
    """Bác sĩ hoặc hệ thống tạo tóm tắt sức khỏe sau đợt khám đoàn."""
    patient_id: str
    company_id: str
    visit_id: Optional[str] = None
    health_classification: str = Field(default="LOAI_1", pattern="^(LOAI_1|LOAI_2|LOAI_3|LOAI_4|LOAI_5)$")
    need_followup: bool = False
    need_specialist_exam: bool = False
    general_notes: Optional[str] = None


class CompanyBatchUnlockRequest(BaseModel):
    """Yêu cầu mở lại đợt khám doanh nghiệp bắt buộc kèm lý do."""
    unlock_reason: str = Field(min_length=5, max_length=500, description="Lý do mở lại đợt khám")


class NotificationResponse(BaseModel):
    """Thông báo gửi tới bệnh nhân hoặc nhân viên."""
    id: str
    notification_type: str
    content: str
    channel: str
    status: str
    is_read: bool
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class PatientCompanyBatchSummary(BaseModel):
    """Tóm tắt đợt khám doanh nghiệp dành cho bệnh nhân cá nhân."""
    assignment_id: str
    batch_id: str
    batch_code: str
    batch_name: str
    company_name: str
    package_id: str
    package_name: str
    start_date: date
    end_date: date
    status: str
    approval_status: str
    assigned_at: datetime
    assignment_status: str
    appointment_id: Optional[str] = None
    appointment_time: Optional[datetime] = None
    appointment_code: Optional[str] = None
    appointment_status: Optional[str] = None
    qr_payload: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class CompanyBatchAppointmentRequest(BaseModel):
    doctor_schedule_id: str
    appointment_time: datetime



