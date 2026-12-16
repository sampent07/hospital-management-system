import uuid
import secrets
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
)
from sqlalchemy.orm import relationship

from app.core.database import Base, get_utc_now


def generate_uuid():
    return str(uuid.uuid4())


def generate_patient_code():
    return f"BN-{secrets.token_hex(6).upper()}"


class Patient(Base):
    """Thông tin bệnh nhân (TAIKHOANBENHNHAN trong ERD)."""
    __tablename__ = "patients"
    __table_args__ = (Index("uq_patients_public_code", "public_code", unique=True),)

    id = Column(String(36), primary_key=True, default=generate_uuid)
    account_id = Column(String(36), ForeignKey("accounts.id"), nullable=True)
    public_code = Column(String(30), nullable=True)
    patient_code = Column(String(40), unique=True, nullable=False, default=generate_patient_code, index=True)
    full_name = Column(String(100), nullable=False)
    date_of_birth = Column(Date, nullable=False)
    gender = Column(String(10), nullable=False)  # MALE, FEMALE, OTHER
    marital_status = Column(String(20), nullable=True)  # SINGLE, MARRIED, DIVORCED
    phone_number = Column(String(20), nullable=False, index=True)
    country = Column(String(100), nullable=True)
    email = Column(String(100), nullable=True)
    address = Column(Text, nullable=True)
    id_card_number = Column(String(30), nullable=True, index=True)

    # Thuộc tính liên kết Doanh nghiệp & Chia sẻ sức khỏe theo ERD mới
    is_account_owner = Column(Boolean, nullable=False, default=False)  # True: Hồ sơ gốc chính chủ duy nhất của tài khoản
    company_id = Column(String(36), ForeignKey("companies.id"), nullable=True, index=True)
    company_join_status = Column(String(20), nullable=True)  # CHO_DUYET, DA_THAM_GIA, TU_CHOI, DA_ROI
    company_joined_at = Column(DateTime(timezone=True), nullable=True)
    is_health_share_consented = Column(Boolean, nullable=False, default=False)
    creator_type = Column(String(20), nullable=False, default="PATIENT")  # PATIENT (tự tạo), COMPANY (doanh nghiệp tạo hộ)
    employee_code = Column(String(50), nullable=True, index=True)  # Mã nhân viên nội bộ (D03)
    department = Column(String(100), nullable=True)  # Phòng ban / Bộ phận (D03)
    rejection_reason = Column(Text, nullable=True)  # Lý do từ chối nếu reject (D03)

    created_at = Column(DateTime(timezone=True), default=get_utc_now, nullable=False)

    account = relationship("Account", back_populates="patient_profile")
    company = relationship("Company", back_populates="employees")
    visits = relationship("Visit", back_populates="patient")
    medical_records = relationship("MedicalRecord", back_populates="patient")
    health_summaries = relationship("HealthSummary", back_populates="patient")
    batch_assignments = relationship("CompanyBatchPatient", back_populates="patient")


