from datetime import UTC, date, datetime, timedelta
from types import SimpleNamespace

import pytest

from app.core.exceptions import ConstraintViolation
from app.core.permissions import ROLE_PERMISSIONS
from app.services import management_service as management_module
from app.services.management_service import ManagementService


def test_management_summary_uses_paid_individuals_and_marks_estimated_contract_value(
    monkeypatch, db_session
):
    start = date(2026, 12, 1)
    paid_at = datetime(2026, 12, 1, 3, tzinfo=UTC)
    registration = SimpleNamespace(
        id="contract-1",
        registered_at=paid_at,
        quantity_registered=10,
        valid_to=datetime(2026, 12, 1, 5, tzinfo=UTC),
    )
    invoice = SimpleNamespace(total_amount=1000, price_is_estimated=True)

    class Repository:
        def __init__(self, _db):
            pass

        def paid_individual_packages(self, _start, _end):
            return [(paid_at, 500)]

        def company_registrations(self, _start, _end):
            return [(registration, invoice)]

        def company_used_seats(self, ids):
            assert ids == ["contract-1"]
            return {"contract-1": 4}

        def completed_visit_durations(self, _start, _end):
            return [(paid_at, paid_at + timedelta(minutes=45))]

        def schedule_capacity(self, _start, _end):
            return [{
                "service_point_id": "point-1",
                "code": "SP-1",
                "name": "Phòng khám mẫu",
                "scheduled_slots": 20,
                "booked_slots": 5,
            }]

    monkeypatch.setattr(management_module, "ManagementRepository", Repository)
    result = ManagementService(db_session).summary(start, start)

    assert result.individual_paid_value == 500
    assert result.individual_package_count == 1
    assert result.company_contract_value == 1000
    assert result.estimated_company_contract_value == 1000
    assert result.company_registered_seats == 10
    assert result.company_used_seats == 4
    assert result.company_expired_unused_seats == 6
    assert result.company_utilization_percent == 40
    assert result.average_visit_minutes == 45
    assert result.capacity[0].remaining_slots == 15
    assert result.days[0].company_registration_count == 1


def test_management_summary_rejects_more_than_one_year(db_session):
    with pytest.raises(ConstraintViolation):
        ManagementService(db_session).summary(date(2025, 1, 1), date(2026, 1, 3))


def test_management_summary_queries_empty_database(db_session):
    result = ManagementService(db_session).summary(date(2026, 12, 1), date(2026, 12, 1))

    assert result.individual_paid_value == 0
    assert result.company_contract_value == 0
    assert result.days[0].date == date(2026, 12, 1)
    assert result.capacity == []


def test_business_dashboard_permission_is_limited_to_management_roles():
    assert "dashboard:business_view" in ROLE_PERMISSIONS["HOSPITAL_MANAGER"]
    assert "dashboard:business_view" not in ROLE_PERMISSIONS["SYSTEM_ADMIN"]
