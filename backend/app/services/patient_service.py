import hashlib
import secrets
from datetime import date, datetime, timedelta, timezone
from typing import List, Optional
from sqlalchemy import func
from sqlalchemy.orm import Session
from app.core.config import settings
from app.core.database import get_utc_now
from app.core.exceptions import AppException, PermissionDenied, ResourceNotFound
from app.core.security import create_access_token, get_password_hash, verify_password
from app.services.email_service import send_otp_email
from app.services.notifications_service import NotificationsService
from app.models.account import Account, Doctor, SystemLog
from app.models.customer import (
    Appointment,
    DoctorSchedule,
    Patient,
    PatientPackageRegistration,
    PatientVerification,
    Company,
    CompanyJoinCode,
    CompanyProfileChangeRequest,
    CompanyProfileVerification,
    CompanyPackageRegistration,
    CompanyPackageInvoice,
    CompanyExamBatch,
    CompanyBatchPatient,
    HealthSummary,
    MedicalRecord,
)
from app.models.package import Package
from app.models.clinical import (
    Diagnosis,
    Conclusion,
    Prescription,
    PrescriptionItem,
    ExamResult,
    Invoice,
    Notification,
)
from app.models.visit import Visit, VisitProgress
from app.repositories.patient_repository import PatientRepository
from app.schemas.auth import TokenResponse
from app.schemas.patient import (
    AppointmentCreateRequest,
    AppointmentResponse,
    CompanyBatchAppointmentRequest,
    LinkPatientByCodeRequest,
    PackageRegistrationCreate,
    PackageRegistrationResponse,
    PatientLookupRequest,
    PatientPackageApprovalResponse,
    PatientProfileCreate,
    PatientProfileResponse,
    PatientProfileUpdate,
    PatientRegistrationRequest,
    PatientVerificationRequest,
    HealthRecordTabResponse,
    HealthRecordOutpatientItem,
    HealthRecordInpatientItem,
    HealthRecordCheckupItem,
    PrescriptionDetail,
    PrescriptionItemDetail,
    ServiceOrderItemDetail,
    MedicalCertificateDetail,
    InvoiceDetail,
    LabResultItemResponse,
    ImagingPacsItemResponse,
    CompanySummaryResponse,
    CompanyProfileUpdateRequest,
    CompanyProfileOtpUpdateRequest,
    CompanyProfileChangeRequestResponse,
    CompanyProfileChangeRejectRequest,
    CompanyJoinCodeResponse,
    CompanyJoinRequest,
    CompanyConsentUpdateRequest,
    CompanyMemberRejectRequest,
    CompanyMemberProxyCreateRequest,
    CompanyMemberListItem,
    HealthSummaryResponse,
    HealthSummaryCreateRequest,
    CompanyExamBatchCreate,
    CompanyExamBatchUpdate,
    CompanyExamBatchResponse,
    CompanyBatchPatientItem,
    CompanyPackageOption,
    CompanyPackageOrderRequest,
    BatchAssignPatientsRequest,
    CompanyBatchUnlockRequest,
    NotificationResponse,
    PatientCompanyBatchSummary,
)
from app.schemas.visit import VisitCreateRequest
from app.schemas.visit import VisitResponse, VisitProgressResponse
from app.services.visit_service import VisitService

CANCELLED_BATCH_RETENTION_DAYS = 1