class PatientProfileLinkVerification(Base):
    """Mã OTP demo dùng một lần để liên kết hồ sơ bệnh nhân với tài khoản."""
    __tablename__ = "patient_profile_link_verifications"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    account_id = Column(String(36), ForeignKey("accounts.id"), nullable=False, index=True)
    patient_id = Column(String(36), ForeignKey("patients.id"), nullable=False)
    code_hash = Column(String(255), nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    attempts = Column(Integer, nullable=False, default=0)
    created_at = Column(DateTime(timezone=True), default=get_utc_now, nullable=False)


class Company(Base):
    """Khách hàng Doanh nghiệp (TAIKHOANDOANHNGHIEP trong ERD)."""
    __tablename__ = "companies"
    __table_args__ = (Index("uq_companies_tax_code", "tax_code", unique=True),)

    id = Column(String(36), primary_key=True, default=generate_uuid)
    account_id = Column(String(36), ForeignKey("accounts.id"), nullable=True, index=True)
    code = Column(String(50), unique=True, nullable=False, index=True)
    name = Column(String(200), nullable=False)
    tax_code = Column(String(50), nullable=False)
    contact_person = Column(String(100), nullable=True)
    phone_number = Column(String(20), nullable=True)
    email = Column(String(100), nullable=True)
    address = Column(Text, nullable=True)
    status = Column(String(20), nullable=False, default="ACTIVE")

    account = relationship("Account", foreign_keys=[account_id])
    employees = relationship("Patient", back_populates="company")
    package_registrations = relationship("CompanyPackageRegistration", back_populates="company")
    health_summaries = relationship("HealthSummary", back_populates="company")
    exam_batches = relationship("CompanyExamBatch", back_populates="company")


class CompanyProfileChangeRequest(Base):
    """Yêu cầu doanh nghiệp thay đổi thông tin liên hệ, cần bệnh viện duyệt."""
    __tablename__ = "company_profile_change_requests"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    company_id = Column(String(36), ForeignKey("companies.id"), nullable=False, index=True)
    contact_person = Column(String(100), nullable=True)
    phone_number = Column(String(20), nullable=True)
    email = Column(String(100), nullable=True)
    address = Column(Text, nullable=True)
    status = Column(String(30), nullable=False, default="PENDING_APPROVAL", index=True)
    submitted_at = Column(DateTime(timezone=True), default=get_utc_now, nullable=False)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
    reviewed_by_id = Column(String(36), ForeignKey("accounts.id"), nullable=True)
    rejection_reason = Column(Text, nullable=True)

    company = relationship("Company")
    reviewed_by = relationship("Account")


class CompanyProfileVerification(Base):
    """Mã OTP demo một lần xác nhận cập nhật thông tin liên hệ doanh nghiệp."""
    __tablename__ = "company_profile_verifications"

    company_id = Column(String(36), ForeignKey("companies.id"), primary_key=True)
    code_hash = Column(String(255), nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    used_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=get_utc_now, nullable=False)

    company = relationship("Company")


class CompanyJoinCode(Base):
    """Mã một lần để xác thực yêu cầu bệnh nhân gia nhập doanh nghiệp."""
    __tablename__ = "company_join_codes"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    company_id = Column(String(36), ForeignKey("companies.id"), nullable=False, index=True)
    code_hash = Column(String(64), nullable=False, unique=True, index=True)
    expires_at = Column(DateTime(timezone=True), nullable=False, index=True)
    used_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=get_utc_now, nullable=False)

    company = relationship("Company")


class CompanyPackageRegistration(Base):
    """Doanh nghiệp đăng ký gói khám cho nhân viên."""

    __tablename__ = "company_package_registrations"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    company_id = Column(String(36), ForeignKey("companies.id"), nullable=False)
    package_id = Column(String(36), ForeignKey("packages.id"), nullable=False)
    target_group = Column(String(100), nullable=False)
    quantity_registered = Column(Integer, nullable=False)
    registered_at = Column(DateTime(timezone=True), default=get_utc_now, nullable=False)
    valid_from = Column(DateTime(timezone=True), nullable=False)
    valid_to = Column(DateTime(timezone=True), nullable=False)
    status = Column(String(20), nullable=False, default="ACTIVE")

    company = relationship("Company", back_populates="package_registrations")
    package = relationship("Package")
    exam_batches = relationship("CompanyExamBatch", back_populates="package_registration")


