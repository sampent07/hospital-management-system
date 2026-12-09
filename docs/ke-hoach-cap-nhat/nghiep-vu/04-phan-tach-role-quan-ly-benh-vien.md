# NV-04: Tách vai trò Quản trị Hệ thống (Kỹ thuật) và Ban Điều Hành (Kinh tế & Nghiệp vụ)

## 1. Đặt vấn đề
Hiện tại vai trò `ADMIN` phía bệnh viện đang gộp chung cả hai nhóm công việc hoàn toàn khác nhau:
- Cấu hình kỹ thuật, phân quyền, tài khoản, tham số hệ thống, log lỗi.
- Điều hành bệnh viện dưới góc độ **kinh tế và nghiệp vụ** (duyệt hợp đồng/gói khám đoàn, theo dõi doanh thu, công suất phục vụ, tối ưu nguồn lực).

Theo góp ý của giảng viên, cần tách bạch 2 vai trò này để phản ánh đúng cơ cấu tổ chức thực tế của bệnh viện.

---

## 2. Định nghĩa 2 Role mới phía Quản lý Bệnh viện

> **Điều chỉnh theo thống nhất khi tích hợp:** `HOSPITAL_MANAGER` chịu trách nhiệm quản lý nhân sự bệnh viện (bác sĩ, điều phối viên, phân công và hồ sơ nhân sự), điểm dịch vụ/phòng khám và danh mục dịch vụ khám. `SYSTEM_ADMIN` không có quyền sửa các nghiệp vụ này; role này quản trị kỹ thuật và quyền truy cập hệ thống, gồm tài khoản bệnh nhân. `SYSTEM_ADMIN` chỉ được đọc danh sách điểm dịch vụ để tham chiếu khi phân công nhân sự.

| Thuộc tính | Role 1: Quản trị Hệ thống (`SYSTEM_ADMIN`) | Role 2: Ban Điều Hành / Quản lý Kinh tế (`HOSPITAL_MANAGER`) |
|---|---|---|
| **Đối tượng sử dụng** | Kỹ sư IT / Quản trị viên hệ thống | Ban Giám đốc / Trưởng phòng Kế hoạch tổng hợp / Quản lý kinh doanh bệnh viện |
| **Phạm vi chính** | Kỹ thuật, Bảo mật, Cấu trúc hệ thống | Kinh tế, Doanh thu, Gói khám, Hợp đồng doanh nghiệp, Hiệu suất vận hành |
| **Quản lý tài khoản nội bộ** | Tạo/sửa/xóa mềm tài khoản `DOCTOR`, `COORDINATOR`, `HOSPITAL_MANAGER`; gán điểm dịch vụ | Chỉ xem thống kê nhân lực phục vụ |
| **Cấu hình kỹ thuật & AI** | Ngưỡng thời gian (2s WebSocket, 500ms AI, timeout fallback...), tham số mô hình AI, cấu hình điểm dịch vụ vật lý | **Không có quyền** chỉnh sửa thông số kỹ thuật / AI |
| **Bảng Ràng Buộc** (xem [NV-05](./05-rang-buoc-dich-vu-va-goi-kham-thuc-te.md)) | Quản lý cấu trúc ràng buộc kỹ thuật, ràng buộc thứ tự an toàn hệ thống, audit lịch sử sửa ràng buộc | Chỉnh sửa **ràng buộc gói khám** (cấp độ gói, số dịch vụ tối đa, dịch vụ bắt buộc/loại trừ, mô tả nghiệp vụ) |
| **Quản lý Kinh tế & Doanh nghiệp** | Chỉ hậu kiểm tài khoản vi phạm (khóa/mở khóa nếu có gian lận) | **Duyệt / Từ chối gói khám doanh nghiệp** (`max_quantity`, `valid_from` → `valid_to`), quản lý bảng giá gói khám cá nhân & đoàn |
| **Dashboard & Giám sát** | Sức khỏe hệ thống, trạng thái WebSocket/AI Service, Audit Log bất biến | **Dashboard Kinh tế & Vận hành:** Doanh thu theo gói/ngày, tỷ lệ lấp đầy phòng khám, số lượt khám đoàn vs lẻ, thời gian lưu viện trung bình |

> **Lưu ý về phân quyền Backend (`AGENTS.md`):** Mọi phân quyền giữa `SYSTEM_ADMIN` và `HOSPITAL_MANAGER` phải được kiểm tra chặt chẽ ở **Backend (`backend/app/core/permissions.py`)** thông qua Role Matrix, tuyệt đối không chỉ ẩn menu ở Frontend.

---

## 3. Ánh xạ Route & Giao diện trên Web Quản lý (`web-staff`)
- `web-staff` nhận diện vai trò sau đăng nhập:
  - Khi đăng nhập với `SYSTEM_ADMIN`: Hiển thị các tab Kỹ thuật (*Tài khoản & Phân quyền*, *Điểm dịch vụ & Cấu hình AI*, *Ràng buộc kỹ thuật*, *Audit Log*, *Hậu kiểm tài khoản*).
  - Khi đăng nhập với `HOSPITAL_MANAGER`: Hiển thị các tab Kinh tế & Nghiệp vụ (*Dashboard Doanh thu & Công suất*, *Duyệt gói khám Doanh nghiệp*, *Quản lý Gói khám & Ràng buộc gói*, *Theo dõi lịch đoàn sắp tới*).
- Đồng thời cập nhật bảng Role Matrix trong `docs/DOMAIN_RULES.md` để đồng bộ toàn dự án.
