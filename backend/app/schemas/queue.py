from datetime import datetime

from pydantic import BaseModel


class QueuePatientItem(BaseModel):
    progress_id: str
    visit_id: str
    visit_code: str
    patient_name: str
    is_priority: bool
    queue_number: int
    queued_at: datetime
    status: str
    version: int
    patient_arrived_at: datetime | None = None
    patient_reported_done_at: datetime | None = None


class ServicePointQueueSummary(BaseModel):
    service_point_id: str
    service_point_code: str
    service_point_name: str
    room_number: str | None = None
    resource_count: int
    avg_service_duration_seconds: int
    queue_capacity: int
    waiting_count: int
    in_progress_count: int
    estimated_wait_seconds: int
    is_full: bool
    waiting_patients: list[QueuePatientItem] = []
    in_progress_patients: list[QueuePatientItem] = []
    recently_completed_patients: list[QueuePatientItem] = []
