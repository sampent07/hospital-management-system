"""Bổ sung danh mục mẫu qua nghiệp vụ Admin, không ghi đè gói hoặc lịch sử cũ."""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

from app.core.database import SessionLocal
from app.models import Account, Constraint, ExamService, Package, PackageTier
from app.schemas.admin import ConstraintWrite, PackageWrite
from app.services.admin_service import AdminService


def extend_catalog(db, actor_id):
    """Nạp gói/ràng buộc còn thiếu từ JSON; trả số tạo mới, lỗi nếu thiếu danh mục nền."""
    data = json.loads(Path(__file__).with_suffix(".json").read_text(encoding="utf-8"))
    service = AdminService(db)
    services = {r.code: r.id for r in db.query(ExamService)}
    tiers = {r.code: r.id for r in db.query(PackageTier)}
    packages = {r.code: r.id for r in db.query(Package)}
    created = {"packages": 0, "constraints": 0}
    for raw in data["packages"]:
        if raw["code"] in packages:
            continue
        payload = {
            k: v for k, v in raw.items() if k not in {"tier_code", "service_codes"}
        }
        payload.update(
            kind="packages",
            package_tier_id=tiers[raw["tier_code"]],
            service_ids=[services[c] for c in raw["service_codes"]],
        )
        saved = service.save_catalog("packages", PackageWrite(**payload), actor_id)
        packages[raw["code"]] = saved["id"]
        created["packages"] += 1
    existing = {r.code for r in db.query(Constraint)}
    references = {
        "STEP_PACKAGE": (services, packages),
        "TIER": (packages, tiers),
        "PACKAGE": (packages, packages),
    }
    for raw in data["constraints"]:
        if raw["code"] in existing:
            continue
        source, target = references[raw["scope"]]
        source_type, target_type = {
            "STEP_PACKAGE": (ExamService, Package),
            "TIER": (Package, PackageTier),
            "PACKAGE": (Package, Package),
        }[raw["scope"]]
        source_name = db.query(source_type.name).filter(source_type.id == source[raw["source"]]).scalar()
        target_name = db.query(target_type.name).filter(target_type.id == target[raw["target"]]).scalar()
        relation_text = {
            "MUTEX": "không được chọn đồng thời với",
            "REQUIRED": "bắt buộc phải đi kèm",
            "INCLUDES": "bao gồm",
            "PRECEDES": "phải được thực hiện trước",
            "ALLOWED": "được phép áp dụng với",
            "EXCLUDED": "không được phép áp dụng với",
        }
        scope_text = {
            "STEP_PACKAGE": "dịch vụ trong gói khám",
            "TIER": "cấp độ của gói khám",
            "PACKAGE": "quan hệ giữa các gói khám",
        }
        payload = {k: v for k, v in raw.items() if k not in {"source", "target"}}
        payload.update(
            kind="constraints",
            source_id=source[raw["source"]],
            target_id=target[raw["target"]],
            constraint_level="STRICT",
            description=(
                f"Phạm vi {scope_text[raw['scope']]}: {source_name} "
                f"{relation_text[raw['relation_type']]} {target_name}. "
                "Quy tắc áp dụng theo danh mục bệnh viện; không thay thế chỉ định chuyên môn của bác sĩ."
            ),
        )
        service.save_catalog("constraints", ConstraintWrite(**payload), actor_id)
        created["constraints"] += 1
    return created


if __name__ == "__main__":
    with SessionLocal() as session:
        actor = session.query(Account).filter_by(role="ADMIN", status="ACTIVE").first()
        if actor is None:
            raise ValueError("Cần Admin hoạt động để ghi nhật ký bổ sung danh mục.")
        print(extend_catalog(session, actor.id))
