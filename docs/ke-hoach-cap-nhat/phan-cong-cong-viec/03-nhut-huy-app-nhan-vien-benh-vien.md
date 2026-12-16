# Phân công công việc: Nhựt Huy
**Phạm vi:** App/Web Nhân viên Bệnh viện — Bác sĩ, Thư ký, Điều phối viên (`frontend/web-staff` phần vận hành tuyến đầu + Backend vận hành phòng khám)

---

## Liên kết nghiệp vụ phụ trách
- [NV-01: Tiếp nhận nhân viên Doanh nghiệp đặt lịch](../nghiep-vu/01-quy-trinh-kham-doanh-nghiep.md)
- [NV-02: Tiếp nhận tín hiệu xác nhận bước & Mã QR phòng khám](../nghiep-vu/02-xac-nhan-buoc-kham-chong-nham.md)
- [NV-05: Áp dụng bảng ràng buộc khi Khám & Chỉ định](../nghiep-vu/05-rang-buoc-dich-vu-va-goi-kham-thuc-te.md)

---

## Phần 0 — Khảo sát Quy trình khám & Thứ tự dịch vụ thực tế (05/12 – 06/12)
*(Làm song song trong lúc Khánh dựng Seed v1)*
- Tìm hiểu quy trình khám ngoại trú & khám sức khỏe tổng quát thực tế (từ tiếp nhận → nhịn ăn → lấy mẫu/siêu âm → cận lâm sàng → bác sĩ kết luận).
- Xuất file **JSON (UTF-8)** đặt tên `services_and_flow.json` bàn giao cho Khánh nạp vào Seed v2, gồm:
  - `exam_services`: `code`, `name`, `service_point_code`, `stage_level` (`1`, `2`, `3`), `parallel_group`, `avg_duration_seconds`.
  - `service_constraints`: `type` (`PRECEDENCE` / `PARALLEL_GROUP` / `EXCLUSION`), `source_code`, `target_code`, `condition`, `description` (mô tả chi tiết tiếng Việt).

---

## Phần A — Backend Vận hành Phòng khám (`backend/`)

1. **Mã xác nhận / QR điểm dịch vụ (`service_point` & `queue_router.py`) — theo [NV-02](../nghiep-vu/02-xac-nhan-buoc-kham-chong-nham.md):**
   - Cung cấp API lấy mã QR payload / mã xác nhận 4 ký tự của từng phòng khám (`ServicePoint`) để hiển thị tại màn hình phòng/bàn khám.
   - Đẩy sự kiện WebSocket realtime (`visit_progress.patient_signal`) khi bệnh nhân xác nhận đã có mặt bằng QR hoặc PIN. Theo NV-02 đã chốt, bác sĩ hoàn tất dịch vụ trên hệ thống.
2. **Xử lý Check-in & Trạng thái Gói Doanh nghiệp (`visit_router.py` / `visit_service.py`) — theo [NV-01](../nghiep-vu/01-quy-trinh-kham-doanh-nghiep.md):**
   - Khi lễ tân/điều phối check-in mã QR lịch hẹn thuộc gói doanh nghiệp, tự động cập nhật trạng thái suất khám của nhân viên (`CompanyBatchPatient.status`) từ `BOOKED` → `USED`.
3. **Kiểm tra Bảng Ràng Buộc khi Bác sĩ chỉ định bổ sung (`doctor_service.py`) — theo [NV-05](../nghiep-vu/05-rang-buoc-dich-vu-va-goi-kham-thuc-te.md):**
   - Trước khi tạo `service_order`, đối chiếu với **Bảng Ràng Buộc**:
     - Kiểm tra điều kiện đối tượng / chống chỉ định (ví dụ giới tính, độ tuổi).
     - Kiểm tra ràng buộc gói (nếu bệnh nhân đang khám theo gói có giới hạn `max_services` hoặc `excluded_services`).
     - Trả về cảnh báo kèm đúng nội dung `description` của ràng buộc để bác sĩ nắm rõ lý do.

---

## Phần B — Frontend Nhân viên Bệnh viện (`frontend/web-staff/`)

1. **Màn hình Điểm dịch vụ (`MyServicePoint.tsx`):**
   - Hiển thị **Mã QR & Mã PIN 4 ký tự của phòng khám** ở góc màn hình (hoặc nút mở to để chiếu tại cửa/quầy phòng) cho bệnh nhân quét khi cần xác nhận bước.
   - Hiển thị **badge/nhãn tín hiệu từ bệnh nhân** trên hàng đợi:
     - `Đã có mặt tại cửa` (khi bệnh nhân xác nhận arrival lúc `WAITING`).
   - Nhân viên y tế vẫn là người bấm nút xác nhận chuyển `COMPLETED` chính thức (hỗ trợ 1 chạm kèm Optimistic Locking & Undo 60s).
2. **Màn hình Quầy Tiếp Nhận / Lễ Tân (`Reception.tsx`):**
   - Bổ sung tab/danh sách **Lịch hẹn Doanh nghiệp sắp tới** (các nhân viên đã tự đặt lịch từ đợt khám được Ban Điều Hành duyệt) để lễ tân chuẩn bị tiếp nhận.
   - Quét/nhập mã check-in cho cả lịch cá nhân và lịch khám đoàn doanh nghiệp, tạo lượt khám (`Visit`) và kích hoạt lộ trình AI.
3. **Màn hình Khám & Chỉ định (`DoctorConsultation.tsx`):**
   - Giữ nguyên đặc quyền chỉ `DOCTOR` mới được chỉ định dịch vụ bổ sung.
   - Khi bác sĩ chọn thêm dịch vụ: hiển thị phân nhóm theo **Mức 1 / Mức 2 / Mức 3** và **cảnh báo ràng buộc kèm mô tả chi tiết** (nếu vi phạm thứ tự, đối tượng hoặc giới hạn gói).
   - Hiển thị rõ trên lộ trình bệnh nhân những bước nào đang làm song song (`PARALLEL_GROUP`) để điều phối viên hướng dẫn bệnh nhân sang phòng vắng hơn khi cần.

---

## Tiêu chí hoàn thành (Checklist)
- [x] Xác nhận có mặt trả tín hiệu qua WebSocket, cập nhật badge `MyServicePoint` và giữ dịch vụ ở `WAITING`. Đã kiểm thử API/WebSocket và thành phần giao diện.
- [x] Lễ tân check-in lịch hẹn doanh nghiệp, API bệnh nhân trả trạng thái suất khám `USED`.
- [x] Chỉ định vi phạm ràng buộc trong CSDL trả đúng mô tả, kể cả ở bước xem trước phiếu.
- [x] `npm run build` trong `frontend/web-staff`, `test_visit_progress.py` và `test_doctor_service.py` đều đạt.

Xem phạm vi và giới hạn kiểm chứng trong [báo cáo nghiệm thu](../bao-cao-hoan-thanh-phan-0-va-phan-viec-nhut-huy.md).
