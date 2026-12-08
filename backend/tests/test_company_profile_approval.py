import pytest

from app.api.v1.admin_router import demo_approve_company_profile_change_request
from app.core.config import settings
from app.core.exceptions import AppException, PermissionDenied
from app.models.clinical import Notification
from app.models.customer import Company
from app.schemas.patient import (
    CompanyProfileChangeRejectRequest,
    CompanyProfileUpdateRequest,
)
from app.services.patient_service import PatientService


@pytest.fixture
def company(db_session):
    item = Company(
        id="company-profile-approval",
        account_id="acc-admin-01",
        code="COMPANY-PROFILE-APPROVAL",
        name="Công ty kiểm thử duyệt",
        tax_code="123456789",
        contact_person="Đại diện cũ",
        phone_number="0900000000",
        email="old@example.com",
        address="Địa chỉ cũ",
    )
    db_session.add(item)
    db_session.commit()
    return item


def test_company_profile_changes_apply_only_after_admin_approval(db_session, company):
    service = PatientService(db_session)

    request = service.update_company_profile(
        actor_id=company.account_id,
        company_id=company.id,
        req=CompanyProfileUpdateRequest(
            contact_person="Đại diện mới",
            phone_number="0911111111",
            email="new@example.com",
            address="Địa chỉ mới",
        ),
    )

    assert request.status == "PENDING_APPROVAL"
    assert company.contact_person == "Đại diện cũ"
    assert company.phone_number == "0900000000"
    with pytest.raises(AppException) as exc_info:
        service.update_company_profile(
            actor_id=company.account_id,
            company_id=company.id,
            req=CompanyProfileUpdateRequest(contact_person="Đại diện khác"),
        )
    assert exc_info.value.status_code == 409

    updated_company = service.approve_company_profile_change_request(
        admin_id="acc-admin-01",
        request_id=request.id,
    )

    assert updated_company.contact_person == "Đại diện mới"
    assert updated_company.phone_number == "0911111111"
    assert updated_company.email == "new@example.com"
    assert updated_company.address == "Địa chỉ mới"
    notification = (
        db_session.query(Notification)
        .filter(
            Notification.recipient_account_id == company.account_id,
            Notification.notification_type == "COMPANY_PROFILE_CHANGE_APPROVED",
        )
        .one()
    )
    assert "đã duyệt" in notification.content


def test_rejected_company_profile_change_can_be_resubmitted(db_session, company):
    service = PatientService(db_session)
    request = service.update_company_profile(
        actor_id=company.account_id,
        company_id=company.id,
        req=CompanyProfileUpdateRequest(contact_person="Đại diện thay thế"),
    )

    rejected = service.reject_company_profile_change_request(
        admin_id="acc-admin-01",
        request_id=request.id,
        req=CompanyProfileChangeRejectRequest(rejection_reason="Vui lòng bổ sung hồ sơ xác minh."),
    )

    assert rejected.status == "REJECTED"
    assert rejected.rejection_reason == "Vui lòng bổ sung hồ sơ xác minh."
    assert company.contact_person == "Đại diện cũ"

    next_request = service.update_company_profile(
        actor_id=company.account_id,
        company_id=company.id,
        req=CompanyProfileUpdateRequest(contact_person="Đại diện đã xác minh"),
    )
    assert next_request.status == "PENDING_APPROVAL"


def test_demo_approval_endpoint_is_disabled_outside_demo_mode(db_session, monkeypatch):
    monkeypatch.setattr(settings, "DEMO_MODE", False)

    with pytest.raises(PermissionDenied):
        demo_approve_company_profile_change_request(
            request_id="not-used",
            payload={"sub": "acc-admin-01", "role": "ADMIN"},
            db=db_session,
        )
