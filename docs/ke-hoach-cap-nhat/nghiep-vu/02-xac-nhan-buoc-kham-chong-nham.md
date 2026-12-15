# NV-02: Bệnh nhân check-in, bác sĩ hoàn tất lượt khám

## 1. Mục tiêu

- Bệnh nhân xác nhận đã có mặt đúng điểm dịch vụ để giảm gọi nhầm.
- Chỉ bác sĩ xác nhận hoàn tất một lượt khám; bệnh nhân không có thao tác check-out hoặc báo đã khám xong.
- Không để một bác sĩ bắt đầu lượt bệnh nhân mới khi lượt đang khám của bác sĩ đó chưa được hoàn tất hoặc hủy.
- Có đường xử lý khi bệnh nhân phải rời phòng đột xuất mà không làm thay đổi lịch và thứ tự của các bệnh nhân khác.

---

## 2. Quy tắc nghiệp vụ đã chốt

### 2.1. Bệnh nhân chỉ check-in

- Khi dịch vụ ở trạng thái `WAITING`, bệnh nhân quét QR tại đúng phòng để check-in; không hỗ trợ nhập mã thủ công.
- Theo thống nhất bổ sung ngày 14/12/2026: bệnh nhân check-in tại phòng bằng cách quét QR của phòng; không nhập mã thủ công. Chỉ sau khi quét hợp lệ, lượt mới được tính vào hàng chờ của phòng. Check-in quầy không thay thế check-in phòng.
- Check-in chỉ ghi nhận sự có mặt; không tự chuyển dịch vụ sang `IN_PROGRESS` hay `COMPLETED`.
- Bệnh nhân không có nút check-out, không gửi tín hiệu "đã khám xong" và không thể tự đổi trạng thái chuyên môn.
- Bác sĩ là người bắt đầu và hoàn tất lượt khám trên hệ thống.

### 2.2. Bác sĩ bắt đầu và hoàn tất lượt khám

- Bác sĩ bấm **Bắt đầu khám** để chuyển lượt từ `WAITING` sang `IN_PROGRESS`.
- Mỗi bác sĩ chỉ được có tối đa một lượt `IN_PROGRESS` tại cùng thời điểm. Bác sĩ phải bấm **Hoàn tất** hoặc **Hủy lượt đang khám** trước khi bắt đầu lượt khác.
- Bác sĩ bấm **Hoàn tất** sau khi hoàn thành lượt khám. Đây là xác nhận trạng thái quy trình, không thay thế việc nhập kết quả chuyên môn nếu dịch vụ yêu cầu kết quả riêng.
- Backend ghi thời điểm, bác sĩ thực hiện và nguồn hoàn tất. Chỉ role `DOCTOR` có quyền bắt đầu, hoàn tất hoặc hủy lượt đang khám.

### 2.3. Tự hoàn tất sau 60 phút

- Nếu lượt ở `IN_PROGRESS` đủ 60 phút mà bác sĩ chưa bấm **Hoàn tất**, backend tự chuyển lượt sang `COMPLETED`.
- Bộ xử lý nền dùng thời gian UTC và cấu hình `IN_PROGRESS_AUTO_COMPLETE_SECONDS` (mặc định `3600`), không phụ thuộc bệnh nhân mở ứng dụng hay nhân viên tải lại trang.
- Lượt tự hoàn tất phải được ghi nguồn `AUTO_TIMEOUT`, thời điểm xử lý và nhật ký hệ thống; không ghi giả bác sĩ là người đã bấm hoàn tất.
- Hoàn tất tự động chỉ đóng lượt trong luồng điều phối. Nó không tạo kết quả xét nghiệm, chẩn đoán hoặc kết luận y khoa.

### 2.4. Bệnh nhân có việc đột xuất khi đang khám

- Khi lượt vẫn ở `IN_PROGRESS`, bác sĩ có thể bấm **Hủy lượt đang khám** và bắt buộc nhập lý do.
- Hệ thống giữ nguyên bản ghi và nhật ký của lượt đã hủy; không xóa lịch sử hoặc đổi lượt đó thành `COMPLETED`.
- Nếu lượt dùng suất khám doanh nghiệp, suất được trả về `AVAILABLE` để nhân viên đặt lại khi sẵn sàng. Với lượt cá nhân, đăng ký gói đã thanh toán vẫn được giữ để bệnh nhân đặt lại.
- Lượt đặt lại là một lượt mới, được xếp theo quy tắc hàng đợi tại thời điểm đặt lại. Không đổi lịch, trạng thái hoặc vị trí của các bệnh nhân khác.
- Chỉ được hủy khi lượt còn `IN_PROGRESS`; lượt đã hoàn tất tự động hoặc do bác sĩ hoàn tất không dùng thao tác này để quay ngược trạng thái. Mọi sửa chữa sau đó phải qua luồng nghiệp vụ có nhật ký.

