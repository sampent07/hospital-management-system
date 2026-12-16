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
- [ ] Kiểm tra phân quyền ở Backend (`pytest`): `HOSPITAL_MANAGER` không gọi được API kỹ thuật của `SYSTEM_ADMIN` và ngược lại.
- [ ] Giao diện "Các ràng buộc" hiển thị đầy đủ mô tả chi tiết từng ràng buộc và lưu được vào DB (có ghi Audit Log).
- [ ] Duyệt gói doanh nghiệp thành công → phía app/web của Khánh và Nguyễn Hoàng mở được đợt khám ngay.

---

## Điều chỉnh nghiệp vụ đã thống nhất — 15/12/2026

Phần mô tả cũ phía trên về quyền ràng buộc và duyệt doanh nghiệp được thay bằng quy tắc dưới đây. Đây là phạm vi hiện hành khi hoàn thiện hai không gian quản trị:

### Ràng buộc

- `HOSPITAL_MANAGER` sở hữu danh mục ràng buộc nghiệp vụ về gói khám/dịch vụ. Manager được xem toàn bộ quy tắc trong danh mục này, tạo/sửa/bật-tắt và chạy kiểm tra tính nhất quán.
- `SYSTEM_ADMIN` sở hữu danh mục ràng buộc kỹ thuật/cấp hệ thống riêng. System Admin được xem toàn bộ quy tắc trong danh mục này, tạo/sửa/bật-tắt.
- Hai danh mục phải tách dữ liệu và API. Mỗi vai trò chỉ được đọc/ghi danh mục thuộc quyền của mình; không hiển thị, kiểm tra hoặc cho phép sửa ràng buộc của vai trò kia.
- Trường bắt buộc trên mọi ràng buộc: mã, tên, phạm vi/đối tượng áp dụng, đối tượng nguồn, loại quan hệ, đối tượng đích, mức `STRICT`/`WARNING`, trạng thái và mô tả cụ thể. Ràng buộc gói/dịch vụ dùng ID tham chiếu thật và tên hiển thị từ danh mục; ràng buộc hệ thống ghi rõ nguồn và đích theo miền hệ thống áp dụng.
- Danh sách và chi tiết phải hiển thị đủ nguồn → quan hệ → đích cùng phạm vi áp dụng, mô tả, mức, trạng thái và lịch sử cập nhật. Lưu thay đổi phải ghi audit người sửa, thời điểm, trường trước/sau.

### Doanh nghiệp

- Đăng ký doanh nghiệp được kích hoạt trực tiếp sau khi xác minh OTP thành công; không đưa hồ sơ đăng ký ban đầu vào hàng chờ Admin duyệt.
- `SYSTEM_ADMIN` tra cứu pháp nhân/mã số thuế/liên hệ/tài khoản liên kết và có thể khóa, mở khóa hoặc xóa mềm doanh nghiệp. Mọi thao tác trạng thái cần lý do, ghi audit và thu hồi phiên liên quan. Xóa mềm giữ nguyên dữ liệu nghiệp vụ và lịch sử; bản ghi đã xóa không khôi phục bằng thao tác mở khóa.
- `HOSPITAL_MANAGER` tập trung vào gói, giá, hợp đồng/đăng ký gói và đợt khám. Duyệt đăng ký gói hoặc đợt khám không đồng nghĩa duyệt doanh nghiệp gia nhập hệ thống.

Chi tiết quy tắc chuẩn được duy trì tại [`DOMAIN_RULES.md`](../../DOMAIN_RULES.md), mục **11b**. Nếu checklist hoặc mô tả cũ trong tài liệu này mâu thuẫn với mục điều chỉnh, áp dụng mục điều chỉnh và `DOMAIN_RULES.md`.
