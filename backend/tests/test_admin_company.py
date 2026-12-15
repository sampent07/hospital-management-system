"""Kiểm tra sửa doanh nghiệp, lịch sử trạng thái, xuất CSV và chuẩn hóa dữ liệu mẫu."""

import csv
import io
from datetime import UTC, datetime, timedelta

import pytest
from seed.admin_refinements import refine_admin_demo
from sqlalchemy.exc import IntegrityError
from test_admin import seed_package
from test_admin_revision import client as client  # noqa: PLC0414

from app.core.security import create_access_token
from app.models import (
    Account,
    Company,
    CompanyPackageRegistration,
    ExamService,
    SystemLog,
    Visit,
    VisitProgress,
)


def payload(**changes):
    return dict(
        kind="companies",
        code="TEST-COMPANY",
        name="Công ty mẫu Ánh Dương",
        tax_code="9900000091",
        email="contact@example.com",
        phone_number="0900000091",
        contact_person="Nguyễn Minh Anh",
        address="Địa chỉ mẫu",
        status="ACTIVE",
        **changes,
    )


def create_company(client):
    response = client.post("/admin/companies", json=payload())
    assert response.status_code == 201, response.text
    return response.json()["id"]


def test_company_edit_preserves_identity_and_contact_fields(client, db_session):
    company_id = create_company(client)
    update = {
        **payload(),
        "name": "Công ty mẫu Ánh Dương mới",
        "phone_number": "0900000012",
        "email": "new@example.com",
        "address": "Địa chỉ mẫu mới",
        "contact_person": "Trần An",
    }
    result = client.put(f"/admin/companies/{company_id}", json=update)
    assert result.status_code == 200
    for key in update.keys() - {"kind"}:
        assert result.json()[key] == update[key]
    assert result.json()["id"] == company_id
    assert (
        client.put(
            f"/admin/companies/{company_id}", json={**update, "code": "OTHER"}
        ).status_code
        == 400
    )
    assert (
        client.put(
            f"/admin/companies/{company_id}", json={**update, "id": "OTHER"}
        ).status_code
        == 422
    )
    assert db_session.get(Company, company_id).code == "TEST-COMPANY"


@pytest.mark.parametrize(
    "field,value",
    [("email", "not-email"), ("tax_code", "DEMO-TAX-4"), ("phone_number", "abc")],
)
def test_company_rejects_invalid_fields(client, field, value):
    result = client.post("/admin/companies", json={**payload(), field: value})
    assert result.status_code == 422
    assert any(error["loc"][-1] == field for error in result.json()["detail"])


def test_tax_correction_requires_confirmation_reason_and_current_value(
    client, db_session
):
    cid = create_company(client)
    update = {**payload(), "tax_code": "9900000092"}
    url = f"/admin/companies/{cid}"
    assert client.put(url, json=update).status_code == 400
    update.update(expected_tax_code="9900000091", tax_correction_confirmed=True)
    assert client.put(url, json=update).status_code == 400
    update["change_reason"] = "Đối chiếu hồ sơ mẫu, sửa lỗi nhập liệu cùng pháp nhân"
    assert client.put(url, json=update).status_code == 200
    correction = (
        db_session.query(SystemLog)
        .filter_by(action_type="COMPANY_TAX_CORRECTION")
        .one()
    )
    assert correction.actor_id == "acc-admin-01" and correction.created_at
    assert correction.details["before"] == "9900000091"
    assert correction.details["after"] == "9900000092"
    assert client.put(url, json={**update, "tax_code": "9900000093"}).status_code == 400
    second = client.post(
        "/admin/companies",
        json={**payload(), "code": "SECOND", "tax_code": "9900000094"},
    ).json()
    assert second["id"] != cid
    result = client.put(
        url,
        json={**update, "tax_code": "9900000094", "expected_tax_code": "9900000092"},
    )
    assert (
        result.status_code == 400 and "tax_code" in result.json()["details"]["fields"]
    )
    assert db_session.get(Company, cid).tax_code == "9900000092"


def test_tax_uniqueness_is_enforced_by_database(db_session):
    db_session.add_all(
        [
            Company(code="A", name="Mẫu A", tax_code="9900000091"),
            Company(code="B", name="Mẫu B", tax_code="9900000091"),
        ]
    )
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_disable_blocks_new_registration_preserves_existing_and_can_reactivate(
    client, db_session
):
    cid = create_company(client)
    seed_package(db_session)
    from app.models import Package

    db_session.get(Package, "pkg-demo").package_type = "ENTERPRISE"
    db_session.commit()
    registration = {
        "kind": "registrations",
        "company_id": cid,
        "package_id": "pkg-demo",
        "target_group": "Nhân viên mẫu",
        "quantity_registered": 200,
        "valid_from": "2026-01-01T00:00:00Z",
        "valid_to": "2027-01-01T00:00:00Z",
        "status": "ACTIVE",
    }
    result = client.post(
        "/admin/registrations",
        json=registration,
        headers={
            "Authorization": "Bearer "
            + create_access_token("acc-manager-01", "HOSPITAL_MANAGER")
        },
    )
    assert result.status_code == 201, result.text
    reg_id = result.json()["id"]
    db_session.add(
        Visit(
            visit_code="EXISTING",
            patient_id="pat-01",
            package_id="pkg-demo",
            company_registration_id=reg_id,
            queue_number=1,
            status="IN_PROGRESS",
        )
    )
    db_session.commit()
    url = f"/admin/companies/{cid}"
    assert client.put(url, json={**payload(), "status": "DISABLED"}).status_code == 400
    assert (
        client.put(
            url,
            json={
                **payload(),
                "status": "DISABLED",
                "change_reason": "Tạm dừng nhận đợt mới",
            },
        ).status_code
        == 200
    )
    assert (
        client.post(
            "/admin/registrations",
            json=registration,
            headers={
                "Authorization": "Bearer "
                + create_access_token("acc-manager-01", "HOSPITAL_MANAGER")
            },
        ).status_code
        == 400
    )
    assert db_session.get(CompanyPackageRegistration, reg_id).status == "ACTIVE"
    assert (
        db_session.query(Visit).filter_by(visit_code="EXISTING").one().status
        == "IN_PROGRESS"
    )
    assert (
        client.put(
            f"/admin/registrations/{reg_id}",
            json={**registration, "quantity_registered": 210},
            headers={
                "Authorization": "Bearer "
                + create_access_token("acc-manager-01", "HOSPITAL_MANAGER")
            },
        ).status_code
        == 400
    )
    assert (
        client.put(
            url, json={**payload(), "change_reason": "Tiếp tục nhận đợt mới"}
        ).status_code
        == 200
    )
    assert (
        client.post(
            "/admin/registrations",
            json=registration,
            headers={
                "Authorization": "Bearer "
                + create_access_token("acc-manager-01", "HOSPITAL_MANAGER")
            },
        ).status_code
        == 201
    )
    history = (
        db_session.query(SystemLog)
        .filter_by(action_type="COMPANY_STATUS_CHANGE", target_id=cid)
        .all()
    )
    assert len(history) == 2 and all(
        log.details["reason"] and log.actor_id and log.created_at for log in history
    )
    assert client.delete(url).status_code == 405


