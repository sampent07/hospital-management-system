# NV-01: Quy trình khám Doanh nghiệp (B2B & Nhân viên)

## 1. Mục tiêu thay đổi
Chuyển từ mô hình HR gán cứng lịch khám sang mô hình **3 bước khép kín**:
1. Doanh nghiệp đăng ký gói với số lượng và khoảng thời gian cụ thể → **Bệnh viện duyệt trước** để đảm bảo năng lực phục vụ.
2. Doanh nghiệp mở đợt và gán nhân viên hàng loạt (**Gán toàn bộ** hoặc **Import CSV**).
3. Nhân viên chủ động vào mục **"Gói khám doanh nghiệp"** để tự chọn ngày giờ khám phù hợp trong khoảng thời gian bệnh viện cho phép.

---

## 2. Chi tiết từng bước nghiệp vụ

### Bước 1: Doanh nghiệp đăng ký gói & Bệnh viện duyệt
- Doanh nghiệp chọn gói khám đoàn và khai báo:
  - `max_quantity`: Số lượng nhân viên tối đa tham gia gói.
  - `valid_from` → `valid_to`: Khoảng thời gian hiệu lực của gói khám.
- Yêu cầu được gửi với trạng thái `PENDING_APPROVAL`.
- **Phía Bệnh viện (Ban Điều Hành — xem [NV-04](./04-phan-tach-role-quan-ly-benh-vien.md))** kiểm tra năng lực tiếp nhận thực tế của các phòng khám trong khoảng `valid_from` → `valid_to`, sau đó **Duyệt (`APPROVED`)** hoặc **Từ chối (`REJECTED`)**.

### Bước 2: Doanh nghiệp mở đợt & Gán nhân viên hàng loạt
- Chỉ các gói có trạng thái `APPROVED` mới được dùng để mở đợt khám (`CompanyExamBatch`).
- Để tránh thao tác chọn lẻ từng người khi công ty đông nhân viên, hỗ trợ 3 phương thức gán vào đợt:
  1. Chọn thủ công từng nhân viên.
  2. **Gán toàn bộ nhân viên:** 1 thao tác gán tất cả nhân viên đang thuộc doanh nghiệp vào đợt (backend kiểm tra tổng số không vượt quá `max_quantity` của gói).
  3. **Nhập danh sách từ file CSV:** Upload file `.csv` (Họ tên, SĐT, CCCD, Ngày sinh, Giới tính, Mã NV, Phòng ban). Hệ thống parse, kiểm tra dữ liệu hợp lệ/trùng lặp, hiển thị xem trước các dòng lỗi, tạo/liên kết hồ sơ nhân viên vào công ty và gán vào đợt.

### Bước 3: Nhân viên sử dụng mục chức năng "Gói khám doanh nghiệp"
Trên App và Web bệnh nhân bổ sung một mục chức năng riêng: **"Gói khám doanh nghiệp"**.

- **Trường hợp chưa tham gia doanh nghiệp:**
  - Hiển thị thông báo rõ ràng: *"Bạn chưa tham gia doanh nghiệp nào. Vui lòng tham gia/liên kết doanh nghiệp để sử dụng chức năng này."* (kèm nút điều hướng tới màn hình gia nhập doanh nghiệp nếu cần).
- **Trường hợp đã tham gia doanh nghiệp:**
  - Hiển thị danh sách gói khám được doanh nghiệp gán, **tách thành 4 tab trạng thái riêng biệt** để người dùng không bị rối:

| Tab / Trạng thái | Ý nghĩa | Thao tác cho phép của Nhân viên |
|---|---|---|
| **1. Khả dụng** (`AVAILABLE`) | Gói đã được gán và đang trong thời gian hiệu lực (`now <= valid_to`), chưa đặt lịch | Chọn gói → xem lịch trống của bệnh viện giới hạn trong khoảng `valid_from` → `valid_to` → chọn ngày giờ → bấm **Đặt lịch** (sinh lịch hẹn + mã QR). Sau khi đặt thành công, gói tự động chuyển sang tab *Đã đặt lịch* |
| **2. Đã đặt lịch** (`BOOKED`) | Đã có lịch hẹn nhưng chưa thực hiện khám | Xem thông tin lịch hẹn & mã QR check-in. Nếu **chưa hết đợt (`now <= valid_to`)** và **chưa check-in**: cho phép **Chỉnh sửa thời gian khám** (đổi sang slot trống khác trong đợt) hoặc **Thu hồi / Hủy lịch** (trả gói về trạng thái *Khả dụng*) |
| **3. Đã sử dụng** (`USED`) | Nhân viên đã check-in / thực hiện khám bằng gói này | Chỉ xem lại thông tin lượt khám, kết quả (chỉ đọc) |
| **4. Hết hạn** (`EXPIRED`) | Đã quá `valid_to` của gói/đợt mà nhân viên chưa đặt lịch hoặc chưa sử dụng | Chỉ xem thông tin để tra cứu, không thể đặt lịch |

---

## 3. Hợp đồng dữ liệu & API cần đồng bộ
- `CompanyPackageRegistration`: bổ sung `max_quantity`, `valid_from`, `valid_to`, `status`.
- `CompanyBatchPatient` (phân bổ suất khám cho nhân viên): bổ sung `status` (`AVAILABLE`, `BOOKED`, `USED`, `EXPIRED`) và `appointment_id`.
- Endpoint mới cần có:
  - `POST /companies/{id}/packages` (kèm `max_quantity`, `valid_from`, `valid_to`)
  - `POST /management/company-packages/{reg_id}/approve` & `.../reject`
  - `POST /companies/{id}/batches/{batch_id}/assign-all`
  - `POST /companies/{id}/members/import-csv`
  - `GET /patients/me/enterprise-packages?status=...`
  - `GET /patients/me/enterprise-packages/{assignment_id}/available-schedules`
  - `POST /patients/me/enterprise-packages/{assignment_id}/book`
  - `PATCH /patients/me/enterprise-packages/{assignment_id}/reschedule`
  - `POST /patients/me/enterprise-packages/{assignment_id}/cancel-booking`
