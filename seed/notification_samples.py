"""Dữ liệu thông báo mẫu phong phú cho UAT trên cả 4 vai trò (Doctor, Coordinator, Admin, Patient)."""

from datetime import timedelta
from uuid import NAMESPACE_URL, uuid5

from app.core.security import get_password_hash
from app.models import Account, Notification, Patient


def notif_sample_id(key: str) -> str:
    """Sinh UUID ổn định cho thông báo mẫu để chạy lặp lại không trùng."""
    return str(uuid5(NAMESPACE_URL, f"smart-opd/demo-notifications-v1/{key}"))


def ensure_demo_patient_account(db, now) -> Account:
    """Đảm bảo tài khoản bệnh nhân mẫu tồn tại và liên kết với pat-01-hung."""
    acc = db.query(Account).filter_by(id="acc-04-patient").first()
    if not acc:
        acc = Account(
            id="acc-04-patient",
            username="patient",
            hashed_password=get_password_hash("patient"),
            full_name="Lê Văn Hùng",
            role="PATIENT",
            status="ACTIVE",
            created_at=now,
        )
        db.add(acc)
        db.flush()
    patient = db.query(Patient).filter_by(id="pat-01-hung").first()
    if patient and not patient.account_id:
        patient.account_id = acc.id
        db.flush()
    return acc


