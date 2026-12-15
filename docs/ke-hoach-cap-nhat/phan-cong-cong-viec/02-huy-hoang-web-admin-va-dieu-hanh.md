# Phân công công việc: Huy Hoàng
**Phạm vi:** Web Quản lý Bệnh viện (`frontend/web-staff` phần Quản lý) + Backend Phân quyền, Ràng buộc & Duyệt gói Kinh tế

---

## Liên kết nghiệp vụ phụ trách
- [NV-01: Quy trình khám Doanh nghiệp (Bước duyệt gói)](../nghiep-vu/01-quy-trinh-kham-doanh-nghiep.md)
- [NV-03: Hậu kiểm tài khoản Doanh nghiệp](../nghiep-vu/03-xac-thuc-tai-khoan-truc-tiep.md)
- [NV-04: Tách vai trò Quản trị Hệ thống & Ban Điều Hành](../nghiep-vu/04-phan-tach-role-quan-ly-benh-vien.md)
- [NV-05: Ràng buộc dịch vụ & Gói khám thực tế](../nghiep-vu/05-rang-buoc-dich-vu-va-goi-kham-thuc-te.md)

---

## Phần 0 — Khảo sát Cấu trúc Gói khám & Ràng buộc gói thực tế (05/12 – 06/12)
*(Làm song song trong lúc Khánh dựng Seed v1)*
- Tham khảo bảng gói khám sức khỏe tổng quát & khám đoàn của 1–2 bệnh viện thực tế.
- Tổng hợp và xuất file **JSON (UTF-8)** đặt tên `packages_and_tiers.json` bàn giao cho Khánh nạp vào Seed v2, gồm:
  - `package_tiers`: `tier_code` (`BASIC`, `STANDARD`, `ADVANCED`, `VIP`), `name`, `max_services`, `description`.
  - `packages`: `code`, `name`, `tier_code`, `package_type` (`INDIVIDUAL` / `COMPANY`), `base_price`, `required_service_codes`, `excluded_service_codes`, `description`.

---

## Phần A — Backend: Tách Role, Quản lý Ràng buộc & Kinh tế (`backend/`)

1. **Cập nhật Role Matrix (`app/core/permissions.py` & `docs/DOMAIN_RULES.md`):**
   - Tách vai trò quản lý bệnh viện thành 2 role độc lập:
     - `SYSTEM_ADMIN`: Quyền kỹ thuật (`account:manage`, `system:config`, `constraint:tech_manage`, `logs:view`, `company:audit`).
     - `HOSPITAL_MANAGER`: Quyền điều hành kinh tế & nghiệp vụ (`package:manage`, `constraint:package_manage`, `company_package:approve`, `dashboard:business_view`, `capacity:view`).
   - Đảm bảo `HOSPITAL_MANAGER` bị chặn `403` khi gọi API cấu hình kỹ thuật và ngược lại.
2. **Mở rộng Schema & API "Các ràng buộc" (theo [NV-05](../nghiep-vu/05-rang-buoc-dich-vu-va-goi-kham-thuc-te.md)):**
   - Bổ sung các trường còn thiếu vào model & schema ràng buộc:
     - Ràng buộc dịch vụ: `stage_level` (Mức 1/2/3), `parallel_group`, `precedence_rules`, `exclusion_rules`, **`description` (mô tả nghiệp vụ chi tiết bằng tiếng Việt)**, `is_active`.
     - Ràng buộc gói khám: `tier_level` (`BASIC`, `STANDARD`, `ADVANCED`, `VIP`), `max_services`, `required_service_ids`, `excluded_service_ids`, **`description`**.
   - API CRUD xem/sửa/bật-tắt ràng buộc, bắt buộc ghi nhận **Audit Log bất biến** (`updated_by`, `updated_at`, chi tiết thay đổi).
3. **API Ban Điều Hành duyệt gói Doanh nghiệp & Báo cáo kinh tế:**
   - `GET /management/company-packages?status=PENDING_APPROVAL` (kèm thông tin công suất phòng khám trống trong khoảng `valid_from` → `valid_to`).
   - `POST /management/company-packages/{reg_id}/approve` và `.../reject` (nhập lý do từ chối nếu có).
   - `GET /management/business-summary`: Doanh thu gói cá nhân & đoàn, số suất đã đặt/đã dùng/hết hạn, tỷ lệ lấp đầy theo ngày/khoa.
4. **API Hậu kiểm Doanh nghiệp (`SYSTEM_ADMIN`):**
   - Xem danh sách doanh nghiệp đã kích hoạt trực tiếp, kiểm tra thông tin MST, nút Tạm khóa / Mở khóa nếu phát hiện vi phạm.

