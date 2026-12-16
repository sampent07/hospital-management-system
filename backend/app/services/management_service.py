"""Tổng hợp chỉ số hợp đồng và công suất đã được lưu trong hệ thống."""

from datetime import UTC, date, datetime, time, timedelta

from app.core.database import get_facility_tz, get_utc_now
from app.core.exceptions import ConstraintViolation
from app.repositories.management_repository import ManagementRepository
from app.schemas.management import BusinessDay, BusinessSummary, ServicePointCapacity


class ManagementService:
    def __init__(self, db):
        self.repo = ManagementRepository(db)

    def summary(self, start_date: date | None, end_date: date | None) -> BusinessSummary:
        """Tạo báo cáo theo ngày địa phương; không xem hóa đơn nội bộ là xác nhận thanh toán."""
        zone = get_facility_tz()
        now = get_utc_now()
        local_today = now.astimezone(zone).date()
        end_date = end_date or local_today
        start_date = start_date or end_date - timedelta(days=29)
        if end_date < start_date or (end_date - start_date).days > 366:
            raise ConstraintViolation("Khoảng báo cáo phải từ 1 đến 367 ngày.")

        start = datetime.combine(start_date, time.min, zone).astimezone(UTC)
        end = datetime.combine(
            end_date + timedelta(days=1), time.min, zone
        ).astimezone(UTC)
        days = {
            start_date + timedelta(days=offset): {
                "individual_paid_value": 0.0,
                "company_contract_value": 0.0,
                "individual_package_count": 0,
                "company_registration_count": 0,
            }
            for offset in range((end_date - start_date).days + 1)
        }

        paid_individual = self.repo.paid_individual_packages(start, end)
        individual_value = 0.0
        for paid_at, price in paid_individual:
            local_day = self._as_utc(paid_at).astimezone(zone).date()
            amount = float(price or 0)
            days[local_day]["individual_paid_value"] += amount
            days[local_day]["individual_package_count"] += 1
            individual_value += amount

        contracts = self.repo.company_registrations(start, end)
        registration_ids = [registration.id for registration, _ in contracts]
        used_by_registration = self.repo.company_used_seats(registration_ids)
        contract_value = estimated_contract_value = 0.0
        contract_seats = used_seats = expired_unused_seats = 0
        missing_invoices = 0
        for registration, invoice in contracts:
            local_day = self._as_utc(registration.registered_at).astimezone(zone).date()
            days[local_day]["company_registration_count"] += 1
            contract_seats += registration.quantity_registered
            used = used_by_registration.get(registration.id, 0)
            used_seats += used
            if invoice is None:
                missing_invoices += 1
            else:
                amount = float(invoice.total_amount or 0)
                days[local_day]["company_contract_value"] += amount
                contract_value += amount
                if invoice.price_is_estimated:
                    estimated_contract_value += amount
            valid_to = self._as_utc(registration.valid_to)
            if valid_to < end:
                expired_unused_seats += max(0, registration.quantity_registered - used)

        durations = []
        for check_in_at, completed_at in self.repo.completed_visit_durations(start, end):
            if completed_at is None:
                continue
            elapsed = self._as_utc(completed_at) - self._as_utc(check_in_at)
            if elapsed.total_seconds() >= 0:
                durations.append(elapsed.total_seconds())
        capacity = []
        for row in self.repo.schedule_capacity(start_date, end_date):
            remaining = max(0, row["scheduled_slots"] - row["booked_slots"])
            occupancy = (
                round(row["booked_slots"] / row["scheduled_slots"] * 100, 1)
                if row["scheduled_slots"]
                else 0.0
            )
            capacity.append(
                ServicePointCapacity(**row, remaining_slots=remaining, occupancy_percent=occupancy)
            )

        return BusinessSummary(
            start_date=start_date,
            end_date=end_date,
            generated_at=now,
            individual_paid_value=individual_value,
            company_contract_value=contract_value,
            estimated_company_contract_value=estimated_contract_value,
            missing_company_invoice_count=missing_invoices,
            individual_package_count=len(paid_individual),
            company_registration_count=len(contracts),
            company_registered_seats=contract_seats,
            company_used_seats=used_seats,
            company_expired_unused_seats=expired_unused_seats,
            company_utilization_percent=round(used_seats / contract_seats * 100, 1)
            if contract_seats
            else 0.0,
            average_visit_minutes=round(sum(durations) / len(durations) / 60, 1)
            if durations
            else None,
            days=[BusinessDay(date=day, **values) for day, values in days.items()],
            capacity=capacity,
        )

    @staticmethod
    def _as_utc(value: datetime) -> datetime:
        if value.tzinfo is None:
            value = value.replace(tzinfo=UTC)
        return value.astimezone(UTC)
