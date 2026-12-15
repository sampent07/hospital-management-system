"""Luồng doanh nghiệp đăng ký tài khoản và chờ Admin duyệt."""

import pytest

from app.core.exceptions import AppException
from app.models import Company
from app.schemas.admin import CompanyAccountWrite, ProfileReview
from app.schemas.auth import LoginRequest
from app.services.auth_service import AuthService
from app.services.company_account_service import CompanyAccountService


def test_company_account_can_login_only_after_hospital_approval(db_session):
    accounts = CompanyAccountService(db_session)
    auth = AuthService(db_session)
    request = accounts.register(CompanyAccountWrite(
        username="demo_enterprise_account", password="Enterprise@123",
        name="Công ty Demo", tax_code="1234567890",
        contact_person="Người đại diện mẫu", phone_number="0912345678",
        email="contact@example.com", address="123 Đường Demo",
    ))
    assert request["status"] == "PENDING"
    assert db_session.query(Company).count() == 0
    with pytest.raises(AppException) as exc_info:
        auth.authenticate_user(LoginRequest(username="demo_enterprise_account", password="Enterprise@123"))
    assert exc_info.value.code == "COMPANY_ACCOUNT_PENDING"

    accounts.review(request["id"], ProfileReview(decision="APPROVED", review_note="Hồ sơ hợp lệ"), "acc-admin-01")
    session = auth.authenticate_user(LoginRequest(username="demo_enterprise_account", password="Enterprise@123"))
    assert session.username == "demo_enterprise_account"
    assert session.role == "COMPANY"
    assert accounts.profile(session.account_id)["company"]["id"] is not None
