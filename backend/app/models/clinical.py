import uuid
from sqlalchemy import Column, String, Integer, Text, Boolean, DateTime, ForeignKey, Numeric, JSON
from sqlalchemy.orm import relationship
from app.core.database import Base, get_utc_now


def generate_uuid():
    return str(uuid.uuid4())


class ExamResult(Base):
    """Kết quả khám cận lâm sàng / chẩn đoán hình ảnh."""
    __tablename__ = "exam_results"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    visit_progress_id = Column(String(36), ForeignKey("visit_progress.id"), nullable=False)
    result_content = Column(Text, nullable=False)
    attachment_url = Column(String(255), nullable=True)
    test_value = Column(String(50), nullable=True)  # Chỉ số xét nghiệm (e.g. 5.2, 135)
    reference_range = Column(String(50), nullable=True)  # Khoảng tham chiếu chuẩn (e.g. 4.0 - 6.2)
    unit = Column(String(20), nullable=True)  # Đơn vị đo (e.g. mmol/L, g/L)
    is_abnormal = Column(Boolean, nullable=False, default=False)  # Cờ bất thường
    modality = Column(String(20), nullable=True)  # Loại chẩn đoán hình ảnh: XR, US, CT, MR
    body_part = Column(String(100), nullable=True)  # Vị trí chụp: Ngực thẳng, Ổ bụng tổng quát...
    image_urls = Column(Text, nullable=True)  # Danh sách URL ảnh DICOM/JPEG (cách nhau bởi dấu phẩy hoặc JSON)
    recorded_by_id = Column(String(36), ForeignKey("accounts.id"), nullable=False)
    recorded_at = Column(DateTime(timezone=True), default=get_utc_now, nullable=False)

    visit_progress = relationship("VisitProgress")


class Diagnosis(Base):
    """Chẩn đoán bệnh của Bác sĩ."""
    __tablename__ = "diagnoses"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    visit_id = Column(String(36), ForeignKey("visits.id"), nullable=False)
    doctor_id = Column(String(36), ForeignKey("doctors.id"), nullable=False)
    icd10_code = Column(String(20), nullable=True)
    diagnosis_description = Column(Text, nullable=False)
    diagnosed_at = Column(DateTime(timezone=True), default=get_utc_now, nullable=False)


class TreatmentPlan(Base):
    """Kế hoạch điều trị."""
    __tablename__ = "treatment_plans"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    visit_id = Column(String(36), ForeignKey("visits.id"), nullable=False)
    doctor_id = Column(String(36), ForeignKey("doctors.id"), nullable=False)
    plan_content = Column(Text, nullable=False)
    started_at = Column(DateTime(timezone=True), default=get_utc_now, nullable=False)
    estimated_duration_days = Column(Integer, nullable=True)
    status = Column(String(20), nullable=False, default="ACTIVE")


class Prescription(Base):
    """Đơn thuốc."""
    __tablename__ = "prescriptions"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    visit_id = Column(String(36), ForeignKey("visits.id"), nullable=False)
    doctor_id = Column(String(36), ForeignKey("doctors.id"), nullable=False)
    prescribed_at = Column(DateTime(timezone=True), default=get_utc_now, nullable=False)
    doctor_advice = Column(Text, nullable=True)

    items = relationship("PrescriptionItem", back_populates="prescription", cascade="all, delete-orphan")


class PrescriptionItem(Base):
    """Chi tiết từng loại thuốc trong đơn."""
    __tablename__ = "prescription_items"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    prescription_id = Column(String(36), ForeignKey("prescriptions.id"), nullable=False)
    drug_name = Column(String(150), nullable=False)
    dosage = Column(String(50), nullable=False)
    unit = Column(String(20), nullable=False)
    quantity = Column(Integer, nullable=False)
    usage_instructions = Column(Text, nullable=False)

    prescription = relationship("Prescription", back_populates="items")


class Conclusion(Base):
    """Kết luận lượt khám."""
    __tablename__ = "conclusions"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    visit_id = Column(String(36), ForeignKey("visits.id"), nullable=False)
    doctor_id = Column(String(36), ForeignKey("doctors.id"), nullable=False)
    conclusion_text = Column(Text, nullable=False)
    doctor_recommendation = Column(Text, nullable=True)
    health_rating = Column(String(20), nullable=True)  # Xếp loại sức khỏe: LOAI_1, LOAI_2, LOAI_3, LOAI_4, LOAI_5
    certificate_type = Column(String(50), nullable=True)  # GIAY_NGHI_VIEC_BHXH, GIAY_RA_VIEN, CHUNG_NHAN_SUC_KHOE
    concluded_at = Column(DateTime(timezone=True), default=get_utc_now, nullable=False)


class Invoice(Base):
    """Hóa đơn / Biên lai viện phí (HOADON trong ERD)."""
    __tablename__ = "invoices"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    invoice_code = Column(String(50), unique=True, nullable=False, index=True)
    visit_id = Column(String(36), ForeignKey("visits.id"), nullable=True)
    patient_id = Column(String(36), ForeignKey("patients.id"), nullable=False)
    payer_name = Column(String(100), nullable=False)
    payer_phone = Column(String(20), nullable=True)
    total_amount = Column(Numeric(12, 2), nullable=False, default=0)
    payment_status = Column(String(20), nullable=False, default="PAID")  # PAID, UNPAID, REFUNDED
    payment_method = Column(String(30), nullable=True, default="CASH")  # CASH, TRANSFER, VNPAY, DEMO
    issued_at = Column(DateTime(timezone=True), default=get_utc_now, nullable=False)
    description = Column(Text, nullable=True)

    visit = relationship("Visit")
    patient = relationship("Patient")


class Notification(Base):
    """Thông báo gửi tới bệnh nhân hoặc nhân viên."""
    __tablename__ = "notifications"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    recipient_account_id = Column(String(36), ForeignKey("accounts.id"), nullable=False)
    notification_type = Column(String(50), nullable=False)  # QUEUE_TURN, ROUTE_PROPOSED, RESULT_READY...
    title = Column(String(200), nullable=False, default="")
    content = Column(Text, nullable=False)
    severity = Column(String(20), nullable=False, default="INFO")
    channel = Column(String(20), nullable=False, default="IN_APP")  # IN_APP, SMS_MOCK, WEBSOCKET
    status = Column(String(20), nullable=False, default="SENT")
    is_read = Column(Boolean, nullable=False, default=False)
    read_at = Column(DateTime(timezone=True), nullable=True)
    related_entity_type = Column(String(50), nullable=True)
    related_entity_id = Column(String(100), nullable=True)
    metadata_json = Column(JSON, nullable=False, default=dict)
    created_at = Column(DateTime(timezone=True), default=get_utc_now, nullable=False)