---

## Phần B — Frontend Web Quản lý (`frontend/web-staff/`)

1. **Tách giao diện theo 2 Role Quản lý:**
   - Cập nhật `Header.tsx` / `Sidebar.tsx` để hỗ trợ chuyển/đăng nhập rõ 2 vai trò: **Quản trị Hệ thống (`SYSTEM_ADMIN`)** và **Ban Điều Hành (`HOSPITAL_MANAGER`)**.
2. **Không gian của Ban Điều Hành (`HOSPITAL_MANAGER`) — Góc độ Kinh tế & Nghiệp vụ:**
   - **Dashboard Kinh tế & Vận hành:** Biểu đồ doanh thu (khám lẻ vs khám đoàn), số lượng gói bán ra, tỷ lệ sử dụng, công suất phòng khám & thời gian lưu viện trung bình (không hiển thị thông số kỹ thuật như WebSocket/AI config).
   - **Màn hình Duyệt gói khám Doanh nghiệp:** Xem yêu cầu (Tên DN, gói chọn, `số lượng NV tối đa`, `từ ngày → đến ngày`, tổng giá trị), đối chiếu tải dự kiến của bệnh viện để bấm **Duyệt / Từ chối**.
   - **Quản lý Gói khám & Cấp độ gói:** Cấu hình giá gói, mô tả gói thực tế.
3. **Chức năng "Các ràng buộc" chi tiết (trực quan, có mô tả đầy đủ):**
   - Thiết kế thành 2 tab rõ ràng:
     - **Tab 1 — Ràng buộc Dịch vụ & Thứ tự:** Hiển thị bảng phân mức (Mức 1/2/3), dịch vụ trước–sau, nhóm làm song song, điều kiện đối tượng; cột **Mô tả nghiệp vụ** hiển thị đầy đủ để người quản lý đọc hiểu ngay lý do quy tắc; cho phép chỉnh sửa mô tả, bật/tắt, cập nhật thứ tự.
     - **Tab 2 — Ràng buộc Gói khám & Cấp độ:** Cấu hình cho từng cấp độ (*Cơ bản, Tiêu chuẩn, Nâng cao, VIP*): số dịch vụ tối đa, danh sách dịch vụ bắt buộc phải có, danh sách dịch vụ không được phép thêm, kèm ô nhập/sửa mô tả chi tiết.
4. **Không gian của Quản trị Hệ thống (`SYSTEM_ADMIN`) — Góc độ Kỹ thuật:**
   - Quản lý tài khoản nhân viên (`DOCTOR`, `COORDINATOR`, `HOSPITAL_MANAGER`), phân quyền.
   - Cấu hình kỹ thuật (ngưỡng thời gian hệ thống, cấu hình AI, trạng thái kết nối dịch vụ).
   - Màn hình **Audit Log bất biến** (xem lịch sử ai đã sửa ràng buộc nào, ai duyệt gói nào) & **Hậu kiểm tài khoản Doanh nghiệp**.

---

## Tiêu chí hoàn thành (Checklist)
- [x] Phân quyền backend: test chặn truy cập chéo `SYSTEM_ADMIN` / `HOSPITAL_MANAGER` trong `backend/tests/test_management_downloads.py`.
- [x] Ràng buộc: mô tả bắt buộc khi ghi mới/sửa; giao diện đánh dấu bắt buộc; audit lưu người sửa và thời điểm. Test trong `test_admin.py` và `test_management_downloads.py`.
- [x] Duyệt gói doanh nghiệp: test xác nhận đăng ký và hóa đơn được lưu cùng giao dịch, tài khoản doanh nghiệp xem được gói và gọi API tạo đợt khám sau duyệt.

### Đối chiếu ngày 15/12/2026
- Backend: 65 test Admin/liên quan đạt. Frontend quản trị: 78 test đạt; typecheck, lint, build đạt.
- Hai test đăng nhập bác sĩ/điều phối viên trong `RolePortals.test.tsx` còn lệch với cổng `/staff`; ngoài phần Admin được phân công. Mypy toàn backend còn lỗi kiểu ở các phân hệ khác, chưa dùng làm điều kiện khẳng định toàn repo đạt.
- Tài liệu nguồn gói khám nằm riêng ở `docs/tong_hop_goi_kham_benh_vien_nguon_goc.xlsx`, gồm URL trực tiếp; không nạp hoặc tạo thêm dữ liệu trong `seed/`.
