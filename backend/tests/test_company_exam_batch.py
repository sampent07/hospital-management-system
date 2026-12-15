"""Unit test cho chức năng Quản lý Đợt khám Doanh nghiệp (DOTKHAMDOANHNGHIEP & PHANBODOTKHAM)."""
import pytest
from datetime import date, timedelta
from decimal import Decimal
from app.core.database import SessionLocal, get_utc_now
from app.models.account import Account, SystemLog
from app.models.customer import (
    Company,
    CompanyPackageRegistration,
    CompanyPackageInvoice,
    CompanyExamBatch,
    CompanyBatchPatient,
    Patient,
)
from app.models.clinical import Notification
from app.models.package import Package
from app.services.patient_service import PatientService
from app.schemas.patient import (
    CompanyExamBatchCreate,
    CompanyExamBatchUpdate,
    BatchAssignPatientsRequest,
    CompanyBatchUnlockRequest,
    CompanyPackageOrderRequest,
    CompanyPackageInvoiceResponse,
)
from app.core.exceptions import AppException


def test_lock_exam_batch_notifies_assigned_patient_account_once(db_session):
    now = get_utc_now()
    company = Company(
        id="company-lock-notification",
        account_id="acc-admin-01",
        code="COMPANY-LOCK-NOTIFICATION",
        name="Công ty kiểm thử thông báo",
        tax_code="012345678901",
    )
    package = Package(
        id="package-lock-notification",
        code="PACKAGE-LOCK-NOTIFICATION",
        name="Gói khám doanh nghiệp",
        package_type="ENTERPRISE",
    )
    registration = CompanyPackageRegistration(
        id="registration-lock-notification",
        company_id=company.id,
        package_id=package.id,
        target_group="Nhân viên",
        quantity_registered=1,
        valid_from=now,
        valid_to=now + timedelta(days=30),
    )
    patient_account = Account(
        id="account-lock-notification",
        username="lock_notification_patient",
        hashed_password="hashed-password",
        full_name="Nhân viên kiểm thử",
        role="PATIENT",
        status="ACTIVE",
    )
    patient = Patient(
        id="patient-lock-notification",
        account_id=patient_account.id,
        is_account_owner=True,
        company_id=company.id,
        company_join_status="DA_THAM_GIA",
        full_name=patient_account.full_name,
        date_of_birth=date(1990, 1, 1),
        gender="OTHER",
        phone_number="0900000000",
    )
    batch = CompanyExamBatch(
        id="batch-lock-notification",
        company_id=company.id,
        company_package_registration_id=registration.id,
        name="Đợt khám kiểm thử thông báo",
        start_date=date.today() + timedelta(days=10),
        end_date=date.today() + timedelta(days=10),
    )
    assignment = CompanyBatchPatient(batch_id=batch.id, patient_id=patient.id)
    db_session.add_all([company, package, registration, patient_account, patient, batch, assignment])
    db_session.commit()

    service = PatientService(db_session)
    service.lock_exam_batch("acc-admin-01", company.id, batch.id)
    assert batch.approval_status == "PENDING_APPROVAL"
    service.lock_exam_batch("acc-admin-01", company.id, batch.id)

    notifications = (
        db_session.query(Notification)
        .filter(
            Notification.recipient_account_id == patient_account.id,
            Notification.notification_type == "COMPANY_BATCH_LOCKED",
        )
        .all()
    )
    assert len(notifications) == 1
    assert batch.name in notifications[0].content
    assert "đã chốt danh sách nhân sự" in notifications[0].content
    assert "Smart OPD" in notifications[0].content


