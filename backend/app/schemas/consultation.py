from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

from app.schemas.clinical import PrescriptionItemCreate, VisitSummaryResponse


class FollowUpDraft(BaseModel):
    appointment_time: datetime
    appointment_type: Literal["FOLLOW_UP", "FIRST_VISIT", "PERIODIC"] = "FOLLOW_UP"
    package_id: str | None = None
    notes: str | None = None


class ConsultationDraft(BaseModel):
    request_id: UUID
    progress_id: str
    expected_version: int = Field(ge=1)
    service_ids: list[str] = Field(default_factory=list)
    package_id: str | None = None
    diagnosis: str = ""
    icd10_code: str | None = None
    treatment_plan: str = ""
    conclusion: str = ""
    advice: str = ""
    drugs: list[PrescriptionItemCreate] = Field(default_factory=list)
    follow_up: FollowUpDraft | None = None


class ConsultationSheet(BaseModel):
    summary: VisitSummaryResponse
    follow_up: FollowUpDraft | None = None
    sheet_type: Literal["ORDER", "RESULT"]
