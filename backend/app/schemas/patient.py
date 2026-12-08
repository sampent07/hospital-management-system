from datetime import date, datetime

from pydantic import BaseModel, Field


class MedicalRecordCreate(BaseModel):
    medical_history: str | None = Field(None, description="Tiền sử bệnh lý bản thân")
    family_history: str | None = Field(None, description="Tiền sử gia đình")
    allergies: str | None = Field(None, description="Dị ứng thuốc / thực phẩm")


class MedicalRecordResponse(BaseModel):
    id: str
    patient_id: str
    medical_history: str | None = None
    family_history: str | None = None
    allergies: str | None = Field(None)
    created_at: datetime

    class Config:
        from_attributes = True


class PatientCreate(BaseModel):
    full_name: str = Field(..., description="Họ và tên bệnh nhân")
    date_of_birth: date = Field(..., description="Ngày tháng năm sinh")
    gender: str = Field(..., description="MALE, FEMALE hoặc OTHER")
    phone_number: str = Field(..., description="Số điện thoại liên hệ")
    email: str | None = None
    address: str | None = None
    id_card_number: str | None = None
    marital_status: str | None = "SINGLE"


class PatientUpdate(BaseModel):
    full_name: str | None = None
    phone_number: str | None = None
    email: str | None = None
    address: str | None = None
    id_card_number: str | None = None
    marital_status: str | None = None


class PatientResponse(BaseModel):
    id: str
    full_name: str
    date_of_birth: date
    gender: str
    marital_status: str | None = None
    phone_number: str
    email: str | None = None
    address: str | None = None
    id_card_number: str | None = None
    created_at: datetime
    medical_records: list[MedicalRecordResponse] = []

    class Config:
        from_attributes = True