def test_order_company_package_creates_invoice_with_price_snapshot(db_session):
    company = Company(
        id="company-package-invoice",
        account_id="acc-admin-01",
        code="COMPANY-PACKAGE-INVOICE",
        name="Công ty kiểm thử hóa đơn",
        tax_code="012345678903",
    )
    package = Package(
        id="package-invoice",
        code="PACKAGE-INVOICE",
        name="Gói khám doanh nghiệp",
        package_type="ENTERPRISE",
        base_price=Decimal("1250.50"),
        status="ACTIVE",
    )
    db_session.add_all([company, package])
    db_session.commit()

    service = PatientService(db_session)
    registration = service.order_company_package(
        actor_id="acc-admin-01",
        company_id=company.id,
        req=CompanyPackageOrderRequest(package_id=package.id, quantity=4, target_group="Nhân viên"),
    )

    invoice = (
        db_session.query(CompanyPackageInvoice)
        .filter(CompanyPackageInvoice.company_id == company.id)
        .one()
    )
    assert invoice.company_package_registration_id == registration.registration_id
    assert invoice.invoice_code.startswith("HD-DN-")
    assert invoice.company_name_snapshot == company.name
    assert invoice.company_tax_code_snapshot == company.tax_code
    assert invoice.package_name_snapshot == package.name
    assert invoice.quantity == 4
    assert invoice.unit_price == Decimal("1250.50")
    assert invoice.total_amount == Decimal("5002.00")
    assert invoice.price_is_estimated is False
    assert service.list_company_package_invoices(company.id) == [invoice]
    response = CompanyPackageInvoiceResponse.model_validate(invoice)
    assert response.total_amount == Decimal("5002.00")


