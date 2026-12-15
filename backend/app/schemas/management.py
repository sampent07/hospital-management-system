"""Hợp đồng báo cáo điều hành và duyệt đợt khám."""

from datetime import date, datetime

from pydantic import BaseModel, Field


class ReviewReason(BaseModel):
    reason: str = Field(min_length=1, max_length=1000)


class CapacityRow(BaseModel):
    service_point_id: str
    name: str
    places: int
    scheduled_minutes: float | None
    estimated_slots: int | None
    committed_services: int
    requested_services: int
    remaining_slots: int | None
    occupancy_percent: float | None


class BusinessDay(BaseModel):
    date: date
    individual_value: float
    company_value: float
    individual_packages: int
    company_slots: int


class BusinessSummary(BaseModel):
    start_date: date
    end_date: date
    generated_at: datetime
    individual_value: float
    company_value: float
    individual_packages: int
    reserved_slots: int
    used_slots: int
    expired_unused_slots: int
    utilization_percent: float
    missing_price_records: int
    avg_stay_minutes: float | None
    days: list[BusinessDay]
    capacity: list[CapacityRow]
