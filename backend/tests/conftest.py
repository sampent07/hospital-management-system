import sys
from pathlib import Path

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.core.security import get_password_hash
from app.models import *

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

# SQLite In-Memory Database cho Unit Tests
SQLALCHEMY_DATABASE_URL = "sqlite:///:memory:"

engine = create_engine(
    SQLALCHEMY_DATABASE_URL,
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


@pytest.fixture(scope="function")
def db_session():
    """Tạo mới schema cho mỗi test case và rollback sạch sẽ."""
    Base.metadata.create_all(bind=engine)
    db = TestingSessionLocal()

    # Tạo sẵn tài khoản mẫu Admin và Doctor
    admin = Account(
        id="acc-admin-01",
        username="admin",
        hashed_password=get_password_hash("Admin@123"),
        full_name="Quản Trị Viên",
        role="SYSTEM_ADMIN",
        status="ACTIVE",
    )
    doctor = Account(
        id="acc-doctor-01",
        username="doctor",
        hashed_password=get_password_hash("Doctor@123"),
        full_name="Bác Sĩ Nguyễn Văn A",
        role="DOCTOR",
        status="ACTIVE",
    )
    manager = Account(
        id="acc-manager-01",
        username="manager",
        full_name="Ban điều hành mẫu",
        hashed_password=admin.hashed_password,
        role="HOSPITAL_MANAGER",
        status="ACTIVE",
    )
    db.add(manager)
    db.add(admin)
    db.add(doctor)

    # Tạo điểm dịch vụ mẫu
    sp_reception = ServicePoint(
        id="sp-reception",
        code="SP-REC",
        name="Quầy Tiếp Nhận",
        resource_count=2,
        avg_service_duration_seconds=300,
        queue_capacity=50,
    )
    sp_internal = ServicePoint(
        id="sp-internal",
        code="SP-INT",
        name="Phòng Khám Nội",
        room_number="Phòng 101",
        resource_count=1,
        avg_service_duration_seconds=600,
        queue_capacity=20,
    )
    db.add(sp_reception)
    db.add(sp_internal)

    # Dịch vụ khám mẫu
    es1 = ExamService(
        id="es-kham-noi",
        code="DV-NOI",
        name="Khám Nội Tổng Quát",
        category="Lâm sàng",
        default_service_point_id="sp-internal",
    )
    db.add(es1)

    # Bệnh nhân mẫu
    from datetime import date

    patient = Patient(
        id="pat-01",
        full_name="Trần Thị B",
        date_of_birth=date(1990, 5, 15),
        gender="FEMALE",
        phone_number="0987654321",
    )
    db.add(patient)

    db.commit()

    from seed.staffing_demo import seed_catalog

    seed_catalog(db)
    db.commit()

    try:
        yield db
    finally:
        db.close()
        Base.metadata.drop_all(bind=engine)


def verified_profile(db, point_id="sp-internal", specialty_code="NOI"):
    """Hồ sơ có căn cứ mẫu tường minh, dùng cho kiểm thử điều kiện phân công."""
    from app.models import DegreeType, Specialty

    return {
        "professional_title": "DOCTOR",
        "license_status": "VERIFIED",
        "verification_note": "Đối chiếu giấy phép mẫu trong kiểm thử",
        "degrees": [
            {
                "degree_type_id": db.query(DegreeType).filter_by(code="BS").one().id,
                "specialty_id": db.query(Specialty)
                .filter_by(code=specialty_code)
                .one()
                .id,
                "diploma_number": "TEST-DEGREE",
                "institution": "Đơn vị đào tạo mẫu",
                "graduation_year": 2020,
                "verification_status": "VERIFIED",
                "verification_note": "Đối chiếu văn bằng mẫu trong kiểm thử",
            }
        ],
        "practice_scopes": [
            {
                "service_point_id": point_id,
                "verification_status": "VERIFIED",
                "technical_verified": True,
                "verification_note": "Phạm vi mẫu được xác minh",
            }
        ],
    }
