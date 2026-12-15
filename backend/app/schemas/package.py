from typing import List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field, model_validator


class ServiceEligibilityCondition(BaseModel):
    model_config = ConfigDict(extra="forbid")

    allowed_genders: list[Literal["MALE", "FEMALE", "OTHER"]] = Field(default_factory=list)
    allowed_marital_statuses: list[Literal["SINGLE", "MARRIED", "DIVORCED"]] = Field(default_factory=list)
    min_age: int | None = Field(default=None, ge=0, le=150, strict=True)
    max_age: int | None = Field(default=None, ge=0, le=150, strict=True)
    visit_types: list[Literal["PACKAGE", "SYMPTOM_ORDER"]] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_conditions(self):
        """Kiểm tra có điều kiện đối tượng và khoảng tuổi hợp lệ."""
        if not (self.allowed_genders or self.allowed_marital_statuses or self.min_age is not None or self.max_age is not None):
            raise ValueError("Cần ít nhất một điều kiện giới tính, tuổi hoặc tình trạng hôn nhân.")
        if self.min_age is not None and self.max_age is not None and self.min_age > self.max_age:
            raise ValueError("Tuổi tối thiểu phải nhỏ hơn hoặc bằng tuổi tối đa.")
        return self


class ExamServiceItemResponse(BaseModel):
    id: str
    code: str
    name: str
    category: str
    has_result_waiting: bool
    stage_level: int = 2
    parallel_group: Optional[str] = None
    default_service_point_id: str
    service_point_name: Optional[str] = None

    class Config:
        from_attributes = True


class PackageResponse(BaseModel):
    id: str
    code: str
    name: str
    package_type: str
    target_group: Optional[str] = None
    description: Optional[str] = None
    base_price: float
    tier_name: Optional[str] = None
    services: List[ExamServiceItemResponse] = []

    class Config:
        from_attributes = True


class PackageAdvisorRequest(BaseModel):
    age: int = Field(..., ge=0, le=120)
    gender: str = Field(..., description="MALE, FEMALE, OTHER")
    marital_status: Optional[str] = "SINGLE"
    symptoms: List[str] = []
    examination_purpose: Optional[str] = "GENERAL_CHECKUP"  # GENERAL_CHECKUP, PRE_EMPLOYMENT, SCREENING


class PackageAdvisorResponse(BaseModel):
    recommended_package: Optional[PackageResponse] = None
    alternative_packages: List[PackageResponse] = []
    explanation: str
    warning_disclaimer: str = (
        "LƯU Ý QUAN TRỌNG: Kết quả gợi ý chỉ mang tính chất tham khảo dựa trên quy tắc thống kê, "
        "không thay thế cho chẩn đoán y khoa của Bác sĩ. Nếu quý khách có các triệu chứng khẩn cấp, "
        "vui lòng đến ngay khu vực Cấp cứu hoặc gặp Bác sĩ tư vấn tại quầy tiếp nhận."
    )
