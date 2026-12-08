# NV-03: Xác thực tài khoản trực tiếp (Giảm thời gian chết chờ Admin duyệt)

## 1. Đặt vấn đề
- Quy trình cũ yêu cầu một số thao tác đăng ký hoặc thay đổi tài khoản (như đăng ký tài khoản Doanh nghiệp) phải chuyển sang trạng thái chờ Admin duyệt thủ công.
- Việc chờ Admin duyệt tạo ra **thời gian chết**, làm gián đoạn trải nghiệm người dùng và tăng tải không cần thiết cho Admin.

---

## 2. Giải pháp nghiệp vụ mới

### A. Đăng ký & Kích hoạt tài khoản Bệnh nhân cá nhân
- Đăng ký xong → **xác thực trực tiếp bằng mã OTP** (trong môi trường demo dùng mã xác nhận hiển thị ngay hoặc gửi qua kênh cấu hình).
- Xác thực đúng mã → Tài khoản kích hoạt `ACTIVE` ngay lập tức, không cần nhân sự bệnh viện duyệt.

### B. Đăng ký & Kích hoạt tài khoản Doanh nghiệp
- **Thay đổi:** Bỏ trạng thái khóa đăng nhập `PENDING_COMPANY` chờ Admin duyệt.
- **Luồng mới:**
  1. Người đại diện doanh nghiệp điền thông tin (Tên công ty, Mã số thuế, Email/SĐT người đại diện, Tên đăng nhập, Mật khẩu).
  2. Hệ thống **kiểm tra tự động định dạng & tính duy nhất** (MST không trùng, username không trùng) và cấp **mã xác thực trực tiếp (OTP qua SĐT/Email đại diện hoặc mã demo)**.
  3. Nhập đúng mã xác thực → Tài khoản & Doanh nghiệp chuyển sang `ACTIVE` (kèm cờ `verification_level = SELF_VERIFIED`) **ngay lập tức**.
  4. Doanh nghiệp có thể đăng nhập ngay để cập nhật hồ sơ công ty, chuẩn bị danh sách nhân viên và gửi yêu cầu đăng ký gói khám.
- **Vai trò của Quản trị viên / Ban Điều Hành chuyển sang "Hậu kiểm" & "Duyệt theo giao dịch":**
  - Không chặn ở cửa đăng ký tài khoản.
  - Chỉ kiểm duyệt khi doanh nghiệp **gửi yêu cầu đăng ký gói khám có số lượng & thời gian** (xem [NV-01](./01-quy-trinh-kham-doanh-nghiep.md)), hoặc **hậu kiểm (Audit)** nếu phát hiện thông tin doanh nghiệp sai lệch để tạm khóa.

### C. Quy trình thay đổi thông tin tài khoản & liên kết hồ sơ
- **Đổi mật khẩu / Cập nhật SĐT / Email:** Xác thực trực tiếp bằng mật khẩu hiện tại + OTP xác nhận trực tiếp, áp dụng ngay.
- **Liên kết hồ sơ người bệnh cũ vào tài khoản:** Xác thực trực tiếp bằng cách khớp đồng thời **Mã bệnh nhân (`patient_code`) + SĐT/CCCD** hoặc OTP gửi tới SĐT đăng ký trên hồ sơ gốc.
- **Thay đổi thông tin nhân sự đại diện doanh nghiệp:** Xác thực trực tiếp qua OTP của tài khoản chính chủ doanh nghiệp, ghi nhật ký bất biến.

---

## 3. Tác động tới hệ thống
- `AuthService.register_company`: bỏ chặn `PENDING_COMPANY`, trả về mã xác thực trực tiếp (giống pattern `verify` của bệnh nhân) → sau bước verify chuyển thẳng `ACTIVE`.
- `AuthPage` (trên cả App của Khánh và Web của Nguyễn Hoàng): Luồng đăng ký Doanh nghiệp đi qua bước nhập mã xác thực trực tiếp và đăng nhập được ngay, không còn màn hình thông báo *"Chờ Admin duyệt"*.
- `Web Admin` (Huy Hoàng): Thay mục "Duyệt tài khoản DN chờ mở" bằng mục **"Hậu kiểm tài khoản Doanh nghiệp"** (xem trạng thái xác thực, lịch sử đăng ký gói, nút Tạm khóa/Mở khóa nếu vi phạm).