def test_locked_batch_requires_relock_after_unlock_and_cannot_reopen_after_approval(db_session):
    now = get_utc_now()
    company = Company(
        id="company-batch-approval",
        account_id="acc-admin-01",
        code="COMPANY-BATCH-APPROVAL",
        name="Công ty kiểm thử duyệt đợt",
        tax_code="012345678902",
    )
    package = Package(
        id="package-batch-approval",
        code="PACKAGE-BATCH-APPROVAL",
        name="Gói khám doanh nghiệp",
        package_type="ENTERPRISE",
    )
    registration = CompanyPackageRegistration(
        id="registration-batch-approval",
        company_id=company.id,
        package_id=package.id,
        target_group="Nhân viên",
        quantity_registered=10,
        valid_from=now,
        valid_to=now + timedelta(days=30),
    )
    patient_account = Account(
        id="account-batch-approval-member",
        username="batch_approval_member",
        hashed_password="hashed-password",
        full_name="Nhân viên kiểm thử",
        role="PATIENT",
        status="ACTIVE",
    )
    batch = CompanyExamBatch(
        id="batch-approval-flow",
        company_id=company.id,
        company_package_registration_id=registration.id,
        name="Đợt khám chờ duyệt",
        start_date=date.today() + timedelta(days=10),
        end_date=date.today() + timedelta(days=10),
    )
    patient = Patient(
        id="patient-approval-flow",
        account_id=patient_account.id,
        is_account_owner=True,
        company_id=company.id,
        company_join_status="DA_THAM_GIA",
        full_name="Nhân viên kiểm thử",
        date_of_birth=date(1990, 1, 1),
        gender="OTHER",
        phone_number="0900000001",
    )
    assignment = CompanyBatchPatient(batch_id=batch.id, patient_id=patient.id)
    db_session.add_all([company, package, registration, batch, patient_account, patient, assignment])
    db_session.commit()

    service = PatientService(db_session)
    submitted = service.lock_exam_batch("acc-admin-01", company.id, batch.id)
    assert submitted.approval_status == "PENDING_APPROVAL"
    assert submitted.total_patients == 1
    assert [item.id for item in service.list_pending_company_exam_batches()] == [batch.id]
    patients_for_review = service.list_company_batch_patients_for_approval(batch.id)
    assert [item.full_name for item in patients_for_review] == ["Nhân viên kiểm thử"]
    patient_batch = service.list_my_company_batches(patient_account.id)[0]
    assert patient_batch.approval_status == "PENDING_APPROVAL"
    assert patient_batch.qr_payload is None

    reopened = service.unlock_exam_batch(
        "acc-admin-01",
        company.id,
        batch.id,
        CompanyBatchUnlockRequest(unlock_reason="Cần cập nhật danh sách nhân viên"),
    )
    assert reopened.approval_status == "NOT_SUBMITTED"
    assert service.list_pending_company_exam_batches() == []
    with pytest.raises(AppException) as exc_info:
        service.approve_company_exam_batch("acc-admin-01", batch.id)
    assert exc_info.value.status_code == 409

    resubmitted = service.lock_exam_batch("acc-admin-01", company.id, batch.id)
    assert resubmitted.approval_status == "PENDING_APPROVAL"
    approved = service.approve_company_exam_batch("acc-admin-01", batch.id)
    assert approved.approval_status == "APPROVED"
    assert approved.approved_at is not None
    assert approved.approved_by_id == "acc-admin-01"
    assert service.list_pending_company_exam_batches() == []
    approved_patient_batch = service.list_my_company_batches(patient_account.id)[0]
    assert approved_patient_batch.approval_status == "APPROVED"
    assert approved_patient_batch.qr_payload == batch.batch_code
    approval_notifications = (
        db_session.query(Notification)
        .filter(
            Notification.recipient_account_id == company.account_id,
            Notification.notification_type == "COMPANY_BATCH_APPROVED",
        )
        .all()
    )
    assert len(approval_notifications) == 1
    assert batch.name in approval_notifications[0].content
    patient_approval_notifications = (
        db_session.query(Notification)
        .filter(
            Notification.recipient_account_id == patient_account.id,
            Notification.notification_type == "COMPANY_BATCH_APPROVED",
        )
        .all()
    )
    assert len(patient_approval_notifications) == 1

    with pytest.raises(AppException) as exc_info:
        service.update_exam_batch(
            "acc-admin-01",
            company.id,
            batch.id,
            CompanyExamBatchUpdate(name="Tên mới không được áp dụng"),
        )
    assert exc_info.value.code == "BATCH_ALREADY_APPROVED"

    with pytest.raises(AppException) as exc_info:
        service.cancel_exam_batch("acc-admin-01", company.id, batch.id)
    assert exc_info.value.code == "BATCH_ALREADY_APPROVED"

    with pytest.raises(AppException) as exc_info:
        service.assign_patients_to_batch(
            "acc-admin-01",
            company.id,
            batch.id,
            BatchAssignPatientsRequest(patient_ids=[patient.id]),
        )
    assert exc_info.value.code == "BATCH_ALREADY_APPROVED"

    with pytest.raises(AppException) as exc_info:
        service.remove_patient_from_batch("acc-admin-01", company.id, batch.id, patient.id)
    assert exc_info.value.code == "BATCH_ALREADY_APPROVED"

    with pytest.raises(AppException) as exc_info:
        service.lock_exam_batch("acc-admin-01", company.id, batch.id)
    assert exc_info.value.code == "BATCH_ALREADY_APPROVED"

    db_session.refresh(batch)
    assert batch.approval_status == "APPROVED"
    assert batch.status != "CANCELLED"
    assert batch.name == "Đợt khám chờ duyệt"

    with pytest.raises(AppException) as exc_info:
        service.unlock_exam_batch(
            "acc-admin-01",
            company.id,
            batch.id,
            CompanyBatchUnlockRequest(unlock_reason="Không được mở lại"),
        )
    assert exc_info.value.code == "BATCH_ALREADY_APPROVED"


