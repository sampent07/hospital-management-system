"""Bổ sung dữ liệu mẫu để test; không xóa hay cập nhật dữ liệu hiện có.

Chạy từ gốc repo: python seed/add_demo_data.py
"""

import sys
from collections import Counter
from datetime import date, timedelta
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from app.core.database import SessionLocal, get_utc_now
from app.models import Account, Appointment, ExamResult, MedicalRecord, Patient
from app.models import Route, RouteStep, ServicePoint, ExamService, Visit, VisitProgress
from app.models.clinical import Conclusion
from notification_samples import seed_rich_notifications
from extended_samples import seed_extended_samples

DEMO_PATIENT_COUNT = 184


def sample_id(kind, number):
    return str(uuid5(NAMESPACE_URL, f"smart-opd/additive-demo-v1/{kind}/{number}"))


def add_demo_data(db, now=None):
    """Thêm bộ dữ liệu tĩnh và trả số lượng mới; gọi lại không tạo trùng.

    Args:
        db: Session do bên gọi quản lý transaction.
        now: Mốc UTC dùng tạo dữ liệu, có thể truyền cố định khi kiểm thử.
    Returns:
        Số bản ghi mới theo loại.
    Raises:
        RuntimeError: Khi thiếu tài khoản nhân viên hoặc danh mục dịch vụ.
    """
    now = now or get_utc_now()
    doctor = db.query(Account).filter_by(role="DOCTOR", status="ACTIVE").first()
    coordinator = db.query(Account).filter_by(role="COORDINATOR", status="ACTIVE").first()
    services = db.query(ExamService).filter_by(status="ACTIVE").order_by(ExamService.code).all()
    points = {p.id: p for p in db.query(ServicePoint).filter_by(status="ACTIVE").all()}
    services = [s for s in services if s.default_service_point_id in points]
    if not doctor or not coordinator or not services:
        raise RuntimeError("Cần dữ liệu nền: bác sĩ, thư ký và dịch vụ đang hoạt động.")
    counts = Counter()
    occupied = Counter(p.service_point_id for p in db.query(VisitProgress).filter_by(status="IN_PROGRESS"))
    doctor_busy = db.query(VisitProgress).filter_by(status="IN_PROGRESS", performed_by_id=doctor.id).first() is not None
    waiting = Counter(p.service_point_id for p in db.query(VisitProgress).filter_by(status="WAITING"))
    queue_number = max((v.queue_number for v in db.query(Visit)), default=0)
    for index in range(1, DEMO_PATIENT_COUNT + 1):
        visit_id = sample_id("visit", index)
        if db.get(Visit, visit_id):
            continue
        patient_id = sample_id("patient", index)
        if not db.get(Patient, patient_id):
            db.add(Patient(
                id=patient_id, full_name=f"Bệnh nhân mẫu {index:02d}",
                date_of_birth=date(1945 + index % 60, index % 12 + 1, index % 27 + 1),
                gender="FEMALE" if index % 2 else "MALE",
                marital_status="MARRIED" if index % 3 else "SINGLE",
                phone_number=f"090000{index:04d}", email=f"sample{index:02d}@example.invalid",
                address="Địa chỉ mẫu dùng kiểm thử", created_at=now,
            ))
            db.flush()
            db.add(MedicalRecord(
                id=sample_id("history", index), patient_id=patient_id,
                medical_history="Hồ sơ mẫu kiểm thử, không phải dữ liệu y tế thực.",
                allergies="Chưa ghi nhận trong dữ liệu mẫu.", created_at=now,
            ))
            counts["patients"] += 1
        queue_number += 1
        finished = index <= 6 or (index > 60 and (index - 1) % 24 < 6)
        awaiting_conclusion = 7 <= index <= 12 or (index > 60 and 6 <= (index - 1) % 24 < 12)
        check_in = now - timedelta(minutes=80 + index)
        visit = Visit(
            id=visit_id, patient_id=patient_id, visit_code=f"DEMO-{index:03d}",
            queue_number=queue_number, visit_type="SYMPTOM_ORDER", reception_channel="COUNTER",
            is_priority=index % 5 == 0, status="COMPLETED" if finished else "IN_PROGRESS",
            check_in_at=check_in, completed_at=now - timedelta(minutes=10) if finished else None,
            created_by_id=coordinator.id,
        )
        db.add(visit)
        db.flush()
        counts["visits"] += 1
        selected = [services[(index - 1 + offset) % len(services)] for offset in range(min(3, len(services))) ]
        route_items = []
        for offset, service in enumerate(selected):
            point = points[service.default_service_point_id]
            status = "NOT_STARTED"
            if finished or awaiting_conclusion:
                status = "COMPLETED"
            elif offset == 0:
                doctor_available = point.id != doctor.assigned_service_point_id or not doctor_busy
                if occupied[point.id] < point.resource_count and index % 2 and doctor_available:
                    status = "IN_PROGRESS"
                    occupied[point.id] += 1
                    if point.id == doctor.assigned_service_point_id:
                        doctor_busy = True
                elif waiting[point.id] < point.queue_capacity:
                    status = "WAITING"
                    waiting[point.id] += 1
            progress = VisitProgress(
                id=sample_id("progress", f"{index}/{offset}"), visit_id=visit_id,
                exam_service_id=service.id, service_point_id=point.id, service_source="DOCTOR_ORDER",
                status=status, version=1, assigned_at=check_in,
                queued_at=check_in + timedelta(minutes=5) if status != "NOT_STARTED" else None,
                started_at=check_in + timedelta(minutes=10) if status in ("IN_PROGRESS", "COMPLETED") else None,
                completed_at=now - timedelta(minutes=15) if status == "COMPLETED" else None,
                performed_by_id=doctor.id if point.id == doctor.assigned_service_point_id else coordinator.id,
            )
            db.add(progress)
            db.flush()
            counts["progress"] += 1
            if status == "COMPLETED":
                db.add(ExamResult(
                    id=sample_id("result", f"{index}/{offset}"), visit_progress_id=progress.id,
                    result_content=f"Kết quả mẫu: {service.name}. Chỉ dùng kiểm thử hiển thị và in phiếu.",
                    recorded_by_id=doctor.id, recorded_at=now - timedelta(minutes=12),
                ))
                counts["results"] += 1
            else:
                route_items.append((progress, point))
        if finished:
            db.add(Conclusion(
                id=sample_id("conclusion", index), visit_id=visit_id, doctor_id=doctor.id,
                conclusion_text="Kết luận mẫu dùng kiểm thử phiếu đã hoàn tất.",
                doctor_recommendation="Nội dung mẫu, không dùng tư vấn y khoa.",
                concluded_at=now - timedelta(minutes=10),
            ))
        if route_items:
            route = Route(
                id=sample_id("route", index), visit_id=visit_id, version=1, status="ACTIVE",
                suggestion_source="MANUAL", creation_reason="INITIAL", created_at=check_in,
                estimated_total_duration_seconds=sum(p.avg_service_duration_seconds + 600 for _, p in route_items),
            )
            db.add(route)
            db.flush()
            for order, (progress, point) in enumerate(route_items, 1):
                db.add(RouteStep(
                    id=sample_id("step", f"{index}/{order}"), route_id=route.id,
                    visit_progress_id=progress.id, step_order=order, estimated_wait_seconds=600,
                    estimated_service_seconds=point.avg_service_duration_seconds,
                ))
            counts["routes"] += 1
        if index <= 18 or index > 36:
            db.add(Appointment(
                id=sample_id("appointment", index), patient_id=patient_id,
                appointment_time=now + timedelta(days=index % 7 + 1),
                appointment_type="FOLLOW_UP" if index % 2 else "FIRST_VISIT",
                status="CONFIRMED" if index % 3 == 0 else "SCHEDULED",
                notes="Lịch hẹn mẫu dùng kiểm thử.",
            ))
            counts["appointments"] += 1
    counts["notifications"] = seed_rich_notifications(db, now)
    counts.update(seed_extended_samples(db, now))
    db.flush()
    return dict(counts)


if __name__ == "__main__":
    with SessionLocal.begin() as db:
        print(add_demo_data(db))
