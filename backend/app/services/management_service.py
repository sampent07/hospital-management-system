"""Tổng hợp điều hành từ DB, tách giá trị đăng ký khỏi doanh thu đã thanh toán."""

from datetime import UTC, datetime, time, timedelta
from zoneinfo import ZoneInfo

from app.core.config import settings
from app.core.database import get_utc_now
from app.core.exceptions import ConstraintViolation
from app.models import CompanyOnlineRequest
from app.repositories.management_repository import ManagementRepository


def utc(value):
    return value.replace(tzinfo=value.tzinfo or UTC).astimezone(UTC)


class ManagementService:
    def __init__(self, db):
        self.repo = ManagementRepository(db)

    def capacity(self, start, end, package_id=None, quantity=0):
        """Ước lượng từ lịch bác sĩ; thiếu lịch thì trả null."""
        start, end = utc(start), utc(end)
        points, schedules, demand, counts = self.repo.capacity_inputs(
            start, end, package_id
        )
        result = []
        for point in points:
            events = []
            for schedule in schedules:
                if schedule.service_point_id == point.id:
                    events.extend(
                        [
                            (max(start, utc(schedule.starts_at)), 1),
                            (min(end, utc(schedule.ends_at)), -1),
                        ]
                    )
            seconds, active, previous = 0.0, 0, start
            for moment, change in sorted(events):
                seconds += (moment - previous).total_seconds() * min(
                    active, point.resource_count
                )
                active += change
                previous = moment
            slots = (
                int(seconds // point.avg_service_duration_seconds)
                if events and point.avg_service_duration_seconds
                else None
            )
            committed = int(demand.get(point.id, 0))
            requested = quantity * counts.get(point.id, 0)
            result.append(
                {
                    "service_point_id": point.id,
                    "name": point.name,
                    "places": point.resource_count,
                    "scheduled_minutes": round(seconds / 60, 1) if events else None,
                    "estimated_slots": slots,
                    "committed_services": committed,
                    "requested_services": requested,
                    "remaining_slots": max(0, slots - committed - requested)
                    if slots is not None
                    else None,
                    "occupancy_percent": round((committed + requested) / slots * 100, 1)
                    if slots
                    else None,
                }
            )
        return result

    def request_capacity(self, request_id):
        """Trả tải dự kiến của yêu cầu cần duyệt; lỗi khi không tìm thấy."""
        row = self.repo.get(CompanyOnlineRequest, request_id)
        return self.capacity(
            row.valid_from,
            row.valid_to,
            row.package_id,
            row.quantity_registered if row.status == "PENDING" else 0,
        )

    def summary(self, start_date=None, end_date=None):
        """Trả giá trị gói, suất và tải đã lưu trong kỳ."""
        zone = ZoneInfo(settings.FACILITY_TIMEZONE)
        now = get_utc_now()
        end_date = end_date or now.astimezone(zone).date()
        start_date = start_date or end_date - timedelta(days=29)
        if end_date < start_date or (end_date - start_date).days > 366:
            raise ConstraintViolation("Khoảng báo cáo phải từ 1 đến 367 ngày.")
        start = datetime.combine(start_date, time.min, zone).astimezone(UTC)
        end = datetime.combine(end_date + timedelta(days=1), time.min, zone).astimezone(
            UTC
        )
        days = {
            start_date + timedelta(days=i): {
                "date": start_date + timedelta(days=i),
                "individual_value": 0.0,
                "company_value": 0.0,
                "individual_packages": 0,
                "company_slots": 0,
            }
            for i in range((end_date - start_date).days + 1)
        }
        missing = 0
        for at, price in self.repo.individual_sales(start, end):
            day = days[utc(at).astimezone(zone).date()]
            day["individual_packages"] += 1
            day["individual_value"] += float(price or 0)
            missing += price is None
        contracts = [r for r in self.repo.contracts(start, end) if r.status == "ACTIVE"]
        counts = self.repo.registration_counts([r.id for r in contracts])
        invoices = self.repo.invoice_values([r.id for r in contracts])
        reserved = used = expired = 0
        for row in contracts:
            day = days[utc(row.registered_at).astimezone(zone).date()]
            day["company_value"] += float(invoices.get(row.id) or 0)
            day["company_slots"] += row.quantity_registered
            missing += row.id not in invoices
            reserved += row.quantity_registered
            used += counts.get(row.id, 0)
            if utc(row.valid_to) <= now:
                expired += max(0, row.quantity_registered - counts.get(row.id, 0))
        stay, _ = self.repo.duration_metrics(start, end, None, "")
        return {
            "start_date": start_date,
            "end_date": end_date,
            "generated_at": now,
            "individual_value": sum(d["individual_value"] for d in days.values()),
            "company_value": sum(d["company_value"] for d in days.values()),
            "individual_packages": sum(d["individual_packages"] for d in days.values()),
            "reserved_slots": reserved,
            "used_slots": used,
            "expired_unused_slots": expired,
            "utilization_percent": round(used / reserved * 100, 1) if reserved else 0,
            "missing_price_records": missing,
            "avg_stay_minutes": round(stay / 60, 1) if stay is not None else None,
            "days": list(days.values()),
            "capacity": self.capacity(start, end),
        }
