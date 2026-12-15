"""Nạp danh mục và nhân sự mẫu rõ nguồn; không xác minh tự động bằng cấp dạng chữ cũ."""

import json
import sys
from pathlib import Path
from secrets import token_urlsafe

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.database import SessionLocal
from app.models import Account, Package, ServicePoint, SystemLog
from app.models.staffing import (
    DegreeType,
    RoomStaffRequirement,
    Specialty,
    SpecialtyDegreeType,
    SpecialtyRoom,
)
from app.schemas.admin import AccountCreate
from app.services.admin_service import AdminService
from app.services.staffing_service import StaffingService

from seed.account_names import find_seed_account


def seed_catalog(db):
    """Nạp danh mục/mapping idempotent; chỉ liên kết phòng đã tồn tại, không tạo phòng."""
    data = json.loads(
        Path(__file__).with_name("staffing_catalog.json").read_text(encoding="utf-8")
    )
    degree_types, specialties = {}, {}
    for raw in data["degree_types"]:
        row = db.query(DegreeType).filter_by(code=raw["code"]).first()
        if row is None:
            row = DegreeType(**raw)
            db.add(row)
            db.flush()
        degree_types[row.code] = row
    points = db.query(ServicePoint).all()
    missing = []
    for raw in data["specialties"]:
        row = db.query(Specialty).filter_by(code=raw["code"]).first()
        if row is None:
            row = Specialty(code=raw["code"], name=raw["name"])
            db.add(row)
            db.flush()
        specialties[row.code] = row
        for code in raw["degree_type_codes"]:
            key = (row.id, degree_types[code].id)
            if db.get(SpecialtyDegreeType, key) is None:
                db.add(SpecialtyDegreeType(specialty_id=key[0], degree_type_id=key[1]))
        matches = [
            p
            for p in points
            if p.code in raw["room_codes"]
            or p.name.casefold() in {n.casefold() for n in raw["room_names"]}
        ]
        if not matches:
            missing.append(raw["code"])
        for point in matches:
            if db.get(SpecialtyRoom, (row.id, point.id)) is None:
                db.add(SpecialtyRoom(specialty_id=row.id, service_point_id=point.id))
    for raw in data["room_requirements"]:
        point = next((p for p in points if p.code == raw["point_code"]), None)
        if point and db.get(RoomStaffRequirement, point.id) is None:
            db.add(
                RoomStaffRequirement(
                    service_point_id=point.id,
                    **{k: v for k, v in raw.items() if k != "point_code"},
                )
            )
    db.flush()
    return data, degree_types, specialties, missing


def load_staffing_demo():
    """Bổ sung nhân sự còn thiếu, gói rõ thành phần; giữ mật khẩu, khóa và lịch sử cũ."""
    with SessionLocal() as db:
        actor = (
            db.query(Account)
            .filter_by(role="SYSTEM_ADMIN", status="ACTIVE")
            .order_by(Account.created_at)
            .first()
        )
        if actor is None:
            raise ValueError("Cần tạo Admin và chạy seed/admin_demo.py trước.")
        _data, types, _specialties, missing = seed_catalog(db)
        db.add(
            SystemLog(
                actor_id=actor.id,
                action_type="STAFFING_CATALOG_SEED",
                target_type="staffing",
                details={"source": "staffing_catalog.json"},
            )
        )
        db.commit()
        created = 0
        for point in db.query(ServicePoint).filter_by(status="ACTIVE").all():
            requirement = db.get(RoomStaffRequirement, point.id)
            if requirement is None:
                continue
            roles = (
                ["COORDINATOR"]
                if requirement.room_kind == "RECEPTION"
                else ["DOCTOR", "COORDINATOR"]
            )
            for role in roles:
                staff = (
                    db.query(Account)
                    .filter_by(
                        role=role, status="ACTIVE", assigned_service_point_id=point.id
                    )
                    .all()
                )
                if role == "COORDINATOR" and staff:
                    continue
                if role == "DOCTOR" and any(
                    any(
                        r["id"] == point.id and r["state"] == "ELIGIBLE"
                        for r in StaffingService(db).eligibility(a.id)
                    )
                    for a in staff
                ):
                    continue
                username = f"staffing-demo-{'bs' if role == 'DOCTOR' else 'dps'}-{point.code.lower()}"
                if find_seed_account(db, username):
                    continue  # Không tự mở lại hoặc nhân bản tài khoản mẫu đã bị khóa/chuyển phòng.
                payload = {
                    "username": username,
                    "password": token_urlsafe(24),
                    "full_name": json.loads(
                        Path(__file__)
                        .with_name("staffing_catalog.json")
                        .read_text(encoding="utf-8")
                    )["sample_staff_names"][point.code][role],
                    "role": role,
                    "assigned_service_point_id": point.id,
                    "transfer_reason": "Bổ sung nhân sự demo theo cấu hình mẫu",
                }
                if role == "DOCTOR":
                    mapping = (
                        db.query(SpecialtyRoom)
                        .filter_by(service_point_id=point.id)
                        .first()
                    )
                    if mapping is None:
                        continue
                    specialty = db.get(Specialty, mapping.specialty_id)
                    if specialty is None:
                        raise ValueError(
                            "Mapping tham chiếu chuyên ngành không tồn tại."
                        )
                    payload.update(
                        license_number=f"DEMO-LICENSE-{point.code}",
                        specialty=specialty.name,
                        professional_profile={
                            "professional_title": "DOCTOR",
                            "license_status": "VERIFIED",
                            "verification_note": "Hồ sơ mẫu mới được khai báo rõ trong seed; không dùng như giấy phép thật.",
                            "degrees": [
                                {
                                    "degree_type_id": types["BS"].id,
                                    "specialty_id": specialty.id,
                                    "diploma_number": f"DEMO-DEGREE-{point.code}",
                                    "institution": "Cơ sở đào tạo mẫu Smart OPD",
                                    "graduation_year": 2020,
                                    "verification_status": "VERIFIED",
                                    "verification_note": "Văn bằng mẫu mới của bộ seed, không chuyển đổi bằng cấp cũ.",
                                }
                            ],
                            "practice_scopes": [
                                {
                                    "service_point_id": point.id,
                                    "verification_status": "VERIFIED",
                                    "technical_verified": requirement.requires_technical_verification,
                                    "verification_note": "Phạm vi và năng lực kỹ thuật mẫu theo cấu hình demo.",
                                }
                            ],
                        },
                    )
                AdminService(db).create_account(
                    AccountCreate.model_validate(payload), actor.id
                )
                created += 1
        catalog = json.loads(
            Path(__file__)
            .with_name("admin_hospital_data.json")
            .read_text(encoding="utf-8")
        )
        renamed = 0
        for raw in catalog["packages"]:
            package = db.query(Package).filter_by(code=raw["code"]).first()
            if package and (
                package.name != raw["name"] or package.description != raw["description"]
            ):
                package.name, package.description = raw["name"], raw["description"]
                db.add(
                    SystemLog(
                        actor_id=actor.id,
                        action_type="UPDATE",
                        target_type="packages",
                        target_id=package.id,
                        details={
                            "source": "staffing_demo",
                            "fields": ["name", "description"],
                        },
                    )
                )
                renamed += 1
        db.commit()
        print(
            f"Created sample staff: {created}; updated package descriptions: {renamed}; specialties without existing rooms: {len(missing)}"
        )


if __name__ == "__main__":
    load_staffing_demo()