def test_cancelled_batches_are_deleted_after_24_hours_and_keep_audit_logs(db_session):
    now = get_utc_now()
    company = Company(
        id="company-cancel-retention",
        account_id="acc-admin-01",
        code="COMPANY-CANCEL-RETENTION",
        name="Công ty kiểm thử thời hạn đợt hủy",
        tax_code="012345678903",
    )
    package = Package(
        id="package-cancel-retention",
        code="PACKAGE-CANCEL-RETENTION",
        name="Gói khám doanh nghiệp",
        package_type="ENTERPRISE",
    )
    registration = CompanyPackageRegistration(
        id="registration-cancel-retention",
        company_id=company.id,
        package_id=package.id,
        target_group="Nhân viên",
        quantity_registered=2,
        valid_from=now,
        valid_to=now + timedelta(days=30),
    )
    expired_batch = CompanyExamBatch(
        id="batch-cancel-expired",
        company_id=company.id,
        company_package_registration_id=registration.id,
        name="Đợt đã hủy quá 24 giờ",
        start_date=date.today() + timedelta(days=10),
        end_date=date.today() + timedelta(days=10),
        status="CANCELLED",
        created_at=now - timedelta(days=10),
    )
    recent_batch = CompanyExamBatch(
        id="batch-cancel-recent",
        company_id=company.id,
        company_package_registration_id=registration.id,
        name="Đợt mới hủy",
        start_date=date.today() + timedelta(days=10),
        end_date=date.today() + timedelta(days=10),
        status="CANCELLED",
        created_at=now - timedelta(days=10),
    )
    legacy_batch = CompanyExamBatch(
        id="batch-cancel-legacy",
        company_id=company.id,
        company_package_registration_id=registration.id,
        name="Đợt hủy cũ không có nhật ký",
        start_date=date.today() + timedelta(days=10),
        end_date=date.today() + timedelta(days=10),
        status="CANCELLED",
        created_at=now - timedelta(days=2),
    )
    active_batch = CompanyExamBatch(
        id="batch-cancel-active",
        company_id=company.id,
        company_package_registration_id=registration.id,
        name="Đợt chưa hủy",
        start_date=date.today() + timedelta(days=10),
        end_date=date.today() + timedelta(days=10),
        status="CONFIRMED",
        created_at=now - timedelta(days=10),
    )
    just_cancelled_batch = CompanyExamBatch(
        id="batch-cancel-just-now",
        company_id=company.id,
        company_package_registration_id=registration.id,
        name="Đợt vừa mới hủy",
        start_date=date.today() + timedelta(days=10),
        end_date=date.today() + timedelta(days=10),
        status="CONFIRMED",
    )
    patient = Patient(
        id="patient-cancel-retention",
        full_name="Nhân viên kiểm thử",
        date_of_birth=date(1990, 1, 1),
        gender="OTHER",
        phone_number="0900000002",
    )
    db_session.add_all(
        [
            company,
            package,
            registration,
            expired_batch,
            recent_batch,
            legacy_batch,
            active_batch,
            just_cancelled_batch,
            patient,
            SystemLog(
                actor_id="acc-admin-01",
                action_type="COMPANY_EXAM_BATCH_CANCELLED",
                target_type="COMPANY_EXAM_BATCH",
                target_id=expired_batch.id,
                details={},
                created_at=now - timedelta(days=1, hours=1),
            ),
            SystemLog(
                actor_id="acc-admin-01",
                action_type="COMPANY_EXAM_BATCH_CANCELLED",
                target_type="COMPANY_EXAM_BATCH",
                target_id=recent_batch.id,
                details={},
                created_at=now - timedelta(hours=23),
            ),
            CompanyBatchPatient(batch_id=expired_batch.id, patient_id=patient.id),
        ]
    )
    db_session.commit()

    service = PatientService(db_session)
    service.cancel_exam_batch("acc-admin-01", company.id, just_cancelled_batch.id)
    assert service.delete_expired_cancelled_exam_batches(now=now) == 2

    remaining_batch_ids = {
        batch_id
        for (batch_id,) in db_session.query(CompanyExamBatch.id).all()
    }
    assert expired_batch.id not in remaining_batch_ids
    assert legacy_batch.id not in remaining_batch_ids
    assert recent_batch.id in remaining_batch_ids
    assert active_batch.id in remaining_batch_ids
    assert just_cancelled_batch.id in remaining_batch_ids
    assert db_session.query(CompanyBatchPatient).filter(
        CompanyBatchPatient.batch_id == expired_batch.id,
    ).count() == 0
    assert db_session.query(SystemLog).filter(
        SystemLog.target_id == expired_batch.id,
        SystemLog.action_type == "COMPANY_EXAM_BATCH_CANCELLED",
    ).count() == 1
    assert db_session.query(SystemLog).filter(
        SystemLog.target_id == expired_batch.id,
        SystemLog.action_type == "COMPANY_EXAM_BATCH_AUTO_DELETED",
    ).count() == 1


