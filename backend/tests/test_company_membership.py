from datetime import date
import pytest
from app.core.exceptions import AppException, ResourceNotFound
from app.core.security import get_password_hash
from app.models.account import Account
from app.models.customer import Company, Patient, HealthSummary
from app.schemas.patient import (
    CompanyJoinRequest,
    CompanyConsentUpdateRequest,
    CompanyMemberProxyCreateRequest,
    HealthSummaryCreateRequest,
)
from app.services.patient_service import PatientService


def create_mock_patient(db_session, account_id: str, patient_id: str, username: str) -> Account:
    acc = Account(
        id=account_id,
        username=username,
        hashed_password=get_password_hash("Test@1234"),
        full_name="Nguyễn Văn Nhân Viên",
        role="PATIENT",
        status="ACTIVE",
    )
    pat = Patient(
        id=patient_id,
        account_id=account_id,
        patient_code=f"BN-{username.upper()}",
        full_name=acc.full_name,
        date_of_birth=date(1992, 4, 15),
        gender="MALE",
        phone_number="0987654321",
    )
    db_session.add_all([acc, pat])
    db_session.commit()
    return acc


def test_list_companies(db_session):
    service = PatientService(db_session)
    comp = Company(
        id="comp-test-01",
        code="DN-TEST",
        name="Công ty Công nghệ Test",
        tax_code="0123456789",
        status="ACTIVE",
    )
    db_session.add(comp)
    db_session.commit()

    companies = service.list_companies()
    assert any(c.code == "DN-TEST" for c in companies)


def test_request_join_company_and_consent(db_session):
    patient_account = create_mock_patient(db_session, "acc-join-01", "pat-join-01", "nv_join01")
    service = PatientService(db_session)
    comp = Company(
        id="comp-test-02",
        code="DN-TEST-02",
        name="Công ty TNHH Phần mềm ABC",
        tax_code="9876543210",
        status="ACTIVE",
    )
    db_session.add(comp)
    db_session.commit()

    # Bệnh nhân xin gia nhập
    profile = service.request_join_company(
        account_id=patient_account.id,
        patient_id=None,
        req=CompanyJoinRequest(company_id="comp-test-02", consent_share_health=True),
    )
    assert profile.company_id == "comp-test-02"
    assert profile.company_join_status == "CHO_DUYET"
    assert profile.is_health_share_consented is True

    # Doanh nghiệp duyệt
    service.approve_company_member(
        actor_id="admin-actor",
        company_id="comp-test-02",
        patient_id=profile.id,
    )
    approved_profile = service.get_profile(patient_account.id)
    assert approved_profile.company_join_status == "DA_THAM_GIA"

    # Bệnh nhân tắt quyền chia sẻ
    updated_profile = service.update_company_health_share_consent(
        account_id=patient_account.id,
        patient_id=None,
        req=CompanyConsentUpdateRequest(is_health_share_consented=False),
    )
    assert updated_profile.is_health_share_consented is False


def test_proxy_company_member_privacy_rule(db_session):
    """Doanh nghiệp tạo hộ nhân viên: bắt buộc DongYChiaSeSucKhoe = False."""
    service = PatientService(db_session)
    comp = Company(
        id="comp-test-03",
        code="DN-PROXY",
        name="Công ty Cơ khí Xây dựng",
        tax_code="1122334455",
        status="ACTIVE",
    )
    db_session.add(comp)
    db_session.commit()

    proxy_member = service.create_proxy_company_member(
        actor_id="admin-actor",
        company_id="comp-test-03",
        req=CompanyMemberProxyCreateRequest(
            full_name="Nguyễn Văn Proxy",
            date_of_birth=date(1995, 1, 1),
            gender="MALE",
            phone_number="0987999888",
        ),
    )

    assert proxy_member.company_id == "comp-test-03"
    assert proxy_member.company_join_status == "DA_THAM_GIA"
    assert proxy_member.is_health_share_consented is False
    assert proxy_member.creator_type == "COMPANY"

    # Kiểm tra Doanh nghiệp xem tóm tắt: nhân viên chưa đồng ý chia sẻ -> KHÔNG hiển thị
    service.publish_health_summary(
        actor_id="doctor-actor",
        req=HealthSummaryCreateRequest(
            patient_id=proxy_member.id,
            company_id="comp-test-03",
            health_classification="LOAI_1",
            general_notes="Sức khỏe rất tốt",
        ),
    )

    summaries = service.get_company_health_summaries("comp-test-03")
    assert not any(s.patient_id == proxy_member.id for s in summaries), "Doanh nghiệp không được xem khi chưa đồng ý"


def test_company_health_summary_privacy_filter(db_session):
    """Doanh nghiệp CHỈ xem được tóm tắt khi nhân viên DA_THAM_GIA và DongYChiaSeSucKhoe = True."""
    patient_account = create_mock_patient(db_session, "acc-health-01", "pat-health-01", "nv_health01")
    service = PatientService(db_session)
    comp = Company(
        id="comp-test-04",
        code="DN-HEALTH",
        name="Doanh nghiệp Hóa mỹ phẩm",
        tax_code="5544332211",
        status="ACTIVE",
    )
    db_session.add(comp)
    db_session.commit()

    # Nhân viên gia nhập và đồng ý
    profile = service.request_join_company(
        account_id=patient_account.id,
        patient_id=None,
        req=CompanyJoinRequest(company_id="comp-test-04", consent_share_health=True),
    )
    service.approve_company_member("admin-actor", "comp-test-04", profile.id)

    # Bác sĩ công bố tóm tắt sức khỏe
    service.publish_health_summary(
        actor_id="doctor-actor",
        req=HealthSummaryCreateRequest(
            patient_id=profile.id,
            company_id="comp-test-04",
            health_classification="LOAI_2",
            need_specialist_exam=True,
            general_notes="Khám chuyên khoa mắt",
        ),
    )

    # Doanh nghiệp xem được
    summaries = service.get_company_health_summaries("comp-test-04")
    assert any(s.patient_id == profile.id for s in summaries)

    # Bệnh nhân rút quyền chia sẻ -> Doanh nghiệp lập tức không xem được nữa
    service.update_company_health_share_consent(
        account_id=patient_account.id,
        patient_id=None,
        req=CompanyConsentUpdateRequest(is_health_share_consented=False),
    )
    summaries_after = service.get_company_health_summaries("comp-test-04")
    assert not any(s.patient_id == profile.id for s in summaries_after)

