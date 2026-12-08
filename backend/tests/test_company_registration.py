import pytest

from app.core.exceptions import AppException
from app.schemas.auth import LoginRequest
from app.schemas.patient import CompanyRegistrationRequest
from app.services.auth_service import AuthService
from app.services.patient_service import PatientService


def test_company_account_can_login_only_after_hospital_approval(db_session):
    patient_service = PatientService(db_session)
    auth_service = AuthService(db_session)
    registration = patient_service.register_company(
        CompanyRegistrationRequest(
            username="demo_enterprise_account",
            password="Enterprise@123",
            full_name="Nguyễn Văn Đại diện",
            phone_number="0912345678",
            email="contact@example.com",
            company_name="Công ty Demo",
            tax_code="1234567890",
            company_address="123 Đường Demo, Thành phố Hồ Chí Minh",
        )
    )

    pending = patient_service.list_pending_company_registrations()
    assert any(item["account_id"] == registration["account_id"] for item in pending)
    with pytest.raises(AppException) as exc_info:
        auth_service.authenticate_user(
            LoginRequest(username=registration["username"], password="Enterprise@123")
        )
    assert exc_info.value.code == "ACCOUNT_PENDING_APPROVAL"

    approved = patient_service.approve_company_registration(
        admin_id="acc-admin-01",
        account_id=registration["account_id"],
    )
    session = auth_service.authenticate_user(
        LoginRequest(username=registration["username"], password="Enterprise@123")
    )

    assert approved["status"] == "ACTIVE"
    assert session.username == registration["username"]
    assert session.role == "PATIENT"