@pytest.fixture
def db():
    session = SessionLocal()
    yield session
    session.close()


def test_create_exam_batch(db):
    """Test UC D05: Doanh nghiệp tạo đợt khám mới."""
    service = PatientService(db)
    comp = db.query(Company).filter(Company.code == "DN-FPT-01").first()
    reg = db.query(CompanyPackageRegistration).filter(CompanyPackageRegistration.company_id == comp.id).first()

    today = date.today()
    req = CompanyExamBatchCreate(
        name="Đợt Khám Test Đơn Vị Q1/2027",
        company_package_registration_id=reg.id,
        start_date=today + timedelta(days=300),
        end_date=today + timedelta(days=310),
        general_notes="Đợt khám thử nghiệm unit test",
    )

    batch_resp = service.create_exam_batch(actor_id=comp.account_id or "admin", company_id=comp.id, req=req)
    assert batch_resp.id is not None
    assert batch_resp.status == "CONFIRMED"
    assert batch_resp.name == "Đợt Khám Test Đơn Vị Q1/2027"
    assert batch_resp.total_patients == 0


def test_assign_patients_to_batch_and_derived_metrics(db):
    """Test UC D05 & D07: Gán nhân viên vào đợt khám và kiểm tra các thuộc tính dẫn xuất [TongSoNhanVien], [SoDaKham], [SoVang]."""
    service = PatientService(db)
    comp = db.query(Company).filter(Company.code == "DN-FPT-01").first()
    reg = db.query(CompanyPackageRegistration).filter(CompanyPackageRegistration.company_id == comp.id).first()
    if reg.quantity_registered < 20:
        reg.quantity_registered = 50
        db.commit()

    batch = (
        db.query(CompanyExamBatch)
        .filter(CompanyExamBatch.company_id == comp.id, CompanyExamBatch.status != "CANCELLED")
        .first()
    )
    # Đảm bảo gói đăng ký của batch có đủ quota và batch chưa bị khóa
    if batch.package_registration.quantity_registered < 20:
        batch.package_registration.quantity_registered = 50
        db.commit()
    if batch.is_locked:
        batch.is_locked = False
        db.commit()
    patients = db.query(Patient).filter(Patient.company_id == comp.id, Patient.company_join_status == "DA_THAM_GIA").all()
    assert len(patients) >= 2

    # Gán nhân viên
    req = BatchAssignPatientsRequest(patient_ids=[p.id for p in patients[:2]])
    assigned_list = service.assign_patients_to_batch(actor_id=comp.account_id or "admin", company_id=comp.id, batch_id=batch.id, req=req)
    assert len(assigned_list) >= 2

    # Đánh dấu 1 bệnh nhân đã hoàn tất khám để kiểm tra chỉ số dẫn xuất [SoDaKham]
    first_assigned = db.query(CompanyBatchPatient).filter(CompanyBatchPatient.batch_id == batch.id).first()
    first_assigned.status = "COMPLETED"
    db.commit()

    # Kiểm tra số liệu tiến độ dẫn xuất
    detail = service.get_exam_batch(company_id=comp.id, batch_id=batch.id)
    assert detail.total_patients >= 2
    assert detail.completed_patients >= 1
    assert detail.pending_patients >= 1


