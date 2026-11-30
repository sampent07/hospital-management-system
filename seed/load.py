import json
import os
import sys
from datetime import datetime, timedelta

# Thêm đường dẫn backend vào sys.path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "backend")))
sys.path.insert(0, "/app")

from app.core.database import SessionLocal, Base, engine, get_utc_now
from app.core.security import get_password_hash
from sqlalchemy import text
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
    PatientPackageRegistration,
    Appointment,
    Visit,
    VisitProgress,
    Route,
    RouteStep,
    Constraint,
    Company,
    CompanyPackageRegistration,
    CompanyExamBatch,
    CompanyBatchPatient,
    HealthSummary,
)


def load_seed_data():
    print("=== ĐANG NẠP DỮ LIỆU MẪU (SEED DATA) ===")
    Base.metadata.create_all(bind=engine)

    # Đảm bảo các cột mới tồn tại trong bảng SQLite hoặc PostgreSQL hiện có
    with engine.connect() as conn:
        for tbl, col, col_type in [
            ("patients", "patient_code", "VARCHAR(40)"),
            ("doctors", "schedule_summary", "VARCHAR(200)"),
            ("doctors", "education", "TEXT"),
            ("doctors", "experience", "TEXT"),
            ("doctors", "memberships", "TEXT"),
            ("doctors", "avatar_url", "TEXT"),
            ("doctors", "license_number", "VARCHAR(50)"),
            ("visits", "department_name", "VARCHAR(100)"),
            ("visits", "admission_days", "INTEGER DEFAULT 0"),
            ("exam_results", "test_value", "VARCHAR(50)"),
            ("exam_results", "reference_range", "VARCHAR(50)"),
            ("exam_results", "unit", "VARCHAR(20)"),
            ("exam_results", "is_abnormal", "BOOLEAN DEFAULT 0"),
            ("exam_results", "modality", "VARCHAR(20)"),
            ("exam_results", "body_part", "VARCHAR(100)"),
            ("exam_results", "image_urls", "TEXT"),
            ("conclusions", "health_rating", "VARCHAR(20)"),
            ("conclusions", "certificate_type", "VARCHAR(50)"),
            ("patients", "company_id", "VARCHAR(36)"),
            ("patients", "company_join_status", "VARCHAR(20)"),
            ("patients", "company_joined_at", "TIMESTAMPTZ"),
            ("patients", "is_health_share_consented", "BOOLEAN DEFAULT FALSE"),
            ("patients", "creator_type", "VARCHAR(20) DEFAULT 'PATIENT'"),
            ("patients", "employee_code", "VARCHAR(50)"),
            ("patients", "department", "VARCHAR(100)"),
            ("patients", "rejection_reason", "TEXT"),
            ("companies", "account_id", "VARCHAR(36)"),
        ]:
            try:
                conn.execute(text(f"ALTER TABLE {tbl} ADD COLUMN {col} {col_type}"))
                conn.commit()
            except Exception:
                try:
                    conn.rollback()
                except Exception:
                    pass

        # Cập nhật mã bệnh nhân cho các bản ghi cũ nếu chưa có
        try:
            conn.execute(text("UPDATE patients SET patient_code = 'BN-' || SUBSTR(id, 1, 8) WHERE patient_code IS NULL"))
            conn.commit()
        except Exception:
            try:
                conn.rollback()
            except Exception:
                pass

    db = SessionLocal()

    seed_file = os.path.join(os.path.dirname(__file__), "seed_data.json")
    with open(seed_file, "r", encoding="utf-8") as f:
        data = json.load(f)

    # 1. Điểm dịch vụ
    print("-> Nạp điểm dịch vụ...")
    for sp_data in data["service_points"]:
        sp = db.query(ServicePoint).filter(ServicePoint.id == sp_data["id"]).first()
        if not sp:
            sp = ServicePoint(**sp_data)
            db.add(sp)
    db.commit()

    # 2. Dịch vụ khám
    print("-> Nạp danh mục dịch vụ khám...")
    for es_data in data["exam_services"]:
        es = db.query(ExamService).filter(ExamService.id == es_data["id"]).first()
        if not es:
            es = ExamService(**es_data)
            db.add(es)
    db.commit()

    # 3. Cấp độ gói
    print("-> Nạp cấp độ gói...")
    for tier_data in data["package_tiers"]:
        tier = db.query(PackageTier).filter(PackageTier.id == tier_data["id"]).first()
        if not tier:
            tier = PackageTier(**tier_data)
            db.add(tier)
    db.commit()

    # 4. Gói khám và bảng nối dịch vụ
    print("-> Nạp gói khám...")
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
    print("-> Nạp tài khoản và nhân viên...")
    for acc_data in data["accounts"]:
        acc = db.query(Account).filter(Account.id == acc_data["id"]).first()
        if acc:
            # Giữ mật khẩu/tài khoản đã chạy nhưng đồng bộ tên hiển thị của fixture.
            acc.full_name = acc_data["full_name"]
        else:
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
                staff = StaffMember(
                    id=acc.id,
                    staff_type=acc.role
                )
                db.add(staff)
                db.flush()

                if acc.role == "DOCTOR":
                    doc = Doctor(
                        id=acc.id,
                        specialty=specialty or "Đa khoa",
                        license_number=license_number or "CCHN-001"
                    )
                    db.add(doc)
    db.commit()

    # 6. Bệnh nhân mẫu
    print("-> Nạp thông tin bệnh nhân...")
    for pat_data in data["patients"]:
        pat = db.query(Patient).filter(Patient.id == pat_data["id"]).first()
        dob_str = pat_data.pop("date_of_birth")
        dob = datetime.strptime(dob_str, "%Y-%m-%d").date()
        if pat:
            for field, value in pat_data.items():
                setattr(pat, field, value)
            pat.date_of_birth = dob
        else:
            pat = Patient(date_of_birth=dob, **pat_data)
            db.add(pat)
    db.commit()

    # 7. Đăng ký gói cá nhân của bệnh nhân
    print("-> Nạp đăng ký gói bệnh nhân...")
    now = get_utc_now()
    for registration_data in data.get("patient_package_registrations", []):
        registration = db.query(PatientPackageRegistration).filter(
            PatientPackageRegistration.id == registration_data["id"]
        ).first()
        if registration:
            continue
        requested_at = now - timedelta(minutes=registration_data["minutes_ago"])
        paid_at = registration_data.get("paid_minutes_ago")
        registration = PatientPackageRegistration(
            id=registration_data["id"],
            patient_id=registration_data["patient_id"],
            package_id=registration_data["package_id"],
            price_snapshot=db.query(Package).filter(Package.id == registration_data["package_id"]).one().base_price,
            status=registration_data["status"],
            requested_at=requested_at,
            reviewed_by_id=registration_data.get("reviewed_by_id"),
            reviewed_at=(now - timedelta(minutes=registration_data.get("paid_minutes_ago", 0) + 5))
            if registration_data.get("reviewed_by_id") else None,
            paid_at=now - timedelta(minutes=paid_at) if paid_at is not None else None,
            payment_method=registration_data.get("payment_method"),
        )
        db.add(registration)
    db.commit()

    # 8. Lịch hẹn: mã nhập và nội dung QR dùng chung một giá trị
    print("-> Nạp lịch hẹn bệnh nhân...")
    now = get_utc_now()
    for appointment_data in data.get("appointments", []):
        appointment = db.query(Appointment).filter(Appointment.id == appointment_data["id"]).first()
        if appointment:
            continue
        appt_time_str = appointment_data.get("appointment_time")
        if appt_time_str:
            appt_time = datetime.fromisoformat(appt_time_str.replace("Z", "+00:00"))
        else:
            appt_time = now + timedelta(minutes=appointment_data.get("minutes_from_now", 60))

        appointment = Appointment(
            id=appointment_data["id"],
            patient_id=appointment_data["patient_id"],
            package_id=appointment_data.get("package_id"),
            package_registration_id=appointment_data.get("package_registration_id"),
            appointment_time=appt_time,
            appointment_type="PACKAGE",
            appointment_code=appointment_data["appointment_code"],
            doctor_id=appointment_data.get("doctor_id", "acc-03-doctor"),
            status=appointment_data["status"],
        )
        db.add(appointment)
    db.commit()

    # 9. Một lượt khám đã check-in để demo tiến độ và hàng đợi; các lịch hẹn khác vẫn dùng được để thử check-in.
    print("-> Nạp lượt khám và tiến độ bệnh nhân...")
    now = get_utc_now()
    for visit_data in data.get("visits", []):
        visit = db.query(Visit).filter(Visit.id == visit_data["id"]).first()
        if not visit:
            visit = Visit(
                id=visit_data["id"],
                visit_code=visit_data["visit_code"],
                patient_id=visit_data["patient_id"],
                appointment_id=visit_data.get("appointment_id"),
                package_id=visit_data.get("package_id"),
                visit_type=visit_data["visit_type"],
                reception_channel=visit_data["reception_channel"],
                is_priority=False,
                queue_number=visit_data["queue_number"],
                status=visit_data["status"],
                check_in_at=now - timedelta(minutes=visit_data["minutes_ago"]),
                created_by_id=visit_data.get("created_by_id"),
            )
            db.add(visit)
    db.commit()

    progress_statuses = {"WAITING", "IN_PROGRESS", "COMPLETED"}
    for progress_data in data.get("visit_progress", []):
        progress = db.query(VisitProgress).filter(VisitProgress.id == progress_data["id"]).first()
        if progress:
            continue
        changed_at = now - timedelta(minutes=progress_data["minutes_ago"])
        status = progress_data["status"]
        progress = VisitProgress(
            id=progress_data["id"],
            visit_id=progress_data["visit_id"],
            exam_service_id=progress_data["exam_service_id"],
            service_point_id=progress_data["service_point_id"],
            service_source="PACKAGE",
            status=status,
            assigned_at=changed_at,
            queued_at=changed_at if status in progress_statuses else None,
            started_at=changed_at if status in {"IN_PROGRESS", "COMPLETED"} else None,
            completed_at=changed_at if status == "COMPLETED" else None,
            performed_by_id=progress_data.get("performed_by_id"),
            version=2 if status != "NOT_STARTED" else 1,
        )
        db.add(progress)
    db.commit()

    # 10. Lộ trình hiện hành gồm đúng các dịch vụ chưa hoàn thành
    print("-> Nạp lộ trình hiện hành...")
    for route_data in data.get("routes", []):
        route = db.query(Route).filter(Route.id == route_data["id"]).first()
        if not route:
            route = Route(
                id=route_data["id"],
                visit_id=route_data["visit_id"],
                version=route_data["version"],
                creation_reason=route_data["creation_reason"],
                status=route_data["status"],
                suggestion_source=route_data["suggestion_source"],
                estimated_total_duration_seconds=route_data["estimated_total_duration_seconds"],
                created_at=now - timedelta(minutes=route_data["minutes_ago"]),
            )
            db.add(route)
    db.commit()

    for step_data in data.get("route_steps", []):
        step = db.query(RouteStep).filter(RouteStep.id == step_data["id"]).first()
        if not step:
            db.add(RouteStep(**step_data))
    db.commit()

    # 11. Nạp lịch khám bác sĩ (DoctorSchedule - LICHKHAM trong ERD)
    from app.models.customer import DoctorSchedule
    import calendar
    from datetime import date
    import uuid

    if db.query(DoctorSchedule).count() == 0:
        print("-> Nạp lịch khám bác sĩ (Sáng: 06:30 - 11:00, Chiều: 13:30 - 15:30)...")
        slots_weekday = [
            ("06:30", "07:30"), ("07:30", "08:30"), ("08:30", "09:30"),
            ("09:30", "10:30"), ("10:30", "11:00"), ("13:30", "14:30"), ("14:30", "15:30"),
        ]
        slots_saturday = [
            ("06:30", "07:30"), ("07:30", "08:30"), ("08:30", "09:30"),
            ("09:30", "10:30"), ("10:30", "11:00"),
        ]
        for year, month in [(2026, 11), (2026, 12)]:
            _, num_days = calendar.monthrange(year, month)
            for d in range(1, num_days + 1):
                cur_date = date(year, month, d)
                if cur_date.weekday() == 6:  # Chủ nhật nghỉ
                    continue
                slots = slots_saturday if cur_date.weekday() == 5 else slots_weekday
                is_full = (month == 11 and d in (18, 25))
                for start_t, end_t in slots:
                    db.add(DoctorSchedule(
                        id=str(uuid.uuid4()),
                        doctor_id="acc-03-doctor",
                        service_point_id="sp-02-internal",
                        package_id=None,
                        work_date=cur_date,
                        start_time=start_t,
                        end_time=end_t,
                        max_slots=10,
                        current_booked=10 if is_full else 0,
                        status="FULL" if is_full else "AVAILABLE",
                    ))
        db.commit()

    from app.models.clinical import (
        Diagnosis,
        Prescription,
        PrescriptionItem,
        Conclusion,
        ExamResult,
        TreatmentPlan,
        Invoice,
    )
    from app.models.customer import MedicalRecord

    # 12. Nạp hồ sơ sức khỏe mẫu (Khám bệnh, Nhập viện, Khám sức khỏe, PACS, Kết quả xét nghiệm)
    print("-> Nạp dữ liệu mẫu Hồ sơ sức khỏe (Khám bệnh, Nhập viện, Khám sức khỏe, PACS)...")

    # Hồ sơ người thân của tài khoản patient
    patient_acc = db.query(Account).filter(Account.username == "patient").first()
    pat_acc_id = patient_acc.id if patient_acc else "acc-04-patient"

    # Xác định ID bệnh nhân chính
    main_pat = db.query(Patient).filter(Patient.account_id == pat_acc_id).first()
    main_pat_id = main_pat.id if main_pat else "pat-01-hung"

    grandpa = db.query(Patient).filter(Patient.id == "pat-grandpa-01").first()
    if not grandpa:
        grandpa = Patient(
            id="pat-grandpa-01",
            account_id=pat_acc_id,
            patient_code="BN-ONGHUNG",
            full_name="Nguyễn Văn Hùng (Ông)",
            date_of_birth=datetime(1950, 3, 12).date(),
            gender="MALE",
            phone_number="0987111222",
            id_card_number="079050012345",
            country="Việt Nam",
            address="215 Hồng Bàng, P.11, Q.5, TP.HCM",
        )
        db.add(grandpa)

    grandma = db.query(Patient).filter(Patient.id == "pat-grandma-01").first()
    if not grandma:
        grandma = Patient(
            id="pat-grandma-01",
            account_id=pat_acc_id,
            patient_code="BN-BAMAI",
            full_name="Lê Thị Mai (Bà)",
            date_of_birth=datetime(1955, 8, 20).date(),
            gender="FEMALE",
            phone_number="0987333444",
            id_card_number="079055012346",
            country="Việt Nam",
            address="215 Hồng Bàng, P.11, Q.5, TP.HCM",
        )
        db.add(grandma)
    db.commit()

    # Tiền sử bệnh lý (HOSOBENHAN)
    for p_id, med_hist, fam_hist, alg in [
        (main_pat_id, "Viêm mũi dị ứng mạn tính, trào ngược dạ dày thực quản nhẹ", "Không ghi nhận", "Dị ứng phấn hoa, tôm cua biển"),
        ("pat-grandpa-01", "Tăng huyết áp vô căn 10 năm, Đái tháo đường type 2 (đang kiểm soát)", "Cha có tiền sử đột quỵ", "Chưa phát hiện dị ứng thuốc"),
        ("pat-grandma-01", "Thoái hóa khớp gối nguyên phát độ II, loãng xương", "Không ghi nhận", "Dị ứng Penicillin"),
    ]:
        mr = db.query(MedicalRecord).filter(MedicalRecord.patient_id == p_id).first()
        if not mr:
            db.add(MedicalRecord(
                id=str(uuid.uuid4()),
                patient_id=p_id,
                medical_history=med_hist,
                family_history=fam_hist,
                allergies=alg,
            ))
    db.commit()

    # 12.1. Đợt khám bệnh ngoại trú mẫu cho main_pat_id
    v_out = db.query(Visit).filter(Visit.id == "visit-outpatient-demo").first()
    if not v_out:
        v_out = Visit(
            id="visit-outpatient-demo",
            visit_code="VK-202611-0012",
            patient_id=main_pat_id,
            visit_type="OUTPATIENT",
            department_name="Khoa Khám Nội Tổng Quát",
            reception_channel="APP",
            is_priority=False,
            queue_number=18,
            status="COMPLETED",
            check_in_at=now - timedelta(days=2, hours=4),
            completed_at=now - timedelta(days=2, hours=1),
        )
        db.add(v_out)
        db.flush()

        # Chẩn đoán
        db.add(Diagnosis(
            id="diag-demo-01",
            visit_id=v_out.id,
            doctor_id="acc-03-doctor",
            icd10_code="J20.9",
            diagnosis_description="Viêm phế quản cấp thể bội nhiễm / Theo dõi trào ngược dạ dày",
        ))

        # Kết luận & Giấy chứng nhận
        db.add(Conclusion(
            id="conc-demo-01",
            visit_id=v_out.id,
            doctor_id="acc-03-doctor",
            conclusion_text="Viêm đường hô hấp trên và viêm phế quản cấp. Đã kê đơn thuốc kháng sinh kết hợp long đờm điều trị ngoại trú.",
            doctor_recommendation="Nghỉ ngơi, uống nhiều nước ấm, tránh uống nước đá và tiếp xúc máy lạnh nhiệt độ thấp. Tái khám sau 5 ngày nếu còn sốt.",
            certificate_type="GIAY_NGHI_VIEC_BHXH",
            health_rating=None,
        ))

        # Đơn thuốc
        pres = Prescription(
            id="pres-demo-01",
            visit_id=v_out.id,
            doctor_id="acc-03-doctor",
            prescribed_at=v_out.completed_at,
            doctor_advice="Uống thuốc đúng giờ sau ăn, không tự ý ngưng kháng sinh khi chưa đủ 7 ngày.",
        )
        db.add(pres)
        db.flush()

        db.add(PrescriptionItem(
            id="pres-item-01",
            prescription_id=pres.id,
            drug_name="Amoxicillin + Clavulanic Acid (Augmentin)",
            dosage="1000mg",
            unit="Viên",
            quantity=14,
            usage_instructions="Ngày uống 2 lần, mỗi lần 1 viên sau ăn sáng - chiều",
        ))
        db.add(PrescriptionItem(
            id="pres-item-02",
            prescription_id=pres.id,
            drug_name="Paracetamol 500mg (Panadol)",
            dosage="500mg",
            unit="Viên",
            quantity=10,
            usage_instructions="Uống 1 viên khi sốt trên 38.5°C hoặc đau họng nhiều, cách ít nhất 4-6 tiếng",
        ))
        db.add(PrescriptionItem(
            id="pres-item-03",
            prescription_id=pres.id,
            drug_name="Acetylcystein (Fluimucil)",
            dosage="200mg",
            unit="Gói",
            quantity=15,
            usage_instructions="Ngày 2 lần, mỗi lần 1 gói hòa tan trong 100ml nước ấm sau ăn",
        ))

        # Tiến trình khám và cận lâm sàng
        vp_blood = VisitProgress(
            id="vp-blood-demo",
            visit_id=v_out.id,
            exam_service_id="es-05-xn-mau",
            service_point_id="sp-06-lab",
            service_source="DOCTOR_ORDER",
            status="COMPLETED",
            assigned_at=v_out.check_in_at,
            completed_at=v_out.completed_at,
        )
        vp_xray = VisitProgress(
            id="vp-xray-demo",
            visit_id=v_out.id,
            exam_service_id="es-04-xq-nguc",
            service_point_id="sp-05-xray",
            service_source="DOCTOR_ORDER",
            status="COMPLETED",
            assigned_at=v_out.check_in_at,
            completed_at=v_out.completed_at,
        )
        db.add(vp_blood)
        db.add(vp_xray)
        db.flush()

        # Kết quả xét nghiệm máu (Lab result)
        db.add(ExamResult(
            id="res-lab-01",
            visit_progress_id=vp_blood.id,
            result_content="Tổng phân tích tế bào máu ngoại vi (CBC). Bạch cầu tăng nhẹ, các dòng hồng cầu và tiểu cầu trong giới hạn bình thường.",
            test_value="11.4",
            reference_range="4.0 - 10.0",
            unit="10^9/L",
            is_abnormal=True,
            attachment_url="https://images.unsplash.com/photo-1579154204601-01588f351e67?auto=format&fit=crop&w=800&q=80",
            recorded_by_id="acc-03-doctor",
        ))
        db.add(ExamResult(
            id="res-lab-02",
            visit_progress_id=vp_blood.id,
            result_content="Số lượng hồng cầu (RBC).",
            test_value="4.65",
            reference_range="3.8 - 5.3",
            unit="10^12/L",
            is_abnormal=False,
            recorded_by_id="acc-03-doctor",
        ))
        db.add(ExamResult(
            id="res-lab-03",
            visit_progress_id=vp_blood.id,
            result_content="Huyết sắc tố Hemoglobin (HGB).",
            test_value="138",
            reference_range="120 - 160",
            unit="g/L",
            is_abnormal=False,
            recorded_by_id="acc-03-doctor",
        ))

        # Kết quả X-quang PACS
        db.add(ExamResult(
            id="res-pacs-01",
            visit_progress_id=vp_xray.id,
            result_content="Hình ảnh rốn phổi đậm nhẹ hai bên. Không thấy nốt mờ bất thường hay tổn thương đông đặc nhu mô phổi. Chỉ số tim - lồng ngực bình thường.",
            modality="XR",
            body_part="Ngực thẳng (Chest AP/PA)",
            image_urls="https://images.unsplash.com/photo-1516549655169-df83a0774514?auto=format&fit=crop&w=800&q=80,https://images.unsplash.com/photo-1530497610245-94d3c16cda28?auto=format&fit=crop&w=800&q=80",
            recorded_by_id="acc-03-doctor",
        ))

        # Hóa đơn biên lai viện phí
        db.add(Invoice(
            id="inv-demo-01",
            invoice_code="HD-202611-0089",
            visit_id=v_out.id,
            patient_id=main_pat_id,
            payer_name="Trần Thị B",
            payer_phone="0987654321",
            total_amount=450000,
            payment_status="PAID",
            payment_method="VNPAY",
            description="Thanh toán viện phí khám bệnh ngoại trú, tiền công khám và đơn thuốc",
        ))

    # 12.2. Đợt nhập viện nội trú mẫu cho pat-grandpa-01
    v_in = db.query(Visit).filter(Visit.id == "visit-inpatient-demo").first()
    if not v_in:
        v_in = Visit(
            id="visit-inpatient-demo",
            visit_code="VK-202611-NOITRU",
            patient_id="pat-grandpa-01",
            visit_type="INPATIENT",
            department_name="Khoa Nội Tim Mạch - Can Thiệp",
            admission_days=5,
            reception_channel="COUNTER",
            is_priority=True,
            queue_number=1,
            status="COMPLETED",
            check_in_at=now - timedelta(days=12),
            completed_at=now - timedelta(days=7),
        )
        db.add(v_in)
        db.flush()

        db.add(Diagnosis(
            id="diag-in-01",
            visit_id=v_in.id,
            doctor_id="acc-03-doctor",
            icd10_code="I10",
            diagnosis_description="Cơn tăng huyết áp kịch phát (HA vào viện 190/105 mmHg) / Đái tháo đường type 2",
        ))

        db.add(TreatmentPlan(
            id="treat-in-01",
            visit_id=v_in.id,
            doctor_id="acc-03-doctor",
            plan_content="Hạ áp khẩn cấp bằng truyền tĩnh mạch Nicardipine. Kiểm soát đường huyết bằng phác đồ Insulin nền kết hợp thuốc uống. Theo dõi điện tim liên tục 48 giờ.",
            status="COMPLETED",
        ))

        db.add(Conclusion(
            id="conc-in-01",
            visit_id=v_in.id,
            doctor_id="acc-03-doctor",
            conclusion_text="Sau 5 ngày điều trị nội trú, huyết áp bệnh nhân ổn định mức 125/80 mmHg, đường huyết đói 6.4 mmol/L. Không xuất hiện cơn chóng mặt hay đau ngực. Cho xuất viện điều trị duy trì.",
            doctor_recommendation="Tuân thủ uống thuốc hạ áp mỗi sáng. Tự đo huyết áp tại nhà ngày 2 lần. Tái khám chuyên khoa Tim mạch sau 2 tuần hoặc ngay khi huyết áp > 160 mmHg.",
            certificate_type="GIAY_RA_VIEN",
        ))

        vp_echo = VisitProgress(
            id="vp-echo-demo",
            visit_id=v_in.id,
            exam_service_id="es-06-sieu-am",
            service_point_id="sp-07-ultrasound",
            service_source="DOCTOR_ORDER",
            status="COMPLETED",
            assigned_at=v_in.check_in_at,
            completed_at=v_in.completed_at,
        )
        db.add(vp_echo)
        db.flush()

        db.add(ExamResult(
            id="res-pacs-echo",
            visit_progress_id=vp_echo.id,
            result_content="Siêu âm doppler tim màu: Chức năng tâm thu thất trái bảo tồn (EF = 62%). Dày nhẹ đồng tâm thất trái do tăng huyết áp. Hở nhẹ van 2 lá (1/4). Không rối loạn vận động vùng.",
            modality="US",
            body_part="Siêu âm Tim Doppler màu",
            image_urls="https://images.unsplash.com/photo-1579684385127-1ef15d508118?auto=format&fit=crop&w=800&q=80",
            recorded_by_id="acc-03-doctor",
        ))

        db.add(Invoice(
            id="inv-demo-inpatient",
            invoice_code="HD-202611-0042",
            visit_id=v_in.id,
            patient_id="pat-grandpa-01",
            payer_name="Nguyễn Văn Hùng",
            payer_phone="0987111222",
            total_amount=3200000,
            payment_status="PAID",
            payment_method="TRANSFER",
            description="Quyết toán viện phí đợt điều trị nội trú 5 ngày - Khoa Nội Tim Mạch",
        ))

    # 12.3. Đợt khám sức khỏe định kỳ mẫu cho pat-grandma-01
    v_chk = db.query(Visit).filter(Visit.id == "visit-checkup-demo").first()
    if not v_chk:
        v_chk = Visit(
            id="visit-checkup-demo",
            visit_code="VK-202611-KSK01",
            patient_id="pat-grandma-01",
            package_id="pkg-01-basic",
            visit_type="HEALTH_CHECKUP",
            department_name="Trung Tâm Khám Sức Khỏe Định Kỳ",
            reception_channel="COUNTER",
            is_priority=False,
            queue_number=5,
            status="COMPLETED",
            check_in_at=now - timedelta(days=20),
            completed_at=now - timedelta(days=20, hours=-3),
        )
        db.add(v_chk)
        db.flush()

        db.add(Conclusion(
            id="conc-chk-01",
            visit_id=v_chk.id,
            doctor_id="acc-03-doctor",
            conclusion_text="Xếp loại sức khỏe: Loại I (Rất khỏe). Các cơ quan tuần hoàn, hô hấp, tiêu hóa, mắt, tai mũi họng bình thường.",
            doctor_recommendation="Tiếp tục duy trì chế độ dinh dưỡng giàu chất xơ, bổ sung Canxi & Vitamin D cho người lớn tuổi. Khám sức khỏe định kỳ hàng năm.",
            certificate_type="CHUNG_NHAN_SUC_KHOE",
            health_rating="LOAI_1",
        ))

        db.add(Invoice(
            id="inv-demo-checkup",
            invoice_code="HD-202611-0015",
            visit_id=v_chk.id,
            patient_id="pat-grandma-01",
            payer_name="Lê Thị Mai",
            payer_phone="0987333444",
            total_amount=1500000,
            payment_status="PAID",
            payment_method="CASH",
            description="Hóa đơn thanh toán Gói khám sức khỏe tổng quát định kỳ",
        ))

    # 13. Dữ liệu mẫu Doanh nghiệp và Tóm tắt sức khỏe (TOMTATSUCKHOE)
    print("-> Nạp dữ liệu mẫu Doanh nghiệp và Tóm tắt sức khỏe (TOMTATSUCKHOE)...")
    comp_acc = db.query(Account).filter(Account.username == "fpt_enterprise").first()
    if not comp_acc:
        comp_acc = Account(
            id="acc-comp-fpt",
            username="fpt_enterprise",
            full_name="Trần Thị Thu Thảo (Đại diện FPT Software)",
            role="ADMIN",
            hashed_password=get_password_hash("Company@123"),
            status="ACTIVE",
        )
        db.add(comp_acc)
        db.flush()

    comp = db.query(Company).filter(Company.id == "comp-01-fpt").first()
    if not comp:
        comp = Company(
            id="comp-01-fpt",
            account_id=comp_acc.id,
            code="DN-FPT-01",
            name="Tập Đoàn Công Nghệ FPT - Chi Nhánh TP.HCM",
            tax_code="0101248141",
            contact_person="Trần Thị Thu Thảo (HR Manager)",
            phone_number="02873007300",
            email="contact-hr@fpt.com.vn",
            address="Lô T2-1.2, Đường D1, Khu Công Nghệ Cao, TP. Thủ Đức, TP.HCM",
            status="ACTIVE",
        )
        db.add(comp)
        db.flush()
    else:
        comp.account_id = comp_acc.id
        db.flush()

    # Hợp đồng gói 1: Gói Cơ bản (50 suất)
    comp_reg1 = db.query(CompanyPackageRegistration).filter(CompanyPackageRegistration.id == "cpr-01-fpt").first()
    if not comp_reg1:
        comp_reg1 = CompanyPackageRegistration(
            id="cpr-01-fpt",
            company_id="comp-01-fpt",
            package_id="pkg-01-basic",
            target_group="Nhân viên văn phòng & Kỹ sư phần mềm",
            quantity_registered=50,
            valid_from=now - timedelta(days=60),
            valid_to=now + timedelta(days=90),
            status="ACTIVE",
        )
        db.add(comp_reg1)
        db.flush()

    # Hợp đồng gói 2: Gói Nâng cao (20 suất)
    comp_reg2 = db.query(CompanyPackageRegistration).filter(CompanyPackageRegistration.id == "cpr-02-fpt").first()
    if not comp_reg2:
        comp_reg2 = CompanyPackageRegistration(
            id="cpr-02-fpt",
            company_id="comp-01-fpt",
            package_id="pkg-03-vip",
            target_group="Cán bộ quản lý & Chuyên gia cấp cao",
            quantity_registered=20,
            valid_from=now - timedelta(days=10),
            valid_to=now + timedelta(days=120),
            status="ACTIVE",
        )
        db.add(comp_reg2)
        db.flush()

    # Cập nhật thông tin nhân viên Nguyễn Văn Hùng
    hung_patient = db.query(Patient).filter(Patient.id == main_pat_id).first()
    if hung_patient:
        hung_patient.company_id = "comp-01-fpt"
        hung_patient.employee_code = "FPT-0012"
        hung_patient.department = "Phát triển Phần mềm 1"
        hung_patient.company_join_status = "DA_THAM_GIA"
        hung_patient.company_joined_at = now - timedelta(days=30)
        hung_patient.is_health_share_consented = True
        hung_patient.creator_type = "PATIENT"

    # Nhân viên 2: Hoàng Minh Tuấn (do DN tạo hộ)
    proxy_emp = db.query(Patient).filter(Patient.id == "pat-emp-proxy-01").first()
    if not proxy_emp:
        proxy_emp = Patient(
            id="pat-emp-proxy-01",
            account_id=None,
            patient_code="BN-NV-FPT01",
            employee_code="FPT-0089",
            department="Kiểm thử QA",
            full_name="Hoàng Minh Tuấn",
            date_of_birth=datetime(1996, 5, 12).date(),
            gender="MALE",
            phone_number="0912999888",
            id_card_number="079096001234",
            country="Việt Nam",
            address="TP. Thủ Đức, TP.HCM",
            company_id="comp-01-fpt",
            company_join_status="DA_THAM_GIA",
            company_joined_at=now - timedelta(days=20),
            is_health_share_consented=False,
            creator_type="COMPANY",
        )
        db.add(proxy_emp)
        db.flush()
    else:
        proxy_emp.employee_code = "FPT-0089"
        proxy_emp.department = "Kiểm thử QA"

    # Danh sách nhân viên mẫu FPT bổ sung để kiểm tra liên kết hệ thống
    additional_employees = [
        {
            "id": "pat-emp-fpt-03",
            "patient_code": "BN-NV-FPT03",
            "employee_code": "FPT-0105",
            "department": "Hạ tầng Cloud & DevOps",
            "full_name": "Lê Thanh Hà",
            "date_of_birth": datetime(1995, 7, 14).date(),
            "gender": "FEMALE",
            "phone_number": "0913555777",
            "id_card_number": "079195003344",
            "company_join_status": "DA_THAM_GIA",
            "is_health_share_consented": True,
            "creator_type": "PATIENT",
        },
        {
            "id": "pat-emp-fpt-04",
            "patient_code": "BN-NV-FPT04",
            "employee_code": "FPT-0043",
            "department": "Viện Trí tuệ Nhân tạo (AI Lab)",
            "full_name": "Phạm Quốc Bảo",
            "date_of_birth": datetime(1992, 11, 3).date(),
            "gender": "MALE",
            "phone_number": "0914222333",
            "id_card_number": "079092005566",
            "company_join_status": "DA_THAM_GIA",
            "is_health_share_consented": True,
            "creator_type": "PATIENT",
        },
        {
            "id": "pat-emp-fpt-05",
            "patient_code": "BN-NV-FPT05",
            "employee_code": "FPT-0210",
            "department": "Tài chính Kế toán",
            "full_name": "Trần Thị Mai Anh",
            "date_of_birth": datetime(1998, 3, 25).date(),
            "gender": "FEMALE",
            "phone_number": "0918444555",
            "id_card_number": "079198007788",
            "company_join_status": "DA_THAM_GIA",
            "is_health_share_consented": True,
            "creator_type": "PATIENT",
        },
        {
            "id": "pat-emp-fpt-06",
            "patient_code": "BN-NV-FPT06",
            "employee_code": "FPT-0312",
            "department": "An toàn Thông tin (CyberSec)",
            "full_name": "Đỗ Minh Khôi",
            "date_of_birth": datetime(1997, 9, 18).date(),
            "gender": "MALE",
            "phone_number": "0933777888",
            "id_card_number": "079097009900",
            "company_join_status": "CHO_DUYET",
            "is_health_share_consented": True,
            "creator_type": "PATIENT",
        },
        {
            "id": "pat-emp-fpt-07",
            "patient_code": "BN-NV-FPT07",
            "employee_code": "FPT-0418",
            "department": "Nhân sự & Tuyển dụng (HR)",
            "full_name": "Ngô Bích Thảo",
            "date_of_birth": datetime(1999, 12, 10).date(),
            "gender": "FEMALE",
            "phone_number": "0977888999",
            "id_card_number": "079199001122",
            "company_join_status": "CHO_DUYET",
            "is_health_share_consented": False,
            "creator_type": "PATIENT",
        },
        {
            "id": "pat-emp-fpt-08",
            "patient_code": "BN-NV-FPT08",
            "employee_code": "FPT-9999",
            "department": "Ứng viên tự do",
            "full_name": "Vũ Hoàng Long",
            "date_of_birth": datetime(2000, 1, 1).date(),
            "gender": "MALE",
            "phone_number": "0901234567",
            "id_card_number": "079000008899",
            "company_join_status": "TU_CHOI",
            "rejection_reason": "Mã nhân viên không khớp với dữ liệu nhân sự FPT đang hoạt động.",
            "is_health_share_consented": False,
            "creator_type": "PATIENT",
        },
    ]

    for emp_info in additional_employees:
        p = db.query(Patient).filter(Patient.id == emp_info["id"]).first()
        if not p:
            p = Patient(
                company_id="comp-01-fpt",
                company_joined_at=now - timedelta(days=10) if emp_info["company_join_status"] == "DA_THAM_GIA" else None,
                country="Việt Nam",
                address="TP. Hồ Chí Minh",
                **emp_info,
            )
            db.add(p)
        else:
            for k, v in emp_info.items():
                setattr(p, k, v)
    db.commit()

    # Tạo tóm tắt sức khỏe mẫu (TOMTATSUCKHOE) cho các nhân viên đã có kết luận
    summaries_data = [
        {
            "id": "hs-demo-hung",
            "patient_id": main_pat_id,
            "company_id": "comp-01-fpt",
            "visit_id": v_out.id if v_out else "visit-outpatient-demo",
            "health_classification": "LOAI_2",
            "need_followup": False,
            "need_specialist_exam": True,
            "general_notes": "Sức khỏe loại II: Thể lực tốt, huyết áp ổn định. Cần lưu ý theo dõi viêm mũi dị ứng và trào ngược dạ dày.",
            "publish_status": "PUBLISHED",
            "published_at": now - timedelta(days=2),
        },
        {
            "id": "hs-demo-ha",
            "patient_id": "pat-emp-fpt-03",
            "company_id": "comp-01-fpt",
            "visit_id": v_out.id if v_out else "visit-outpatient-demo",
            "health_classification": "LOAI_1",
            "need_followup": False,
            "need_specialist_exam": False,
            "general_notes": "Sức khỏe loại I (Rất tốt): Các chỉ số huyết học, sinh hóa máu, X-Quang phổi và thị lực hoàn toàn bình thường.",
            "publish_status": "PUBLISHED",
            "published_at": now - timedelta(days=3),
        },
        {
            "id": "hs-demo-bao",
            "patient_id": "pat-emp-fpt-04",
            "company_id": "comp-01-fpt",
            "visit_id": v_out.id if v_out else "visit-outpatient-demo",
            "health_classification": "LOAI_3",
            "need_followup": True,
            "need_specialist_exam": True,
            "general_notes": "Sức khỏe loại III: Cận loạn thị tiến triển (MP: -3.5D, MT: -4.0D). Tiền tăng huyết áp (135/85 mmHg). Cần khám chuyên khoa Mắt và điều chỉnh chế độ sinh hoạt.",
            "publish_status": "PUBLISHED",
            "published_at": now - timedelta(days=1),
        },
    ]

    for sd in summaries_data:
        hs = db.query(HealthSummary).filter(HealthSummary.id == sd["id"]).first()
        if not hs:
            hs = HealthSummary(**sd)
            db.add(hs)
        else:
            for k, v in sd.items():
                setattr(hs, k, v)
    db.commit()

    # 14. Dữ liệu mẫu Đợt khám doanh nghiệp (DOTKHAMDOANHNGHIEP & PHANBODOTKHAM)
    print("-> Nạp dữ liệu mẫu Đợt khám doanh nghiệp (DOTKHAMDOANHNGHIEP)...")
    
    # Đợt 1: Đang diễn ra Q4/2026 (thuộc gói 1)
    batch_fpt_q4 = db.query(CompanyExamBatch).filter(CompanyExamBatch.id == "batch-01-fpt").first()
    if not batch_fpt_q4:
        batch_fpt_q4 = CompanyExamBatch(
            id="batch-01-fpt",
            company_id="comp-01-fpt",
            company_package_registration_id="cpr-01-fpt",
            batch_code="DOT-FPT-2026-Q4",
            name="Đợt Khám Sức Khỏe Định Kỳ Khối Công Nghệ Q4/2026",
            start_date=(now - timedelta(days=5)).date(),
            end_date=(now + timedelta(days=25)).date(),
            general_notes="Khám sức khỏe tổng quát theo thông tư 32 cho toàn bộ kỹ sư và nhân viên FPT.",
            status="IN_PROGRESS",
            created_at=now - timedelta(days=10),
            confirmed_at=now - timedelta(days=8),
        )
        db.add(batch_fpt_q4)
        db.flush()

    # Phân bổ nhân sự vào Đợt 1
    batch_patients_q4 = [
        ("bp-01-hung", "batch-01-fpt", main_pat_id, "COMPLETED"),
        ("bp-02-tuan", "batch-01-fpt", "pat-emp-proxy-01", "ASSIGNED"),
        ("bp-03-ha", "batch-01-fpt", "pat-emp-fpt-03", "COMPLETED"),
        ("bp-04-bao", "batch-01-fpt", "pat-emp-fpt-04", "COMPLETED"),
        ("bp-05-maianh", "batch-01-fpt", "pat-emp-fpt-05", "ABSENT"),
    ]
    for bp_id, b_id, p_id, st in batch_patients_q4:
        bp = db.query(CompanyBatchPatient).filter(CompanyBatchPatient.id == bp_id).first()
        if not bp:
            bp = CompanyBatchPatient(
                id=bp_id,
                batch_id=b_id,
                patient_id=p_id,
                status=st,
                assigned_at=now - timedelta(days=7),
            )
            db.add(bp)
        else:
            bp.status = st

    # Đợt 2: Đã hoàn tất Q3/2026 (thuộc gói 1)
    batch_fpt_q3 = db.query(CompanyExamBatch).filter(CompanyExamBatch.id == "batch-02-fpt-q3").first()
    if not batch_fpt_q3:
        batch_fpt_q3 = CompanyExamBatch(
            id="batch-02-fpt-q3",
            company_id="comp-01-fpt",
            company_package_registration_id="cpr-01-fpt",
            batch_code="DOT-FPT-2026-Q3",
            name="Đợt Khám Sức Khỏe Đoàn Đợt 1 - Khối Hỗ Trợ Q3/2026",
            start_date=(now - timedelta(days=55)).date(),
            end_date=(now - timedelta(days=35)).date(),
            general_notes="Đợt khám cho khối hành chính, nhân sự và văn phòng đại diện. Đã nghiệm thu.",
            status="COMPLETED",
            created_at=now - timedelta(days=60),
            confirmed_at=now - timedelta(days=58),
        )
        db.add(batch_fpt_q3)
        db.flush()

        bp_q3 = CompanyBatchPatient(
            id="bp-06-hung-q3",
            batch_id="batch-02-fpt-q3",
            patient_id=main_pat_id,
            status="COMPLETED",
            assigned_at=now - timedelta(days=50),
        )
        db.add(bp_q3)

    # Đợt 3: Đã xác nhận / Sắp tới cho Lãnh đạo (thuộc gói 2)
    batch_fpt_lead = db.query(CompanyExamBatch).filter(CompanyExamBatch.id == "batch-03-fpt-lead").first()
    if not batch_fpt_lead:
        batch_fpt_lead = CompanyExamBatch(
            id="batch-03-fpt-lead",
            company_id="comp-01-fpt",
            company_package_registration_id="cpr-02-fpt",
            batch_code="DOT-FPT-2027-LEAD",
            name="Đợt Tầm Soát Sức Khỏe Chuyên Sâu Cán Bộ Quản Lý 2027",
            start_date=(now + timedelta(days=10)).date(),
            end_date=(now + timedelta(days=20)).date(),
            general_notes="Chương trình khám VIP dành cho Giám đốc khối và Trưởng dự án cấp cao.",
            status="CONFIRMED",
            created_at=now - timedelta(days=3),
            confirmed_at=now - timedelta(days=1),
        )
        db.add(batch_fpt_lead)
        db.flush()

    db.commit()

    db.close()
    print("=== NẠP DỮ LIỆU MẪU HOÀN TẤT THÀNH CÔNG ===")


if __name__ == "__main__":
    load_seed_data()
