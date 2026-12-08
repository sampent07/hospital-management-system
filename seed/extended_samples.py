"""Bản ghi mẫu bổ sung theo các loại thực thể, không ghi đè dữ liệu cũ."""

from collections import Counter
from datetime import timedelta
from uuid import NAMESPACE_URL, uuid5

from app.models import (
    Account,
    Authorization,
    Company,
    CompanyPackageRegistration,
    Constraint,
    Diagnosis,
    Doctor,
    Package,
    PackageConstraint,
    PackageServiceItem,
    PackageTier,
    PackageTierConstraint,
    Prescription,
    PrescriptionItem,
    Route,
    RouteDecision,
    RouteStep,
    StaffMember,
    StepConstraint,
    SystemLog,
    TreatmentPlan,
    Visit,
)


def seed_extended_samples(db, now):
    """Thêm dữ liệu mẫu xác định, trả số lượng mới theo loại; gọi lại không trùng."""
    counts = Counter()

    def key(value):
        return str(uuid5(NAMESPACE_URL, f"smart-opd/extended-v1/{value}"))

    def put(model, label, **values):
        identifier = key(label)
        obj = db.get(model, identifier)
        if obj is None:
            obj = model(id=identifier, **values)
            db.add(obj)
            db.flush()
            counts[model.__name__] += 1
        return obj

    doctor = db.query(Account).filter_by(username="doctor").first()
    coordinator = db.query(Account).filter_by(username="coordinator").first()
    admin = db.query(Account).filter_by(username="admin").first()
    package = db.query(Package).filter_by(status="ACTIVE").first()
    if not all((doctor, coordinator, admin, package)):
        raise RuntimeError(
            "Cần tài khoản demo và gói khám nền trước khi bổ sung dữ liệu."
        )
    for status in ("ACTIVE", "PENDING", "REJECTED", "DISABLED", "DELETED"):
        for base in (doctor, coordinator):
            label = f"staff/{base.role}/{status}"
            account = put(
                Account,
                label,
                username=f"{base.username}.sample.{status.lower()}",
                full_name=f"Nhân viên mẫu {base.role} {status}",
                role=base.role,
                status=status,
                hashed_password=base.hashed_password,
                assigned_service_point_id=base.assigned_service_point_id,
            )
            put(
                StaffMember,
                label,
                staff_type=base.role,
                phone_number="0900000099",
                email=f"{account.username}@example.invalid",
            )
            if base.role == "DOCTOR":
                put(
                    Doctor,
                    label,
                    specialty="Chuyên khoa mẫu",
                    license_number=f"SAMPLE-{status}",
                )
    tier = put(
        PackageTier, "tier", code="SAMPLE-TIER", name="Cấp độ gói mẫu", tier_order=10
    )
    copies = []
    for index in range(2):
        copied = put(
            Package,
            f"package/{index}",
            code=f"SAMPLE-PKG-{index}",
            name=f"Gói khám mẫu bổ sung {index + 1}",
            package_type="INDIVIDUAL" if index == 0 else "ENTERPRISE",
            package_tier_id=tier.id,
            description="Chỉ dùng kiểm thử giao diện, không phải tư vấn y khoa.",
            base_price=0,
            status="ACTIVE",
        )
        copies.append(copied)
        for item in package.service_items:
            put(
                PackageServiceItem,
                f"package/{index}/service/{item.exam_service_id}",
                package_id=copied.id,
                exam_service_id=item.exam_service_id,
                is_mandatory=True,
            )
    company = put(
        Company,
        "company",
        code="SAMPLE-COMPANY",
        name="Doanh nghiệp mẫu kiểm thử",
        tax_code="SAMPLE-NOT-REAL",
        contact_person="Người liên hệ mẫu",
        status="ACTIVE",
    )
    put(
        CompanyPackageRegistration,
        "company-registration",
        company_id=company.id,
        package_id=copies[1].id,
        target_group="Nhân viên mẫu",
        quantity_registered=50,
        valid_from=now - timedelta(days=1),
        valid_to=now + timedelta(days=90),
        status="ACTIVE",
    )
    # Ràng buộc tắt chỉ phục vụ xem dữ liệu, không đổi quy tắc khám đang dùng.
    rule = put(
        Constraint,
        "constraint",
        code="SAMPLE-INACTIVE",
        name="Ràng buộc mẫu chưa kích hoạt",
        status="INACTIVE",
    )
    put(
        PackageConstraint,
        "package-constraint",
        constraint_id=rule.id,
        source_package_id=copies[0].id,
        target_package_id=copies[1].id,
        relation_type="MUTEX",
    )
    put(
        PackageTierConstraint,
        "tier-constraint",
        constraint_id=rule.id,
        package_id=copies[0].id,
        package_tier_id=tier.id,
        relation_type="REQUIRED",
    )
    items = package.service_items
    if len(items) >= 2:
        put(
            StepConstraint,
            "step-constraint",
            constraint_id=rule.id,
            prior_service_id=items[0].exam_service_id,
            later_service_id=items[1].exam_service_id,
            relation_type="PRECEDES",
        )
    for visit in (
        db.query(Visit)
        .filter(Visit.visit_code.like("DEMO-%"), Visit.status == "COMPLETED")
        .all()
    ):
        put(
            Diagnosis,
            f"diagnosis/{visit.id}",
            visit_id=visit.id,
            doctor_id=doctor.id,
            diagnosis_description="Nhận định mẫu để kiểm thử phiếu, không phải chẩn đoán thực.",
        )
        put(
            TreatmentPlan,
            f"plan/{visit.id}",
            visit_id=visit.id,
            doctor_id=doctor.id,
            plan_content="Kế hoạch mẫu để kiểm thử hiển thị.",
            status="COMPLETED",
            estimated_duration_days=1,
        )
        prescription = put(
            Prescription,
            f"prescription/{visit.id}",
            visit_id=visit.id,
            doctor_id=doctor.id,
            doctor_advice="Đơn mẫu không có giá trị sử dụng y khoa.",
        )
        put(
            PrescriptionItem,
            f"drug/{visit.id}",
            prescription_id=prescription.id,
            drug_name="Thuốc mẫu kiểm thử",
            dosage="Hàm lượng mẫu",
            unit="đơn vị mẫu",
            quantity=1,
            usage_instructions="Không dùng điều trị; dữ liệu kiểm thử.",
        )
    for status in ("PENDING", "ACTIVE", "REVOKED", "EXPIRED"):
        authorization = put(
            Authorization,
            f"authorization/{status}",
            doctor_id=doctor.id,
            coordinator_id=coordinator.id,
            scope="Hỗ trợ nghiệp vụ mẫu",
            status=status,
            started_at=now - timedelta(days=2),
            ended_at=now + timedelta(days=2)
            if status != "EXPIRED"
            else now - timedelta(days=1),
            accepted_at=None if status == "PENDING" else now - timedelta(days=1),
        )
        put(
            SystemLog,
            f"authorization-log/{status}",
            actor_id=admin.id,
            action_type="SAMPLE_DATA_ADDED",
            target_type="AUTHORIZATION",
            target_id=authorization.id,
            details={"sample": True},
        )
    for original in (
        db.query(Route)
        .join(Visit)
        .filter(Visit.visit_code.like("DEMO-%"), Route.version == 1)
        .order_by(Route.id)
        .limit(2)
        .all()
    ):
        proposal = put(
            Route,
            f"rejected-route/{original.id}",
            visit_id=original.visit_id,
            version=2,
            status="REJECTED",
            creation_reason="RECALC_REQUEST",
            suggestion_source="MANUAL",
            estimated_total_duration_seconds=original.estimated_total_duration_seconds,
        )
        for step in original.steps:
            put(
                RouteStep,
                f"route-step/{step.id}",
                route_id=proposal.id,
                visit_progress_id=step.visit_progress_id,
                step_order=step.step_order,
                estimated_wait_seconds=step.estimated_wait_seconds,
                estimated_service_seconds=step.estimated_service_seconds,
            )
        put(
            RouteDecision,
            f"route-decision/{original.id}",
            route_id=proposal.id,
            visit_id=proposal.visit_id,
            decision_type="KEPT_EXISTING",
            decided_by_id=coordinator.id,
            is_proxy_action=True,
        )
    return dict(counts)
