# NV-02: Bệnh nhân xác nhận bước khám & Cơ chế chống bấm nhầm

## 1. Đặt vấn đề từ buổi họp
- Có nên cho phép bệnh nhân tự xác nhận bước khám đã được thực hiện hay không?
- Nếu mở rộng thêm thì nên mở rộng đến mức nào để vẫn an toàn cho quy trình y khoa và hàng đợi?
- Làm sao để **bệnh nhân không vô tình tưởng mình đã thực hiện xong rồi bấm nhầm nút xác nhận**?

---

## 2. Kết luận nghiệp vụ: Phân tách "Tín hiệu bệnh nhân" và "Trạng thái y khoa"

Theo nguyên tắc cốt lõi của hệ thống, **bệnh nhân không được phép tự ý ghi đè trạng thái chuyên môn `COMPLETED`** (tránh sai lệch kết quả cận lâm sàng, thanh toán dịch vụ, và làm hỏng thứ tự gọi số của phòng khám).

Tuy nhiên, có thể **mở rộng tính năng xác nhận của bệnh nhân theo mô hình xác nhận 2 chiều** gồm 2 hành động an toàn:

1. **Xác nhận đã có mặt tại điểm dịch vụ (Self Check-in tại phòng):**
   - Áp dụng khi bước đang ở trạng thái `WAITING`.
   - Giúp Điều phối viên/Bác sĩ biết bệnh nhân đã đứng trước cửa phòng, tránh gọi nhầm người đi vắng.
2. **Gửi tín hiệu "Đã khám xong / Nhắc cập nhật" (`PATIENT_REPORTED_DONE`):**
   - Áp dụng khi bệnh nhân thực sự đã khám/lấy mẫu xong nhưng nhân viên tại phòng bận chưa kịp bấm hoàn tất trên phần mềm.
   - Hành động này **không** tự chuyển trạng thái thành `COMPLETED`, mà **gửi thông báo nhắc nhở (badge/highlight)** sang màn hình nhân viên phụ trách phòng đó để nhân viên kiểm tra và bấm xác nhận `COMPLETED` chỉ với 1 chạm.

---

## 3. Cơ chế 3 lớp chống bệnh nhân vô tình bấm nhầm

Để bệnh nhân không bao giờ tưởng nhầm mình đã làm (ví dụ mới lấy phiếu hoặc mới đứng chờ ngoài cửa mà tưởng xong) rồi bấm nhầm:

### Lớp 1: Khóa theo trạng thái thực tế
- **Ẩn hoàn toàn** nút xác nhận hoàn tất đối với các bước ở trạng thái `NOT_STARTED`.
- Chỉ hiển thị hành động tương ứng với đúng trạng thái hiện tại (`WAITING` → chỉ cho "Báo đã có mặt"; `IN_PROGRESS` hoặc đã vào phòng → mới hiện "Báo đã thực hiện xong").

### Lớp 2: Yêu cầu bằng chứng tại điểm dịch vụ (QR / Mã phòng)
- Mỗi phòng khám / điểm dịch vụ hiển thị **mã QR của điểm dịch vụ** (dán tại cửa/quầy bàn khám) và **mã xác nhận ngắn 4 ký tự** đổi theo ngày/ca.
- Khi bệnh nhân muốn xác nhận *"Tôi đã có mặt"* hoặc *"Báo đã thực hiện xong"*, bắt buộc phải **quét mã QR tại phòng đó** (hoặc nhập đúng mã 4 ký tự tại phòng).
- Nếu bệnh nhân chưa từng bước vào phòng hoặc đang ở sai khu vực thì **không thể bấm xác nhận**.

### Lớp 3: Giao diện cảnh báo & Xác nhận 2 bước (Friction có chủ đích)
- Khi bấm nút, mở hộp thoại cảnh báo rõ ràng:
  > *"Bạn chỉ xác nhận sau khi bác sĩ/kỹ thuật viên đã thực hiện xong hoàn toàn dịch vụ này (đã lấy mẫu xong / đã khám xong). Việc báo nhầm có thể làm gián đoạn lộ trình của bạn."*
- Thay nút bấm thông thường bằng **Nút giữ 1.5 giây (Hold to confirm)** hoặc **Thanh trượt xác nhận (Slide to confirm)**.
- Trên UI phân biệt màu sắc và nhãn tách bạch:
  - Nhãn màu xanh dương/vàng: `Bạn đã báo xong — Đang chờ phòng khám xác nhận`
  - Nhãn màu xanh lá: `Bệnh viện đã hoàn tất` (`COMPLETED`)

---

## 4. Thay đổi kỹ thuật tóm tắt
- `ServicePoint`: có `room_verify_code` / QR payload theo điểm dịch vụ.
- `VisitProgress`: bổ sung `patient_arrived_at` (UTC), `patient_reported_done_at` (UTC) — tách biệt hoàn toàn với `status` (`NOT_STARTED`, `WAITING`, `IN_PROGRESS`, `COMPLETED`).
- Endpoint phía bệnh nhân:
  - `POST /patients/me/visits/{visit_id}/progress/{progress_id}/confirm-arrival` (kèm mã QR/PIN phòng)
  - `POST /patients/me/visits/{visit_id}/progress/{progress_id}/report-done` (kèm mã QR/PIN phòng)
- Realtime WebSocket đẩy event `visit_progress.patient_signal` sang màn hình của Nhân viên bệnh viện (`web-staff`).