def test_staff_cannot_update_company(client):
    cid = create_company(client)
    response = client.put(
        f"/admin/companies/{cid}",
        json=payload(),
        headers={
            "Authorization": "Bearer " + create_access_token("acc-doctor-01", "DOCTOR")
        },
    )
    assert response.status_code == 403


def test_csv_unicode_all_pages_isolated_company_and_summary(client, db_session):
    cid = create_company(client)
    seed_package(db_session)
    now = datetime(2026, 11, 26, tzinfo=UTC)
    db_session.add(
        CompanyPackageRegistration(
            id="reg-export",
            company_id=cid,
            package_id="pkg-demo",
            target_group="Mẫu",
            quantity_registered=200,
            valid_from=now,
            valid_to=now + timedelta(days=30),
        )
    )
    db_session.flush()
    for n in range(105):
        db_session.add(
            Visit(
                visit_code=f"EXPORT-{n:03}",
                patient_id="pat-01",
                company_registration_id="reg-export",
                queue_number=n,
                status="CANCELLED" if n == 0 else "COMPLETED",
                check_in_at=now,
            )
        )
    db_session.add(
        Visit(
            visit_code="INDIVIDUAL-NOT-EXPORTED",
            patient_id="pat-01",
            queue_number=999,
            status="IN_PROGRESS",
        )
    )
    db_session.commit()
    response = client.get(
        f"/admin/company-visits.csv?company_id={cid}&page_size=1",
        headers={
            "Authorization": "Bearer "
            + create_access_token("acc-manager-01", "HOSPITAL_MANAGER")
        },
    )
    assert response.status_code == 200 and response.content.startswith(b"\xef\xbb\xbf")
    rows = list(csv.reader(io.StringIO(response.content.decode("utf-8-sig"))))
    assert len(rows) == 106
    assert all(len(row) == len(rows[0]) for row in rows)
    data = list(csv.DictReader(io.StringIO(response.content.decode("utf-8-sig"))))
    assert all(row["Mã lượt"].startswith("LK") for row in data)
    assert len({row["Mã lượt"] for row in data}) == 105
    assert all(row["Tổng lượt khám"] == "105" for row in data)
    assert all(row["Số người khám (không trùng)"] == "1" for row in data)
    assert not response.text.lstrip("\ufeff").startswith("sep=")
    assert "Ánh Dương" in response.text and "Đã hủy" in response.text
    assert "INDIVIDUAL-NOT-EXPORTED" not in response.text
    assert (
        client.get(
            "/admin/visits?status=CANCELLED",
            headers={
                "Authorization": "Bearer "
                + create_access_token("acc-manager-01", "HOSPITAL_MANAGER")
            },
        ).json()["total"]
        == 1
    )


def test_refinement_seed_is_repeatable_and_preserves_existing_visits(db_session):
    db_session.add(
        Company(
            code="DEMO-SAO-MAI",
            name="Công ty mẫu",
            tax_code="DEMO-TAX-4",
            email="contact-4@example.invalid",
        )
    )
    db_session.add(
        Account(
            username="staffing-demo-bs-sp-int",
            full_name="Bác sĩ mẫu · Khám Nội",
            hashed_password="unchanged-hash",
            role="DOCTOR",
            status="DISABLED",
        )
    )
    source = Visit(
        visit_code="HOSP-DEMO-SEED",
        patient_id="pat-01",
        queue_number=1,
        status="IN_PROGRESS",
    )
    db_session.add(source)
    db_session.flush()
    db_session.add(
        VisitProgress(
            visit_id=source.id,
            exam_service_id="es-kham-noi",
            service_point_id="sp-internal",
        )
    )
    db_session.commit()
    assert refine_admin_demo(db_session, "acc-admin-01") == 4
    db_session.commit()
    assert refine_admin_demo(db_session, "acc-admin-01") == 0
    assert source.status == "IN_PROGRESS"
    assert db_session.query(Visit).filter_by(status="CANCELLED").count() == 1
    staff = (
        db_session.query(Account).filter_by(username="staffing-demo-bs-sp-int").one()
    )
    assert staff.full_name == "Dương Hải Đăng"
    assert staff.status == "DISABLED" and staff.hashed_password == "unchanged-hash"
    assert db_session.get(ExamService, "es-kham-noi").description