class CompanyOnlineRequest(Base):
    """Yêu cầu doanh nghiệp gửi online, chỉ tạo đăng ký sau khi duyệt."""

    __tablename__ = "company_online_requests"
    __table_args__ = (
        CheckConstraint("quantity_registered > 0", name="ck_online_quantity"),
        CheckConstraint("valid_to > valid_from", name="ck_online_dates"),
        CheckConstraint(
            "status IN ('PENDING', 'APPROVED', 'REJECTED')",
            name="ck_online_status",
        ),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    company_id = Column(String(36), ForeignKey("companies.id"), nullable=True, index=True)
    name = Column(String(200), nullable=False)
    tax_code = Column(String(50), nullable=False)
    contact_person = Column(String(100), nullable=False)
    phone_number = Column(String(20), nullable=False)
    email = Column(String(100), nullable=False)
    address = Column(Text, nullable=True)
    package_id = Column(String(36), ForeignKey("packages.id"), nullable=False)
    target_group = Column(String(100), nullable=False)
    quantity_registered = Column(Integer, nullable=False)
    valid_from = Column(DateTime(timezone=True), nullable=False)
    valid_to = Column(DateTime(timezone=True), nullable=False)
    status = Column(String(20), nullable=False, default="PENDING", index=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=get_utc_now)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
    reviewed_by_id = Column(String(36), ForeignKey("accounts.id"), nullable=True)
    review_note = Column(String(1000), nullable=True)
    registration_id = Column(
        String(36),
        ForeignKey("company_package_registrations.id"),
        nullable=True,
        unique=True,
    )


class CompanyAccountRequest(Base):
    """Thông tin pháp nhân chờ duyệt cho tài khoản doanh nghiệp."""

    __tablename__ = "company_account_requests"
    __table_args__ = (
        CheckConstraint(
            "status IN ('PENDING', 'APPROVED', 'REJECTED')",
            name="ck_company_account_request_status",
        ),
        CheckConstraint(
            "source IN ('ONLINE', 'OFFLINE')",
            name="ck_company_account_source",
        ),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    account_id = Column(String(36), ForeignKey("accounts.id"), nullable=False, unique=True)
    source = Column(String(10), nullable=False, default="ONLINE", server_default="ONLINE")
    name = Column(String(200), nullable=False)
    tax_code = Column(String(50), nullable=False)
    contact_person = Column(String(100), nullable=False)
    phone_number = Column(String(20), nullable=False)
    email = Column(String(100), nullable=False)
    address = Column(Text, nullable=True)
    status = Column(String(20), nullable=False, default="PENDING", index=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=get_utc_now)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
    reviewed_by_id = Column(String(36), ForeignKey("accounts.id"), nullable=True)
    review_note = Column(String(1000), nullable=True)


class CompanyPackageInvoice(Base):
    """Bản ghi hóa đơn nội bộ cho một lần đăng ký gói khám doanh nghiệp."""
    __tablename__ = "company_package_invoices"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    invoice_code = Column(String(50), unique=True, nullable=False)
    company_id = Column(String(36), ForeignKey("companies.id"), nullable=False, index=True)
    company_package_registration_id = Column(
        String(36),
        ForeignKey("company_package_registrations.id"),
        nullable=False,
        unique=True,
    )
    company_name_snapshot = Column(String(200), nullable=False)
    company_tax_code_snapshot = Column(String(50), nullable=False)
    package_name_snapshot = Column(String(150), nullable=False)
    target_group = Column(String(100), nullable=False)
    quantity = Column(Integer, nullable=False)
    unit_price = Column(Numeric(12, 2), nullable=False)
    total_amount = Column(Numeric(14, 2), nullable=False)
    registered_at = Column(DateTime(timezone=True), nullable=False)
    valid_from = Column(DateTime(timezone=True), nullable=False)
    valid_to = Column(DateTime(timezone=True), nullable=False)
    price_is_estimated = Column(Boolean, nullable=False, default=False)


def generate_batch_code():
    return f"DOT-{secrets.token_hex(4).upper()}"


class CompanyExamBatch(Base):
    """Đợt khám sức khỏe doanh nghiệp (DOTKHAMDOANHNGHIEP trong ERD)."""
    __tablename__ = "company_exam_batches"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    company_id = Column(String(36), ForeignKey("companies.id"), nullable=False, index=True)
    company_package_registration_id = Column(String(36), ForeignKey("company_package_registrations.id"), nullable=False, index=True)
    batch_code = Column(String(50), unique=True, nullable=False, default=generate_batch_code, index=True)
    name = Column(String(200), nullable=False)  # TenDot
    start_date = Column(Date, nullable=False)  # TuNgay
    end_date = Column(Date, nullable=False)  # DenNgay
    max_quantity = Column(Integer, nullable=False, default=1)
    overlap_reason = Column(Text, nullable=True)
    general_notes = Column(Text, nullable=True)  # GhiChuChung
    status = Column(String(20), nullable=False, default="CONFIRMED")  # CONFIRMED, IN_PROGRESS, COMPLETED, CANCELLED
    is_locked = Column(Boolean, nullable=False, default=False)  # Đã khóa chốt danh sách khám
    approval_status = Column(String(30), nullable=False, default="NOT_SUBMITTED")
    approved_at = Column(DateTime(timezone=True), nullable=True)
    approved_by_id = Column(String(36), ForeignKey("accounts.id"), nullable=True)
    locked_at = Column(DateTime(timezone=True), nullable=True)  # Thời điểm khóa đợt
    unlocked_at = Column(DateTime(timezone=True), nullable=True)  # Thời điểm mở lại đợt
    unlock_reason = Column(Text, nullable=True)  # Lý do mở lại đợt bắt buộc
    created_at = Column(DateTime(timezone=True), default=get_utc_now, nullable=False)
    confirmed_at = Column(DateTime(timezone=True), nullable=True)

    company = relationship("Company", back_populates="exam_batches")
    package_registration = relationship("CompanyPackageRegistration", back_populates="exam_batches")
    batch_patients = relationship("CompanyBatchPatient", back_populates="batch", cascade="all, delete-orphan")
    approved_by = relationship("Account", foreign_keys=[approved_by_id])


class CompanyBatchPatient(Base):
    """Phân bổ nhân viên tham gia đợt khám (PHANBODOTKHAM trong ERD)."""
    __tablename__ = "company_batch_patients"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    batch_id = Column(String(36), ForeignKey("company_exam_batches.id", ondelete="CASCADE"), nullable=False, index=True)
    patient_id = Column(String(36), ForeignKey("patients.id"), nullable=False, index=True)
    status = Column(String(20), nullable=False, default="AVAILABLE")  # AVAILABLE, ASSIGNED, BOOKED, CHECKED_IN, COMPLETED, USED, ABSENT, EXPIRED
    appointment_id = Column(String(36), ForeignKey("appointments.id"), nullable=True)
    assigned_at = Column(DateTime(timezone=True), default=get_utc_now, nullable=False)

    batch = relationship("CompanyExamBatch", back_populates="batch_patients")
    patient = relationship("Patient", back_populates="batch_assignments")


class DoctorSchedule(Base):
    """Lịch khám / Lịch làm việc của Bác sĩ (LICHKHAM trong ERD)."""
    __tablename__ = "doctor_schedules"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    doctor_id = Column(String(36), ForeignKey("doctors.id"), nullable=False)
    service_point_id = Column(String(36), ForeignKey("service_points.id"), nullable=False)
    package_id = Column(String(36), ForeignKey("packages.id"), nullable=True)  # Gói khám tương thích
    work_date = Column(Date, nullable=False, index=True)  # NgayThang
    start_time = Column(String(10), nullable=False)  # TGBatDau e.g. "07:30"
    end_time = Column(String(10), nullable=False)  # TGKetThuc e.g. "08:30"
    max_slots = Column(Integer, nullable=False, default=10)  # SLToiDa
    current_booked = Column(Integer, nullable=False, default=0)  # SLHienTai
    status = Column(String(20), nullable=False, default="AVAILABLE")  # AVAILABLE, FULL, OFF, CANCELLED

    doctor = relationship("Doctor")
    service_point = relationship("ServicePoint")
    package = relationship("Package")
    appointments = relationship("Appointment", back_populates="schedule")


class Appointment(Base):
    """Lịch hẹn khám (LICHHEN trong ERD)."""
    __tablename__ = "appointments"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    patient_id = Column(String(36), ForeignKey("patients.id"), nullable=False)
    package_id = Column(String(36), ForeignKey("packages.id"), nullable=True)
    doctor_schedule_id = Column(String(36), ForeignKey("doctor_schedules.id"), nullable=True)
    doctor_id = Column(String(36), ForeignKey("doctors.id"), nullable=True)
    appointment_time = Column(DateTime(timezone=True), nullable=False)
    appointment_type = Column(String(30), nullable=False, default="FIRST_VISIT")
    package_registration_id = Column(String(36), ForeignKey("patient_package_registrations.id"), nullable=True, unique=True)
    appointment_code = Column(String(40), unique=True, nullable=True, index=True)
    notes = Column(Text, nullable=True)
    status = Column(
        String(20), nullable=False, default="SCHEDULED"
    )  # SCHEDULED, CONFIRMED, CHECKED_IN, CANCELLED

    schedule = relationship("DoctorSchedule", back_populates="appointments")


class PatientVerification(Base):
    """Trạng thái xác minh demo khi bệnh nhân tự đăng ký tài khoản."""
    __tablename__ = "patient_verifications"

    account_id = Column(String(36), ForeignKey("accounts.id"), primary_key=True)
    code_hash = Column(String(255), nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    verified_at = Column(DateTime(timezone=True), nullable=True)


class PatientPackageRegistration(Base):
    """Đăng ký gói cá nhân, duyệt và thanh toán giả lập."""
    __tablename__ = "patient_package_registrations"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    patient_id = Column(String(36), ForeignKey("patients.id"), nullable=False, index=True)
    package_id = Column(String(36), ForeignKey("packages.id"), nullable=False)
    price_snapshot = Column(Numeric(12, 2), nullable=False)
    status = Column(String(30), nullable=False, default="PENDING_APPROVAL")
    requested_at = Column(DateTime(timezone=True), default=get_utc_now, nullable=False)
    reviewed_by_id = Column(String(36), ForeignKey("accounts.id"), nullable=True)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
    paid_at = Column(DateTime(timezone=True), nullable=True)
    payment_method = Column(String(20), nullable=True)

    patient = relationship("Patient")
    package = relationship("Package")


class MedicalRecord(Base):
    """Hồ sơ bệnh án cơ bản."""

    __tablename__ = "medical_records"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    patient_id = Column(String(36), ForeignKey("patients.id"), nullable=False)
    medical_history = Column(Text, nullable=True)
    family_history = Column(Text, nullable=True)
    allergies = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=get_utc_now, nullable=False)

    patient = relationship("Patient", back_populates="medical_records")


class HealthSummary(Base):
    """Tóm tắt sức khỏe tổng quát sau đợt khám (TOMTATSUCKHOE trong ERD)."""
    __tablename__ = "health_summaries"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    patient_id = Column(String(36), ForeignKey("patients.id"), nullable=False, index=True)
    company_id = Column(String(36), ForeignKey("companies.id"), nullable=False, index=True)
    visit_id = Column(String(36), ForeignKey("visits.id"), nullable=True, index=True)

    health_classification = Column(String(20), nullable=False, default="LOAI_1")  # LOAI_1 -> LOAI_5
    need_followup = Column(Boolean, nullable=False, default=False)  # CanTaiKham?
    need_specialist_exam = Column(Boolean, nullable=False, default=False)  # CanKhamChuyenKhoa?
    general_notes = Column(Text, nullable=True)  # GhiChuTongQuat
    publish_status = Column(String(20), nullable=False, default="PUBLISHED")  # DRAFT, PUBLISHED
    published_at = Column(DateTime(timezone=True), default=get_utc_now, nullable=False)

    patient = relationship("Patient", back_populates="health_summaries")
    company = relationship("Company", back_populates="health_summaries")
    visit = relationship("Visit")