def test_quota_limit_exceeded(db):
    """Test UC D05.1: Không cho phép gán vượt quá số lượng đăng ký của gói."""
    service = PatientService(db)
    comp = db.query(Company).filter(Company.code == "DN-FPT-01").first()
    reg = db.query(CompanyPackageRegistration).filter(CompanyPackageRegistration.company_id == comp.id).first()

    # Tạm thời giảm số lượng đăng ký xuống 1 để kích hoạt lỗi quota
    original_qty = reg.quantity_registered
    reg.quantity_registered = 1
    db.commit()

    batch = (
        db.query(CompanyExamBatch)
        .filter(
            CompanyExamBatch.company_package_registration_id == reg.id,
            CompanyExamBatch.status != "CANCELLED",
        )
        .first()
    )
    patients = db.query(Patient).filter(Patient.company_id == comp.id, Patient.company_join_status == "DA_THAM_GIA").all()

    try:
        # Gán nhiều hơn 1 người sẽ ném ngoại lệ AppException
        with pytest.raises(AppException) as exc_info:
            service.assign_patients_to_batch(
                actor_id=comp.account_id or "admin",
                company_id=comp.id,
                batch_id=batch.id,
                req=BatchAssignPatientsRequest(patient_ids=[p.id for p in patients]),
            )
        assert "Vượt quá hạn mức số lượng" in exc_info.value.message
        assert exc_info.value.status_code == 400
    finally:
        # Khôi phục số lượng ban đầu
        reg.quantity_registered = original_qty
        db.commit()


def test_update_and_cancel_exam_batch(db):
    """Test UC D06.1 & D06.2: Chỉnh sửa và Hủy đợt khám."""
    service = PatientService(db)
    comp = db.query(Company).filter(Company.code == "DN-FPT-01").first()
    reg = db.query(CompanyPackageRegistration).filter(CompanyPackageRegistration.company_id == comp.id).first()

    # Tạo đợt tạm để test
    batch = service.create_exam_batch(
        actor_id=comp.account_id or "admin",
        company_id=comp.id,
        req=CompanyExamBatchCreate(
            name="Đợt Sắp Bị Hủy",
            company_package_registration_id=reg.id,
            start_date=date.today() + timedelta(days=30),
            end_date=date.today() + timedelta(days=40),
        ),
    )

    # Chỉnh sửa tên đợt
    updated = service.update_exam_batch(
        actor_id=comp.account_id or "admin",
        company_id=comp.id,
        batch_id=batch.id,
        req=CompanyExamBatchUpdate(name="Đợt Đã Được Đổi Tên"),
    )
    assert updated.name == "Đợt Đã Được Đổi Tên"

    # Hủy đợt
    cancelled = service.cancel_exam_batch(actor_id=comp.account_id or "admin", company_id=comp.id, batch_id=batch.id)
    assert cancelled.status == "CANCELLED"


