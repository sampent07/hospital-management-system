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
- Mỗi đợt khai báo `max_quantity` (số nhân viên tối đa riêng của đợt); hạn mức này được dành chỗ ngay khi tạo đợt, không đợi đến khi gán nhân viên. Tổng hạn mức của các đợt chưa hủy/chưa hoàn thành cộng số người thực tế đã khám ở các đợt hoàn thành không được vượt `quantity_registered`. Đợt hủy giải phóng hạn mức; đợt hoàn thành chỉ tính những người đã khám (`USED`, `COMPLETED`, `CHECKED_IN`) và giải phóng suất chưa sử dụng. Giao diện hiển thị số đã dành và số còn có thể dành; backend từ chối tạo/sửa nếu vượt phần còn lại. Khi sửa, hạn mức hiện tại của chính đợt được tính lại, không tự trừ hai lần. Khi gán nhân viên, hệ thống vẫn kiểm tra hạn mức đợt và nhân viên duy nhất đã được phân bổ cho toàn đăng ký gói.
- Tạo đợt lập tức mở một đợt `CONFIRMED` để HR có thể tiếp tục gán nhân viên; không dùng trạng thái `DRAFT` vì đợt vẫn giữ hạn mức và có đầy đủ thông tin vận hành. Việc bệnh viện duyệt được theo dõi riêng bằng `approval_status`: `NOT_SUBMITTED` khi HR còn chỉnh sửa, `PENDING_APPROVAL` sau khi HR khóa và gửi, `APPROVED` sau khi bệnh viện duyệt. Không cho gửi duyệt khi danh sách chưa có nhân viên.
- Ngày của đợt phải nằm trong hiệu lực `valid_from` → `valid_to` của gói; backend là nơi kiểm tra bắt buộc, không chỉ dựa vào giới hạn trên giao diện.
- Cho phép các đợt cùng đăng ký gói có khoảng ngày giao nhau nếu chúng phục vụ các nhóm, địa điểm hoặc mục đích tổ chức khác nhau. Khi tạo hoặc sửa ngày dẫn tới giao nhau với đợt khác chưa hủy, hệ thống cảnh báo, hiển thị đợt liên quan và yêu cầu nhập lý do (tối thiểu 5 ký tự) trước khi lưu. Lý do được lưu cùng đợt để HR và bệnh viện xem lại. Không tự động cấm các đợt giao nhau.
- Một nhân viên chỉ được phân bổ một lần trong cùng một đăng ký gói, kể cả khi các đợt khác nhau hoặc có ngày khác nhau. Muốn đổi đợt phải gỡ/chuyển phân bổ cũ trước; không tạo một suất thứ hai. Phân bổ thuộc đợt đã hủy không giữ chỗ, nhưng lịch sử vẫn được bảo toàn.
- Để tránh thao tác chọn lẻ từng người khi công ty đông nhân viên, hỗ trợ 3 phương thức gán vào đợt:
  1. Chọn thủ công từng nhân viên.
  2. **Gán toàn bộ nhân viên:** chỉ gán những nhân viên chưa có phân bổ trong đăng ký gói; hiển thị `đã gán / hạn mức đợt` và `đã phân bổ / tổng suất gói`. Nếu vượt một trong hai hạn mức, báo rõ số còn lại và không tạo phân bổ một phần.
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
- `CompanyExamBatch`: lưu `max_quantity` riêng của đợt và `overlap_reason` khi HR xác nhận mở/sửa đợt có ngày giao nhau; hai trường được hiển thị trên Web doanh nghiệp để HR/bệnh viện kiểm tra.
- Phân bổ `CompanyBatchPatient`: bảo đảm duy nhất một phân bổ còn hiệu lực cho cặp đăng ký gói–nhân viên; bỏ qua phân bổ thuộc đợt đã hủy nhưng giữ lịch sử.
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
