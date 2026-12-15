"""Kiểm tra vòng đời gói doanh nghiệp, giá và ngừng hoạt động phòng."""

from datetime import UTC, datetime, timedelta

import pytest
from pydantic import ValidationError
from test_admin import ADMIN, seed_package

from app.core.exceptions import ConstraintViolation
from app.models import (
    Company,
    CompanyPackageRegistration,
    ServicePoint,
    SystemLog,
    Visit,
    VisitProgress,
)
from app.schemas.admin import PackageWrite, RegistrationWrite, ServicePointWrite
from app.services.admin_service import AdminService


@pytest.mark.parametrize("price", [0, -1, float("inf"), float("nan")])
def test_package_price_must_be_positive(price):
    with pytest.raises(ValidationError):
        PackageWrite(
            kind="packages",
            code="P",
            name="Gói",
            package_type="ENTERPRISE",
            base_price=price,
            package_tier_id="tier",
            service_ids=["s"],
        )


@pytest.mark.parametrize("days", [-2, 0, 2])
def test_registration_edit_uses_original_start(db_session, monkeypatch, days):
    now = datetime(2026, 12, 1, tzinfo=UTC)
    monkeypatch.setattr("app.services.admin_service.get_utc_now", lambda: now)
    seed_package(db_session)
    db_session.add(Company(id="c", code="C", name="Công ty mẫu", tax_code="9900000001"))
    row = CompanyPackageRegistration(
        id="r",
        company_id="c",
        package_id="pkg-demo",
        target_group="Nhân viên",
        quantity_registered=10,
        valid_from=now + timedelta(days=days),
        valid_to=now + timedelta(days=days + 1),
    )
    db_session.add(row)
    db_session.commit()
    request = RegistrationWrite(
        kind="registrations",
        company_id="c",
        package_id="pkg-demo",
        target_group="Nhóm mới",
        quantity_registered=20,
        valid_from=now + timedelta(days=5),
        valid_to=now + timedelta(days=6),
    )
    service = AdminService(db_session)
    if days <= 0:
        with pytest.raises(ConstraintViolation, match="không thể chỉnh sửa"):
            service.save_catalog("registrations", request, "acc-manager-01", "r")
        assert db_session.get(CompanyPackageRegistration, "r").quantity_registered == 10
        assert db_session.query(SystemLog).count() == 0
    else:
        service.save_catalog("registrations", request, "acc-manager-01", "r")
        audit = db_session.query(SystemLog).one().details
        assert audit["before"]["quantity_registered"] == 10
        assert audit["after"]["quantity_registered"] == 20


def point_request():
    return ServicePointWrite(
        kind="service-points",
        code="SP-INT",
        name="Phòng Khám Nội",
        resource_count=1,
        queue_capacity=20,
        status="DISABLED",
        change_reason="Tạm ngừng để bảo trì phòng",
    )


def test_can_disable_referenced_room_without_patients(db_session):
    AdminService(db_session).save_catalog(
        "service-points", point_request(), ADMIN, "sp-internal"
    )
    assert db_session.get(ServicePoint, "sp-internal").status == "DISABLED"
    assert db_session.query(SystemLog).one().details["after"]["status"] == "DISABLED"


@pytest.mark.parametrize("status", ["WAITING", "IN_PROGRESS"])
def test_cannot_disable_room_with_patients(db_session, status):
    db_session.add(
        Visit(
            id="v",
            visit_code="V",
            patient_id="pat-01",
            visit_type="PACKAGE",
            queue_number=1,
            status="IN_PROGRESS",
        )
    )
    db_session.flush()
    db_session.add(
        VisitProgress(
            visit_id="v",
            exam_service_id="es-kham-noi",
            service_point_id="sp-internal",
            status=status,
        )
    )
    db_session.commit()
    with pytest.raises(ConstraintViolation):
        AdminService(db_session).save_catalog(
            "service-points", point_request(), ADMIN, "sp-internal"
        )
    assert db_session.get(ServicePoint, "sp-internal").status == "ACTIVE"


def test_room_disable_rejects_missing_reason(db_session):
    request = point_request().model_copy(update={"change_reason": None})
    with pytest.raises(ConstraintViolation, match="lý do"):
        AdminService(db_session).save_catalog(
            "service-points", request, ADMIN, "sp-internal"
        )
    assert db_session.get(ServicePoint, "sp-internal").status == "ACTIVE"
    assert db_session.query(SystemLog).count() == 0
