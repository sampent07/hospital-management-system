"""Trạng thái đợt khám được tính và lọc tại cùng mốc UTC."""

from datetime import UTC, datetime, timedelta

from test_admin import seed_package

from app.models import Company, CompanyPackageRegistration
from app.schemas.admin import RecordFilters
from app.services.admin_service import AdminService


def test_lifecycle_filters_boundaries_and_pagination(db_session, monkeypatch):
    now = datetime(2026, 12, 2, tzinfo=UTC)
    monkeypatch.setattr("app.services.admin_service.get_utc_now", lambda: now)
    seed_package(db_session)
    db_session.add(
        Company(id="life-company", code="LIFE", name="Mẫu", tax_code="9900000077")
    )
    for key, start, end, status in [
        ("future", 1, 2, "ACTIVE"),
        ("current", 0, 1, "ACTIVE"),
        ("past", -1, 0, "ACTIVE"),
        ("disabled", -1, 0, "DISABLED"),
    ]:
        db_session.add(
            CompanyPackageRegistration(
                id=key,
                company_id="life-company",
                package_id="pkg-demo",
                target_group=key,
                quantity_registered=2,
                valid_from=now + timedelta(days=start),
                valid_to=now + timedelta(days=end),
                status=status,
            )
        )
    db_session.commit()
    service = AdminService(db_session)
    for phase, key in [
        ("APPROVED", "future"),
        ("ONGOING", "current"),
        ("EXPIRED", "past"),
        ("DISABLED", "disabled"),
    ]:
        page = service.list_records(
            "registrations", RecordFilters(status=phase, page_size=1)
        )
        assert page["total"] == 1
        assert page["items"][0]["id"] == key
        assert page["items"][0]["lifecycle_status"] == phase
        assert page["items"][0]["can_edit"] == (key == "future")
        assert (
            service.list_records(
                "registrations", RecordFilters(status=phase, page=2, page_size=1)
            )["items"]
            == []
        )
    assert service.list_records("registrations", RecordFilters())["total"] == 4
