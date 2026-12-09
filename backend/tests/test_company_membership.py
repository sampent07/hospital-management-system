import hashlib
from datetime import date, timedelta

import pytest

from app.core.database import get_utc_now
from app.core.exceptions import AppException, ResourceNotFound
from app.core.security import get_password_hash
from app.models.account import Account
from app.models.clinical import Notification
from app.models.customer import Company, CompanyJoinCode, HealthSummary, Patient
from app.schemas.patient import (
    CompanyConsentUpdateRequest,
    CompanyJoinRequest,
    CompanyMemberProxyCreateRequest,
    CompanyMemberRejectRequest,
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


def test_join_request_requires_profile_linked_to_current_account(db_session):
    patient_account = create_mock_patient(db_session, "acc-unlinked-01", "pat-unlinked-owner-01", "nv_unlinked01")
    comp = Company(
        id="comp-unlinked-01",
        code="DN-UNLINKED-01",
        name="Công ty kiểm tra liên kết",
        tax_code="0102030411",
        status="ACTIVE",
    )
    unlinked_profile = Patient(
        id="pat-unlinked-02",
        account_id=None,
        patient_code="BN-UNLINKED-02",
        full_name="Hồ sơ chưa liên kết",
        date_of_birth=date(1990, 1, 1),
        gender="MALE",
        phone_number="0987000000",
    )
    db_session.add_all([comp, unlinked_profile])
    db_session.commit()
    service = PatientService(db_session)
    join_code = service.create_company_join_code("acc-admin-01", comp.id)

    with pytest.raises(AppException) as exc_info:
        service.request_join_company(
            account_id=patient_account.id,
            patient_id=unlinked_profile.id,
            req=CompanyJoinRequest(company_id=comp.id, invite_code=join_code.code),
        )

    assert exc_info.value.code == "PATIENT_PROFILE_NOT_LINKED"
    assert unlinked_profile.company_id is None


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
    join_code = service.create_company_join_code("acc-admin-01", comp.id)
    profile = service.request_join_company(
        account_id=patient_account.id,
        patient_id=None,
        req=CompanyJoinRequest(
            company_id="comp-test-02",
            invite_code=join_code.code,
            consent_share_health=True,
        ),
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
    approval_notification = db_session.query(Notification).filter(
        Notification.recipient_account_id == patient_account.id,
        Notification.notification_type == "COMPANY_MEMBER_APPROVED",
    ).one()
    assert "đã được duyệt" in approval_notification.content
    assert approval_notification.channel == "IN_APP"
    assert approval_notification.is_read is False
    assert any(
        notification.id == approval_notification.id
        for notification in service.list_notifications(patient_account.id)
    )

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
        req=CompanyJoinRequest(
            company_id="comp-test-04",
            invite_code=service.create_company_join_code("acc-admin-01", "comp-test-04").code,
            consent_share_health=True,
        ),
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


def test_reject_company_member_sends_in_app_notification_with_reason(db_session):
    patient_account = create_mock_patient(db_session, "acc-reject-01", "pat-reject-01", "nv_reject01")
    service = PatientService(db_session)
    comp = Company(
        id="comp-reject-01",
        code="DN-REJECT-01",
        name="Công ty từ chối",
        tax_code="0102030410",
        status="ACTIVE",
    )
    db_session.add(comp)
    db_session.commit()
    profile = service.request_join_company(
        account_id=patient_account.id,
        patient_id=None,
        req=CompanyJoinRequest(
            company_id=comp.id,
            invite_code=service.create_company_join_code("acc-admin-01", comp.id).code,
        ),
    )

    service.reject_company_member(
        actor_id="admin-actor",
        company_id=comp.id,
        patient_id=profile.id,
        req=CompanyMemberRejectRequest(rejection_reason="Mã nhân viên không khớp."),
    )

    rejected_profile = service.get_profile(patient_account.id)
    assert rejected_profile.company_join_status == "TU_CHOI"
    assert rejected_profile.company_id is None
    assert rejected_profile.rejection_reason == "Mã nhân viên không khớp."
    rejection_notification = db_session.query(Notification).filter(
        Notification.recipient_account_id == patient_account.id,
        Notification.notification_type == "COMPANY_MEMBER_REJECTED",
    ).one()
    assert "đã bị từ chối" in rejection_notification.content
    assert "Mã nhân viên không khớp." in rejection_notification.content
    assert rejection_notification.channel == "IN_APP"
    assert rejection_notification.is_read is False
    assert any(
        notification.id == rejection_notification.id
        for notification in service.list_notifications(patient_account.id)
    )


def test_list_notifications_backfills_existing_rejection_once(db_session):
    patient_account = create_mock_patient(db_session, "acc-reject-backfill", "pat-reject-backfill", "nv_reject_backfill")
    patient = db_session.query(Patient).filter(Patient.id == "pat-reject-backfill").one()
    patient.company_join_status = "TU_CHOI"
    patient.rejection_reason = "Thông tin nhân viên không khớp."
    db_session.commit()
    service = PatientService(db_session)

    notifications = service.list_notifications(patient_account.id)
    service.list_notifications(patient_account.id)

    rejection_notifications = [
        notification
        for notification in notifications
        if notification.notification_type == "COMPANY_MEMBER_REJECTED"
    ]
    assert len(rejection_notifications) == 1
    assert "đã bị từ chối" in rejection_notifications[0].content
    assert "Thông tin nhân viên không khớp." in rejection_notifications[0].content
    assert rejection_notifications[0].channel == "IN_APP"
    assert db_session.query(Notification).filter(
        Notification.recipient_account_id == patient_account.id,
        Notification.notification_type == "COMPANY_MEMBER_REJECTED",
    ).count() == 1


def test_mark_all_notifications_as_read_only_updates_current_account(db_session):
    account = create_mock_patient(db_session, "acc-read-all-01", "pat-read-all-01", "nv_read_all01")
    other_account = create_mock_patient(
        db_session,
        "acc-read-all-02",
        "pat-read-all-02",
        "nv_read_all02",
    )
    db_session.add_all(
        [
            Notification(
                recipient_account_id=account.id,
                notification_type="COMPANY_BATCH_APPROVED",
                content="Đợt khám đã được duyệt.",
                channel="IN_APP",
                status="SENT",
                is_read=False,
            ),
            Notification(
                recipient_account_id=account.id,
                notification_type="COMPANY_MEMBER_APPROVED",
                content="Yêu cầu tham gia đã được duyệt.",
                channel="IN_APP",
                status="SENT",
                is_read=True,
            ),
            Notification(
                recipient_account_id=other_account.id,
                notification_type="COMPANY_BATCH_APPROVED",
                content="Thông báo của tài khoản khác.",
                channel="IN_APP",
                status="SENT",
                is_read=False,
            ),
        ]
    )
    db_session.commit()
    service = PatientService(db_session)

    updated_count = service.mark_all_notifications_as_read(account.id)

    assert updated_count == 1
    own_notifications = service.list_notifications(account.id)
    other_notifications = service.list_notifications(other_account.id)
    assert all(notification.is_read for notification in own_notifications)
    assert any(not notification.is_read for notification in other_notifications)


def test_company_join_code_is_hashed_and_expires_after_ten_minutes(db_session):
    service = PatientService(db_session)
    comp = Company(
        id="comp-code-01",
        code="DN-CODE-01",
        name="Công ty tạo mã",
        tax_code="0102030405",
        status="ACTIVE",
    )
    db_session.add(comp)
    db_session.commit()

    before = get_utc_now()
    result = service.create_company_join_code("acc-admin-01", comp.id)
    after = get_utc_now()
    stored = db_session.query(CompanyJoinCode).filter(
        CompanyJoinCode.company_id == comp.id,
    ).one()

    assert len(result.code) == 16
    assert stored.code_hash == hashlib.sha256(result.code.encode("ascii")).hexdigest()
    assert stored.code_hash != result.code
    assert 599 <= (result.expires_at - before).total_seconds() <= 601
    assert 599 <= (result.expires_at - after).total_seconds() <= 601


def test_company_join_code_can_only_be_used_once(db_session):
    first_account = create_mock_patient(db_session, "acc-code-use-01", "pat-code-use-01", "nv_code01")
    second_account = create_mock_patient(db_session, "acc-code-use-02", "pat-code-use-02", "nv_code02")
    service = PatientService(db_session)
    comp = Company(
        id="comp-code-02",
        code="DN-CODE-02",
        name="Công ty mã một lần",
        tax_code="0102030406",
        status="ACTIVE",
    )
    db_session.add(comp)
    db_session.commit()
    join_code = service.create_company_join_code("acc-admin-01", comp.id).code

    first_profile = service.request_join_company(
        account_id=first_account.id,
        patient_id=None,
        req=CompanyJoinRequest(company_id=comp.id, invite_code=join_code),
    )

    with pytest.raises(AppException) as same_patient_exc:
        service.request_join_company(
            account_id=first_account.id,
            patient_id=None,
            req=CompanyJoinRequest(company_id=comp.id, invite_code=join_code),
        )

    with pytest.raises(AppException) as exc:
        service.request_join_company(
            account_id=second_account.id,
            patient_id=None,
            req=CompanyJoinRequest(company_id=comp.id, invite_code=join_code),
        )

    assert same_patient_exc.value.code == "COMPANY_JOIN_CODE_USED"
    assert exc.value.code == "COMPANY_JOIN_CODE_USED"
    assert first_profile.company_join_status == "CHO_DUYET"
    assert service.get_profile(second_account.id).company_id is None


def test_company_join_code_reports_expired_and_unknown_reasons(db_session):
    patient_account = create_mock_patient(db_session, "acc-code-exp-01", "pat-code-exp-01", "nv_code_exp")
    service = PatientService(db_session)
    comp = Company(
        id="comp-code-03",
        code="DN-CODE-03",
        name="Công ty mã hết hạn",
        tax_code="0102030407",
        status="ACTIVE",
    )
    db_session.add(comp)
    db_session.commit()
    expired_code = service.create_company_join_code("acc-admin-01", comp.id).code
    code_hash = hashlib.sha256(expired_code.encode("ascii")).hexdigest()
    db_session.query(CompanyJoinCode).filter(
        CompanyJoinCode.code_hash == code_hash,
    ).update({CompanyJoinCode.expires_at: get_utc_now() - timedelta(seconds=1)})
    db_session.commit()

    with pytest.raises(AppException) as expired_exc:
        service.request_join_company(
            account_id=patient_account.id,
            patient_id=None,
            req=CompanyJoinRequest(company_id=comp.id, invite_code=expired_code),
        )
    assert expired_exc.value.code == "COMPANY_JOIN_CODE_EXPIRED"
    assert service.get_profile(patient_account.id).company_id is None

    with pytest.raises(AppException) as missing_exc:
        service.request_join_company(
            account_id=patient_account.id,
            patient_id=None,
            req=CompanyJoinRequest(company_id=comp.id, invite_code="F" * 16),
        )
    assert missing_exc.value.code == "COMPANY_JOIN_CODE_NOT_FOUND"


def test_company_join_code_must_match_selected_company_without_being_consumed(db_session):
    patient_account = create_mock_patient(db_session, "acc-code-match-01", "pat-code-match-01", "nv_code_match")
    service = PatientService(db_session)
    companies = [
        Company(
            id="comp-code-match-01",
            code="DN-MATCH-01",
            name="Doanh nghiệp sở hữu mã",
            tax_code="0102030408",
            status="ACTIVE",
        ),
        Company(
            id="comp-code-match-02",
            code="DN-MATCH-02",
            name="Doanh nghiệp khác",
            tax_code="0102030409",
            status="ACTIVE",
        ),
    ]
    db_session.add_all(companies)
    db_session.commit()
    join_code = service.create_company_join_code("acc-admin-01", companies[0].id).code

    with pytest.raises(AppException) as exc:
        service.request_join_company(
            account_id=patient_account.id,
            patient_id=None,
            req=CompanyJoinRequest(company_id=companies[1].id, invite_code=join_code),
        )

    assert exc.value.code == "COMPANY_JOIN_CODE_INVALID"
    stored_code = db_session.query(CompanyJoinCode).filter(
        CompanyJoinCode.company_id == companies[0].id,
    ).one()
    assert stored_code.used_at is None

    joined_profile = service.request_join_company(
        account_id=patient_account.id,
        patient_id=None,
        req=CompanyJoinRequest(company_id=companies[0].id, invite_code=join_code),
    )
    assert joined_profile.company_id == companies[0].id
    assert joined_profile.company_join_status == "CHO_DUYET"