---

## 3. Cơ chế chống check-in nhầm

### Lớp 1: Khóa theo trạng thái và quyền

- Chỉ hiện hành động **Quét QR phòng để check-in** khi dịch vụ ở `WAITING` và bệnh nhân chưa check-in phòng.
- Check-in không mở quyền cập nhật kết quả và không thay thế thao tác bắt đầu khám của bác sĩ.
- Nút bắt đầu, hoàn tất và hủy lượt chỉ hiện cho bác sĩ được phân công; backend luôn kiểm tra lại quyền và lượt đang hoạt động.

### Lớp 2: Bằng chứng tại điểm dịch vụ (QR / mã phòng)

- Mỗi điểm dịch vụ có QR tương ứng mã phòng 4 ký tự.
- Bệnh nhân quét QR đúng tại phòng khi dịch vụ ở trạng thái `WAITING`; backend ghi nhận `patient_arrived_at`, xếp vào hàng theo thời điểm quét và phát sự kiện cập nhật hàng chờ.
- QR sai, thuộc điểm khác hoặc lượt không thuộc bệnh nhân hiện tại thì từ chối thao tác.

### Trạng thái sau khi quét QR

- Hành động quét QR là xác nhận có chủ đích; không cần bước nhập mã hoặc nút giữ xác nhận bổ sung.
- Quét QR chỉ ghi nhận có mặt và vào hàng chờ, không bắt đầu hay hoàn tất lượt khám.
- UI phân biệt các trạng thái: `Đang chờ`, `Đã check-in`, `Bác sĩ đang khám`, `Đã hoàn tất`, `Đã hủy`.

---

## 4. Thay đổi kỹ thuật tóm tắt

- `ServicePoint`: lưu mã QR/mã phòng theo điểm dịch vụ.
- `VisitProgress`: lưu `patient_arrived_at`, `started_at`, `completed_at`, bác sĩ thực hiện, nguồn hoàn tất (`DOCTOR` hoặc `AUTO_TIMEOUT`) và thông tin hủy/lý do. Không thêm `patient_reported_done_at`.
- Bổ sung cấu hình `IN_PROGRESS_AUTO_COMPLETE_SECONDS=3600`.
- Endpoint bệnh nhân duy nhất trong phạm vi này:
  - `POST /patients/me/visits/{visit_id}/progress/{progress_id}/confirm-arrival` (payload lấy từ QR phòng).
- Endpoint bác sĩ:
  - Bắt đầu lượt khám: chuyển `WAITING` → `IN_PROGRESS`.
  - Hoàn tất lượt khám: chuyển `IN_PROGRESS` → `COMPLETED`.
  - Hủy lượt đang khám: hủy lượt hiện tại, ghi lý do và trả suất khám về trạng thái chưa sử dụng nếu có.
- Tác vụ nền tự hoàn tất lượt quá 60 phút; phát WebSocket sau commit cho các thay đổi check-in, bắt đầu, hoàn tất tự động/thủ công và hủy.
- Nếu lượt bị hủy, lịch sử giữ nguyên; lượt đặt lại có mã/phiên bản mới và được xếp hàng theo thời điểm quay lại.

---

## 5. Tiêu chí nghiệm thu

- Bệnh nhân check-in đúng QR/mã phòng thành công khi dịch vụ `WAITING`; check-in không tự bắt đầu hoặc hoàn tất dịch vụ.
- Bệnh nhân không có API/nút check-out hoặc báo đã khám xong.
- Bác sĩ không thể bắt đầu lượt thứ hai khi còn lượt `IN_PROGRESS`; hoàn tất lượt hiện tại thì mới bắt đầu lượt tiếp theo.
- Lượt tự chuyển `COMPLETED` sau 60 phút theo UTC, có nguồn `AUTO_TIMEOUT` và nhật ký.
- Bác sĩ hủy được lượt còn `IN_PROGRESS` với lý do; suất khám được trả lại để đặt lượt mới, còn lịch sử lượt cũ.
- Hủy và đặt lại không làm thay đổi lịch, trạng thái hoặc vị trí xếp hàng của bệnh nhân khác.
- Role khác không thể gọi trực tiếp API bắt đầu, hoàn tất hoặc hủy lượt.
