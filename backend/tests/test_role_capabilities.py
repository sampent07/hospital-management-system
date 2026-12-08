import pytest

from app.core.permissions import ROLE_PERMISSIONS
from app.core.exceptions import AppException, ConstraintViolation
from app.models.account import Account
from app.schemas.authorization import AuthorizationCreate
from app.schemas.visit import VisitCreateRequest
from app.services.authorization_service import AuthorizationService
from app.services.visit_service import VisitService


def test_doctor_and_coordinator_permissions_match_staff_boundary():
    """Bác sĩ có quyền chỉ định; Thư ký chỉ có quyền vận hành và hỗ trợ."""
    assert "service_order:create" in ROLE_PERMISSIONS["DOCTOR"]
    assert "service_order:create" not in ROLE_PERMISSIONS["COORDINATOR"]
    assert "clinical:diagnose" in ROLE_PERMISSIONS["DOCTOR"]
    assert "clinical:diagnose" not in ROLE_PERMISSIONS["COORDINATOR"]
    assert "progress:update_status" in ROLE_PERMISSIONS["COORDINATOR"]
    assert "route:support_recalc" in ROLE_PERMISSIONS["COORDINATOR"]


def test_authorization_requires_active_doctor_and_coordinator(db_session):
    """Ủy quyền chỉ được tạo giữa hai tài khoản nhân viên đúng vai trò."""
    coordinator = Account(
        id="acc-coordinator-role-test",
        username="coordinator-role-test",
        hashed_password="hash",
        full_name="Thư ký kiểm thử",
        role="COORDINATOR",
        status="ACTIVE",
    )
    db_session.add(coordinator)
    db_session.commit()

    service = AuthorizationService(db_session)
    req = AuthorizationCreate(
        coordinator_id=coordinator.id,
        scope="Hỗ trợ tiếp nhận",
    )
    created = service.create_authorization("acc-doctor-01", req)
    assert created.status == "PENDING"

    with pytest.raises(AppException) as exc_info:
        service.create_authorization("acc-admin-01", req)
    assert exc_info.value.code == "INVALID_DOCTOR"


def test_visit_validation_rejects_inconsistent_visit_type(db_session):
    """Không cho tạo lượt khám theo gói hoặc chỉ định với dữ liệu mâu thuẫn."""
    service = VisitService(db_session)

    with pytest.raises(ConstraintViolation):
        service.create_visit(
            VisitCreateRequest(patient_id="pat-01", visit_type="PACKAGE"),
            creator_id="acc-coordinator-role-test",
        )