def test_lock_and_unlock_exam_batch(db):
    """Test chức năng Khóa và Mở lại đợt khám (kèm lý do mở lại) và gửi thông báo cho bệnh nhân."""
    service = PatientService(db)
    comp = db.query(Company).filter(Company.code == "DN-FPT-01").first()
    reg = db.query(CompanyPackageRegistration).filter(CompanyPackageRegistration.company_id == comp.id).first()

    # Tạo đợt mới để test khóa/mở
    batch = service.create_exam_batch(
        actor_id=comp.account_id or "admin",
        company_id=comp.id,
        req=CompanyExamBatchCreate(
            name="Đợt Khám Test Khóa Mở",
            company_package_registration_id=reg.id,
            start_date=date.today() + timedelta(days=15),
            end_date=date.today() + timedelta(days=20),
        ),
    )
    assert batch.is_locked is False

    # 1. Khóa đợt khám
    locked_batch = service.lock_exam_batch(actor_id=comp.account_id or "admin", company_id=comp.id, batch_id=batch.id)
    assert locked_batch.is_locked is True
    assert locked_batch.locked_at is not None

    # 2. Cố gắng thêm nhân viên khi đang khóa -> phải ném ngoại lệ
    patients = db.query(Patient).filter(Patient.company_id == comp.id, Patient.company_join_status == "DA_THAM_GIA").all()
    with pytest.raises(AppException) as exc_info:
        service.assign_patients_to_batch(
            actor_id=comp.account_id or "admin",
            company_id=comp.id,
            batch_id=batch.id,
            req=BatchAssignPatientsRequest(patient_ids=[patients[0].id]),
        )
    assert "bị khóa" in exc_info.value.message

    # 3. Cố gắng sửa đợt khi đang khóa -> phải ném ngoại lệ
    with pytest.raises(AppException) as exc_info:
        service.update_exam_batch(
            actor_id=comp.account_id or "admin",
            company_id=comp.id,
            batch_id=batch.id,
            req=CompanyExamBatchUpdate(name="Đổi tên khi khóa"),
        )
    assert "bị khóa" in exc_info.value.message

    # 4. Mở lại đợt khám với lý do hợp lệ
    req_unlock = CompanyBatchUnlockRequest(unlock_reason="Bổ sung danh sách nhân viên mới gia nhập phòng kỹ thuật")
    unlocked_batch = service.unlock_exam_batch(
        actor_id=comp.account_id or "admin",
        company_id=comp.id,
        batch_id=batch.id,
        req=req_unlock,
    )
    assert unlocked_batch.is_locked is False
    assert unlocked_batch.unlock_reason == "Bổ sung danh sách nhân viên mới gia nhập phòng kỹ thuật"
    assert unlocked_batch.unlocked_at is not None

    # 5. Gán nhân viên sau khi mở lại thành công -> kiểm tra tạo thông báo cho tài khoản bệnh nhân
    assigned = service.assign_patients_to_batch(
        actor_id=comp.account_id or "admin",
        company_id=comp.id,
        batch_id=batch.id,
        req=BatchAssignPatientsRequest(patient_ids=[patients[0].id]),
    )
    assert len(assigned) >= 1

    # Kiểm tra bệnh nhân nhận được thông báo
    if patients[0].account_id:
        notifs = service.list_notifications(account_id=patients[0].account_id)
        assert len(notifs) >= 1
        assert "Đợt Khám Test Khóa Mở" in notifs[0].content


def test_patient_owner_profile_uniqueness(db):
    """Test nguyên tắc 1 tài khoản chỉ có duy nhất 1 hồ sơ chính chủ."""
    service = PatientService(db)
    account = db.query(Account).filter(Account.username == "patient").first()
    assert account is not None

    # Lấy profile chính chủ
    owner_profile = service.get_profile(account.id)
    assert owner_profile is not None
    assert owner_profile.is_account_owner is True

    # Tạo thêm hồ sơ người thân cho tài khoản này
    from app.schemas.patient import PatientProfileCreate
    relative_profile = service.create_profile(
        account_id=account.id,
        req=PatientProfileCreate(
            full_name="Người Thân Test",
            date_of_birth=date(1995, 5, 20),
            gender="FEMALE",
            phone_number="0911223344",
        ),
    )
    assert relative_profile.is_account_owner is False

    # Gọi lại get_profile -> vẫn phải trả về đúng hồ sơ chính chủ, không bị hồ sơ người thân ghi đè
    resolved_profile = service.get_profile(account.id)
    assert resolved_profile.id == owner_profile.id
    assert resolved_profile.is_account_owner is True


