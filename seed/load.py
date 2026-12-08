import json
import os
import sys
from datetime import datetime, date, timedelta

# Thêm đường dẫn backend vào sys.path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "backend")))

from app.core.database import SessionLocal, Base, engine, get_utc_now
from app.core.security import get_password_hash
from app.models import (
    Account,
    StaffMember,
    Doctor,
    ServicePoint,
    ExamService,
    PackageTier,
    Package,
    PackageServiceItem,
    Patient,
    MedicalRecord,
    Visit,
    VisitProgress,
    Route,
    RouteStep,
    ExamResult,
    Appointment,
    Authorization,
)
from notification_samples import seed_rich_notifications


def load_seed_data():
    print("=== ĐANG NẠP DỮ LIỆU MẪU TOÀN DIỆN (COMPREHENSIVE SEED DATA) ===")
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()

    seed_file = os.path.join(os.path.dirname(__file__), "seed_data.json")
    with open(seed_file, "r", encoding="utf-8") as f:
        data = json.load(f)

    # 1. Điểm dịch vụ
    print("-> 1. Nạp điểm dịch vụ...")
    for sp_data in data["service_points"]:
        sp = db.query(ServicePoint).filter(ServicePoint.id == sp_data["id"]).first()
        if not sp:
            sp = ServicePoint(**sp_data)
            db.add(sp)
    db.commit()

    # 2. Dịch vụ khám
    print("-> 2. Nạp danh mục dịch vụ khám...")
    for es_data in data["exam_services"]:
        es = db.query(ExamService).filter(ExamService.id == es_data["id"]).first()
        if not es:
            es = ExamService(**es_data)
            db.add(es)
    db.commit()

    # 3. Cấp độ gói
    print("-> 3. Nạp cấp độ gói...")
    for tier_data in data["package_tiers"]:
        tier = db.query(PackageTier).filter(PackageTier.id == tier_data["id"]).first()
        if not tier:
            tier = PackageTier(**tier_data)
            db.add(tier)
    db.commit()

    # 4. Gói khám và bảng nối dịch vụ
    print("-> 4. Nạp gói khám...")
    for pkg_data in data["packages"]:
        pkg = db.query(Package).filter(Package.id == pkg_data["id"]).first()
        if not pkg:
            services = pkg_data.pop("services", [])
            pkg = Package(**pkg_data)
            db.add(pkg)
            db.flush()
            for s_id in services:
                psi = PackageServiceItem(
                    package_id=pkg.id,
                    exam_service_id=s_id,
                    is_mandatory=True
                )
                db.add(psi)
    db.commit()

    # 5. Tài khoản
    print("-> 5. Nạp tài khoản và nhân viên...")
    for acc_data in data["accounts"]:
        acc = db.query(Account).filter(Account.id == acc_data["id"]).first()
        if not acc:
            raw_password = acc_data.pop("password")
            specialty = acc_data.pop("specialty", None)
            license_number = acc_data.pop("license_number", None)

            acc = Account(
                hashed_password=get_password_hash(raw_password),
                **acc_data
            )
            db.add(acc)
            db.flush()

            if acc.role in ["DOCTOR", "COORDINATOR", "ADMIN"]:
                staff = db.query(StaffMember).filter(StaffMember.id == acc.id).first()
                if not staff:
                    staff = StaffMember(
                        id=acc.id,
                        staff_type=acc.role,
                        phone_number="0901234567" if acc.role == "DOCTOR" else "0912345678",
                        email=f"{acc.username}@phongkham.vn"
                    )
                    db.add(staff)
                    db.flush()

                if acc.role == "DOCTOR":
                    doc = db.query(Doctor).filter(Doctor.id == acc.id).first()
                    if not doc:
                        doc = Doctor(
                            id=acc.id,
                            specialty=specialty or "Đa khoa",
                            license_number=license_number or "CCHN-001"
                        )
                        db.add(doc)
    db.commit()

    # 6. Bệnh nhân mẫu
    print("-> 6. Nạp thông tin bệnh nhân...")
    for pat_data in data["patients"]:
        pat = db.query(Patient).filter(Patient.id == pat_data["id"]).first()
        if not pat:
            dob_str = pat_data.pop("date_of_birth")
            dob = datetime.strptime(dob_str, "%Y-%m-%d").date()
            pat = Patient(date_of_birth=dob, **pat_data)
            db.add(pat)
    db.commit()

    # 7. Tiền sử bệnh án (STAFF-05)
    print("-> 7. Nạp tiền sử bệnh án & cảnh báo dị ứng...")
    for med_data in data.get("medical_records", []):
        med = db.query(MedicalRecord).filter(MedicalRecord.id == med_data["id"]).first()
        if not med:
            med = MedicalRecord(**med_data)
            db.add(med)
    db.commit()

    # 8. Lượt khám mẫu (Visits)
    print("-> 8. Nạp các lượt khám đang diễn ra trong viện...")
    now = get_utc_now()
    for v_data in data.get("visits", []):
        v = db.query(Visit).filter(Visit.id == v_data["id"]).first()
        if not v:
            v = Visit(
                **v_data,
                check_in_at=now - timedelta(minutes=45),
                created_by_id="acc-02-coord"
            )
            db.add(v)
    db.commit()

    # 9. Tiến độ dịch vụ tại các phòng khám (Hàng đợi, Đang khám, Hoàn thành)
    print("-> 9. Nạp tiến độ dịch vụ tại bàn khám & các phòng cận lâm sàng...")
    for prog_data in data.get("visit_progress", []):
        p = db.query(VisitProgress).filter(VisitProgress.id == prog_data["id"]).first()
        if not p:
            st = prog_data.get("status")
            queued_at = now - timedelta(minutes=30) if st in ["WAITING", "IN_PROGRESS", "COMPLETED"] else None
            started_at = now - timedelta(minutes=15) if st in ["IN_PROGRESS", "COMPLETED"] else None
            completed_at = now - timedelta(seconds=20) if st == "COMPLETED" else None

            p = VisitProgress(
                **prog_data,
                assigned_at=now - timedelta(minutes=40),
                queued_at=queued_at,
                started_at=started_at,
                completed_at=completed_at,
                performed_by_id="acc-03-doctor" if "internal" in prog_data["id"] else "acc-02-coord"
            )
            db.add(p)
    db.commit()

    # 10. Kết quả xét nghiệm & Cận lâm sàng (STAFF-09)
    print("-> 10. Nạp kết quả cận lâm sàng mẫu...")
    for res_data in data.get("exam_results", []):
        res = db.query(ExamResult).filter(ExamResult.id == res_data["id"]).first()
        if not res:
            res = ExamResult(**res_data, recorded_at=now - timedelta(minutes=10))
            db.add(res)
    db.commit()

    # 11. Lộ trình khám thông minh (STAFF-12)
    print("-> 11. Nạp lộ trình khám thông minh của AI...")
    for r_data in data.get("routes", []):
        steps = r_data.pop("steps", [])
        r = db.query(Route).filter(Route.id == r_data["id"]).first()
        if not r:
            r = Route(**r_data, created_at=now - timedelta(minutes=40))
            db.add(r)
            db.flush()
            for s_data in steps:
                st = db.query(RouteStep).filter(RouteStep.id == s_data["id"]).first()
                if not st:
                    st = RouteStep(route_id=r.id, **s_data)
                    db.add(st)
    db.commit()

    # 12. Lịch hẹn khám & Tái khám (STAFF-13)
    print("-> 12. Nạp danh sách lịch hẹn & tái khám...")
    for appt_data in data.get("appointments", []):
        offset = appt_data.pop("appointment_time_offset_days", 1)
        appt = db.query(Appointment).filter(Appointment.id == appt_data["id"]).first()
        if not appt:
            appt = Appointment(
                **appt_data,
                appointment_time=now + timedelta(days=offset, hours=2)
            )
            db.add(appt)
    db.commit()

    # 13. Ủy quyền Bác sĩ - Thư ký (STAFF-14 & 15)
    print("-> 13. Nạp giấy ủy quyền nghiệp vụ...")
    for auth_data in data.get("authorizations", []):
        days = auth_data.pop("days_valid", 30)
        auth = db.query(Authorization).filter(Authorization.id == auth_data["id"]).first()
        if not auth:
            is_active = auth_data.get("status") == "ACTIVE"
            auth = Authorization(
                **auth_data,
                started_at=now - timedelta(days=1),
                ended_at=now + timedelta(days=days),
                accepted_at=now - timedelta(days=1) if is_active else None
            )
            db.add(auth)
    db.commit()

    # 14. Thông báo mẫu cho tất cả vai trò (Notifications)
    print("-> 14. Nạp thông báo mẫu phong phú cho Doctor, Coordinator, Admin, Patient...")
    added_notifs = seed_rich_notifications(db, now)
    db.commit()
    print(f"   Đã nạp {added_notifs} thông báo mẫu.")

    db.close()
    print("=== NẠP DỮ LIỆU MẪU HOÀN TẤT THÀNH CÔNG (100% SẴN SÀNG TEST) ===")


if __name__ == "__main__":
    load_seed_data()
