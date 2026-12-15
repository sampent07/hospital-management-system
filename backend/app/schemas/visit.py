from datetime import datetime

from pydantic import BaseModel, Field


class StatusTransitionRequest(BaseModel):
    new_status: str = Field(..., description="WAITING, IN_PROGRESS, hoặc COMPLETED")
    performed_by_id: str | None = None
    is_proxy_action: bool = False
    expected_version: int = Field(
        ..., description="Phiên bản hiện tại để khóa lạc quan (Optimistic Lock)"
    )


class VisitProgressResponse(BaseModel):
    id: str
    visit_id: str
    exam_service_id: str
    service_name: str | None = None
    service_point_id: str
    service_point_name: str | None = None
    service_source: str
    status: str
    assigned_at: datetime
    queued_at: datetime | None = None
    started_at: datetime | None = None
    completed_at: datetime | None = None
    patient_arrived_at: datetime | None = None
    patient_reported_done_at: datetime | None = None
    version: int

    class Config:
        from_attributes = True


class VisitCreateRequest(BaseModel):
    patient_id: str
    package_id: str | None = None
    visit_type: str = "PACKAGE"  # PACKAGE, SYMPTOM_ORDER
    reception_channel: str = "COUNTER"  # KIOSK, COUNTER, APP
    is_priority: bool = False


class VisitResponse(BaseModel):
    id: str
    visit_code: str
    patient_id: str
    patient_name: str | None = None
    package_id: str | None = None
    package_name: str | None = None
    visit_type: str
    reception_channel: str
    is_priority: bool
    queue_number: int
    status: str
    check_in_at: datetime
    completed_at: datetime | None = None
    progress_items: list[VisitProgressResponse] = []

    class Config:
        from_attributes = True