def test_overlapping_batch_requires_reason_and_blocks_duplicate_employee_assignment(db_session):
    """Đợt trùng thời gian phải có lý do và không được gán trùng nhân viên giữa các đợt giao lịch."""
    now = get_utc_now()
    company = Company(
        id="company-overlap-rules",
        account_id="acc-admin-01",
        code="COMPANY-OVERLAP-RULES",
        name="Công ty kiểm thử trùng lịch",
        tax_code="012345678999",
    )
    package = Package(
        id="package-overlap-rules",
        code="PACKAGE-OVERLAP-RULES",
        name="Gói khám doanh nghiệp",
        package_type="ENTERPRISE",
    )
    reg = CompanyPackageRegistration(
        id="reg-overlap-rules",
        company_id=company.id,
        package_id=package.id,
        target_group="Nhân viên",
        quantity_registered=20,
        valid_from=now,
        valid_to=now + timedelta(days=30),
    )
    p1 = Patient(
        id="pat-overlap-1",
        patient_code="BN-OVL-01",
        full_name="Nhân viên Một",
        date_of_birth=date(1992, 1, 1),
        gender="MALE",
        phone_number="0901111101",
        company_id=company.id,
        company_join_status="DA_THAM_GIA",
    )
    p2 = Patient(
        id="pat-overlap-2",
        patient_code="BN-OVL-02",
        full_name="Nhân viên Hai",
        date_of_birth=date(1993, 2, 2),
        gender="FEMALE",
        phone_number="0901111102",
        company_id=company.id,
        company_join_status="DA_THAM_GIA",
    )
    db_session.add_all([company, package, reg, p1, p2])
    db_session.commit()

    service = PatientService(db_session)
    start_d = date.today() + timedelta(days=10)
    end_d = start_d + timedelta(days=5)
    actor_id = "acc-admin-01"

    batch_a = service.create_exam_batch(
        actor_id=actor_id,
        company_id=company.id,
        req=CompanyExamBatchCreate(
            name="Đợt A Gốc",
            company_package_registration_id=reg.id,
            start_date=start_d,
            end_date=end_d,
            max_quantity=10,
        ),
    )
    assert batch_a.status == "CONFIRMED"
    assert batch_a.max_quantity == 10

    # Tạo đợt B trùng lịch nhưng không nhập lý do -> bị chặn
    with pytest.raises(AppException) as exc_reason:
        service.create_exam_batch(
            actor_id=actor_id,
            company_id=company.id,
            req=CompanyExamBatchCreate(
                name="Đợt B Trùng Không Lý Do",
                company_package_registration_id=reg.id,
                start_date=start_d + timedelta(days=1),
                end_date=end_d + timedelta(days=1),
                max_quantity=10,
            ),
        )
    assert exc_reason.value.code == "BATCH_DATE_OVERLAP"
    assert exc_reason.value.status_code == 409

    # Tạo đợt B trùng lịch có lý do >= 5 ký tự -> thành công, lưu overlap_reason
    batch_b = service.create_exam_batch(
        actor_id=actor_id,
        company_id=company.id,
        req=CompanyExamBatchCreate(
            name="Đợt B Trùng Có Lý Do",
            company_package_registration_id=reg.id,
            start_date=start_d + timedelta(days=1),
            end_date=end_d + timedelta(days=1),
            max_quantity=10,
            overlap_reason="Chia thêm ca khám cho khối sản xuất",
        ),
    )
    assert batch_b.overlap_reason == "Chia thêm ca khám cho khối sản xuất"

    # Gán nhân viên 1 vào đợt A thành công, gán cùng nhân viên 1 vào đợt B cùng gói -> bị chặn
    service.assign_patients_to_batch(
        actor_id=actor_id,
        company_id=company.id,
        batch_id=batch_a.id,
        req=BatchAssignPatientsRequest(patient_ids=[p1.id]),
    )
    with pytest.raises(AppException) as exc_assign:
        service.assign_patients_to_batch(
            actor_id=actor_id,
            company_id=company.id,
            batch_id=batch_b.id,
            req=BatchAssignPatientsRequest(patient_ids=[p1.id]),
        )
    assert exc_assign.value.code == "EMPLOYEE_ALREADY_ASSIGNED_TO_PACKAGE"
    assert exc_assign.value.status_code == 409

    # Gán nhân viên 2 (chưa thuộc đợt A) vào đợt B -> thành công
    assigned_b = service.assign_patients_to_batch(
        actor_id=actor_id,
        company_id=company.id,
        batch_id=batch_b.id,
        req=BatchAssignPatientsRequest(patient_ids=[p2.id]),
    )
    assert any(item.patient_id == p2.id for item in assigned_b)