class PatientService:
    """Xử lý hồ sơ và các thao tác tự phục vụ của bệnh nhân."""

    def __init__(self, db: Session):
        self.db = db
        self.repo = PatientRepository(db)

    @staticmethod
    def _deliver_otp(email: Optional[str], code: str, purpose: str) -> Optional[str]:
        if not settings.OTP_EMAIL_ENABLED:
            return code
        if not email or "@" not in email:
            raise AppException("OTP_EMAIL_REQUIRED", "Cần địa chỉ email hợp lệ để nhận mã OTP.", 422)
        send_otp_email(email, code, purpose)
        return None

    def register(self, req: PatientRegistrationRequest) -> dict:
        """Tạo tài khoản bệnh nhân và gửi hoặc trả mã OTP theo cấu hình."""
        if self.repo.get_account_by_username(req.username):
            raise AppException("USERNAME_EXISTS", "Tên đăng nhập đã tồn tại.", 409)
        account = Account(
            username=req.username,
            hashed_password=get_password_hash(req.password),
            full_name=req.full_name,
            role="PATIENT",
            status="PENDING",
        )
        self.db.add(account)
        self.db.flush()
        patient = Patient(
            account_id=account.id,
            is_account_owner=True,
            full_name=req.full_name,
            date_of_birth=req.date_of_birth,
            gender=req.gender,
            marital_status=req.marital_status,
            phone_number=req.phone_number,
            email=req.email,
            address=req.address,
        )
        code = f"{secrets.randbelow(1_000_000):06d}"
        expires_at = get_utc_now() + timedelta(minutes=settings.PATIENT_DEMO_VERIFICATION_TTL_MINUTES)
        self.db.add(patient)
        self.db.add(PatientVerification(
            account_id=account.id,
            code_hash=get_password_hash(code),
            expires_at=expires_at,
        ))
        demo_code = self._deliver_otp(req.email, code, "kích hoạt tài khoản bệnh nhân")
        self.db.commit()
        return {
            "account_id": account.id,
            "username": account.username,
            "verification_required": True,
            "demo_verification_code": demo_code,
            "email": req.email,
            "expires_at": expires_at,
        }

    def register_company(self, req) -> dict:
        """Tạo tài khoản COMPANY chờ xác nhận OTP rồi kích hoạt trực tiếp."""
        if self.repo.get_account_by_username(req.username):
            raise AppException("USERNAME_EXISTS", "Tên đăng nhập đã tồn tại.", 409)
        existing_company = self.db.query(Company).filter(Company.tax_code == req.tax_code).first()
        if existing_company:
            raise AppException("TAX_CODE_EXISTS", "Mã số thuế đã được đăng ký bởi doanh nghiệp khác.", 409)

        account = Account(
            username=req.username,
            hashed_password=get_password_hash(req.password),
            full_name=req.full_name,
            role="COMPANY",
            status="PENDING_VERIFICATION",
        )
        self.db.add(account)
        self.db.flush()
        company = Company(
            account_id=account.id,
            code=f"DN-{secrets.token_hex(5).upper()}",
            name=req.company_name.strip(),
            tax_code=req.tax_code.strip(),
            contact_person=req.full_name.strip(),
            phone_number=req.phone_number.strip(),
            email=req.email,
            address=req.company_address.strip(),
            status="PENDING",
        )
        self.db.add(company)
        self.db.flush()
        account.company_id = company.id

        code = f"{secrets.randbelow(1_000_000):06d}"
        expires_at = get_utc_now() + timedelta(
            minutes=settings.PATIENT_DEMO_VERIFICATION_TTL_MINUTES
        )
        self.db.add(
            PatientVerification(
                account_id=account.id,
                code_hash=get_password_hash(code),
                expires_at=expires_at,
            )
        )
        demo_code = self._deliver_otp(req.email, code, "kích hoạt tài khoản doanh nghiệp")
        self._log(account.id, "COMPANY_REGISTRATION_REQUESTED", "COMPANY", company.id)
        self.db.commit()
        return {
            "account_id": account.id,
            "username": account.username,
            "company_name": company.name,
            "verification_required": True,
            "demo_verification_code": demo_code,
            "email": company.email,
            "expires_at": expires_at,
            "status": "PENDING_VERIFICATION",
            "message": "Đăng ký thành công. Nhập mã xác nhận để kích hoạt tài khoản doanh nghiệp.",
        }

    def list_pending_company_registrations(self) -> list:
        """Danh sách tài khoản doanh nghiệp chờ Admin duyệt."""
        rows = (
            self.db.query(Account, Company)
            .join(Company, Company.account_id == Account.id)
            .filter(Account.status == "PENDING_COMPANY")
            .order_by(Account.created_at.asc())
            .all()
        )
        return [
            {
                "account_id": acc.id,
                "username": acc.username,
                "full_name": acc.full_name,
                "company_id": comp.id,
                "company_name": comp.name,
                "tax_code": comp.tax_code,
                "phone_number": comp.phone_number,
                "email": comp.email,
                "address": comp.address,
                "created_at": acc.created_at,
            }
            for acc, comp in rows
        ]

    def approve_company_registration(self, admin_id: str, account_id: str) -> dict:
        """Admin duyệt đăng ký doanh nghiệp — kích hoạt Account + Company.

        Args:
            admin_id: ID tài khoản Admin thực hiện duyệt.
            account_id: ID tài khoản doanh nghiệp cần duyệt.

        Raises:
            ResourceNotFound: Tài khoản không tồn tại.
            AppException: Tài khoản không ở trạng thái chờ duyệt.
        """
        account = self.db.query(Account).filter(Account.id == account_id).first()
        if not account:
            raise ResourceNotFound("Account", account_id)
        if account.status != "PENDING_COMPANY":
            raise AppException("NOT_PENDING", "Tài khoản không ở trạng thái chờ duyệt.", 400)
        account.status = "ACTIVE"
        company = self.db.query(Company).filter(Company.account_id == account_id).first()
        if company:
            company.status = "ACTIVE"
        self._log(admin_id, "COMPANY_REGISTRATION_APPROVED", "ACCOUNT", account.id)
        self.db.commit()
        return {"account_id": account.id, "status": "ACTIVE", "message": "Đã duyệt doanh nghiệp."}

    def reject_company_registration(self, admin_id: str, account_id: str) -> dict:
        """Admin từ chối đăng ký doanh nghiệp.

        Args:
            admin_id: ID tài khoản Admin thực hiện.
            account_id: ID tài khoản doanh nghiệp bị từ chối.
        """
        account = self.db.query(Account).filter(Account.id == account_id).first()
        if not account:
            raise ResourceNotFound("Account", account_id)
        if account.status != "PENDING_COMPANY":
            raise AppException("NOT_PENDING", "Tài khoản không ở trạng thái chờ duyệt.", 400)
        account.status = "REJECTED"
        company = self.db.query(Company).filter(Company.account_id == account_id).first()
        if company:
            company.status = "REJECTED"
        self._log(admin_id, "COMPANY_REGISTRATION_REJECTED", "ACCOUNT", account.id)
        self.db.commit()
        return {"account_id": account.id, "status": "REJECTED", "message": "Đã từ chối đăng ký doanh nghiệp."}

    def verify_registration(self, req: PatientVerificationRequest) -> TokenResponse:
        """Xác nhận đăng ký demo và cấp token cho bệnh nhân."""
        account = self.repo.get_account_by_username(req.username)
        if not account or account.role not in {"PATIENT", "COMPANY"}:
            raise ResourceNotFound("PatientAccount", req.username)
        verification = self.repo.get_verification(account.id)
        if not verification or verification.verified_at:
            raise AppException("VERIFICATION_UNAVAILABLE", "Mã xác nhận không còn hiệu lực.", 409)
        expires_at = verification.expires_at
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)
        if expires_at <= get_utc_now():
            raise AppException("VERIFICATION_EXPIRED", "Mã xác nhận đã hết hạn.", 400)
        if not verify_password(req.code, verification.code_hash):
            raise AppException("INVALID_VERIFICATION_CODE", "Mã xác nhận không chính xác.", 400)
        account.status = "ACTIVE"
        if account.role == "COMPANY":
            company = self.db.query(Company).filter(Company.account_id == account.id).first()
            if not company:
                raise ResourceNotFound("CompanyAccount", req.username)
            company.status = "ACTIVE"
        verification.verified_at = get_utc_now()
        self.db.commit()
        token = create_access_token(subject=account.id, role=account.role)
        return TokenResponse(
            access_token=token,
            role=account.role,
            username=account.username,
            full_name=account.full_name,
            account_id=account.id,
        )

    def get_profile(self, account_id: str) -> Patient:
        """Trả hồ sơ bệnh nhân chính chủ duy nhất gắn với tài khoản hiện tại."""
        patient = (
            self.db.query(Patient)
            .filter(Patient.account_id == account_id, Patient.is_account_owner == True)
            .first()
        )
        if not patient:
            # Fallback cho bản ghi đầu tiên nếu chưa gán cờ chính chủ
            patient = (
                self.db.query(Patient)
                .filter(Patient.account_id == account_id)
                .order_by(Patient.created_at.asc())
                .first()
            )
            if patient:
                patient.is_account_owner = True
                self.db.commit()
                self.db.refresh(patient)
        if not patient:
            raise ResourceNotFound("PatientProfile", account_id)
        return patient

    def list_profiles(self, account_id: str) -> List[Patient]:
        """Trả danh sách tất cả hồ sơ bệnh nhân thuộc tài khoản hiện tại."""
        profiles = self.repo.list_by_account_id(account_id)
        if not profiles:
            p = self.repo.get_by_account_id(account_id)
            if p:
                profiles = [p]
        return profiles

    def create_profile(self, account_id: str, req: PatientProfileCreate) -> Patient:
        """Tạo hồ sơ người bệnh mới gắn với tài khoản hiện tại."""
        patient = Patient(
            account_id=account_id,
            is_account_owner=False,
            full_name=req.full_name.strip(),
            date_of_birth=req.date_of_birth,
            gender=req.gender,
            phone_number=req.phone_number.strip(),
            id_card_number=req.id_card_number.strip() if req.id_card_number else None,
            country=req.country,
            email=req.email,
            address=req.address,
            marital_status=req.marital_status,
        )
        self.db.add(patient)
        self.db.flush()
        self._log(account_id, "PATIENT_PROFILE_CREATED", "PATIENT", patient.id)
        self.db.commit()
        self.db.refresh(patient)
        return patient

    def link_by_code(self, account_id: str, req: LinkPatientByCodeRequest) -> Patient:
        """Liên kết hồ sơ bệnh nhân cũ qua mã người bệnh trên phiếu khám hoặc đơn thuốc."""
        patient = self.repo.get_by_patient_code(req.patient_code.strip())
        if not patient:
            raise ResourceNotFound("Patient", req.patient_code)
        if patient.is_account_owner and patient.account_id and patient.account_id != account_id:
            raise AppException("CANNOT_LINK_OWNER_PROFILE", "Không thể liên kết hồ sơ chính chủ của một tài khoản khác.", 400)
        patient.account_id = account_id
        self._log(account_id, "PATIENT_PROFILE_LINKED", "PATIENT", patient.id)
        self.db.commit()
        self.db.refresh(patient)
        return patient

    def lookup_profiles(self, account_id: str, req: PatientLookupRequest) -> List[Patient]:
        """Tra cứu tìm hồ sơ qua Họ tên, SĐT, Giới tính, hoặc số CCCD."""
        full_name = req.full_name
        if not full_name and (req.last_name or req.first_name):
            parts = [p for p in [req.last_name, req.first_name] if p]
            full_name = " ".join(parts).strip()
        return self.repo.lookup_patients(
            phone_number=req.phone_number,
            full_name=full_name,
            gender=req.gender,
            id_card_number=req.id_card_number,
        )

    def update_profile(self, account_id: str, req: PatientProfileUpdate) -> Patient:
        """Cập nhật các trường hồ sơ được bệnh nhân cho phép sửa."""
        patient = self.get_profile(account_id)
        changes = req.model_dump(exclude_unset=True)
        if "date_of_birth" in changes and changes["date_of_birth"] and changes["date_of_birth"] >= datetime.now(timezone.utc).date():
            raise AppException("INVALID_DATE_OF_BIRTH", "Ngày sinh phải trước ngày hiện tại.", 422)
        for field, value in changes.items():
            setattr(patient, field, value)
        if "full_name" in changes and patient.account:
            patient.account.full_name = changes["full_name"]
        self.db.commit()
        self.db.refresh(patient)
        return patient

    def update_relative_profile(self, account_id: str, patient_id: str, req: PatientProfileUpdate) -> Patient:
        """Cập nhật hồ sơ người thân (is_account_owner=False) trong cùng tài khoản.

        Args:
            account_id: ID tài khoản đang đăng nhập.
            patient_id: ID hồ sơ người thân cần sửa.
            req: Các trường muốn cập nhật.

        Returns:
            Hồ sơ sau khi cập nhật.

        Raises:
            ResourceNotFound: Hồ sơ không thuộc tài khoản.
            AppException: Không được sửa hồ sơ chính chủ qua endpoint này.
        """
        patient = (
            self.db.query(Patient)
            .filter(Patient.id == patient_id, Patient.account_id == account_id)
            .first()
        )
        if not patient:
            raise ResourceNotFound("PatientProfile", patient_id)
        if patient.is_account_owner:
            raise AppException("CANNOT_EDIT_OWNER_HERE", "Dùng endpoint /patients/me để sửa hồ sơ chính chủ.", 400)
        changes = req.model_dump(exclude_unset=True)
        if "date_of_birth" in changes and changes["date_of_birth"] and changes["date_of_birth"] >= datetime.now(timezone.utc).date():
            raise AppException("INVALID_DATE_OF_BIRTH", "Ngày sinh phải trước ngày hiện tại.", 422)
        for field, value in changes.items():
            setattr(patient, field, value)
        self._log(account_id, "PATIENT_RELATIVE_UPDATED", "PATIENT", patient.id)
        self.db.commit()
        self.db.refresh(patient)
        return patient

    def delete_relative_profile(self, account_id: str, patient_id: str) -> None:
        """Xóa hồ sơ người thân khỏi tài khoản (xóa cứng vì chưa có lịch sử y tế).

        Args:
            account_id: ID tài khoản đang đăng nhập.
            patient_id: ID hồ sơ người thân cần xóa.

        Raises:
            ResourceNotFound: Hồ sơ không thuộc tài khoản.
            AppException: Không được xóa hồ sơ chính chủ; hoặc hồ sơ còn lịch khám chưa hoàn thành.
        """
        patient = (
            self.db.query(Patient)
            .filter(Patient.id == patient_id, Patient.account_id == account_id)
            .first()
        )
        if not patient:
            raise ResourceNotFound("PatientProfile", patient_id)
        if patient.is_account_owner:
            raise AppException("CANNOT_DELETE_OWNER", "Không thể xóa hồ sơ chính chủ.", 400)
        # Chặn xóa nếu còn lịch khám chưa kết thúc
        active_appointments = (
            self.db.query(Appointment)
            .filter(
                Appointment.patient_id == patient_id,
                Appointment.status == "CONFIRMED",
            )
            .count()
        )
        if active_appointments > 0:
            raise AppException(
                "PROFILE_HAS_ACTIVE_APPOINTMENTS",
                "Hồ sơ còn lịch hẹn chưa hoàn thành, không thể xóa.",
                400,
            )
        self._log(account_id, "PATIENT_RELATIVE_DELETED", "PATIENT", patient.id)
        self.db.delete(patient)
        self.db.commit()

    def create_package_registration(
        self, account_id: str, req: PackageRegistrationCreate
    ) -> PackageRegistrationResponse:
        """Tạo đăng ký gói cá nhân ở trạng thái chờ điều phối viên duyệt."""
        patient = self.get_profile(account_id)
        package = self.repo.get_package(req.package_id)
        if not package or package.status != "ACTIVE" or package.package_type != "INDIVIDUAL":
            raise ResourceNotFound("IndividualPackage", req.package_id)
        registration = PatientPackageRegistration(
            patient_id=patient.id,
            package_id=package.id,
            price_snapshot=package.base_price,
            status="PENDING_APPROVAL",
            requested_at=get_utc_now(),
        )
        self.db.add(registration)
        self.db.flush()
        self._log(account_id, "PATIENT_PACKAGE_REQUESTED", "PATIENT_PACKAGE_REGISTRATION", registration.id)
        self.db.commit()
        return self._registration_response(registration, package.name)

    def list_package_registrations(self, account_id: str) -> List[PackageRegistrationResponse]:
        """Liệt kê đăng ký gói của chính bệnh nhân hiện tại."""
        patient = self.get_profile(account_id)
        return [self._registration_response(item, item.package.name) for item in self.repo.list_registrations(patient.id)]

    def list_pending_package_registrations(self) -> List[PatientPackageApprovalResponse]:
        """Liệt kê đăng ký chờ duyệt cho quy trình điều phối viên trên web."""
        return [PatientPackageApprovalResponse(
            id=item.id,
            patient_id=item.patient_id,
            patient_name=item.patient.full_name,
            package_id=item.package_id,
            package_name=item.package.name,
            price_snapshot=item.price_snapshot,
            status=item.status,
            requested_at=item.requested_at,
        ) for item in self.repo.list_pending_registrations()]

    def approve_package_registration(self, registration_id: str, actor_id: str) -> PackageRegistrationResponse:
        """Điều phối viên duyệt đăng ký gói trước bước thanh toán demo."""
        registration = self.repo.get_registration(registration_id)
        if not registration:
            raise ResourceNotFound("PatientPackageRegistration", registration_id)
        if registration.status != "PENDING_APPROVAL":
            raise AppException("INVALID_REGISTRATION_STATUS", "Chỉ đăng ký đang chờ duyệt mới được duyệt.", 409)
        registration.status = "APPROVED"
        registration.reviewed_by_id = actor_id
        registration.reviewed_at = get_utc_now()
        self._log(actor_id, "PATIENT_PACKAGE_APPROVED", "PATIENT_PACKAGE_REGISTRATION", registration.id)
        self.db.commit()
        return self._registration_response(registration, registration.package.name)

    def complete_demo_payment(self, account_id: str, registration_id: str) -> PackageRegistrationResponse:
        """Ghi nhận thanh toán thành công giả lập cho đăng ký đã duyệt."""
        patient = self.get_profile(account_id)
        registration = self.repo.get_registration(registration_id)
        if not registration or registration.patient_id != patient.id:
            raise ResourceNotFound("PatientPackageRegistration", registration_id)
        if registration.status != "APPROVED":
            raise AppException("INVALID_REGISTRATION_STATUS", "Đăng ký phải được điều phối viên duyệt trước.", 409)
        registration.status = "PAID"
        registration.payment_method = "DEMO"
        registration.paid_at = get_utc_now()
        self._log(account_id, "PATIENT_PACKAGE_DEMO_PAID", "PATIENT_PACKAGE_REGISTRATION", registration.id)
        self.db.commit()
        return self._registration_response(registration, registration.package.name)

    def create_appointment(
        self, account_id: str, req: AppointmentCreateRequest, commit: bool = True
    ) -> AppointmentResponse:
        """Đặt lịch khám và phát hành mã hẹn dùng làm nội dung QR."""
        if req.appointment_time.tzinfo is None:
            raise AppException("TIMEZONE_REQUIRED", "Thời gian lịch hẹn phải có múi giờ.", 422)

        now_utc = get_utc_now()
        if req.appointment_time < now_utc:
            raise AppException("APPOINTMENT_IN_PAST", "Không thể đặt lịch khám trong quá khứ. Vui lòng chọn ngày giờ ở tương lai.", 422)

        from app.core.database import get_facility_tz
        facility_tz = get_facility_tz()
        appt_facility = req.appointment_time.astimezone(facility_tz)

        # Ràng buộc 1: Bệnh viện không làm việc vào ngày Chủ nhật
        if appt_facility.weekday() == 6:
            raise AppException(
                "SUNDAY_NOT_ALLOWED",
                "Bệnh viện không tiếp nhận khám bệnh vào ngày Chủ nhật. Vui lòng chọn ngày khám từ Thứ Hai đến Thứ Bảy.",
                422
            )

        # Ràng buộc 2: Khung giờ làm việc cố định (Sáng 06:30 - 11:00, Chiều 13:30 - 15:30)
        hour = appt_facility.hour
        minute = appt_facility.minute
        time_minutes = hour * 60 + minute

        is_morning = (6 * 60 + 30) <= time_minutes <= (11 * 60)
        is_afternoon = (13 * 60 + 30) <= time_minutes <= (15 * 60 + 30)

        if appt_facility.weekday() == 5:
            # Thứ Bảy: Chỉ tiếp nhận khám buổi sáng (06:30 - 11:00)
            if not is_morning:
                raise AppException(
                    "SATURDAY_MORNING_ONLY",
                    "Thứ Bảy bệnh viện chỉ tiếp nhận khám buổi sáng (06:30 - 11:00). Vui lòng chọn khung giờ buổi sáng.",
                    422
                )
        else:
            # Thứ Hai đến Thứ Sáu: Sáng (06:30 - 11:00) hoặc Chiều (13:30 - 15:30)
            if not (is_morning or is_afternoon):
                raise AppException(
                    "OUTSIDE_OPERATING_HOURS",
                    "Giờ hẹn khám phải nằm trong giờ làm việc: Buổi sáng (06:30 - 11:00) hoặc Buổi chiều (13:30 - 15:30).",
                    422
                )

        if req.patient_id:
            patient = self.db.query(Patient).filter(Patient.id == req.patient_id).first()
            if not patient or (patient.account_id and patient.account_id != account_id):
                raise ResourceNotFound("Patient", req.patient_id)
        else:
            patient = self.get_profile(account_id)

        package_id = req.package_id
        registration_id = req.package_registration_id

        if registration_id:
            registration = self.repo.get_registration(registration_id)
            if not registration or registration.patient_id != patient.id:
                raise ResourceNotFound("PatientPackageRegistration", registration_id)
            if registration.status != "PAID":
                raise AppException("PACKAGE_NOT_PAID", "Chỉ gói đã thanh toán demo mới được đặt lịch.", 409)
            package_id = registration.package_id
        elif package_id:
            package = self.repo.get_package(package_id)
            if not package or package.status != "ACTIVE":
                raise ResourceNotFound("Package", package_id)
        else:
            raise AppException("PACKAGE_REQUIRED", "Vui lòng chọn gói khám.", 422)

        # Ràng buộc chống đặt trùng lịch đang chờ khám cho cùng bệnh nhân và gói khám
        existing_active = self.db.query(Appointment).filter(
            Appointment.patient_id == patient.id,
            Appointment.package_id == package_id,
            Appointment.status == "CONFIRMED",
            Appointment.appointment_time >= now_utc
        ).first()
        if existing_active:
            raise AppException(
                "DUPLICATE_APPOINTMENT",
                "Hồ sơ người bệnh này đã có một lịch hẹn đang chờ khám cho gói này. Vui lòng hoàn tất hoặc hủy lịch cũ trước khi đặt mới.",
                409
            )

        appointment_code = f"APT-{secrets.token_hex(6).upper()}"
        schedule_id = req.doctor_schedule_id
        doc_id = None
        if schedule_id:
            sched = self.db.query(DoctorSchedule).filter(DoctorSchedule.id == schedule_id).first()
            if sched:
                # Kiểm tra ngày và giờ có khớp với lịch của bác sĩ không
                slot_hour, slot_min = map(int, sched.start_time.split(":"))
                if appt_facility.date() != sched.work_date or appt_facility.hour != slot_hour or appt_facility.minute != slot_min:
                    raise AppException(
                        "SCHEDULE_TIME_MISMATCH",
                        f"Thời gian hẹn không khớp với khung giờ đã chọn của bác sĩ ({sched.start_time} ngày {sched.work_date}).",
                        422
                    )

                if sched.current_booked >= sched.max_slots:
                    raise AppException("SCHEDULE_FULL", "Khung giờ khám này đã hết chỗ, vui lòng chọn khung giờ hoặc ngày khác.", 409)
                sched.current_booked += 1
                if sched.current_booked >= sched.max_slots:
                    sched.status = "FULL"
                doc_id = sched.doctor_id

        appointment = Appointment(
            patient_id=patient.id,
            package_id=package_id,
            package_registration_id=registration_id,
            doctor_schedule_id=schedule_id,
            doctor_id=doc_id,
            appointment_time=req.appointment_time.astimezone(timezone.utc),
            appointment_type="PACKAGE",
            appointment_code=appointment_code,
            notes=req.notes,
            status="CONFIRMED",
        )
        self.db.add(appointment)
        self._log(account_id, "PATIENT_APPOINTMENT_BOOKED", "APPOINTMENT", appointment.id)
        if commit:
            self.db.commit()
        else:
            self.db.flush()
        return self._appointment_response(appointment)

    def list_appointments(self, account_id: str) -> List[AppointmentResponse]:
        """Liệt kê lịch hẹn thuộc các hồ sơ của bệnh nhân hiện tại."""
        profiles = self.list_profiles(account_id)
        patient_ids = [p.id for p in profiles]
        if not patient_ids:
            return []
        appointments = self.db.query(Appointment).filter(
            Appointment.patient_id.in_(patient_ids)
        ).order_by(Appointment.appointment_time.desc()).all()
        return [self._appointment_response(item) for item in appointments]

    def check_in(self, account_id: str, appointment_code: str):
        """Check-in bằng mã nhập hoặc QR payload và tạo tối đa một lượt khám."""
        patient = self.get_profile(account_id)
        appointment = self.repo.lock_appointment_by_code(appointment_code.strip().upper())
        if not appointment or appointment.patient_id != patient.id:
            raise ResourceNotFound("Appointment", appointment_code)
        existing_visit = self.repo.get_visit_for_appointment(appointment.id)
        if existing_visit:
            if appointment.status == "CHECKED_IN":
                return existing_visit
            restored = []
            for progress in existing_visit.progress_items:
                if progress.status == "NOT_STARTED" and progress.cancelled_at:
                    progress.status = "WAITING"
                    progress.queued_at = None
                    progress.patient_arrived_at = None
                    progress.version += 1
                    restored.append(progress.id)
            if restored:
                self._log(account_id, "PATIENT_RECHECKED_IN_AFTER_CANCEL", "VISIT", existing_visit.id)
                self.db.commit()
                return existing_visit
            if existing_visit.status != "CANCELLED":
                return existing_visit
            return existing_visit
        if appointment.status != "CONFIRMED":
            raise AppException("APPOINTMENT_NOT_CHECKINABLE", "Lịch hẹn chưa ở trạng thái có thể check-in.", 409)

        # Ràng buộc ngày khám: Bệnh nhân chỉ được check-in vào đúng ngày hẹn (múi giờ cơ sở)
        from app.core.database import get_facility_tz
        facility_tz = get_facility_tz()
        now_facility = get_utc_now().astimezone(facility_tz)

        appt_time = appointment.appointment_time
        if appt_time.tzinfo is None:
            appt_time = appt_time.replace(tzinfo=timezone.utc)
        appt_facility = appt_time.astimezone(facility_tz)

        if appt_facility.date() > now_facility.date():
            formatted_date = appt_facility.strftime("%d/%m/%Y")
            raise AppException(
                "APPOINTMENT_NOT_TODAY",
                f"Chưa đến ngày hẹn khám. Lịch hẹn của bạn vào ngày {formatted_date}. Quý khách vui lòng check-in vào đúng ngày hẹn khám.",
                400
            )

        if appt_facility.date() < now_facility.date():
            raise AppException(
                "APPOINTMENT_EXPIRED",
                "Lịch hẹn khám này đã quá hạn và không thể check-in.",
                400
            )

        company_assignment = self._booked_company_assignment(appointment.id)
        visit_service = VisitService(self.db)
        visit = visit_service.create_visit(
            VisitCreateRequest(
                patient_id=patient.id,
                package_id=appointment.package_id,
                visit_type="PACKAGE",
                reception_channel="APP",
                is_priority=False,
            ),
            creator_id=account_id,
            appointment_id=appointment.id,
            company_registration_id=company_assignment.batch.company_package_registration_id if company_assignment else None,
            commit=False,
        )
        appointment.status = "CHECKED_IN"
        if company_assignment:
            company_assignment.status = "USED"
        self._log(account_id, "PATIENT_APPOINTMENT_CHECKED_IN", "APPOINTMENT", appointment.id)
        self.db.commit()
        return visit

    def list_upcoming_company_appointments(self):
        """Liệt kê lịch hẹn doanh nghiệp sắp tới thuộc các đợt đã được duyệt."""
        from app.core.database import get_facility_tz

        facility_now = get_utc_now().astimezone(get_facility_tz())
        day_start = facility_now.replace(hour=0, minute=0, second=0, microsecond=0).astimezone(timezone.utc)
        rows = (
            self.db.query(Appointment, Patient, CompanyBatchPatient, CompanyExamBatch)
            .join(CompanyBatchPatient, CompanyBatchPatient.appointment_id == Appointment.id)
            .join(CompanyExamBatch, CompanyExamBatch.id == CompanyBatchPatient.batch_id)
            .join(Patient, Patient.id == Appointment.patient_id)
            .filter(
                Appointment.status == "CONFIRMED",
                Appointment.appointment_time >= day_start,
                CompanyBatchPatient.status == "BOOKED",
                CompanyExamBatch.approval_status == "APPROVED",
            )
            .order_by(Appointment.appointment_time.asc())
            .limit(100)
            .all()
        )
        from app.schemas.patient import CompanyAppointmentReceptionItem

        return [
            CompanyAppointmentReceptionItem(
                appointment_id=appointment.id,
                appointment_code=appointment.appointment_code or "",
                appointment_time=appointment.appointment_time,
                patient_id=patient.id,
                patient_name=patient.full_name,
                employee_code=patient.employee_code,
                department=patient.department,
                company_name=batch.company.name if batch.company else "Doanh nghiệp",
                package_name=(batch.package_registration.package.name
                              if batch.package_registration and batch.package_registration.package
                              else "Gói khám doanh nghiệp"),
                status=appointment.status,
            )
            for appointment, patient, _, batch in rows
        ]

    def staff_check_in_appointment(self, actor_id: str, appointment_code: str):
        """Lễ tân check-in lịch hẹn cá nhân hoặc doanh nghiệp bằng mã lịch/QR."""
        appointment = self.repo.lock_appointment_by_code(appointment_code.strip().upper())
        if not appointment:
            raise ResourceNotFound("Appointment", appointment_code)
        existing_visit = self.repo.get_visit_for_appointment(appointment.id)
        if existing_visit and appointment.status == "CHECKED_IN":
            return existing_visit
        if appointment.status != "CONFIRMED":
            raise AppException("APPOINTMENT_NOT_CHECKINABLE", "Lịch hẹn không còn ở trạng thái có thể check-in.", 409)
        now = get_utc_now()
        from app.core.database import get_facility_tz

        appointment_time = appointment.appointment_time
        if appointment_time.tzinfo is None:
            appointment_time = appointment_time.replace(tzinfo=timezone.utc)
        if appointment_time.astimezone(get_facility_tz()).date() != now.astimezone(get_facility_tz()).date():
            raise AppException("APPOINTMENT_NOT_TODAY", "Chỉ check-in lịch hẹn trong ngày hôm nay.", 409)
        company_assignment = self._booked_company_assignment(appointment.id)
        registration_id = company_assignment.batch.company_package_registration_id if company_assignment else None
        from app.schemas.visit import VisitCreateRequest
        from app.services.visit_service import VisitService

        visit = VisitService(self.db).create_visit(
            VisitCreateRequest(
                patient_id=appointment.patient_id,
                package_id=appointment.package_id,
                visit_type="PACKAGE",
                reception_channel="COUNTER",
            ),
            creator_id=actor_id,
            appointment_id=appointment.id,
            company_registration_id=registration_id,
            commit=False,
        )
        appointment.status = "CHECKED_IN"
        if company_assignment:
            company_assignment.status = "USED"
        self._log(actor_id, "STAFF_APPOINTMENT_CHECKED_IN", "APPOINTMENT", appointment.id)
        self.db.commit()
        return visit

    def _booked_company_assignment(self, appointment_id: str) -> CompanyBatchPatient | None:
        assignment = (
            self.db.query(CompanyBatchPatient).filter_by(appointment_id=appointment_id)
            .with_for_update().first()
        )
        if not assignment:
            return None
        batch = assignment.batch
        if not batch or not batch.package_registration or batch.approval_status != "APPROVED":
            raise AppException("COMPANY_BATCH_NOT_APPROVED", "Đợt khám doanh nghiệp chưa được bệnh viện duyệt.", 409)
        if assignment.status != "BOOKED":
            raise AppException("COMPANY_SLOT_NOT_BOOKED", "Suất khám doanh nghiệp không còn ở trạng thái đã đặt lịch.", 409)
        return assignment

    def list_visits(self, account_id: str) -> List[VisitResponse]:
        """Liệt kê các lượt khám thuộc hồ sơ của bệnh nhân hiện tại."""
        patient = self.get_profile(account_id)
        return [self._visit_response(visit) for visit in self.repo.list_visits(patient.id)]

    def get_owned_visit(self, account_id: str, visit_id: str) -> VisitResponse:
        """Tìm một lượt khám và xác nhận quyền sở hữu trước khi trả dữ liệu."""
        patient = self.get_profile(account_id)
        from app.repositories.visit_repository import VisitRepository
        visit = VisitRepository(self.db).get_visit_with_details(visit_id)
        if not visit or visit.patient_id != patient.id:
            raise ResourceNotFound("Visit", visit_id)
        return self._visit_response(visit)

    def _registration_response(self, registration, package_name: str) -> PackageRegistrationResponse:
        return PackageRegistrationResponse(
            id=registration.id,
            patient_id=registration.patient_id,
            package_id=registration.package_id,
            package_name=package_name,
            price_snapshot=registration.price_snapshot,
            status=registration.status,
            requested_at=registration.requested_at,
            reviewed_by_id=registration.reviewed_by_id,
            reviewed_at=registration.reviewed_at,
            paid_at=registration.paid_at,
            payment_method=registration.payment_method,
        )

    def _appointment_response(self, appointment: Appointment) -> AppointmentResponse:
        from app.core.database import get_facility_tz
        facility_tz = get_facility_tz()

        now_utc = get_utc_now()
        appt_time = appointment.appointment_time
        if appt_time.tzinfo is None:
            appt_time = appt_time.replace(tzinfo=timezone.utc)

        now_facility = now_utc.astimezone(facility_tz)
        appt_facility = appt_time.astimezone(facility_tz)

        now_date = now_facility.date()
        appt_date = appt_facility.date()

        raw_status = appointment.status

        # Lấy thông tin lượt khám liên kết nếu có
        visit = self.repo.get_visit_for_appointment(appointment.id)
        is_visit_completed = visit is not None and visit.status == "COMPLETED"
        is_visit_in_progress = visit is not None and visit.status in ("IN_PROGRESS", "WAITING")

        # Ràng buộc trạng thái theo thời gian thực:
        if raw_status == "CANCELLED":
            status = "CANCELLED"
        elif is_visit_completed:
            status = "CHECKED_IN"  # Đã hoàn tất khám (Đã sử dụng)
        elif appt_date > now_date:
            # Lịch hẹn ở tương lai -> Bắt buộc là Chờ khám (CONFIRMED), KHÔNG THỂ là Đã sử dụng hay Hết hạn
            status = "CONFIRMED"
        elif appt_date == now_date:
            # Lịch hẹn trong ngày hôm nay
            if is_visit_in_progress or raw_status == "CHECKED_IN":
                status = "CHECKED_IN"  # Đang thực hiện khám
            else:
                status = "CONFIRMED"  # Chờ khám trong ngày
        else:
            # appt_date < now_date (Đã qua ngày khám)
            if raw_status == "CHECKED_IN" or visit is not None:
                status = "CHECKED_IN"  # Đã sử dụng
            else:
                status = "EXPIRED"  # Quá hạn mà chưa check-in -> Hết hạn

        # Lấy thông tin Bác sĩ & Gói khám kèm theo
        pkg_name = None
        if appointment.package_id:
            pkg = self.repo.get_package(appointment.package_id)
            if pkg:
                pkg_name = pkg.name

        doc_name = None
        specialty = None
        room_no = None
        room_nm = None

        if appointment.schedule and appointment.schedule.doctor:
            doc = appointment.schedule.doctor
            doc_name = doc.staff_member.account.full_name if (doc.staff_member and doc.staff_member.account) else None
            specialty = doc.specialty
            if appointment.schedule.service_point:
                room_no = appointment.schedule.service_point.room_number
                room_nm = appointment.schedule.service_point.name
        elif appointment.doctor_id:
            doc = self.db.query(Doctor).filter(Doctor.id == appointment.doctor_id).first()
            if doc:
                doc_name = doc.staff_member.account.full_name if (doc.staff_member and doc.staff_member.account) else None
                specialty = doc.specialty

        pat_name = None
        if appointment.patient_id:
            pat = self.db.query(Patient).filter(Patient.id == appointment.patient_id).first()
            if pat:
                pat_name = pat.full_name

        return AppointmentResponse(
            id=appointment.id,
            patient_id=appointment.patient_id,
            patient_name=pat_name,
            package_id=appointment.package_id,
            package_name=pkg_name,
            doctor_id=appointment.doctor_id,
            doctor_name=doc_name,
            specialty=specialty,
            room_number=room_no,
            room_name=room_nm,
            doctor_schedule_id=appointment.doctor_schedule_id,
            appointment_time=appt_time,
            appointment_type=appointment.appointment_type,
            appointment_code=appointment.appointment_code or "",
            qr_payload=appointment.appointment_code or "",
            status=status,
        )

    def _visit_response(self, visit) -> VisitResponse:
        return VisitResponse(
            id=visit.id,
            visit_code=visit.visit_code,
            patient_id=visit.patient_id,
            patient_name=visit.patient.full_name if visit.patient else None,
            package_id=visit.package_id,
            package_name=visit.package.name if visit.package else None,
            visit_type=visit.visit_type,
            reception_channel=visit.reception_channel,
            is_priority=visit.is_priority,
            queue_number=visit.queue_number,
            status=visit.status,
            check_in_at=visit.check_in_at,
            completed_at=visit.completed_at,
            progress_items=[VisitProgressResponse(
                id=item.id,
                visit_id=item.visit_id,
                exam_service_id=item.exam_service_id,
                service_name=item.exam_service.name if item.exam_service else None,
                service_point_id=item.service_point_id,
                service_point_name=item.service_point.name if item.service_point else None,
                service_source=item.service_source,
                status=item.status,
                assigned_at=item.assigned_at,
                queued_at=item.queued_at,
                patient_arrived_at=item.patient_arrived_at,
                started_at=item.started_at,
                completed_at=item.completed_at,
                version=item.version,
            ) for item in visit.progress_items],
        )

    def _profile_response(self, patient: Patient) -> PatientProfileResponse:
        """Chuyển đổi Patient model sang PatientProfileResponse schema.

        Args:
            patient: Bản ghi bệnh nhân cần chuyển đổi.

        Returns:
            PatientProfileResponse đã được điền dữ liệu.
        """
        company_name: Optional[str] = None
        if patient.company_id:
            company = self.db.query(Company).filter(Company.id == patient.company_id).first()
            company_name = company.name if company else None
        return PatientProfileResponse(
            id=patient.id,
            account_id=patient.account_id,
            patient_code=patient.patient_code,
            full_name=patient.full_name,
            date_of_birth=patient.date_of_birth,
            gender=patient.gender,
            marital_status=patient.marital_status,
            phone_number=patient.phone_number,
            country=getattr(patient, "country", None),
            email=patient.email,
            address=patient.address,
            id_card_number=patient.id_card_number,
            created_at=patient.created_at,
            company_id=patient.company_id,
            company_name=company_name,
            company_join_status=patient.company_join_status,
            company_joined_at=patient.company_joined_at,
            rejection_reason=patient.rejection_reason,
            is_health_share_consented=patient.is_health_share_consented or False,
            creator_type=patient.creator_type or "PATIENT",
        )

    def _log(
        self,
        actor_id: str,
        action_type: str,
        target_type: str,
        target_id: str,
        details: Optional[dict] = None,
    ) -> None:
        payload_details = {"source": "PATIENT_APP"}
        if details:
            payload_details.update(details)
        self.db.add(SystemLog(
            actor_id=actor_id,
            action_type=action_type,
            target_type=target_type,
            target_id=target_id,
            details=payload_details,
            created_at=get_utc_now(),
        ))

    def get_health_records(self, account_id: str, patient_id: Optional[str] = None, tab: Optional[str] = None, from_date: Optional[date] = None, to_date: Optional[date] = None) -> HealthRecordTabResponse:
        patient = self._resolve_patient(account_id, patient_id)
        current_tab = tab or "outpatient"
        visits_query = self.db.query(Visit).filter(Visit.patient_id == patient.id)
        # Áp bộ lọc ngày nếu được cung cấp (from_date, to_date dạng date)
        if from_date:
            visits_query = visits_query.filter(
                Visit.check_in_at >= datetime(from_date.year, from_date.month, from_date.day, tzinfo=timezone.utc)
            )
        if to_date:
            # Lấy đến cuối ngày to_date — dùng timedelta để tránh lỗi cuối tháng
            next_day = datetime(to_date.year, to_date.month, to_date.day, tzinfo=timezone.utc) + timedelta(days=1)
            visits_query = visits_query.filter(Visit.check_in_at < next_day)
        outpatient_records = []
        inpatient_records = []
        checkup_records = []

        if current_tab == "outpatient":
            visits = visits_query.filter(Visit.visit_type == "OUTPATIENT").order_by(Visit.check_in_at.desc()).all()
            for v in visits:
                diag = self.db.query(Diagnosis).filter(Diagnosis.visit_id == v.id).first()
                conc = self.db.query(Conclusion).filter(Conclusion.visit_id == v.id).first()
                pres = self.db.query(Prescription).filter(Prescription.visit_id == v.id).first()
                inv = self.db.query(Invoice).filter(Invoice.visit_id == v.id).first()

                pres_detail = None
                if pres:
                    items = self.db.query(PrescriptionItem).filter(PrescriptionItem.prescription_id == pres.id).all()
                    doctor_name = None
                    if pres.doctor_id:
                        doc_acc = self.db.query(Account).filter(Account.id == pres.doctor_id).first()
                        if doc_acc:
                            doctor_name = doc_acc.full_name
                    pres_detail = PrescriptionDetail(
                        id=pres.id,
                        prescribed_at=pres.prescribed_at or v.check_in_at,
                        doctor_name=doctor_name,
                        doctor_advice=pres.doctor_advice,
                        items=[
                            PrescriptionItemDetail(
                                id=it.id,
                                drug_name=it.drug_name,
                                dosage=it.dosage,
                                unit=it.unit,
                                quantity=it.quantity,
                                usage_instructions=it.usage_instructions,
                            ) for it in items
                        ]
                    )

                inv_detail = None
                if inv:
                    inv_detail = InvoiceDetail(
                        id=inv.id,
                        invoice_code=inv.invoice_code,
                        payer_name=inv.payer_name or patient.full_name,
                        payer_phone=inv.payer_phone,
                        total_amount=inv.total_amount,
                        payment_status=inv.payment_status,
                        payment_method=inv.payment_method,
                        issued_at=inv.issued_at,
                        description=inv.description,
                    )

                doc_name = None
                if diag and diag.doctor_id:
                    doc_acc = self.db.query(Account).filter(Account.id == diag.doctor_id).first()
                    if doc_acc:
                        doc_name = doc_acc.full_name

                outpatient_records.append(
                    HealthRecordOutpatientItem(
                        visit_id=v.id,
                        visit_code=v.visit_code,
                        visit_date=v.check_in_at,
                        doctor_name=doc_name,
                        department_name=v.department_name,
                        diagnosis=diag.diagnosis_description if diag else None,
                        icd10_code=diag.icd10_code if diag else None,
                        prescription=pres_detail,
                        invoice=inv_detail,
                    )
                )

        total_count = len(outpatient_records) + len(inpatient_records) + len(checkup_records)
        return HealthRecordTabResponse(
            patient=self._profile_response(patient),
            tab=current_tab,
            total_count=total_count,
            outpatient_records=outpatient_records,
            inpatient_records=inpatient_records,
            checkup_records=checkup_records,
        )

    def get_lab_results(self, account_id: str, patient_id: Optional[str] = None) -> List[LabResultItemResponse]:
        patient = self._resolve_patient(account_id, patient_id)
        results = (
            self.db.query(ExamResult, VisitProgress, Visit)
            .join(VisitProgress, ExamResult.visit_progress_id == VisitProgress.id)
            .join(Visit, VisitProgress.visit_id == Visit.id)
            .filter(Visit.patient_id == patient.id, ExamResult.test_value.is_not(None))
            .order_by(ExamResult.recorded_at.desc())
            .all()
        )
        return [
            LabResultItemResponse(
                id=res.ExamResult.id,
                visit_code=res.Visit.visit_code,
                test_name=res.ExamResult.result_content or "Xét nghiệm",
                category="Xét nghiệm",
                test_value=res.ExamResult.test_value,
                reference_range=res.ExamResult.reference_range,
                unit=res.ExamResult.unit,
                is_abnormal=res.ExamResult.is_abnormal or False,
                recorded_at=res.ExamResult.recorded_at,
                result_content=res.ExamResult.result_content,
                attachment_url=res.ExamResult.attachment_url,
            ) for res in results
        ]

    def get_imaging_pacs(self, account_id: str, patient_id: Optional[str] = None) -> List[ImagingPacsItemResponse]:
        patient = self._resolve_patient(account_id, patient_id)
        results = (
            self.db.query(ExamResult, VisitProgress, Visit)
            .join(VisitProgress, ExamResult.visit_progress_id == VisitProgress.id)
            .join(Visit, VisitProgress.visit_id == Visit.id)
            .filter(Visit.patient_id == patient.id, ExamResult.modality.is_not(None))
            .order_by(ExamResult.recorded_at.desc())
            .all()
        )
        return [
            ImagingPacsItemResponse(
                id=res.ExamResult.id,
                visit_code=res.Visit.visit_code,
                service_name=res.ExamResult.body_part or "Chẩn đoán hình ảnh",
                modality=res.ExamResult.modality or "XR",
                body_part=res.ExamResult.body_part or "Ngực thẳng",
                recorded_at=res.ExamResult.recorded_at,
                result_content=res.ExamResult.result_content or "",
                image_urls=res.ExamResult.image_urls.split(",") if res.ExamResult.image_urls else [],
            ) for res in results
        ]

    def get_patient_medical_history(self, account_id: str, patient_id: Optional[str] = None) -> dict:
        patient = self._resolve_patient(account_id, patient_id)
        mr = self.db.query(MedicalRecord).filter(MedicalRecord.patient_id == patient.id).first()
        return {
            "medical_history": mr.medical_history if mr else None,
            "family_history": mr.family_history if mr else None,
            "allergies": mr.allergies if mr else None,
            "profile": {
                "id": patient.id,
                "full_name": patient.full_name,
                "patient_code": patient.patient_code,
                "phone_number": patient.phone_number,
            }
        }

    def _resolve_patient(self, account_id: str, patient_id: Optional[str] = None) -> Patient:
        if patient_id:
            p = self.db.query(Patient).filter(Patient.id == patient_id).first()
            if p:
                return p
        return self.get_profile(account_id)

    # --- Doanh nghiệp & Đoàn khám ---

    def list_companies(self, search: Optional[str] = None) -> List[CompanySummaryResponse]:
        query = self.db.query(Company).filter(Company.status == "ACTIVE")
        if search:
            kw = f"%{search.strip()}%"
            query = query.filter((Company.name.ilike(kw)) | (Company.tax_code.ilike(kw)) | (Company.code.ilike(kw)))
        companies = query.order_by(Company.name.asc()).all()
        return [
            CompanySummaryResponse(
                id=c.id,
                code=c.code,
                name=c.name,
                tax_code=c.tax_code,
                contact_person=c.contact_person,
                phone_number=c.phone_number,
                email=c.email,
                address=c.address,
                status=c.status,
            )
            for c in companies
        ]

    def get_managed_company(self, account_id: str) -> Optional[CompanySummaryResponse]:
        comp = self.db.query(Company).filter(Company.account_id == account_id).first()
        if not comp:
            return None
        return CompanySummaryResponse(
            id=comp.id,
            code=comp.code,
            name=comp.name,
            tax_code=comp.tax_code,
            contact_person=comp.contact_person,
            phone_number=comp.phone_number,
            email=comp.email,
            address=comp.address,
            status=comp.status,
        )

    def _company_profile_change_response(
        self, request: CompanyProfileChangeRequest
    ) -> CompanyProfileChangeRequestResponse:
        return CompanyProfileChangeRequestResponse(
            id=request.id,
            company_id=request.company_id,
            company_name=request.company.name,
            contact_person=request.contact_person,
            phone_number=request.phone_number,
            email=request.email,
            address=request.address,
            status=request.status,
            submitted_at=request.submitted_at,
            reviewed_at=request.reviewed_at,
            rejection_reason=request.rejection_reason,
        )

    def get_latest_company_profile_change_request(
        self, company_id: str
    ) -> Optional[CompanyProfileChangeRequestResponse]:
        request = (
            self.db.query(CompanyProfileChangeRequest)
            .filter(CompanyProfileChangeRequest.company_id == company_id)
            .order_by(CompanyProfileChangeRequest.submitted_at.desc())
            .first()
        )
        return self._company_profile_change_response(request) if request else None

    def update_company_profile(
        self, actor_id: str, company_id: str, req: CompanyProfileUpdateRequest
    ) -> CompanyProfileChangeRequestResponse:
        """Tạo yêu cầu thay đổi hồ sơ doanh nghiệp để bệnh viện xét duyệt."""
        comp = self.db.query(Company).filter(Company.id == company_id).first()
        if not comp:
            raise ResourceNotFound("Company", company_id)
        pending = (
            self.db.query(CompanyProfileChangeRequest)
            .filter(
                CompanyProfileChangeRequest.company_id == comp.id,
                CompanyProfileChangeRequest.status == "PENDING_APPROVAL",
            )
            .first()
        )
        if pending:
            raise AppException(
                "COMPANY_PROFILE_CHANGE_PENDING",
                "Doanh nghiệp đang có yêu cầu thay đổi hồ sơ chờ bệnh viện duyệt.",
                409,
            )

        proposed = {
            "contact_person": req.contact_person.strip() if req.contact_person is not None else comp.contact_person,
            "phone_number": req.phone_number.strip() if req.phone_number is not None else comp.phone_number,
            "email": (req.email.strip() or None) if req.email is not None else comp.email,
            "address": (req.address.strip() or None) if req.address is not None else comp.address,
        }
        if not proposed["contact_person"] or not proposed["phone_number"]:
            raise AppException(
                "INVALID_COMPANY_PROFILE",
                "Người đại diện và số điện thoại liên hệ không được để trống.",
                400,
            )
        current = {
            "contact_person": comp.contact_person,
            "phone_number": comp.phone_number,
            "email": comp.email,
            "address": comp.address,
        }
        if proposed == current:
            raise AppException(
                "COMPANY_PROFILE_UNCHANGED",
                "Thông tin gửi yêu cầu không có thay đổi.",
                400,
            )

        change_request = CompanyProfileChangeRequest(company_id=comp.id, **proposed)
        self.db.add(change_request)
        self._log(actor_id, "COMPANY_PROFILE_CHANGE_REQUESTED", "COMPANY", comp.id)
        self.db.commit()
        self.db.refresh(change_request)
        return self._company_profile_change_response(change_request)

    def issue_company_profile_otp(self, actor_id: str, company_id: str) -> dict:
        company = self.db.query(Company).filter(Company.id == company_id).first()
        if not company:
            raise ResourceNotFound("Company", company_id)
        code = f"{secrets.randbelow(1_000_000):06d}"
        expires_at = get_utc_now() + timedelta(minutes=settings.PATIENT_DEMO_VERIFICATION_TTL_MINUTES)
        verification = self.db.query(CompanyProfileVerification).filter_by(company_id=company_id).first()
        if verification:
            verification.code_hash = get_password_hash(code)
            verification.expires_at = expires_at
            verification.used_at = None
            verification.created_at = get_utc_now()
        else:
            self.db.add(CompanyProfileVerification(
                company_id=company_id, code_hash=get_password_hash(code), expires_at=expires_at,
            ))
        demo_code = self._deliver_otp(company.email, code, "cập nhật hồ sơ doanh nghiệp")
        self._log(actor_id, "COMPANY_PROFILE_OTP_ISSUED", "COMPANY", company_id)
        self.db.commit()
        return {"company_id": company_id, "demo_verification_code": demo_code, "email": company.email, "expires_at": expires_at}

    def update_company_profile_with_otp(
        self, actor_id: str, company_id: str, req: CompanyProfileOtpUpdateRequest
    ) -> CompanySummaryResponse:
        company = self.db.query(Company).filter(Company.id == company_id).with_for_update().first()
        if not company:
            raise ResourceNotFound("Company", company_id)
        verification = self.db.query(CompanyProfileVerification).filter_by(company_id=company_id).with_for_update().first()
        if not verification or verification.used_at:
            raise AppException("PROFILE_OTP_UNAVAILABLE", "Mã OTP chưa được cấp hoặc đã sử dụng.", 409)
        expiry = verification.expires_at
        if expiry.tzinfo is None:
            expiry = expiry.replace(tzinfo=timezone.utc)
        if expiry <= get_utc_now():
            raise AppException("PROFILE_OTP_EXPIRED", "Mã OTP đã hết hạn. Hãy yêu cầu mã mới.", 400)
        if not verify_password(req.otp_code, verification.code_hash):
            raise AppException("PROFILE_OTP_INVALID", "Mã OTP không chính xác.", 400)
        proposed = {
            "contact_person": req.contact_person.strip() if req.contact_person is not None else company.contact_person,
            "phone_number": req.phone_number.strip() if req.phone_number is not None else company.phone_number,
            "email": (req.email.strip() or None) if req.email is not None else company.email,
            "address": (req.address.strip() or None) if req.address is not None else company.address,
        }
        if not proposed["contact_person"] or not proposed["phone_number"]:
            raise AppException("INVALID_COMPANY_PROFILE", "Người đại diện và số điện thoại không được để trống.", 400)
        if proposed == {"contact_person": company.contact_person, "phone_number": company.phone_number,
                        "email": company.email, "address": company.address}:
            raise AppException("COMPANY_PROFILE_UNCHANGED", "Thông tin không có thay đổi.", 400)
        before = {key: getattr(company, key) for key in proposed}
        for key, value in proposed.items():
            setattr(company, key, value)
        verification.used_at = get_utc_now()
        self._log(actor_id, "COMPANY_PROFILE_UPDATED_WITH_OTP", "COMPANY", company.id,
                  {"before": before, "after": proposed, "verification": "OTP"})
        self.db.commit()
        self.db.refresh(company)
        return CompanySummaryResponse.model_validate(company)

    def list_pending_company_profile_change_requests(self) -> List[CompanyProfileChangeRequestResponse]:
        requests = (
            self.db.query(CompanyProfileChangeRequest)
            .filter(CompanyProfileChangeRequest.status == "PENDING_APPROVAL")
            .order_by(CompanyProfileChangeRequest.submitted_at.asc())
            .all()
        )
        return [self._company_profile_change_response(request) for request in requests]

    def approve_company_profile_change_request(
        self, admin_id: str, request_id: str
    ) -> CompanySummaryResponse:
        change_request = (
            self.db.query(CompanyProfileChangeRequest)
            .filter(CompanyProfileChangeRequest.id == request_id)
            .first()
        )
        if not change_request:
            raise ResourceNotFound("CompanyProfileChangeRequest", request_id)
        if change_request.status != "PENDING_APPROVAL":
            raise AppException("NOT_PENDING", "Yêu cầu không còn ở trạng thái chờ duyệt.", 409)

        company = change_request.company
        company.contact_person = change_request.contact_person
        company.phone_number = change_request.phone_number
        company.email = change_request.email
        company.address = change_request.address
        change_request.status = "APPROVED"
        change_request.reviewed_at = get_utc_now()
        change_request.reviewed_by_id = admin_id
        if company.account_id:
            self.db.add(
                Notification(
                    recipient_account_id=company.account_id,
                    notification_type="COMPANY_PROFILE_CHANGE_APPROVED",
                    content="Bệnh viện đã duyệt yêu cầu thay đổi hồ sơ doanh nghiệp. Thông tin liên hệ mới đã được cập nhật.",
                    channel="IN_APP",
                    status="SENT",
                    is_read=False,
                )
            )
        self._log(admin_id, "COMPANY_PROFILE_CHANGE_APPROVED", "COMPANY", company.id)
        self.db.commit()
        self.db.refresh(company)
        return CompanySummaryResponse.model_validate(company)

    def reject_company_profile_change_request(
        self,
        admin_id: str,
        request_id: str,
        req: CompanyProfileChangeRejectRequest,
    ) -> CompanyProfileChangeRequestResponse:
        change_request = (
            self.db.query(CompanyProfileChangeRequest)
            .filter(CompanyProfileChangeRequest.id == request_id)
            .first()
        )
        if not change_request:
            raise ResourceNotFound("CompanyProfileChangeRequest", request_id)
        if change_request.status != "PENDING_APPROVAL":
            raise AppException("NOT_PENDING", "Yêu cầu không còn ở trạng thái chờ duyệt.", 409)

        change_request.status = "REJECTED"
        change_request.reviewed_at = get_utc_now()
        change_request.reviewed_by_id = admin_id
        change_request.rejection_reason = req.rejection_reason.strip()
        company = change_request.company
        if company.account_id:
            self.db.add(
                Notification(
                    recipient_account_id=company.account_id,
                    notification_type="COMPANY_PROFILE_CHANGE_REJECTED",
                    content=f"Bệnh viện đã từ chối yêu cầu thay đổi hồ sơ doanh nghiệp. Lý do: {change_request.rejection_reason}",
                    channel="IN_APP",
                    status="SENT",
                    is_read=False,
                )
            )
        self._log(admin_id, "COMPANY_PROFILE_CHANGE_REJECTED", "COMPANY", company.id)
        self.db.commit()
        self.db.refresh(change_request)
        return self._company_profile_change_response(change_request)

    def request_join_company(self, account_id: str, patient_id: Optional[str], req: CompanyJoinRequest) -> PatientProfileResponse:
        patient = self._resolve_patient(account_id, patient_id)
        if patient.account_id != account_id:
            raise AppException(
                "PATIENT_PROFILE_NOT_LINKED",
                "Hồ sơ bệnh nhân không được liên kết với tài khoản đang đăng nhập.",
                403,
            )
        comp = self.db.query(Company).filter(Company.id == req.company_id, Company.status == "ACTIVE").first()
        if not comp:
            raise ResourceNotFound("Company", req.company_id)

        code_hash = hashlib.sha256(req.invite_code.encode("ascii")).hexdigest()
        invite = (
            self.db.query(
                CompanyJoinCode.id,
                CompanyJoinCode.company_id,
                CompanyJoinCode.expires_at,
                CompanyJoinCode.used_at,
            )
            .filter(CompanyJoinCode.code_hash == code_hash)
            .first()
        )
        if not invite:
            raise AppException(
                "COMPANY_JOIN_CODE_NOT_FOUND",
                "Mã tham gia không hợp lệ hoặc không tồn tại. Hãy kiểm tra mã hoặc yêu cầu doanh nghiệp tạo mã mới.",
                400,
            )
        if invite.used_at is not None:
            raise AppException(
                "COMPANY_JOIN_CODE_USED",
                "Mã tham gia đã được sử dụng và không thể dùng lại. Hãy yêu cầu doanh nghiệp tạo mã mới.",
                409,
            )
        expires_at = invite.expires_at
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)
        now = get_utc_now()
        if expires_at <= now:
            raise AppException(
                "COMPANY_JOIN_CODE_EXPIRED",
                "Mã tham gia đã quá thời hạn 10 phút. Hãy yêu cầu doanh nghiệp tạo mã mới.",
                410,
            )
        if invite.company_id != comp.id:
            raise AppException(
                "COMPANY_JOIN_CODE_INVALID",
                "Mã tham gia không hợp lệ cho doanh nghiệp đã chọn.",
                400,
            )
        if patient.company_id and patient.company_join_status in ("CHO_DUYET", "DA_THAM_GIA"):
            raise AppException(
                "COMPANY_MEMBERSHIP_EXISTS",
                "Hồ sơ đã có yêu cầu đang chờ duyệt hoặc đã tham gia doanh nghiệp.",
                409,
            )

        claimed = (
            self.db.query(CompanyJoinCode)
            .filter(
                CompanyJoinCode.id == invite.id,
                CompanyJoinCode.used_at.is_(None),
                CompanyJoinCode.expires_at > now,
            )
            .update({CompanyJoinCode.used_at: now}, synchronize_session=False)
        )
        if claimed != 1:
            current = (
                self.db.query(CompanyJoinCode.used_at, CompanyJoinCode.expires_at)
                .filter(CompanyJoinCode.id == invite.id)
                .first()
            )
            if current and current.used_at is not None:
                raise AppException(
                    "COMPANY_JOIN_CODE_USED",
                    "Mã tham gia đã được sử dụng và không thể dùng lại. Hãy yêu cầu doanh nghiệp tạo mã mới.",
                    409,
                )
            raise AppException(
                "COMPANY_JOIN_CODE_EXPIRED",
                "Mã tham gia đã quá thời hạn 10 phút. Hãy yêu cầu doanh nghiệp tạo mã mới.",
                410,
            )

        patient.company_id = comp.id
        patient.company_join_status = "CHO_DUYET"
        patient.employee_code = req.employee_code.strip() if req.employee_code else None
        patient.department = req.department.strip() if req.department else None
        patient.is_health_share_consented = req.consent_share_health
        patient.rejection_reason = None
        self._log(account_id, "COMPANY_JOIN_REQUESTED", "PATIENT", patient.id)
        self.db.commit()
        self.db.refresh(patient)
        return self._profile_response(patient)

    def create_company_join_code(self, actor_id: str, company_id: str) -> CompanyJoinCodeResponse:
        company = self.db.query(Company).filter(
            Company.id == company_id,
            Company.status == "ACTIVE",
        ).first()
        if not company:
            raise ResourceNotFound("Company", company_id)

        code = secrets.token_hex(8).upper()
        code_hash = hashlib.sha256(code.encode("ascii")).hexdigest()
        now = get_utc_now()
        expires_at = now + timedelta(minutes=10)
        self.db.add(
            CompanyJoinCode(
                company_id=company.id,
                code_hash=code_hash,
                expires_at=expires_at,
            )
        )
        self._log(actor_id, "COMPANY_JOIN_CODE_CREATED", "COMPANY", company.id)
        self.db.commit()
        return CompanyJoinCodeResponse(code=code, expires_at=expires_at)

    def update_company_health_share_consent(self, account_id: str, patient_id: Optional[str], req: CompanyConsentUpdateRequest) -> PatientProfileResponse:
        patient = self._resolve_patient(account_id, patient_id)
        patient.is_health_share_consented = req.is_health_share_consented
        self._log(account_id, "COMPANY_CONSENT_UPDATED", "PATIENT", patient.id)
        self.db.commit()
        self.db.refresh(patient)
        return self._profile_response(patient)

    def leave_company(self, account_id: str, patient_id: Optional[str]) -> PatientProfileResponse:
        patient = self._resolve_patient(account_id, patient_id)
        patient.company_id = None
        patient.company_join_status = None
        patient.employee_code = None
        patient.department = None
        patient.is_health_share_consented = False
        self._log(account_id, "COMPANY_LEFT", "PATIENT", patient.id)
        self.db.commit()
        self.db.refresh(patient)
        return self._profile_response(patient)

    def list_company_members(self, company_id: str, status: Optional[str] = None) -> List[CompanyMemberListItem]:
        comp = self.db.query(Company).filter(Company.id == company_id).first()
        query = self.db.query(Patient).filter(Patient.company_id == company_id)
        # Loại trừ tài khoản người đại diện doanh nghiệp (không phải nhân sự đi khám)
        if comp and comp.account_id:
            query = query.filter((Patient.account_id != comp.account_id) | (Patient.account_id.is_(None)))
        query = query.filter(Patient.id != "pat-fpt-rep")
        if status:
            query = query.filter(Patient.company_join_status == status)
        members = query.order_by(Patient.full_name.asc()).all()
        return [
            CompanyMemberListItem(
                patient_id=m.id,
                patient_code=m.patient_code,
                employee_code=m.employee_code,
                department=m.department,
                full_name=m.full_name,
                date_of_birth=m.date_of_birth,
                gender=m.gender,
                phone_number=m.phone_number,
                email=m.email,
                company_join_status=m.company_join_status or "CHO_DUYET",
                company_joined_at=m.company_joined_at,
                rejection_reason=m.rejection_reason,
                is_health_share_consented=m.is_health_share_consented,
                creator_type=m.creator_type,
            )
            for m in members
        ]

    def approve_company_member(self, actor_id: str, company_id: str, patient_id: str) -> None:
        patient = self.db.query(Patient).filter(Patient.id == patient_id, Patient.company_id == company_id).first()
        if not patient:
            raise ResourceNotFound("CompanyMember", patient_id)
        if patient.company_join_status != "CHO_DUYET":
            raise AppException("COMPANY_MEMBER_NOT_PENDING", "Yêu cầu gia nhập không còn ở trạng thái chờ duyệt.", 409)
        if not patient.account_id:
            raise AppException("COMPANY_MEMBER_ACCOUNT_MISSING", "Không tìm thấy tài khoản bệnh nhân để gửi thông báo.", 409)

        recipient_account_id = patient.account_id
        company_name = patient.company.name if patient.company else "doanh nghiệp"
        patient.company_join_status = "DA_THAM_GIA"
        patient.company_joined_at = get_utc_now()
        patient.rejection_reason = None
        if patient.account_id:
            self.db.add(
                Notification(
                    recipient_account_id=recipient_account_id,
                    notification_type="COMPANY_MEMBER_APPROVED",
                    content=f"Yêu cầu tham gia doanh nghiệp '{company_name}' của bạn đã được duyệt. Bạn hiện là thành viên của doanh nghiệp.",
                    channel="IN_APP",
                    status="SENT",
                    is_read=False,
                )
            )
        self._log(actor_id, "COMPANY_MEMBER_APPROVED", "PATIENT", patient.id)
        self.db.commit()

    def reject_company_member(self, actor_id: str, company_id: str, patient_id: str, req: Optional[CompanyMemberRejectRequest] = None) -> None:
        patient = self.db.query(Patient).filter(Patient.id == patient_id, Patient.company_id == company_id).first()
        if not patient:
            raise ResourceNotFound("CompanyMember", patient_id)
        if patient.company_join_status != "CHO_DUYET":
            raise AppException("COMPANY_MEMBER_NOT_PENDING", "Yêu cầu gia nhập không còn ở trạng thái chờ duyệt.", 409)
        if not patient.account_id:
            raise AppException("COMPANY_MEMBER_ACCOUNT_MISSING", "Không tìm thấy tài khoản bệnh nhân để gửi thông báo.", 409)

        recipient_account_id = patient.account_id
        company_name = patient.company.name if patient.company else "doanh nghiệp"
        patient.company_join_status = "TU_CHOI"
        patient.company_id = None
        patient.is_health_share_consented = False
        if req and req.rejection_reason:
            patient.rejection_reason = req.rejection_reason.strip()
        if patient.account_id:
            reason = f" Lý do: {patient.rejection_reason}" if patient.rejection_reason else ""
            self.db.add(
                Notification(
                    recipient_account_id=recipient_account_id,
                    notification_type="COMPANY_MEMBER_REJECTED",
                    content=f"Yêu cầu tham gia doanh nghiệp '{company_name}' của bạn đã bị từ chối.{reason}",
                    channel="IN_APP",
                    status="SENT",
                    is_read=False,
                )
            )
        self._log(actor_id, "COMPANY_MEMBER_REJECTED", "PATIENT", patient.id)
        self.db.commit()

    def remove_company_member(self, actor_id: str, company_id: str, patient_id: str) -> None:
        patient = self.db.query(Patient).filter(Patient.id == patient_id, Patient.company_id == company_id).first()
        if not patient:
            raise ResourceNotFound("CompanyMember", patient_id)
        patient.company_id = None
        patient.company_join_status = None
        patient.is_health_share_consented = False
        patient.employee_code = None
        patient.department = None
        self._log(actor_id, "COMPANY_MEMBER_REMOVED", "PATIENT", patient.id)
        self.db.commit()

    def create_proxy_company_member(self, actor_id: str, company_id: str, req: CompanyMemberProxyCreateRequest) -> PatientProfileResponse:
        comp = self.db.query(Company).filter(Company.id == company_id).first()
        if not comp:
            raise ResourceNotFound("Company", company_id)
        patient = Patient(
            account_id=None,
            full_name=req.full_name.strip(),
            date_of_birth=req.date_of_birth,
            gender=req.gender,
            phone_number=req.phone_number.strip(),
            id_card_number=req.id_card_number.strip() if req.id_card_number else None,
            employee_code=req.employee_code.strip() if req.employee_code else None,
            department=req.department.strip() if req.department else None,
            email=req.email,
            address=req.address,
            company_id=comp.id,
            company_join_status="DA_THAM_GIA",
            company_joined_at=get_utc_now(),
            is_health_share_consented=False,
            creator_type="COMPANY",
        )
        self.db.add(patient)
        self.db.flush()
        self._log(actor_id, "COMPANY_MEMBER_PROXY_CREATED", "PATIENT", patient.id)
        self.db.commit()
        self.db.refresh(patient)
        return self._profile_response(patient)

    def get_company_health_summaries(self, company_id: str) -> List[HealthSummaryResponse]:
        summaries = (
            self.db.query(HealthSummary)
            .join(Patient, HealthSummary.patient_id == Patient.id)
            .filter(
                HealthSummary.company_id == company_id,
                Patient.company_join_status == "DA_THAM_GIA",
                Patient.is_health_share_consented.is_(True),
                HealthSummary.publish_status == "PUBLISHED",
            )
            .order_by(HealthSummary.published_at.desc())
            .all()
        )
        res = []
        for s in summaries:
            visit_code = s.visit.visit_code if s.visit else None
            res.append(
                HealthSummaryResponse(
                    id=s.id,
                    patient_id=s.patient_id,
                    patient_code=s.patient.patient_code,
                    patient_name=s.patient.full_name,
                    company_id=s.company_id,
                    company_name=s.company.name,
                    visit_id=s.visit_id,
                    visit_code=visit_code,
                    health_classification=s.health_classification,
                    need_followup=s.need_followup,
                    need_specialist_exam=s.need_specialist_exam,
                    general_notes=s.general_notes,
                    publish_status=s.publish_status,
                    published_at=s.published_at,
                )
            )
        return res

    def publish_health_summary(self, actor_id: str, req: HealthSummaryCreateRequest) -> HealthSummaryResponse:
        pat = self.db.query(Patient).filter(Patient.id == req.patient_id).first()
        if not pat:
            raise ResourceNotFound("Patient", req.patient_id)
        comp = self.db.query(Company).filter(Company.id == req.company_id).first()
        if not comp:
            raise ResourceNotFound("Company", req.company_id)
        now = get_utc_now()
        summary = HealthSummary(
            patient_id=pat.id,
            company_id=comp.id,
            visit_id=req.visit_id,
            health_classification=req.health_classification,
            need_followup=req.need_followup,
            need_specialist_exam=req.need_specialist_exam,
            general_notes=req.general_notes,
            publish_status="PUBLISHED",
            published_at=now,
        )
        self.db.add(summary)
        self.db.flush()
        self._log(actor_id, "HEALTH_SUMMARY_PUBLISHED", "HEALTH_SUMMARY", summary.id)
        self.db.commit()
        self.db.refresh(summary)
        return HealthSummaryResponse(
            id=summary.id,
            patient_id=pat.id,
            patient_code=pat.patient_code,
            patient_name=pat.full_name,
            company_id=comp.id,
            company_name=comp.name,
            visit_id=summary.visit_id,
            visit_code=None,
            health_classification=summary.health_classification,
            need_followup=summary.need_followup,
            need_specialist_exam=summary.need_specialist_exam,
            general_notes=summary.general_notes,
            publish_status=summary.publish_status,
            published_at=summary.published_at,
        )

    def list_company_packages(self, company_id: str) -> List[CompanyPackageOption]:
        regs = (
            self.db.query(CompanyPackageRegistration)
            .filter(CompanyPackageRegistration.company_id == company_id, CompanyPackageRegistration.status == "ACTIVE")
            .all()
        )
        res = []
        for r in regs:
            used_count = (
                self.db.query(func.count(func.distinct(CompanyBatchPatient.patient_id)))
                .join(CompanyExamBatch, CompanyExamBatch.id == CompanyBatchPatient.batch_id)
                .filter(
                    CompanyExamBatch.company_package_registration_id == r.id,
                    CompanyExamBatch.status != "CANCELLED",
                )
                .scalar()
                or 0
            )
            reserved_count = self._reserved_company_batch_capacity(r.id)
            avail = max(0, r.quantity_registered - reserved_count)
            pkg_name = r.package.name if r.package else "Gói khám"
            res.append(
                CompanyPackageOption(
                    registration_id=r.id,
                    package_id=r.package_id,
                    package_name=pkg_name,
                    target_group=r.target_group,
                    quantity_registered=r.quantity_registered,
                    quantity_used=used_count,
                    quantity_reserved=reserved_count,
                    quantity_available=avail,
                    valid_from=r.valid_from,
                    valid_to=r.valid_to,
                    status=r.status,
                )
            )
        return res

    def _reserved_company_batch_capacity(
        self,
        registration_id: str,
        exclude_batch_id: Optional[str] = None,
    ) -> int:
        query = self.db.query(CompanyExamBatch).filter(
            CompanyExamBatch.company_package_registration_id == registration_id,
            CompanyExamBatch.status != "CANCELLED",
        )
        if exclude_batch_id:
            query = query.filter(CompanyExamBatch.id != exclude_batch_id)
        batches = query.all()
        if not batches:
            return 0

        completed_ids = [batch.id for batch in batches if batch.status == "COMPLETED"]
        completed_usage = 0
        if completed_ids:
            completed_usage = (
                self.db.query(func.count(func.distinct(CompanyBatchPatient.patient_id)))
                .filter(
                    CompanyBatchPatient.batch_id.in_(completed_ids),
                    CompanyBatchPatient.status.in_(("USED", "COMPLETED", "CHECKED_IN")),
                )
                .scalar()
                or 0
            )
        active_capacity = sum(
            batch.max_quantity for batch in batches if batch.status != "COMPLETED"
        )
        return active_capacity + completed_usage

    def list_company_package_invoices(self, company_id: str) -> List[CompanyPackageInvoice]:
        return (
            self.db.query(CompanyPackageInvoice)
            .filter(CompanyPackageInvoice.company_id == company_id)
            .order_by(CompanyPackageInvoice.registered_at.desc(), CompanyPackageInvoice.invoice_code.desc())
            .all()
        )

    def order_company_package(self, actor_id: str, company_id: str, req: CompanyPackageOrderRequest) -> dict:
        comp = self.db.query(Company).filter(Company.id == company_id).first()
        if not comp:
            raise ResourceNotFound("Company", company_id)
        pkg = self.db.query(Package).filter(Package.id == req.package_id, Package.status == "ACTIVE").first()
        if not pkg:
            raise ResourceNotFound("Package", req.package_id)
        valid_from = req.valid_from
        valid_to = req.valid_to
        if valid_from is None or valid_to is None:
            raise AppException("VALIDITY_REQUIRED", "Cần chọn ngày bắt đầu và kết thúc hiệu lực gói.", 422)
        if valid_from.tzinfo is None or valid_to.tzinfo is None or valid_to <= valid_from:
            raise AppException("INVALID_VALIDITY", "Khoảng ngày hiệu lực không hợp lệ.", 422)
        # Package registrations are materialized only after hospital approval.
        from app.schemas.admin import CompanyOnlineWrite
        from app.services.company_online_service import CompanyOnlineService
        if not comp.email:
            raise AppException("COMPANY_EMAIL_REQUIRED", "Cần bổ sung email doanh nghiệp trước khi gửi yêu cầu gói.", 422)
        online_request = CompanyOnlineWrite(
            name=comp.name,
            tax_code=comp.tax_code,
            contact_person=comp.contact_person,
            phone_number=comp.phone_number,
            email=comp.email,
            address=comp.address,
            package_id=pkg.id,
            target_group=req.target_group.strip() if req.target_group else (pkg.target_group or "Mọi đối tượng"),
            quantity_registered=req.max_quantity or req.quantity,
            valid_from=valid_from,
            valid_to=valid_to,
        )
        result = CompanyOnlineService(self.db).submit(online_request, company_id=comp.id)
        return {**result, "status": "PENDING_APPROVAL"}

    def _batch_response(self, batch: CompanyExamBatch) -> CompanyExamBatchResponse:
        pts = self.db.query(CompanyBatchPatient).filter(CompanyBatchPatient.batch_id == batch.id).all()
        total = len(pts)
        completed = sum(1 for p in pts if p.status in {"COMPLETED", "USED"})
        absent = sum(1 for p in pts if p.status == "ABSENT")
        pending = sum(1 for p in pts if p.status in ("ASSIGNED", "BOOKED", "CHECKED_IN"))
        pkg_name = "Gói khám đoàn"
        if batch.package_registration and batch.package_registration.package:
            pkg_name = batch.package_registration.package.name
        return CompanyExamBatchResponse(
            id=batch.id,
            company_id=batch.company_id,
            company_name=batch.company.name if batch.company else None,
            company_package_registration_id=batch.company_package_registration_id,
            package_name=pkg_name,
            batch_code=batch.batch_code,
            name=batch.name,
            start_date=batch.start_date,
            end_date=batch.end_date,
            max_quantity=batch.max_quantity,
            overlap_reason=batch.overlap_reason,
            general_notes=batch.general_notes,
            status=batch.status,
            is_locked=bool(batch.is_locked),
            approval_status=batch.approval_status,
            approved_at=batch.approved_at,
            approved_by_id=batch.approved_by_id,
            locked_at=batch.locked_at,
            unlocked_at=batch.unlocked_at,
            unlock_reason=batch.unlock_reason,
            created_at=batch.created_at,
            confirmed_at=batch.confirmed_at,
            total_patients=total,
            completed_patients=completed,
            absent_patients=absent,
            pending_patients=pending,
        )

    def _overlapping_company_batches(
        self,
        company_id: str,
        registration_id: str,
        start_date: date,
        end_date: date,
        exclude_batch_id: Optional[str] = None,
    ) -> List[CompanyExamBatch]:
        query = self.db.query(CompanyExamBatch).filter(
            CompanyExamBatch.company_id == company_id,
            CompanyExamBatch.company_package_registration_id == registration_id,
            CompanyExamBatch.status != "CANCELLED",
            CompanyExamBatch.start_date <= end_date,
            CompanyExamBatch.end_date >= start_date,
        )
        if exclude_batch_id:
            query = query.filter(CompanyExamBatch.id != exclude_batch_id)
        return query.order_by(CompanyExamBatch.start_date.asc()).all()

    @staticmethod
    def _overlap_details(batches: List[CompanyExamBatch]) -> List[dict]:
        return [
            {
                "id": batch.id,
                "name": batch.name,
                "start_date": batch.start_date.isoformat(),
                "end_date": batch.end_date.isoformat(),
            }
            for batch in batches
        ]

    @staticmethod
    def _validate_batch_window(reg: CompanyPackageRegistration, start_date: date, end_date: date) -> None:
        if end_date < start_date:
            raise AppException("INVALID_DATE_RANGE", "Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.", 400)
        valid_from = reg.valid_from.date()
        valid_to = reg.valid_to.date()
        if start_date < valid_from or end_date > valid_to:
            raise AppException(
                "BATCH_OUTSIDE_PACKAGE_VALIDITY",
                f"Thời gian đợt phải nằm trong hiệu lực gói ({valid_from.isoformat()} đến {valid_to.isoformat()}).",
                422,
            )

    @staticmethod
    def _require_overlap_confirmation(overlaps: List[CompanyExamBatch], reason: Optional[str]) -> str:
        normalized_reason = (reason or "").strip()
        if overlaps and len(normalized_reason) < 5:
            raise AppException(
                "BATCH_DATE_OVERLAP",
                "Thời gian đợt giao với đợt chưa hủy khác. Hãy xem các đợt liên quan và nhập lý do xác nhận (ít nhất 5 ký tự).",
                409,
                {"overlapping_batches": PatientService._overlap_details(overlaps)},
            )
        return normalized_reason

    def create_exam_batch(self, actor_id: str, company_id: str, req: CompanyExamBatchCreate) -> CompanyExamBatchResponse:
        reg = (
            self.db.query(CompanyPackageRegistration)
            .filter(CompanyPackageRegistration.id == req.company_package_registration_id, CompanyPackageRegistration.company_id == company_id)
            .with_for_update()
            .first()
        )
        if not reg:
            raise ResourceNotFound("CompanyPackageRegistration", req.company_package_registration_id)
        self._validate_batch_window(reg, req.start_date, req.end_date)
        available_capacity = max(
            0,
            reg.quantity_registered - self._reserved_company_batch_capacity(reg.id),
        )
        max_quantity = req.max_quantity if req.max_quantity is not None else available_capacity
        if max_quantity > available_capacity:
            raise AppException(
                "BATCH_QUOTA_EXCEEDS_PACKAGE",
                f"Gói chỉ còn {available_capacity} suất có thể dành cho đợt mới (tổng gói: {reg.quantity_registered}).",
                422,
                {"quantity_available": available_capacity, "quantity_registered": reg.quantity_registered},
            )
        if max_quantity < 1:
            raise AppException(
                "PACKAGE_CAPACITY_RESERVED",
                "Gói đã dành hết số suất cho các đợt khám hiện có.",
                409,
                {"quantity_available": 0, "quantity_registered": reg.quantity_registered},
            )
        overlaps = self._overlapping_company_batches(
            company_id, reg.id, req.start_date, req.end_date
        )
        overlap_reason = self._require_overlap_confirmation(overlaps, req.overlap_reason)
        batch = CompanyExamBatch(
            company_id=company_id,
            company_package_registration_id=reg.id,
            name=req.name.strip(),
            start_date=req.start_date,
            end_date=req.end_date,
            max_quantity=max_quantity,
            overlap_reason=overlap_reason or None,
            general_notes=req.general_notes.strip() if req.general_notes else None,
            status="CONFIRMED",
            confirmed_at=get_utc_now(),
        )
        self.db.add(batch)
        self.db.flush()
        self._log(
            actor_id,
            "COMPANY_EXAM_BATCH_CREATED",
            "COMPANY_EXAM_BATCH",
            batch.id,
            details={
                "max_quantity": max_quantity,
                "overlap_reason": overlap_reason or None,
                "overlapping_batch_ids": [item.id for item in overlaps],
            },
        )
        self.db.commit()
        self.db.refresh(batch)
        return self._batch_response(batch)

    def list_exam_batches(self, company_id: str) -> List[CompanyExamBatchResponse]:
        batches = (
            self.db.query(CompanyExamBatch)
            .filter(CompanyExamBatch.company_id == company_id)
            .order_by(CompanyExamBatch.created_at.desc())
            .all()
        )
        return [self._batch_response(b) for b in batches]

    def get_exam_batch(self, company_id: str, batch_id: str) -> CompanyExamBatchResponse:
        batch = (
            self.db.query(CompanyExamBatch)
            .filter(CompanyExamBatch.id == batch_id, CompanyExamBatch.company_id == company_id)
            .first()
        )
        if not batch:
            raise ResourceNotFound("CompanyExamBatch", batch_id)
        return self._batch_response(batch)

    def update_exam_batch(self, actor_id: str, company_id: str, batch_id: str, req: CompanyExamBatchUpdate) -> CompanyExamBatchResponse:
        batch = (
            self.db.query(CompanyExamBatch)
            .filter(CompanyExamBatch.id == batch_id, CompanyExamBatch.company_id == company_id)
            .with_for_update()
            .first()
        )
        if not batch:
            raise ResourceNotFound("CompanyExamBatch", batch_id)
        if batch.approval_status == "APPROVED":
            raise AppException(
                "BATCH_ALREADY_APPROVED",
                "Đợt khám đã được bệnh viện duyệt nên không thể chỉnh sửa.",
                409,
            )
        if batch.is_locked:
            raise AppException("BATCH_LOCKED", "Đợt khám đang bị khóa. Vui lòng mở lại đợt trước khi chỉnh sửa thông tin.", 400)
        if batch.status in ("COMPLETED", "CANCELLED"):
            raise AppException("INVALID_BATCH_STATUS", "Không thể chỉnh sửa đợt khám đã hoàn thành hoặc đã hủy.", 400)
        reg = (
            self.db.query(CompanyPackageRegistration)
            .filter(CompanyPackageRegistration.id == batch.company_package_registration_id)
            .with_for_update()
            .first()
        )
        if not reg:
            raise ResourceNotFound("CompanyPackageRegistration", batch.company_package_registration_id)
        next_start_date = req.start_date if req.start_date is not None else batch.start_date
        next_end_date = req.end_date if req.end_date is not None else batch.end_date
        next_max_quantity = req.max_quantity if req.max_quantity is not None else batch.max_quantity
        self._validate_batch_window(reg, next_start_date, next_end_date)
        available_capacity = max(
            0,
            reg.quantity_registered
            - self._reserved_company_batch_capacity(reg.id, exclude_batch_id=batch.id),
        )
        if next_max_quantity > available_capacity:
            raise AppException(
                "BATCH_QUOTA_EXCEEDS_PACKAGE",
                f"Gói chỉ còn {available_capacity} suất có thể dành cho đợt này sau khi tính các đợt khác (tổng gói: {reg.quantity_registered}).",
                422,
                {"quantity_available": available_capacity, "quantity_registered": reg.quantity_registered},
            )
        current_batch_count = self.db.query(CompanyBatchPatient).filter(
            CompanyBatchPatient.batch_id == batch.id
        ).count()
        if next_max_quantity < current_batch_count:
            raise AppException(
                "BATCH_QUOTA_BELOW_ASSIGNED",
                f"Hạn mức mới không thể thấp hơn số nhân viên đã gán ({current_batch_count}).",
                422,
            )
        date_changed = next_start_date != batch.start_date or next_end_date != batch.end_date
        overlaps = (
            self._overlapping_company_batches(
                company_id, reg.id, next_start_date, next_end_date, exclude_batch_id=batch.id
            )
            if date_changed else []
        )
        overlap_reason = self._require_overlap_confirmation(overlaps, req.overlap_reason)
        if req.name is not None:
            batch.name = req.name.strip()
        batch.start_date = next_start_date
        batch.end_date = next_end_date
        batch.max_quantity = next_max_quantity
        if date_changed:
            batch.overlap_reason = overlap_reason or None
        if req.general_notes is not None:
            batch.general_notes = req.general_notes.strip()
        self._log(
            actor_id,
            "COMPANY_EXAM_BATCH_UPDATED",
            "COMPANY_EXAM_BATCH",
            batch.id,
            details={
                "max_quantity": batch.max_quantity,
                "overlap_reason": overlap_reason or batch.overlap_reason,
                "overlapping_batch_ids": [item.id for item in overlaps],
            },
        )
        self.db.commit()
        self.db.refresh(batch)
        return self._batch_response(batch)

    def cancel_exam_batch(self, actor_id: str, company_id: str, batch_id: str) -> CompanyExamBatchResponse:
        batch = (
            self.db.query(CompanyExamBatch)
            .filter(CompanyExamBatch.id == batch_id, CompanyExamBatch.company_id == company_id)
            .with_for_update()
            .first()
        )
        if not batch:
            raise ResourceNotFound("CompanyExamBatch", batch_id)
        if batch.approval_status == "APPROVED":
            raise AppException(
                "BATCH_ALREADY_APPROVED",
                "Đợt khám đã được bệnh viện duyệt nên không thể hủy.",
                409,
            )
        if batch.status == "COMPLETED":
            raise AppException("INVALID_BATCH_STATUS", "Không thể hủy đợt khám đã hoàn thành.", 400)
        batch.status = "CANCELLED"

        # Gửi thông báo thu hồi vé — chỉ cho hồ sơ chính chủ (is_account_owner)
        comp_name = batch.company.name if batch.company else "Doanh nghiệp"
        pts = self.db.query(CompanyBatchPatient).filter(CompanyBatchPatient.batch_id == batch.id).all()
        for bp in pts:
            pat = bp.patient or self.db.query(Patient).filter(Patient.id == bp.patient_id).first()
            if pat and pat.account_id and pat.is_account_owner:
                notif = Notification(
                    recipient_account_id=pat.account_id,
                    notification_type="COMPANY_BATCH_CANCELLED",
                    content=f"Đợt khám sức khỏe '{batch.name}' của công ty '{comp_name}' đã bị hủy. Vé và lịch phân bổ khám của bạn đã được thu hồi.",
                    channel="IN_APP",
                    status="SENT",
                    is_read=False,
                )
                self.db.add(notif)

        self._log(actor_id, "COMPANY_EXAM_BATCH_CANCELLED", "COMPANY_EXAM_BATCH", batch.id)
        self.db.commit()
        self.db.refresh(batch)
        return self._batch_response(batch)

    def delete_expired_cancelled_exam_batches(self, now: Optional[datetime] = None) -> int:
        """Xóa đợt đã hủy quá 24 giờ và các phân công nhân sự liên quan.

        Mốc hủy lấy từ nhật ký bất biến; dữ liệu cũ không có nhật ký dùng ngày tạo làm mốc.
        """
        cutoff = (now or get_utc_now()) - timedelta(days=CANCELLED_BATCH_RETENTION_DAYS)
        cancellation_time = (
            self.db.query(func.max(SystemLog.created_at))
            .filter(
                SystemLog.target_type == "COMPANY_EXAM_BATCH",
                SystemLog.target_id == CompanyExamBatch.id,
                SystemLog.action_type == "COMPANY_EXAM_BATCH_CANCELLED",
            )
            .correlate(CompanyExamBatch)
            .scalar_subquery()
        )
        expired_batches = (
            self.db.query(CompanyExamBatch)
            .filter(
                CompanyExamBatch.status == "CANCELLED",
                func.coalesce(cancellation_time, CompanyExamBatch.created_at) < cutoff,
            )
            .all()
        )
        for batch in expired_batches:
            self.db.add(
                SystemLog(
                    actor_id=None,
                    action_type="COMPANY_EXAM_BATCH_AUTO_DELETED",
                    target_type="COMPANY_EXAM_BATCH",
                    target_id=batch.id,
                    details={"source": "RETENTION_POLICY"},
                    created_at=get_utc_now(),
                )
            )
            self.db.delete(batch)
        if expired_batches:
            self.db.commit()
        return len(expired_batches)

    def assign_patients_to_batch(self, actor_id: str, company_id: str, batch_id: str, req: BatchAssignPatientsRequest) -> List[CompanyBatchPatientItem]:
        batch = (
            self.db.query(CompanyExamBatch)
            .filter(CompanyExamBatch.id == batch_id, CompanyExamBatch.company_id == company_id)
            .with_for_update()
            .first()
        )
        if not batch:
            raise ResourceNotFound("CompanyExamBatch", batch_id)
        if batch.approval_status == "APPROVED":
            raise AppException(
                "BATCH_ALREADY_APPROVED",
                "Đợt khám đã được bệnh viện duyệt nên không thể thay đổi nhân sự.",
                409,
            )
        if batch.is_locked:
            raise AppException("BATCH_LOCKED", "Đợt khám đang bị khóa. Vui lòng mở lại đợt trước khi chỉnh sửa thông tin.", 400)
        if batch.status in ("COMPLETED", "CANCELLED"):
            raise AppException("INVALID_BATCH_STATUS", "Không thể gán nhân sự vào đợt khám đã kết thúc hoặc đã hủy.", 400)
        reg = (
            self.db.query(CompanyPackageRegistration)
            .filter(CompanyPackageRegistration.id == batch.company_package_registration_id)
            .with_for_update()
            .first()
        )
        if not reg:
            raise ResourceNotFound("CompanyPackageRegistration", batch.company_package_registration_id)
        existing_in_batch = {
            bp.patient_id
            for bp in self.db.query(CompanyBatchPatient).filter(CompanyBatchPatient.batch_id == batch.id).all()
        }
        new_patient_ids = list(dict.fromkeys(pid for pid in req.patient_ids if pid not in existing_in_batch))
        if not new_patient_ids:
            return self.list_batch_patients(company_id=company_id, batch_id=batch.id)

        eligible_patients = (
            self.db.query(Patient)
            .filter(
                Patient.id.in_(new_patient_ids),
                Patient.company_id == company_id,
                Patient.company_join_status == "DA_THAM_GIA",
            )
            .all()
        )
        eligible_by_id = {patient.id: patient for patient in eligible_patients}
        new_patient_ids = [patient_id for patient_id in new_patient_ids if patient_id in eligible_by_id]

        already_assigned_rows = (
            self.db.query(CompanyBatchPatient, CompanyExamBatch)
            .join(CompanyExamBatch, CompanyExamBatch.id == CompanyBatchPatient.batch_id)
            .filter(
                CompanyExamBatch.company_package_registration_id == reg.id,
                CompanyExamBatch.status != "CANCELLED",
                CompanyBatchPatient.batch_id != batch.id,
                CompanyBatchPatient.patient_id.in_(new_patient_ids),
            )
            .all()
        ) if new_patient_ids else []
        if already_assigned_rows:
            conflicts = [
                f"{assignment.patient.full_name if assignment.patient else assignment.patient_id} (đợt {assigned_batch.name})"
                for assignment, assigned_batch in already_assigned_rows[:10]
            ]
            raise AppException(
                "EMPLOYEE_ALREADY_ASSIGNED_TO_PACKAGE",
                "Nhân viên đã được phân bổ vào đợt khác thuộc cùng gói: "
                + "; ".join(conflicts)
                + ". Gỡ họ khỏi đợt cũ trước khi chuyển.",
                409,
                {
                    "assignments": [
                        {
                            "patient_id": assignment.patient_id,
                            "patient_name": assignment.patient.full_name if assignment.patient else None,
                            "batch_id": assigned_batch.id,
                            "batch_name": assigned_batch.name,
                        }
                        for assignment, assigned_batch in already_assigned_rows
                    ]
                },
            )

        current_batch_count = self.db.query(CompanyBatchPatient).filter(
            CompanyBatchPatient.batch_id == batch.id
        ).count()
        if current_batch_count + len(new_patient_ids) > batch.max_quantity:
            raise AppException(
                "BATCH_QUOTA_EXCEEDED",
                f"Vượt hạn mức của đợt khám (Đã gán: {current_batch_count}/{batch.max_quantity}, cần thêm: {len(new_patient_ids)}).",
                400,
            )

        assigned_patient_ids = {
            patient_id
            for (patient_id,) in (
                self.db.query(CompanyBatchPatient.patient_id)
                .join(CompanyExamBatch, CompanyExamBatch.id == CompanyBatchPatient.batch_id)
                .filter(
                    CompanyExamBatch.company_package_registration_id == reg.id,
                    CompanyExamBatch.status != "CANCELLED",
                )
                .distinct()
                .all()
            )
        }
        if len(assigned_patient_ids) + len(new_patient_ids) > reg.quantity_registered:
            raise AppException(
                "QUOTA_EXCEEDED",
                f"Vượt quá hạn mức số lượng của gói (Đã phân bổ: {len(assigned_patient_ids)}/{reg.quantity_registered}, cần thêm: {len(new_patient_ids)}).",
                400,
            )

        notification_recipient_ids = []
        for pid in new_patient_ids:
            p = eligible_by_id[pid]
            bp = CompanyBatchPatient(
                batch_id=batch.id,
                patient_id=p.id,
                status="ASSIGNED",
            )
            self.db.add(bp)

            # Chỉ gửi thông báo nếu hồ sơ là chính chủ (is_account_owner),
            # hồ sơ phụ thuộc doanh nghiệp khác thì do tài khoản riêng quản lý
            if p.account_id and p.is_account_owner:
                notification_recipient_ids.append(p.account_id)
        self.db.commit()
        if notification_recipient_ids:
            comp_name = batch.company.name if batch.company else "Doanh nghiệp"
            start_fmt = batch.start_date.strftime("%d/%m/%Y")
            end_fmt = batch.end_date.strftime("%d/%m/%Y")
            NotificationsService(self.db).dispatch_notifications(
                recipient_account_ids=notification_recipient_ids,
                notification_type="COMPANY_BATCH_ASSIGNED",
                title="Bạn được thêm vào đợt khám doanh nghiệp",
                content=(
                    f"Bạn đã được công ty '{comp_name}' thêm vào đợt khám sức khỏe "
                    f"'{batch.name}' (từ ngày {start_fmt} đến ngày {end_fmt}). "
                    "Vui lòng mở mục Thông báo để xem chi tiết."
                ),
                related_entity_type="COMPANY_EXAM_BATCH",
                related_entity_id=batch.id,
                metadata={"batch_id": batch.id, "batch_name": batch.name},
            )
        return self.list_batch_patients(company_id=company_id, batch_id=batch.id)

    def list_batch_patients(self, company_id: str, batch_id: str) -> List[CompanyBatchPatientItem]:
        pts = (
            self.db.query(CompanyBatchPatient)
            .join(CompanyExamBatch, CompanyExamBatch.id == CompanyBatchPatient.batch_id)
            .filter(CompanyBatchPatient.batch_id == batch_id, CompanyExamBatch.company_id == company_id)
            .all()
        )
        res = []
        for bp in pts:
            p = bp.patient
            res.append(
                CompanyBatchPatientItem(
                    id=bp.id,
                    patient_id=p.id,
                    patient_code=p.patient_code,
                    employee_code=p.employee_code,
                    department=p.department,
                    full_name=p.full_name,
                    phone_number=p.phone_number,
                    gender=p.gender,
                    date_of_birth=p.date_of_birth,
                    status=bp.status,
                    assigned_at=bp.assigned_at,
                    is_health_share_consented=p.is_health_share_consented,
                )
            )
        return res

    def remove_patient_from_batch(self, actor_id: str, company_id: str, batch_id: str, patient_id: str) -> None:
        batch = (
            self.db.query(CompanyExamBatch)
            .filter(CompanyExamBatch.id == batch_id, CompanyExamBatch.company_id == company_id)
            .with_for_update()
            .first()
        )
        if not batch:
            raise ResourceNotFound("CompanyExamBatch", batch_id)
        if batch.approval_status == "APPROVED":
            raise AppException(
                "BATCH_ALREADY_APPROVED",
                "Đợt khám đã được bệnh viện duyệt nên không thể thay đổi nhân sự.",
                409,
            )
        if batch.is_locked:
            raise AppException("BATCH_LOCKED", "Đợt khám đã bị khóa chốt danh sách. Vui lòng mở lại đợt (kèm lý do) để thay đổi nhân sự.", 400)
        bp = (
            self.db.query(CompanyBatchPatient)
            .filter(CompanyBatchPatient.batch_id == batch.id, CompanyBatchPatient.patient_id == patient_id)
            .first()
        )
        if not bp:
            raise ResourceNotFound("CompanyBatchPatient", patient_id)
        if bp.status in ("COMPLETED", "CHECKED_IN"):
            raise AppException("PATIENT_ALREADY_EXAMINED", "Không thể xóa nhân viên đã tiếp nhận hoặc đã hoàn thành khám.", 400)

        # Chỉ gửi thông báo nếu hồ sơ là chính chủ (is_account_owner)
        pat = bp.patient or self.db.query(Patient).filter(Patient.id == patient_id).first()
        if pat and pat.account_id and pat.is_account_owner:
            comp_name = batch.company.name if batch.company else "Doanh nghiệp"
            notif = Notification(
                recipient_account_id=pat.account_id,
                notification_type="COMPANY_BATCH_REMOVED",
                content=f"Công ty '{comp_name}' đã gỡ bạn khỏi đợt khám sức khỏe '{batch.name}'. Vé và lịch hẹn phân bổ của bạn trong đợt này đã được thu hồi.",
                channel="IN_APP",
                status="SENT",
                is_read=False,
            )
            self.db.add(notif)

        self.db.delete(bp)
        self._log(actor_id, "PATIENT_REMOVED_FROM_BATCH", "COMPANY_BATCH_PATIENT", bp.id)
        self.db.commit()

    def lock_exam_batch(self, actor_id: str, company_id: str, batch_id: str) -> CompanyExamBatchResponse:
        """Doanh nghiệp chốt danh sách và gửi đợt khám sang bệnh viện chờ duyệt."""
        batch = (
            self.db.query(CompanyExamBatch)
            .filter(CompanyExamBatch.id == batch_id, CompanyExamBatch.company_id == company_id)
            .with_for_update()
            .first()
        )
        if not batch:
            raise ResourceNotFound("CompanyExamBatch", batch_id)
        if batch.approval_status == "APPROVED":
            raise AppException(
                "BATCH_ALREADY_APPROVED",
                "Đợt khám đã được bệnh viện duyệt, không thể gửi lại.",
                409,
            )
        if batch.status in ("COMPLETED", "CANCELLED"):
            raise AppException("INVALID_BATCH_STATUS", "Không thể khóa đợt khám đã hoàn thành hoặc đã hủy.", 400)
        assignment_count = self.db.query(CompanyBatchPatient).filter(
            CompanyBatchPatient.batch_id == batch.id
        ).count()
        if assignment_count == 0:
            raise AppException(
                "BATCH_EMPTY",
                "Hãy thêm ít nhất một nhân viên trước khi gửi đợt khám sang bệnh viện duyệt.",
                409,
            )
        should_notify_members = not batch.is_locked
        if should_notify_members:
            batch.is_locked = True
            batch.locked_at = get_utc_now()
            batch.approval_status = "PENDING_APPROVAL"
            batch.approved_at = None
            batch.approved_by_id = None
        if should_notify_members:
            company_name = batch.company.name if batch.company else "Doanh nghiệp"
            assignments = (
                self.db.query(CompanyBatchPatient)
                .filter(CompanyBatchPatient.batch_id == batch.id)
                .all()
            )
            for assignment in assignments:
                patient = assignment.patient
                if patient and patient.account_id and patient.is_account_owner:
                    self.db.add(
                        Notification(
                            recipient_account_id=patient.account_id,
                            notification_type="COMPANY_BATCH_LOCKED",
                            content=(
                                f"Đợt khám sức khỏe '{batch.name}' của công ty '{company_name}' "
                                "đã chốt danh sách nhân sự. Vui lòng theo dõi thông tin đợt khám "
                                "trên ứng dụng Smart OPD."
                            ),
                            channel="IN_APP",
                            status="SENT",
                            is_read=False,
                        )
                    )
        self._log(actor_id, "COMPANY_EXAM_BATCH_LOCKED", "COMPANY_EXAM_BATCH", batch.id)
        self.db.commit()
        self.db.refresh(batch)
        return self._batch_response(batch)

    def unlock_exam_batch(
        self, actor_id: str, company_id: str, batch_id: str, req: CompanyBatchUnlockRequest
    ) -> CompanyExamBatchResponse:
        """Mở lại đợt khám đã khóa - bắt buộc cung cấp lý do mở lại."""
        batch = (
            self.db.query(CompanyExamBatch)
            .filter(CompanyExamBatch.id == batch_id, CompanyExamBatch.company_id == company_id)
            .with_for_update()
            .first()
        )
        if not batch:
            raise ResourceNotFound("CompanyExamBatch", batch_id)
        if batch.status in ("COMPLETED", "CANCELLED"):
            raise AppException("INVALID_BATCH_STATUS", "Không thể mở lại đợt khám đã hoàn thành hoặc đã hủy.", 400)
        if batch.approval_status == "APPROVED":
            raise AppException(
                "BATCH_ALREADY_APPROVED",
                "Đợt khám đã được bệnh viện duyệt nên không thể mở lại.",
                409,
            )
        if not batch.is_locked:
            raise AppException("BATCH_NOT_LOCKED", "Chỉ có thể mở lại đợt khám đang khóa.", 409)
        reason = req.unlock_reason.strip()
        if len(reason) < 5:
            raise AppException("INVALID_UNLOCK_REASON", "Lý do mở lại đợt khám phải có ít nhất 5 ký tự.", 400)
        batch.is_locked = False
        batch.approval_status = "NOT_SUBMITTED"
        batch.approved_at = None
        batch.approved_by_id = None
        batch.unlocked_at = get_utc_now()
        batch.unlock_reason = reason
        self._log(
            actor_id,
            "COMPANY_EXAM_BATCH_UNLOCKED",
            "COMPANY_EXAM_BATCH",
            batch.id,
            details={"unlock_reason": reason},
        )
        self.db.commit()
        self.db.refresh(batch)
        return self._batch_response(batch)

    def list_pending_company_exam_batches(self) -> List[CompanyExamBatchResponse]:
        """Lấy các đợt đã khóa và đang chờ bệnh viện duyệt."""
        batches = (
            self.db.query(CompanyExamBatch)
            .filter(
                CompanyExamBatch.is_locked.is_(True),
                CompanyExamBatch.approval_status == "PENDING_APPROVAL",
                CompanyExamBatch.status.notin_(("COMPLETED", "CANCELLED")),
            )
            .order_by(CompanyExamBatch.locked_at.asc())
            .all()
        )
        return [self._batch_response(batch) for batch in batches]

    def list_company_batch_patients_for_approval(self, batch_id: str) -> List[CompanyBatchPatientItem]:
        """Lấy danh sách nhân viên của một đợt hiện còn đủ điều kiện chờ duyệt."""
        batch = (
            self.db.query(CompanyExamBatch)
            .filter(
                CompanyExamBatch.id == batch_id,
                CompanyExamBatch.is_locked.is_(True),
                CompanyExamBatch.approval_status == "PENDING_APPROVAL",
            )
            .first()
        )
        if not batch:
            raise ResourceNotFound("PendingCompanyExamBatch", batch_id)
        return self.list_batch_patients(company_id=batch.company_id, batch_id=batch.id)

    def approve_company_exam_batch(self, actor_id: str, batch_id: str) -> CompanyExamBatchResponse:
        """Duyệt một đợt đang khóa và chờ duyệt, đồng thời ghi nhận người duyệt."""
        batch = (
            self.db.query(CompanyExamBatch)
            .filter(CompanyExamBatch.id == batch_id)
            .with_for_update()
            .first()
        )
        if not batch:
            raise ResourceNotFound("CompanyExamBatch", batch_id)
        if not batch.is_locked:
            raise AppException(
                "BATCH_NOT_LOCKED",
                "Không thể duyệt đợt khám đang mở. Doanh nghiệp cần khóa lại để gửi duyệt.",
                409,
            )
        if batch.approval_status != "PENDING_APPROVAL":
            raise AppException("BATCH_NOT_PENDING_APPROVAL", "Đợt khám không còn ở trạng thái chờ duyệt.", 409)
        if batch.status in ("COMPLETED", "CANCELLED"):
            raise AppException("INVALID_BATCH_STATUS", "Không thể duyệt đợt khám đã hoàn thành hoặc đã hủy.", 409)

        batch.approval_status = "APPROVED"
        batch.approved_at = get_utc_now()
        batch.approved_by_id = actor_id
        approval_notifications: dict[str, str] = {}
        if batch.company and batch.company.account_id:
            approval_notifications[batch.company.account_id] = (
                f"Đợt khám sức khỏe '{batch.name}' đã được bệnh viện duyệt. Danh sách nhân sự đã được xác nhận."
            )
        for assignment in batch.batch_patients:
            patient = assignment.patient
            if patient and patient.account_id and patient.is_account_owner:
                approval_notifications.setdefault(
                    patient.account_id,
                    f"Đợt khám '{batch.name}' đã được bệnh viện duyệt. Lịch khám đoàn của bạn đã được xác nhận.",
                )
        for recipient_account_id, content in approval_notifications.items():
            self.db.add(
                Notification(
                    recipient_account_id=recipient_account_id,
                    notification_type="COMPANY_BATCH_APPROVED",
                    content=content,
                    channel="IN_APP",
                    status="SENT",
                    is_read=False,
                )
            )
        self._log(
            actor_id,
            "COMPANY_EXAM_BATCH_APPROVED",
            "COMPANY_EXAM_BATCH",
            batch.id,
            details={"company_id": batch.company_id, "total_patients": len(batch.batch_patients)},
        )
        self.db.commit()
        self.db.refresh(batch)
        return self._batch_response(batch)

    # --- Thông báo và Lịch khám đoàn của Bệnh nhân cá nhân ---

    def list_notifications(self, account_id: str) -> List[Notification]:
        """Danh sách thông báo gửi tới bệnh nhân, đồng thời bù thông báo quyết định cũ còn thiếu."""
        notifications = (
            self.db.query(Notification)
            .filter(Notification.recipient_account_id == account_id)
            .order_by(Notification.created_at.desc())
            .limit(50)
            .all()
        )
        decision_notification_types = ("COMPANY_MEMBER_APPROVED", "COMPANY_MEMBER_REJECTED")
        decision_types = {
            notification_type
            for (notification_type,) in self.db.query(Notification.notification_type)
            .filter(
                Notification.recipient_account_id == account_id,
                Notification.notification_type.in_(decision_notification_types),
            )
            .distinct()
            .all()
        }
        existing_decision_types = decision_types.copy()
        if len(decision_types) < 2:
            patients = (
                self.db.query(Patient)
                .filter(
                    Patient.account_id == account_id,
                    Patient.company_join_status.in_(("DA_THAM_GIA", "TU_CHOI")),
                )
                .all()
            )
            for patient in patients:
                notification_type = (
                    "COMPANY_MEMBER_APPROVED"
                    if patient.company_join_status == "DA_THAM_GIA"
                    else "COMPANY_MEMBER_REJECTED"
                )
                if notification_type in decision_types:
                    continue

                company_name = patient.company.name if patient.company else None
                if notification_type == "COMPANY_MEMBER_APPROVED":
                    content = (
                        f"Yêu cầu tham gia doanh nghiệp '{company_name}' của bạn đã được duyệt."
                        if company_name
                        else "Yêu cầu tham gia doanh nghiệp của bạn đã được duyệt."
                    )
                else:
                    reason = f" Lý do: {patient.rejection_reason}" if patient.rejection_reason else ""
                    content = f"Yêu cầu tham gia doanh nghiệp của hồ sơ {patient.full_name} đã bị từ chối.{reason}"

                self.db.add(
                    Notification(
                        recipient_account_id=account_id,
                        notification_type=notification_type,
                        content=content,
                        channel="IN_APP",
                        status="SENT",
                        is_read=False,
                    )
                )
                decision_types.add(notification_type)

            if decision_types != existing_decision_types:
                self.db.commit()
                notifications = (
                    self.db.query(Notification)
                    .filter(Notification.recipient_account_id == account_id)
                    .order_by(Notification.created_at.desc())
                    .limit(50)
                    .all()
                )
        return notifications

    def mark_notification_as_read(self, account_id: str, notification_id: str) -> None:
        """Đánh dấu thông báo đã đọc."""
        notif = (
            self.db.query(Notification)
            .filter(Notification.id == notification_id, Notification.recipient_account_id == account_id)
            .first()
        )
        if not notif:
            raise ResourceNotFound("Notification", notification_id)
        notif.is_read = True
        self.db.commit()

    def mark_all_notifications_as_read(self, account_id: str) -> int:
        """Đánh dấu toàn bộ thông báo chưa đọc của tài khoản là đã đọc."""
        notifications = (
            self.db.query(Notification)
            .filter(
                Notification.recipient_account_id == account_id,
                Notification.is_read.is_(False),
            )
            .all()
        )
        for notification in notifications:
            notification.is_read = True
        self.db.commit()
        return len(notifications)

    def list_my_company_batches(self, account_id: str) -> List[PatientCompanyBatchSummary]:
        """Danh sách các đợt khám doanh nghiệp mà hồ sơ chính của tài khoản đã được phân bổ.

        Chỉ lấy đợt khám của hồ sơ chính (is_account_owner=True) để đảm bảo
        tính nhất quán: hồ sơ phụ nếu có công ty riêng thì do tài khoản riêng
        của họ quản lý, không gộp vào tài khoản này.
        Lọc bỏ đợt đã CANCELLED; chỉ cấp mã check-in sau khi bệnh viện duyệt.
        """
        # Chỉ lấy hồ sơ chính chủ (is_account_owner) — không lấy hồ sơ phụ
        owner_patient = (
            self.db.query(Patient)
            .filter(Patient.account_id == account_id, Patient.is_account_owner == True)
            .first()
        )
        if not owner_patient:
            return []

        assignments = (
            self.db.query(CompanyBatchPatient)
            .filter(CompanyBatchPatient.patient_id == owner_patient.id)
            .order_by(CompanyBatchPatient.assigned_at.desc())
            .all()
        )
        from app.core.database import get_facility_tz

        res = []
        expired_changed = False
        seen_batch_ids: set = set()
        facility_today = get_utc_now().astimezone(get_facility_tz()).date()
        for a in assignments:
            b = a.batch
            if not b:
                continue
            # Bỏ qua đợt đã hủy — nhân viên nhận thông báo riêng khi bị hủy/gỡ
            if b.status == "CANCELLED":
                continue
            # Nếu batch này đã được thêm vào kết quả (do hồ sơ khác cùng tài khoản), bỏ qua
            batch_key = str(b.id)
            if batch_key in seen_batch_ids:
                continue
            seen_batch_ids.add(batch_key)
            c_name = b.company.name if b.company else "Doanh nghiệp"
            pkg_name = (
                b.package_registration.package.name
                if (b.package_registration and b.package_registration.package)
                else "Gói khám sức khỏe"
            )
            package_id = b.package_registration.package_id if b.package_registration else ""
            appointment = (
                self.db.query(Appointment).filter(Appointment.id == a.appointment_id).first()
                if a.appointment_id else None
            )
            if a.status in {"USED", "COMPLETED", "CHECKED_IN"} or (
                appointment and appointment.status == "CHECKED_IN"
            ):
                assignment_status = "USED"
            elif (b.end_date < facility_today or (b.package_registration and b.package_registration.valid_to.date() < facility_today)) and not (
                appointment and appointment.status == "CHECKED_IN"
            ):
                assignment_status = "EXPIRED"
                if a.status not in {"USED", "COMPLETED", "CHECKED_IN"}:
                    a.status = "EXPIRED"
                    expired_changed = True
            elif appointment and appointment.status == "CONFIRMED":
                assignment_status = "BOOKED"
            else:
                assignment_status = "AVAILABLE"
            res.append(
                PatientCompanyBatchSummary(
                    assignment_id=a.id,
                    batch_id=b.id,
                    batch_code=b.batch_code,
                    batch_name=b.name,
                    company_name=c_name,
                    package_id=package_id,
                    package_name=pkg_name,
                    start_date=b.start_date,
                    end_date=b.end_date,
                    status=b.status,
                    approval_status=b.approval_status,
                    assigned_at=a.assigned_at,
                    assignment_status=assignment_status,
                    appointment_id=appointment.id if appointment else None,
                    appointment_time=appointment.appointment_time
                    if appointment and appointment.status == "CONFIRMED" else None,
                    appointment_code=appointment.appointment_code
                    if appointment and appointment.status == "CONFIRMED" else None,
                    appointment_status=appointment.status if appointment else None,
                    qr_payload=appointment.appointment_code
                    if b.approval_status == "APPROVED"
                    and appointment and appointment.status == "CONFIRMED"
                    else None,
                )
            )
        if expired_changed:
            self.db.commit()
        return res

    def book_company_batch_appointment(
        self, account_id: str, assignment_id: str, req: CompanyBatchAppointmentRequest
    ) -> AppointmentResponse:
        """Đặt mới hoặc đổi lịch một suất khám doanh nghiệp thuộc hồ sơ đang đăng nhập."""
        if req.appointment_time.tzinfo is None:
            raise AppException("TIMEZONE_REQUIRED", "Thời gian lịch hẹn phải có múi giờ.", 422)
        if req.appointment_time <= get_utc_now():
            raise AppException("APPOINTMENT_IN_PAST", "Không thể đặt lịch khám trong quá khứ.", 422)
        patient = self.get_profile(account_id)
        assignment = (
            self.db.query(CompanyBatchPatient)
            .filter(CompanyBatchPatient.id == assignment_id, CompanyBatchPatient.patient_id == patient.id)
            .with_for_update()
            .first()
        )
        if not assignment:
            raise ResourceNotFound("CompanyBatchAssignment", assignment_id)
        batch = assignment.batch
        registration = batch.package_registration if batch else None
        if not batch or not registration or batch.approval_status != "APPROVED":
            raise AppException("COMPANY_BATCH_NOT_APPROVED", "Đợt khám chưa được bệnh viện duyệt.", 409)
        if assignment.status in {"USED", "COMPLETED", "CHECKED_IN", "EXPIRED"}:
            raise AppException("COMPANY_SLOT_NOT_BOOKABLE", "Suất khám này đã được sử dụng hoặc hết hạn.", 409)

        from app.core.database import get_facility_tz

        facility_time = req.appointment_time.astimezone(get_facility_tz())
        appointment_date = facility_time.date()
        registration_from = registration.valid_from.date()
        registration_to = registration.valid_to.date()
        if not (batch.start_date <= appointment_date <= batch.end_date):
            raise AppException("COMPANY_SLOT_OUTSIDE_BATCH", "Ngày hẹn phải nằm trong thời hạn đợt khám.", 422)
        if not (registration_from <= appointment_date <= registration_to):
            raise AppException("COMPANY_SLOT_OUTSIDE_PACKAGE", "Ngày hẹn nằm ngoài thời hạn gói khám doanh nghiệp.", 422)

        schedule = (
            self.db.query(DoctorSchedule)
            .filter(DoctorSchedule.id == req.doctor_schedule_id)
            .with_for_update()
            .first()
        )
        if (
            not schedule
            or schedule.work_date != appointment_date
            or schedule.status in {"OFF", "CANCELLED"}
            or (schedule.package_id and schedule.package_id != registration.package_id)
        ):
            raise AppException("COMPANY_SLOT_UNAVAILABLE", "Khung giờ đã chọn không còn khả dụng cho gói này.", 409)

        appointment = (
            self.db.query(Appointment).filter(Appointment.id == assignment.appointment_id).with_for_update().first()
            if assignment.appointment_id else None
        )
        if appointment and appointment.status == "CHECKED_IN":
            raise AppException("COMPANY_APPOINTMENT_ALREADY_USED", "Lịch đã check-in nên không thể đổi.", 409)
        if appointment and appointment.status == "CONFIRMED":
            if appointment.appointment_time <= get_utc_now():
                raise AppException("COMPANY_APPOINTMENT_EXPIRED", "Lịch hẹn đã đến giờ hoặc quá hạn, không thể đổi.", 409)
            if schedule.current_booked >= schedule.max_slots and schedule.id != appointment.doctor_schedule_id:
                raise AppException("SCHEDULE_FULL", "Khung giờ đã hết chỗ.", 409)
            if schedule.id != appointment.doctor_schedule_id:
                old_schedule = self.db.query(DoctorSchedule).filter(
                    DoctorSchedule.id == appointment.doctor_schedule_id
                ).with_for_update().first()
                if old_schedule:
                    old_schedule.current_booked = max(0, old_schedule.current_booked - 1)
                    if old_schedule.status == "FULL" and old_schedule.current_booked < old_schedule.max_slots:
                        old_schedule.status = "AVAILABLE"
                schedule.current_booked += 1
                if schedule.current_booked >= schedule.max_slots:
                    schedule.status = "FULL"
            slot_time = schedule.start_time.split(":")
            if (facility_time.hour, facility_time.minute) != (int(slot_time[0]), int(slot_time[1])):
                raise AppException("SCHEDULE_TIME_MISMATCH", "Thời gian không khớp với khung giờ đã chọn.", 422)
            appointment.doctor_schedule_id = schedule.id
            appointment.doctor_id = schedule.doctor_id
            appointment.appointment_time = req.appointment_time.astimezone(timezone.utc)
            self._log(account_id, "COMPANY_APPOINTMENT_RESCHEDULED", "APPOINTMENT", appointment.id)
        else:
            appointment_response = self.create_appointment(
                account_id,
                AppointmentCreateRequest(
                    patient_id=patient.id,
                    package_id=registration.package_id,
                    doctor_schedule_id=schedule.id,
                    appointment_time=req.appointment_time,
                ),
                commit=False,
            )
            appointment = self.db.query(Appointment).filter(
                Appointment.id == appointment_response.id
            ).first()
            assignment.appointment_id = appointment.id
        assignment.status = "BOOKED"
        self.db.commit()
        self.db.refresh(appointment)
        return self._appointment_response(appointment)

    def cancel_company_batch_appointment(self, account_id: str, assignment_id: str) -> None:
        """Thu hồi lịch hẹn doanh nghiệp trước check-in và trả chỗ về lịch bác sĩ."""
        patient = self.get_profile(account_id)
        assignment = (
            self.db.query(CompanyBatchPatient)
            .filter(CompanyBatchPatient.id == assignment_id, CompanyBatchPatient.patient_id == patient.id)
            .with_for_update()
            .first()
        )
        if not assignment or not assignment.appointment_id:
            raise ResourceNotFound("CompanyBatchAppointment", assignment_id)
        appointment = self.db.query(Appointment).filter(
            Appointment.id == assignment.appointment_id
        ).with_for_update().first()
        if not appointment or appointment.status != "CONFIRMED":
            raise AppException("COMPANY_APPOINTMENT_NOT_CANCELLABLE", "Chỉ có thể thu hồi lịch chưa check-in.", 409)
        if appointment.appointment_time <= get_utc_now():
            raise AppException("COMPANY_APPOINTMENT_EXPIRED", "Không thể thu hồi lịch đã đến giờ hoặc quá hạn.", 409)
        if appointment.doctor_schedule_id:
            schedule = self.db.query(DoctorSchedule).filter(
                DoctorSchedule.id == appointment.doctor_schedule_id
            ).with_for_update().first()
            if schedule:
                schedule.current_booked = max(0, schedule.current_booked - 1)
                if schedule.status == "FULL" and schedule.current_booked < schedule.max_slots:
                    schedule.status = "AVAILABLE"
        appointment.status = "CANCELLED"
        assignment.status = "AVAILABLE"
        self._log(account_id, "COMPANY_APPOINTMENT_CANCELLED", "APPOINTMENT", appointment.id)
        self.db.commit()

