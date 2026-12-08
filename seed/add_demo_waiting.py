"""Bổ sung hàng chờ phòng demo, giữ nguyên các lượt khám hiện có.

Chạy từ gốc repo: python -X utf8 seed/add_demo_waiting.py
"""

import json
import sys
from datetime import date, timedelta
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from sqlalchemy import func

from app.core.database import SessionLocal, get_utc_now
from app.models import (
    Account,
    ExamService,
    MedicalRecord,
    Patient,
    ServicePoint,
    SystemLog,
    Visit,
    VisitProgress,
)

SAMPLE_COUNT = 16


def add_waiting_samples(db):
    """Thêm tối đa 16 người chờ tại phòng bác sĩ demo, không tạo trùng hay vượt sức chứa.

    Args: db: Session; transaction do bên gọi quản lý.
    Returns: Thống kê phòng và số bệnh nhân mới.
    Raises: RuntimeError nếu tài khoản demo hoặc dịch vụ được phân công chưa sẵn sàng.
    """
    doctor = db.query(Account).filter_by(username="doctor", status="ACTIVE").one()
    coordinator = (
        db.query(Account).filter_by(username="coordinator", status="ACTIVE").one()
    )
    if doctor.assigned_service_point_id != coordinator.assigned_service_point_id:
        raise RuntimeError("Bác sĩ và thư ký demo chưa được phân công cùng phòng.")
    point = db.get(ServicePoint, doctor.assigned_service_point_id)
    if not point or point.status != "ACTIVE":
        raise RuntimeError("Phòng demo chưa hoạt động.")
    services = (
        db.query(ExamService)
        .filter_by(default_service_point_id=point.id, status="ACTIVE")
        .all()
    )
    if len(services) != 1:
        raise RuntimeError(
            "Phòng demo cần có đúng một dịch vụ khám để tạo hàng chờ mẫu."
        )
    waiting = (
        db.query(VisitProgress)
        .filter_by(service_point_id=point.id, status="WAITING")
        .count()
    )
    number = db.query(func.max(Visit.queue_number)).scalar() or 0
    now = get_utc_now()
    added = 0
    for index in range(1, SAMPLE_COUNT + 1):
        key = f"smart-opd/demo-waiting-v1/{point.id}/{index}"
        visit_id = str(uuid5(NAMESPACE_URL, key + "/visit"))
        if db.get(Visit, visit_id):
            continue
        if waiting >= point.queue_capacity:
            break
        patient_id = str(uuid5(NAMESPACE_URL, key + "/patient"))
        queued_at = now - timedelta(seconds=SAMPLE_COUNT - index)
        patient = Patient(
            id=patient_id,
            full_name=f"Chờ khám mẫu {index:03d}",
            date_of_birth=date(1950 + index * 3, index % 12 + 1, index % 27 + 1),
            gender="FEMALE" if index % 2 else "MALE",
            marital_status="SINGLE",
            phone_number=f"099000{6000 + index:04d}",
            email=f"waiting{index}@example.invalid",
            address="Địa chỉ mẫu kiểm thử",
        )
        db.add(patient)
        db.flush()
        db.add(
            MedicalRecord(
                patient_id=patient_id,
                medical_history="Hồ sơ giả lập kiểm thử, không phải dữ liệu y tế thật.",
                allergies="Chưa ghi nhận trong dữ liệu mẫu.",
            )
        )
        number += 1
        visit = Visit(
            id=visit_id,
            visit_code=f"DEMO-WAIT-{index:03d}-{visit_id[:8]}",
            patient_id=patient_id,
            visit_type="SYMPTOM_ORDER",
            reception_channel="COUNTER",
            queue_number=number,
            is_priority=False,
            status="REGISTERED",
            check_in_at=queued_at,
            created_by_id=coordinator.id,
        )
        db.add(visit)
        db.flush()
        progress = VisitProgress(
            visit_id=visit.id,
            exam_service_id=services[0].id,
            service_point_id=point.id,
            service_source="INITIAL_CONSULTATION",
            status="WAITING",
            version=2,
            assigned_at=queued_at,
            queued_at=queued_at,
            performed_by_id=coordinator.id,
        )
        db.add(progress)
        db.flush()
        db.add(
            SystemLog(
                actor_id=coordinator.id,
                action_type="UPDATE_STATUS",
                target_type="VISIT_PROGRESS",
                target_id=progress.id,
                details={
                    "from_status": "NOT_STARTED",
                    "to_status": "WAITING",
                    "version": 2,
                    "source": "DEMO_SEED",
                },
                created_at=queued_at,
            )
        )
        waiting += 1
        added += 1
    return {
        "room": point.room_number,
        "service_point": point.name,
        "added": added,
        "waiting": waiting,
        "capacity": point.queue_capacity,
    }


if __name__ == "__main__":
    with SessionLocal() as session:
        try:
            result = add_waiting_samples(session)
            session.commit()
        except Exception:
            session.rollback()
            raise
    print(json.dumps(result, ensure_ascii=False))