def seed_rich_notifications(db, now) -> int:
    """Nạp bộ thông báo mẫu đa dạng cho Doctor, Coordinator, Admin và Patient."""
    ensure_demo_patient_account(db, now)
    doctor_id = "acc-03-doctor"
    coord_id = "acc-02-coord"
    admin_id = "acc-01-admin"
    patient_id = "acc-04-patient"

    entries = [
        # ================= DOCTOR (acc-03-doctor) =================
        (
            "doc-01", doctor_id, "RESULT_READY",
            "Có kết quả CLS mới: Lê Văn Hùng",
            "Xét nghiệm Tổng Phân Tích Tế Bào Máu (VK-20261111-001): WBC 6.8 G/L, RBC 4.85 T/L, Glucose 5.2 mmol/L.",
            "INFO", "IN_APP", False, 3, "EXAM_RESULT", "res-02-lab",
            {
                "visit_id": "visit-01-hung", "visit_code": "VK-20261111-001", "patient_name": "Lê Văn Hùng",
                "service_name": "Xét Nghiệm Tổng Phân Tích Tế Bào Máu (24 Chỉ Số)",
                "result_preview": "WBC: 6.8 G/L, RBC: 4.85 T/L, HGB: 146 g/L, Glucose: 5.2 mmol/L - Trong giới hạn bình thường.",
                "recorded_by_name": "Trần Thị Bích (KTV/Thư ký)", "recommended_tab": "doctor-consultation",
            },
        ),
        (
            "doc-02", doctor_id, "RESULT_READY",
            "Có kết quả X-Quang: Lê Văn Hùng",
            "Chụp X-Quang Tim Phổi Thẳng (VK-20261111-001): Hình ảnh tim phổi bình thường, không tràn dịch màng phổi.",
            "SUCCESS", "WEBSOCKET", False, 7, "EXAM_RESULT", "res-01-xray",
            {
                "visit_id": "visit-01-hung", "visit_code": "VK-20261111-001", "patient_name": "Lê Văn Hùng",
                "service_name": "Chụp X-Quang Tim Phổi Thẳng (KTS)",
                "result_preview": "Rốn phổi 2 bên không ứ huyết, bóng tim trong giới hạn bình thường.",
                "recorded_by_name": "BS. CK1 Nguyễn Văn An", "recommended_tab": "doctor-consultation",
            },
        ),
        (
            "doc-03", doctor_id, "QUEUE_ENTERED",
            "Bệnh nhân ưu tiên vào hàng đợi Phòng Khám Nội",
            "Nguyễn Thị Tám (Cụ Tám) (#002 - Bệnh nhân cao tuổi ưu tiên) vừa vào hàng đợi Khám Nội Tổng Quát.",
            "URGENT", "WEBSOCKET", False, 11, "VISIT_PROGRESS", "prog-02-tam-internal",
            {
                "visit_id": "visit-02-tam", "visit_code": "VK-20261111-002", "queue_number": 2,
                "patient_name": "Nguyễn Thị Tám (Cụ Tám)", "service_name": "Khám Nội Tổng Quát Chuyên Sâu",
                "service_point_name": "Phòng Khám Nội Tổng Quát", "room_number": "Phòng 101",
                "is_priority": True, "recommended_tab": "my-service-point",
            },
        ),
        (
            "doc-04", doctor_id, "OVERDUE_ALERT",
            "Cảnh báo ca khám vượt ngưỡng thời gian TB",
            "Ca khám của bệnh nhân Đặng Thị Hoa tại Phòng 101 đã thực hiện 16 phút (vượt 1.5x thời gian chuẩn 10 phút).",
            "WARNING", "IN_APP", False, 16, "VISIT_PROGRESS", "prog-03-hoa-internal",
            {
                "visit_code": "VK-20261111-004", "patient_name": "Đặng Thị Hoa",
                "service_point_name": "Phòng Khám Nội Tổng Quát", "room_number": "Phòng 101",
                "elapsed_minutes": 16, "threshold_minutes": 15, "recommended_tab": "my-service-point",
            },
        ),
        (
            "doc-05", doctor_id, "AUTHORIZATION_ACCEPTED",
            "Trần Thị Bích đã tiếp nhận ủy quyền",
            "Giấy ủy quyền tiếp nhận bệnh nhân và hỗ trợ cập nhật kết quả cận lâm sàng đã có hiệu lực (ACTIVE).",
            "SUCCESS", "IN_APP", False, 25, "AUTHORIZATION", "auth-01-active",
            {
                "authorization_id": "auth-01-active", "doctor_name": "BS. CK1 Nguyễn Văn An",
                "coordinator_name": "Trần Thị Bích",
                "scope": "Tiếp nhận bệnh nhân, hỗ trợ cập nhật kết quả cận lâm sàng và tối ưu lộ trình khám hộ bệnh nhân",
                "recommended_tab": "authorization",
            },
        ),
        (
            "doc-06", doctor_id, "QUEUE_FULL_ALERT",
            "Hàng đợi Phòng Siêu Âm Tổng Quát gần đầy",
            "Phòng Siêu Âm Tổng Quát (Phòng CĐHA-02) hiện có 14/15 người chờ. Cần cân nhắc khi chỉ định thêm.",
            "WARNING", "IN_APP", False, 34, "SERVICE_POINT", "sp-07-ultrasound",
            {
                "service_point_id": "sp-07-ultrasound", "service_point_name": "Phòng Siêu Âm Tổng Quát",
                "room_number": "Phòng CĐHA-02", "queue_capacity": 15, "waiting_count": 14,
                "recommended_tab": "my-service-point",
            },
        ),
        (
            "doc-07", doctor_id, "SERVICE_POINT_ASSIGNED",
            "Phân công điểm dịch vụ: Phòng Khám Nội Tổng Quát",
            "Admin đã phân công bạn phụ trách chính Phòng Khám Nội Tổng Quát (Phòng 101) trong ca trực hôm nay.",
            "INFO", "IN_APP", True, 75, "SERVICE_POINT", "sp-02-internal",
            {
                "service_point_id": "sp-02-internal", "service_point_name": "Phòng Khám Nội Tổng Quát",
                "room_number": "Phòng 101", "assigned_by_name": "Quản Trị Viên Hệ Thống",
                "recommended_tab": "my-service-point",
            },
        ),
        (
            "doc-08", doctor_id, "APPOINTMENT_CREATED",
            "Lịch hẹn tái khám mới: Lê Văn Hùng",
            "Lịch hẹn tái khám dạ dày và kiểm tra đáp ứng thuốc sau 7 ngày đã được ghi nhận.",
            "INFO", "IN_APP", True, 120, "APPOINTMENT", "appt-01-hung",
            {
                "appointment_id": "appt-01-hung", "patient_name": "Lê Văn Hùng", "patient_phone": "0903112233",
                "package_name": "Gói Khám Tiêu Chuẩn Toàn Diện", "appointment_type": "FOLLOW_UP",
                "notes": "Hẹn tái khám dạ dày và kiểm tra lại đáp ứng thuốc sau 7 ngày",
                "recommended_tab": "appointments",
            },
        ),
        (
            "doc-09", doctor_id, "PROFILE_CHANGE_DECIDED",
            "Hồ sơ cá nhân đã được phê duyệt",
            "Admin đã phê duyệt yêu cầu cập nhật số điện thoại và email liên hệ công việc của bạn.",
            "SUCCESS", "IN_APP", True, 210, "PROFILE_REQUEST", "req-doc-01",
            {
                "approved": True, "reviewer_name": "Quản Trị Viên Hệ Thống",
                "changes": {"phone_number": "0901234567", "email": "doctor.an@phongkham.vn"},
            },
        ),
        (
            "doc-10", doctor_id, "PROGRESS_UNDONE",
            "Hoàn tác trạng thái tại Phòng Khám Nội",
            "Trần Thị Bích đã hoàn tác tiến độ của bệnh nhân Phạm Thị Lan từ COMPLETED về IN_PROGRESS để bổ sung kết quả.",
            "WARNING", "IN_APP", True, 280, "VISIT_PROGRESS", "prog-03-lan",
            {
                "visit_code": "VK-20261111-003", "patient_name": "Phạm Thị Lan",
                "service_name": "Khám Nội Tổng Quát Chuyên Sâu", "service_point_name": "Phòng Khám Nội Tổng Quát",
                "from_status": "COMPLETED", "to_status": "IN_PROGRESS", "actor_name": "Trần Thị Bích",
                "recommended_tab": "my-service-point",
            },
        ),
        (
            "doc-11", doctor_id, "RESULT_READY",
            "Có kết quả XN Máu: Nguyễn Quang Minh (Bé Minh)",
            "Mẫu xét nghiệm huyết học của Bé Minh (DEMO-005) đã có kết quả, sẵn sàng cho bước kết luận.",
            "INFO", "IN_APP", False, 42, "EXAM_RESULT", "res-demo-05",
            {
                "visit_code": "DEMO-005", "patient_name": "Nguyễn Quang Minh (Bé Minh)",
                "service_name": "Xét Nghiệm Tổng Phân Tích Tế Bào Máu (24 Chỉ Số)",
                "result_preview": "Các chỉ số huyết học nằm trong ngưỡng tham chiếu nhi khoa bình thường.",
                "recorded_by_name": "KTV Xét Nghiệm", "recommended_tab": "doctor-consultation",
            },
        ),
        (
            "doc-12", doctor_id, "QUEUE_ENTERED",
            "Bệnh nhân mới vào hàng đợi: Lê Đức Thành",
            "Bệnh nhân Lê Đức Thành (#006) vừa hoàn tất chụp X-Quang và đã vào hàng đợi Phòng 101.",
            "INFO", "WEBSOCKET", False, 19, "VISIT_PROGRESS", "prog-06-thanh",
            {
                "visit_code": "VK-20261111-006", "queue_number": 6, "patient_name": "Lê Đức Thành",
                "service_name": "Khám Nội Tổng Quát Chuyên Sâu", "service_point_name": "Phòng Khám Nội Tổng Quát",
                "room_number": "Phòng 101", "recommended_tab": "my-service-point",
            },
        ),
        (
            "doc-13", doctor_id, "VISIT_CHECKED_IN",
            "Bệnh nhân ưu tiên vừa tiếp nhận: Cụ Nguyễn Thị Tám",
            "Quầy Lễ Tân vừa tiếp nhận bệnh nhân cao tuổi ưu tiên (#002, Gói Khám Chuyên Sâu VIP).",
            "URGENT", "IN_APP", True, 320, "VISIT", "visit-02-tam",
            {
                "visit_id": "visit-02-tam", "visit_code": "VK-20261111-002", "queue_number": 2,
                "patient_name": "Nguyễn Thị Tám (Cụ Tám)", "package_name": "Gói Khám Sức Khỏe Chuyên Sâu VIP",
                "is_priority": True, "reception_channel": "COUNTER", "recommended_tab": "reception",
            },
        ),
        (
            "doc-14", doctor_id, "QUEUE_ENTERED",
            "Bệnh nhân chờ tư vấn kết quả: Trần Minh Tuấn",
            "Bệnh nhân Trần Minh Tuấn (#009) đã vào hàng đợi đọc kết quả tại Phòng Khám Nội Tổng Quát.",
            "INFO", "IN_APP", False, 52, "VISIT_PROGRESS", "prog-09-tuan",
            {
                "visit_code": "VK-20261111-009", "queue_number": 9, "patient_name": "Trần Minh Tuấn",
                "service_name": "Khám Nội Tổng Quát Chuyên Sâu", "service_point_name": "Phòng Khám Nội Tổng Quát",
                "room_number": "Phòng 101", "recommended_tab": "my-service-point",
            },
        ),
        (
            "doc-15", doctor_id, "SERVICE_ORDERED",
            "Nhắc hoàn tất chỉ định bổ sung (DEMO-003)",
            "Lượt khám DEMO-003 có 2 dịch vụ cận lâm sàng bổ sung đã hoàn thành, đang chờ bác sĩ tổng hợp.",
            "INFO", "IN_APP", True, 410, "VISIT", "demo-003",
            {
                "visit_code": "DEMO-003", "patient_name": "Bệnh nhân mẫu 03",
                "service_names": ["Chụp X-Quang Tim Phổi Thẳng (KTS)", "Siêu Âm Ổ Bụng Tổng Quát Màu Doppler"],
                "service_count": 2, "recommended_tab": "doctor-consultation",
            },
        ),

        # ================= COORDINATOR (acc-02-coord) =================
        (
            "coord-01", coord_id, "AUTHORIZATION_REQUESTED",
            "Yêu cầu ủy quyền mới từ BS. CK1 Nguyễn Văn An",
            "Phạm vi: Hỗ trợ ghi nhận thông tin hồ sơ bệnh án & Đặt lịch tái khám chuyên khoa. Vui lòng xác nhận tiếp nhận.",
            "WARNING", "IN_APP", False, 4, "AUTHORIZATION", "auth-02-pending",
            {
                "authorization_id": "auth-02-pending", "doctor_name": "BS. CK1 Nguyễn Văn An",
                "coordinator_name": "Trần Thị Bích",
                "scope": "Hỗ trợ ghi nhận thông tin hồ sơ bệnh án & Đặt lịch tái khám chuyên khoa",
                "recommended_tab": "authorization",
            },
        ),
        (
            "coord-02", coord_id, "VISIT_CHECKED_IN",
            "Bệnh nhân ưu tiên vừa tiếp nhận: Nguyễn Thị Tám",
            "Bệnh nhân cao tuổi ưu tiên (#002) vừa check-in Gói Khám Chuyên Sâu VIP tại Kiosk Sảnh Tầng 1.",
            "URGENT", "WEBSOCKET", False, 9, "VISIT", "visit-02-tam",
            {
                "visit_id": "visit-02-tam", "visit_code": "VK-20261111-002", "queue_number": 2,
                "patient_name": "Nguyễn Thị Tám (Cụ Tám)", "package_name": "Gói Khám Sức Khỏe Chuyên Sâu VIP",
                "reception_channel": "KIOSK", "is_priority": True, "recommended_tab": "reception",
            },
        ),
        (
            "coord-03", coord_id, "QUEUE_FULL_ALERT",
            "Cảnh báo đầy hàng đợi tại Phòng Lấy Mẫu Xét Nghiệm",
            "Phòng XN-02 đã đạt ngưỡng 28/30 người chờ. Đề nghị điều phối bệnh nhân sang khung giờ/phòng X-Quang trước.",
            "WARNING", "WEBSOCKET", False, 14, "SERVICE_POINT", "sp-06-lab",
            {
                "service_point_id": "sp-06-lab", "service_point_name": "Phòng Lấy Mẫu Xét Nghiệm",
                "room_number": "Phòng XN-02", "queue_capacity": 30, "waiting_count": 28,
                "recommended_tab": "my-service-point",
            },
        ),
        (
            "coord-04", coord_id, "SERVICE_ORDERED",
            "Chỉ định mới cho lượt khám VK-20261111-001",
            "BS. CK1 Nguyễn Văn An vừa chỉ định thêm Siêu Âm Ổ Bụng Tổng Quát cho bệnh nhân Lê Văn Hùng.",
            "INFO", "IN_APP", False, 20, "VISIT", "visit-01-hung",
            {
                "visit_id": "visit-01-hung", "visit_code": "VK-20261111-001", "patient_name": "Lê Văn Hùng",
                "doctor_name": "BS. CK1 Nguyễn Văn An",
                "service_names": ["Siêu Âm Ổ Bụng Tổng Quát Màu Doppler"], "service_count": 1,
                "recommended_tab": "reception",
            },
        ),
        (
            "coord-05", coord_id, "ROUTE_DECISION",
            "Bệnh nhân vừa đổi sang lộ trình #2",
            "Lê Văn Hùng (VK-20261111-001) đã xác nhận chuyển sang chụp X-Quang trước để tiết kiệm ~12 phút.",
            "INFO", "WEBSOCKET", False, 27, "ROUTE", "route-01-hung",
            {
                "visit_id": "visit-01-hung", "visit_code": "VK-20261111-001", "patient_name": "Lê Văn Hùng",
                "version": 2, "decision_type": "ACCEPTED_NEW", "savings_minutes": 12,
                "recommended_tab": "my-service-point",
            },
        ),
        (
            "coord-06", coord_id, "VISIT_CONCLUDED",
            "Lượt khám DEMO-001 đã kết luận xong",
            "Bệnh nhân mẫu 01 đã được BS. CK1 Nguyễn Văn An kết luận khám. Sẵn sàng hỗ trợ in phiếu khám và hướng dẫn ra về.",
            "SUCCESS", "IN_APP", False, 35, "VISIT", "demo-001",
            {
                "visit_code": "DEMO-001", "patient_name": "Bệnh nhân mẫu 01",
                "doctor_name": "BS. CK1 Nguyễn Văn An",
                "conclusion_preview": "Kết luận mẫu dùng kiểm thử phiếu đã hoàn tất.",
                "recommended_tab": "reception",
            },
        ),
        (
            "coord-07", coord_id, "APPOINTMENT_CREATED",
            "Lịch hẹn mới cần xác nhận: Nguyễn Thị Tám",
            "Lịch hẹn khám chuyên sâu tim mạch & huyết áp ngày mai (09:00) đang ở trạng thái SCHEDULED.",
            "INFO", "IN_APP", False, 48, "APPOINTMENT", "appt-02-bac-tam",
            {
                "appointment_id": "appt-02-bac-tam", "patient_name": "Nguyễn Thị Tám (Cụ Tám)",
                "patient_phone": "0912345678", "package_name": "Gói Khám Sức Khỏe Chuyên Sâu VIP",
                "appointment_type": "PERIODIC", "recommended_tab": "appointments",
            },
        ),
        (
            "coord-08", coord_id, "OVERDUE_ALERT",
            "Cảnh báo chậm tiến độ tại Phòng Chụp X-Quang",
            "Bệnh nhân Hoàng Văn Nam (VK-20261111-008) đang thực hiện X-Quang quá 10 phút (hệ số 1.5x chuẩn 6 phút).",
            "WARNING", "IN_APP", False, 56, "VISIT_PROGRESS", "prog-09-nam-xray",
            {
                "visit_code": "VK-20261111-008", "patient_name": "Hoàng Văn Nam",
                "service_point_name": "Phòng Chụp X-Quang", "room_number": "Phòng CĐHA-01",
                "elapsed_minutes": 10, "recommended_tab": "my-service-point",
            },
        ),
        (
            "coord-09", coord_id, "ROUTE_PROPOSED",
            "Gợi ý hỗ trợ đổi lộ trình cho Cụ Nguyễn Thị Tám",
            "Hệ thống phát hiện phương án mới tiết kiệm 8 phút cho VK-20261111-002 (bệnh nhân cao tuổi cần hỗ trợ).",
            "INFO", "IN_APP", False, 65, "ROUTE", "route-02-tam",
            {
                "visit_code": "VK-20261111-002", "patient_name": "Nguyễn Thị Tám (Cụ Tám)",
                "savings_minutes": 8, "version": 2, "recommended_tab": "my-service-point",
            },
        ),
        (
            "coord-10", coord_id, "VISIT_CHECKED_IN",
            "Bệnh nhân tự tiếp nhận (APP): Nguyễn Thị Nga",
            "Bệnh nhân Nguyễn Thị Nga (#010) vừa tự check-in qua ứng dụng di động.",
            "INFO", "IN_APP", True, 95, "VISIT", "visit-10-nga",
            {
                "visit_code": "VK-20261111-010", "queue_number": 10, "patient_name": "Nguyễn Thị Nga",
                "reception_channel": "APP", "recommended_tab": "reception",
            },
        ),
        (
            "coord-11", coord_id, "AUTHORIZATION_REVOKED",
            "Thu hồi ủy quyền cũ của BS. Ngoại Khoa",
            "Ủy quyền hỗ trợ ca trực tuần trước đã được bác sĩ chủ động thu hồi sau khi kết thúc đợt.",
            "WARNING", "IN_APP", True, 180, "AUTHORIZATION", "auth-old-revoked",
            {
                "doctor_name": "BS. Trần Quốc Bảo", "coordinator_name": "Trần Thị Bích",
                "scope": "Hỗ trợ điều phối phòng khám ngoại buổi chiều", "recommended_tab": "authorization",
            },
        ),
        (
            "coord-12", coord_id, "PROGRESS_UNDONE",
            "Hoàn tác trạng thái tại Phòng Khám Mắt",
            "Thao tác chuyển trạng thái của bệnh nhân Nguyễn Quang Minh vừa được hoàn tác về WAITING trong cửa sổ 60s.",
            "WARNING", "IN_APP", True, 240, "VISIT_PROGRESS", "prog-minh-eye",
            {
                "visit_code": "VK-20261111-005", "patient_name": "Nguyễn Quang Minh (Bé Minh)",
                "service_point_name": "Phòng Khám Mắt", "from_status": "IN_PROGRESS", "to_status": "WAITING",
                "actor_name": "Trần Thị Bích", "recommended_tab": "my-service-point",
            },
        ),
        (
            "coord-13", coord_id, "APPOINTMENT_CREATED",
            "Lịch hẹn định kỳ mới: Nguyễn Thị Nga",
            "Lịch hẹn khám tầm soát tim mạch & tiểu đường cho bệnh nhân Nguyễn Thị Nga đã được tạo.",
            "INFO", "IN_APP", True, 310, "APPOINTMENT", "appt-05-nga",
            {
                "appointment_id": "appt-05-nga", "patient_name": "Nguyễn Thị Nga",
                "package_name": "Gói Khám Tiêu Chuẩn Toàn Diện", "appointment_type": "PERIODIC",
                "notes": "Khám tầm soát tim mạch & tiểu đường", "recommended_tab": "appointments",
            },
        ),
        (
            "coord-14", coord_id, "SERVICE_POINT_ASSIGNED",
            "Phân công trực điểm tiếp nhận mặc định",
            "Bạn được phân công phụ trách Quầy Lễ Tân & Tiếp Nhận (Sảnh Tầng 1) và có thể chuyển phòng linh hoạt.",
            "INFO", "IN_APP", True, 420, "SERVICE_POINT", "sp-01-reception",
            {
                "service_point_id": "sp-01-reception", "service_point_name": "Quầy Lễ Tân & Tiếp Nhận",
                "room_number": "Sảnh Tầng 1", "recommended_tab": "my-service-point",
            },
        ),
        (
            "coord-15", coord_id, "VISIT_CONCLUDED",
            "Lượt khám DEMO-002 đã hoàn tất",
            "Bệnh nhân mẫu 02 đã hoàn thành toàn bộ dịch vụ và có kết luận của bác sĩ.",
            "SUCCESS", "IN_APP", False, 39, "VISIT", "demo-002",
            {
                "visit_code": "DEMO-002", "patient_name": "Bệnh nhân mẫu 02",
                "doctor_name": "BS. CK1 Nguyễn Văn An", "recommended_tab": "reception",
            },
        ),

        # ================= ADMIN (acc-01-admin) =================
        (
            "adm-01", admin_id, "QUEUE_FULL_ALERT",
            "Cảnh báo quá tải: Phòng Khám Nội Tổng Quát",
            "Điểm dịch vụ Phòng Khám Nội Tổng Quát (Phòng 101) đang có 19/20 người chờ, thời gian chờ ước tính > 45 phút.",
            "URGENT", "WEBSOCKET", False, 5, "SERVICE_POINT", "sp-02-internal",
            {
                "service_point_id": "sp-02-internal", "service_point_name": "Phòng Khám Nội Tổng Quát",
                "room_number": "Phòng 101", "queue_capacity": 20, "waiting_count": 19,
                "recommended_tab": "admin-overview",
            },
        ),
        (
            "adm-02", admin_id, "PROFILE_CHANGE_REQUESTED",
            "Yêu cầu đổi hồ sơ từ BS. CK1 Nguyễn Văn An",
            "Bác sĩ Nguyễn Văn An đề nghị cập nhật số điện thoại trực và chuyên khoa hiển thị. Đang chờ Admin phê duyệt.",
            "INFO", "IN_APP", False, 12, "PROFILE_REQUEST", "acc-03-doctor",
            {
                "account_id": "acc-03-doctor", "staff_name": "BS. CK1 Nguyễn Văn An", "role": "DOCTOR",
                "changes": {"phone_number": "0901234999", "email": "bs.an@phongkham.vn"},
                "recommended_tab": "admin-overview",
            },
        ),
        (
            "adm-03", admin_id, "STAFF_REGISTERED",
            "Nhân viên mới đăng ký: BS. Lê Minh Khôi",
            "Tài khoản bs_khoi (DOCTOR - NV-DOC-05) vừa đăng ký vào hệ thống, cần kiểm tra phân công điểm khám.",
            "INFO", "IN_APP", False, 22, "ACCOUNT", "acc-new-khoi",
            {
                "username": "bs_khoi", "full_name": "BS. Lê Minh Khôi", "role": "DOCTOR",
                "employee_code": "NV-DOC-05", "recommended_tab": "admin-overview",
            },
        ),
        (
            "adm-04", admin_id, "OVERDUE_ALERT",
            "3 điểm dịch vụ có ca khám vượt hệ số 1.5x",
            "Giám sát thời gian thực ghi nhận 3 lượt khám tại Phòng Nội, X-Quang và Siêu Âm vượt ngưỡng thời gian TB.",
            "WARNING", "WEBSOCKET", False, 30, "SERVICE_POINT", "sp-05-xray",
            {
                "service_point_name": "Phòng Chụp X-Quang & Phòng Nội", "overdue_count": 3,
                "recommended_tab": "admin-overview",
            },
        ),
        (
            "adm-05", admin_id, "PROFILE_CHANGE_REQUESTED",
            "Yêu cầu đổi hồ sơ từ Trần Thị Bích",
            "Thư ký Trần Thị Bích đề nghị cập nhật email công tác mới, đang chờ Admin xét duyệt.",
            "INFO", "IN_APP", False, 44, "PROFILE_REQUEST", "acc-02-coord",
            {
                "account_id": "acc-02-coord", "staff_name": "Trần Thị Bích (Thư ký / Điều phối)",
                "role": "COORDINATOR", "changes": {"email": "bich.tran@smartopd.vn"},
                "recommended_tab": "admin-overview",
            },
        ),
        (
            "adm-06", admin_id, "QUEUE_FULL_ALERT",
            "Phòng Lấy Mẫu Xét Nghiệm đạt 93% sức chứa",
            "Phòng XN-02 hiện có 28/30 bệnh nhân đang chờ. Cân nhắc mở thêm bàn lấy mẫu dự phòng.",
            "WARNING", "IN_APP", False, 58, "SERVICE_POINT", "sp-06-lab",
            {
                "service_point_id": "sp-06-lab", "service_point_name": "Phòng Lấy Mẫu Xét Nghiệm",
                "room_number": "Phòng XN-02", "queue_capacity": 30, "waiting_count": 28,
                "recommended_tab": "admin-overview",
            },
        ),
        (
            "adm-07", admin_id, "STAFF_REGISTERED",
            "Nhân viên mới đăng ký: Nguyễn Thu Hà",
            "Tài khoản thuky_ha (COORDINATOR - NV-SEC-04) vừa đăng ký tham gia đội ngũ điều phối.",
            "INFO", "IN_APP", True, 130, "ACCOUNT", "acc-new-ha",
            {
                "username": "thuky_ha", "full_name": "Nguyễn Thu Hà", "role": "COORDINATOR",
                "employee_code": "NV-SEC-04", "recommended_tab": "admin-overview",
            },
        ),
        (
            "adm-08", admin_id, "ROUTE_PROPOSED",
            "AI Service chuyển sang Fallback Heuristic 2 lần trong giờ qua",
            "Độ trễ AI suy luận vượt 500ms trong khung 10:00–10:15, hệ thống đã tự động dùng Heuristic Fallback an toàn.",
            "WARNING", "IN_APP", True, 190, "ROUTE", "ai-fallback-01",
            {
                "suggestion_source": "HEURISTIC_FALLBACK", "fallback_count": 2,
                "recommended_tab": "admin-overview",
            },
        ),
        (
            "adm-09", admin_id, "VISIT_CHECKED_IN",
            "Lưu lượng tiếp nhận buổi sáng vượt 70 lượt khám",
            "Tổng số lượt khám tích lũy trong ca sáng đã đạt 73 lượt; tỷ lệ sử dụng Kiosk tự động đạt 38%.",
            "SUCCESS", "IN_APP", True, 250, "VISIT", "summary-morning",
            {
                "total_visits": 73, "kiosk_ratio": "38%", "recommended_tab": "admin-overview",
            },
        ),
        (
            "adm-10", admin_id, "AUTHORIZATION_REQUESTED",
            "Ghi nhận ủy quyền mới giữa BS. An & Thư ký Bích",
            "Giấy ủy quyền nghiệp vụ số auth-02-pending đã được tạo và ghi nhật ký hệ thống.",
            "INFO", "IN_APP", True, 310, "AUTHORIZATION", "auth-02-pending",
            {
                "authorization_id": "auth-02-pending", "doctor_name": "BS. CK1 Nguyễn Văn An",
                "coordinator_name": "Trần Thị Bích", "recommended_tab": "admin-overview",
            },
        ),
        (
            "adm-11", admin_id, "QUEUE_FULL_ALERT",
            "Cảnh báo sức chứa Phòng Siêu Âm Tổng Quát",
            "Phòng CĐHA-02 đạt 15/15 sức chứa lúc 09:30; cơ chế tính lại lộ trình đã điều hướng 4 bệnh nhân sang X-Quang trước.",
            "WARNING", "IN_APP", True, 360, "SERVICE_POINT", "sp-07-ultrasound",
            {
                "service_point_id": "sp-07-ultrasound", "service_point_name": "Phòng Siêu Âm Tổng Quát",
                "room_number": "Phòng CĐHA-02", "queue_capacity": 15, "recommended_tab": "admin-overview",
            },
        ),
        (
            "adm-12", admin_id, "SERVICE_POINT_ASSIGNED",
            "Hoàn tất điều chuyển BS. An về Phòng 101",
            "Thao tác phân công điểm dịch vụ cho BS. CK1 Nguyễn Văn An đã lưu vào nhật ký bất biến.",
            "SUCCESS", "IN_APP", True, 430, "SERVICE_POINT", "sp-02-internal",
            {
                "service_point_name": "Phòng Khám Nội Tổng Quát", "room_number": "Phòng 101",
                "recommended_tab": "admin-overview",
            },
        ),

        # ================= PATIENT (acc-04-patient / Lê Văn Hùng) =================
        (
            "pat-01", patient_id, "QUEUE_TURN",
            "Đã đến lượt khám tại Phòng 101!",
            "Mời Lê Văn Hùng (#001) vào Phòng Khám Nội Tổng Quát (Phòng 101) để thực hiện Khám Nội Tổng Quát Chuyên Sâu.",
            "URGENT", "WEBSOCKET", False, 2, "VISIT_PROGRESS", "prog-01-hung-internal",
            {
                "visit_id": "visit-01-hung", "visit_code": "VK-20261111-001", "queue_number": 1,
                "patient_name": "Lê Văn Hùng", "service_name": "Khám Nội Tổng Quát Chuyên Sâu",
                "service_point_name": "Phòng Khám Nội Tổng Quát", "room_number": "Phòng 101",
                "recommended_tab": "journey",
            },
        ),
        (
            "pat-02", patient_id, "ROUTE_PROPOSED",
            "Có lộ trình mới nhanh hơn ~12 phút!",
            "AI phát hiện Phòng Chụp X-Quang đang vắng. Đề xuất chuyển Chụp X-Quang lên trước để tiết kiệm ~12 phút.",
            "INFO", "WEBSOCKET", False, 6, "ROUTE", "route-01-hung",
            {
                "visit_id": "visit-01-hung", "visit_code": "VK-20261111-001", "version": 2,
                "savings_minutes": 12, "suggestion_source": "AI_RL",
                "estimated_total_duration_seconds": 2400, "first_room": "Phòng CĐHA-01",
                "first_service_point": "Phòng Chụp X-Quang", "recommended_tab": "journey",
            },
        ),
        (
            "pat-03", patient_id, "RESULT_READY",
            "Đã có kết quả: Chụp X-Quang Tim Phổi Thẳng",
            "Kết quả Chụp X-Quang Tim Phổi Thẳng (KTS) của lượt khám VK-20261111-001 đã sẵn sàng.",
            "SUCCESS", "IN_APP", False, 10, "EXAM_RESULT", "res-01-xray",
            {
                "visit_id": "visit-01-hung", "visit_code": "VK-20261111-001",
                "service_name": "Chụp X-Quang Tim Phổi Thẳng (KTS)",
                "result_preview": "Hình ảnh tim phổi bình thường, rốn phổi 2 bên không ứ huyết.",
                "recorded_by_name": "BS. CK1 Nguyễn Văn An", "recommended_tab": "journey",
            },
        ),
        (
            "pat-04", patient_id, "RESULT_READY",
            "Đã có kết quả: Xét Nghiệm Máu (24 Chỉ Số)",
            "Kết quả Tổng Phân Tích Tế Bào Máu và Đường huyết đói của bạn đã hoàn tất và gửi về phòng bác sĩ.",
            "SUCCESS", "IN_APP", False, 15, "EXAM_RESULT", "res-02-lab",
            {
                "visit_id": "visit-01-hung", "visit_code": "VK-20261111-001",
                "service_name": "Xét Nghiệm Tổng Phân Tích Tế Bào Máu (24 Chỉ Số)",
                "result_preview": "WBC: 6.8 G/L, RBC: 4.85 T/L, HGB: 146 g/L, Glucose: 5.2 mmol/L (Bình thường).",
                "recorded_by_name": "Trần Thị Bích", "recommended_tab": "journey",
            },
        ),
        (
            "pat-05", patient_id, "SERVICE_ORDERED",
            "Bác sĩ chỉ định thêm 1 dịch vụ mới",
            "BS. CK1 Nguyễn Văn An vừa chỉ định bổ sung Siêu Âm Ổ Bụng Tổng Quát Màu Doppler vào lượt khám của bạn.",
            "INFO", "IN_APP", False, 21, "VISIT", "visit-01-hung",
            {
                "visit_id": "visit-01-hung", "visit_code": "VK-20261111-001",
                "doctor_name": "BS. CK1 Nguyễn Văn An",
                "service_names": ["Siêu Âm Ổ Bụng Tổng Quát Màu Doppler"], "service_count": 1,
                "recommended_tab": "journey",
            },
        ),
        (
            "pat-06", patient_id, "PRESCRIPTION_CREATED",
            "Đơn thuốc mới cho lượt khám VK-20261111-001",
            "Bác sĩ đã kê đơn thuốc hỗ trợ tiêu hóa (3 loại thuốc). Lời dặn: Uống đúng giờ sau ăn, hạn chế đồ cay nóng.",
            "SUCCESS", "IN_APP", False, 28, "PRESCRIPTION", "presc-01-hung",
            {
                "visit_id": "visit-01-hung", "visit_code": "VK-20261111-001",
                "doctor_name": "BS. CK1 Nguyễn Văn An", "drug_count": 3,
                "doctor_advice": "Uống đúng giờ sau ăn, hạn chế thức ăn cay nóng và tái khám sau 7 ngày.",
                "recommended_tab": "journey",
            },
        ),
        (
            "pat-07", patient_id, "APPOINTMENT_CREATED",
            "Xác nhận lịch hẹn tái khám sau 7 ngày",
            "Lịch hẹn tái khám dạ dày và kiểm tra đáp ứng thuốc cho Lê Văn Hùng đã được đặt thành công.",
            "SUCCESS", "SMS_MOCK", False, 33, "APPOINTMENT", "appt-01-hung",
            {
                "appointment_id": "appt-01-hung", "patient_name": "Lê Văn Hùng",
                "package_name": "Gói Khám Tiêu Chuẩn Toàn Diện", "appointment_type": "FOLLOW_UP",
                "notes": "Hẹn tái khám dạ dày và kiểm tra lại đáp ứng thuốc sau 7 ngày",
                "recommended_tab": "journey",
            },
        ),
        (
            "pat-08", patient_id, "SERVICE_COMPLETED",
            "Hoàn thành dịch vụ: Chụp X-Quang Tim Phổi Thẳng",
            "Bạn đã hoàn thành Chụp X-Quang tại Phòng CĐHA-01. Vui lòng theo dõi bước tiếp theo trên lộ trình.",
            "SUCCESS", "IN_APP", True, 38, "VISIT_PROGRESS", "prog-11-hung-xray-done",
            {
                "visit_id": "visit-01-hung", "visit_code": "VK-20261111-001",
                "service_name": "Chụp X-Quang Tim Phổi Thẳng (KTS)",
                "service_point_name": "Phòng Chụp X-Quang", "room_number": "Phòng CĐHA-01",
                "recommended_tab": "journey",
            },
        ),
        (
            "pat-09", patient_id, "SERVICE_COMPLETED",
            "Hoàn thành dịch vụ: Lấy mẫu Xét Nghiệm Máu",
            "Bạn đã hoàn thành lấy mẫu xét nghiệm tại Phòng XN-02. Kết quả sẽ tự động chuyển về phòng bác sĩ.",
            "SUCCESS", "IN_APP", True, 43, "VISIT_PROGRESS", "prog-15-hung-lab-done",
            {
                "visit_id": "visit-01-hung", "visit_code": "VK-20261111-001",
                "service_name": "Xét Nghiệm Tổng Phân Tích Tế Bào Máu (24 Chỉ Số)",
                "service_point_name": "Phòng Lấy Mẫu Xét Nghiệm", "room_number": "Phòng XN-02",
                "recommended_tab": "journey",
            },
        ),
        (
            "pat-10", patient_id, "QUEUE_ENTERED",
            "Đã vào hàng đợi: Phòng Khám Nội Tổng Quát",
            "Lượt khám VK-20261111-001 (#001) đã vào hàng đợi tại Phòng 101. Thời gian chờ ước tính ~5 phút.",
            "INFO", "IN_APP", True, 49, "VISIT_PROGRESS", "prog-01-hung-internal",
            {
                "visit_id": "visit-01-hung", "visit_code": "VK-20261111-001", "queue_number": 1,
                "service_name": "Khám Nội Tổng Quát Chuyên Sâu",
                "service_point_name": "Phòng Khám Nội Tổng Quát", "room_number": "Phòng 101",
                "recommended_tab": "queues",
            },
        ),
        (
            "pat-11", patient_id, "ROUTE_APPLIED",
            "Lộ trình khám #1 đã sẵn sàng",
            "Hệ thống AI đã khởi tạo lộ trình 3 bước cho lượt khám VK-20261111-001 (ước lượng 40 phút).",
            "SUCCESS", "WEBSOCKET", True, 55, "ROUTE", "route-01-hung",
            {
                "visit_id": "visit-01-hung", "visit_code": "VK-20261111-001", "version": 1,
                "suggestion_source": "AI_RL", "estimated_total_duration_seconds": 2400,
                "steps_count": 3, "first_room": "Phòng XN-02", "recommended_tab": "journey",
            },
        ),
        (
            "pat-12", patient_id, "VISIT_CHECKED_IN",
            "Tiếp nhận lượt khám VK-20261111-001 (#001)",
            "Bạn đã tiếp nhận thành công Gói Khám Tiêu Chuẩn Toàn Diện tại Quầy Lễ Tân. Số thứ tự: #001.",
            "SUCCESS", "SMS_MOCK", True, 60, "VISIT", "visit-01-hung",
            {
                "visit_id": "visit-01-hung", "visit_code": "VK-20261111-001", "queue_number": 1,
                "patient_name": "Lê Văn Hùng", "package_name": "Gói Khám Tiêu Chuẩn Toàn Diện",
                "reception_channel": "COUNTER", "recommended_tab": "journey",
            },
        ),
        (
            "pat-13", patient_id, "CLINICAL_UPDATED",
            "Cập nhật chẩn đoán ban đầu (VK-20261111-001)",
            "Bác sĩ đã ghi nhận đánh giá lâm sàng sơ bộ (ICD-10: K29.7 - Viêm dạ dày nhẹ) và theo dõi thêm.",
            "INFO", "IN_APP", False, 24, "DIAGNOSIS", "diag-01-hung",
            {
                "visit_id": "visit-01-hung", "visit_code": "VK-20261111-001",
                "doctor_name": "BS. CK1 Nguyễn Văn An", "icd10_code": "K29.7",
                "diagnosis_description": "Theo dõi viêm dạ dày nhẹ, tình trạng ổn định.",
                "recommended_tab": "journey",
            },
        ),
        (
            "pat-14", patient_id, "ROUTE_DECISION",
            "Đã xác nhận giữ lộ trình hiện tại",
            "Quyết định giữ nguyên lộ trình #1 đã được ghi nhận vào nhật ký hành trình của bạn.",
            "INFO", "IN_APP", True, 85, "ROUTE", "route-01-hung",
            {
                "visit_id": "visit-01-hung", "visit_code": "VK-20261111-001", "version": 1,
                "decision_type": "KEPT_EXISTING", "recommended_tab": "journey",
            },
        ),
        (
            "pat-15", patient_id, "APPOINTMENT_STATUS_CHANGED",
            "Lịch hẹn tái khám đã được xác nhận (CONFIRMED)",
            "Quầy lễ tân đã xác nhận lịch hẹn tái khám sau 7 ngày của bạn. Vui lòng mang theo mã QR khi đến khám.",
            "SUCCESS", "SMS_MOCK", False, 18, "APPOINTMENT", "appt-01-hung",
            {
                "appointment_id": "appt-01-hung", "patient_name": "Lê Văn Hùng",
                "new_status": "CONFIRMED", "package_name": "Gói Khám Tiêu Chuẩn Toàn Diện",
                "recommended_tab": "journey",
            },
        ),
    ]

    added = 0
    for (
        key, recipient_id, n_type, title, content, severity, channel,
        is_read, minutes_ago, rel_type, rel_id, meta
    ) in entries:
        nid = notif_sample_id(key)
        if db.get(Notification, nid):
            continue
        created_at = now - timedelta(minutes=minutes_ago)
        db.add(
            Notification(
                id=nid,
                recipient_account_id=recipient_id,
                notification_type=n_type,
                title=title,
                content=content,
                severity=severity,
                channel=channel,
                status="SENT",
                is_read=is_read,
                read_at=created_at + timedelta(minutes=2) if is_read else None,
                related_entity_type=rel_type,
                related_entity_id=rel_id,
                metadata_json=meta,
                created_at=created_at,
            )
        )
        added += 1
    db.flush()
    return added
