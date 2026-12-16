"""Kiểu dữ liệu cho dashboard Ban điều hành."""

from datetime import date, datetime

from pydantic import BaseModel


class BusinessDay(BaseModel):
    date: date
    individual_paid_value: float
    company_contract_value: float
    individual_package_count: int
    company_registration_count: int


class ServicePointCapacity(BaseModel):
    service_point_id: str
    code: str
    name: str
    scheduled_slots: int
    booked_slots: int
    remaining_slots: int
    occupancy_percent: float


class BusinessSummary(BaseModel):
    start_date: date
    end_date: date
    generated_at: datetime
    individual_paid_value: float
    company_contract_value: float
    estimated_company_contract_value: float
    missing_company_invoice_count: int
    individual_package_count: int
    company_registration_count: int
    company_registered_seats: int
    company_used_seats: int
    company_expired_unused_seats: int
    company_utilization_percent: float
    average_visit_minutes: float | None
    days: list[BusinessDay]
    capacity: list[ServicePointCapacity]
