# Phân công công việc: Khánh
**Phạm vi:** App Bệnh nhân Cá nhân & Doanh nghiệp (`frontend/patient-app`) + **Docker Seed dữ liệu chung (`seed/`)** + API luồng khách hàng (`backend`)

---

## Liên kết nghiệp vụ phụ trách
- [NV-01: Quy trình khám Doanh nghiệp](../nghiep-vu/01-quy-trinh-kham-doanh-nghiep.md)
- [NV-02: Xác nhận bước khám & Chống bấm nhầm](../nghiep-vu/02-xac-nhan-buoc-kham-chong-nham.md)
- [NV-03: Xác thực tài khoản trực tiếp](../nghiep-vu/03-xac-thuc-tai-khoan-truc-tiep.md)
- [NV-05: Ràng buộc dịch vụ & Gói khám thực tế](../nghiep-vu/05-rang-buoc-dich-vu-va-goi-kham-thuc-te.md)
- [NV-06: Dữ liệu Seed Docker chung](../nghiep-vu/06-du-lieu-seed-docker-chung.md)

---

## Phần A — Việc làm trước ở Giai đoạn 0: Bộ Seed dữ liệu chung cho Docker (`seed/`)
*(Làm theo 2 pha để không chặn tiến độ cả nhóm)*

### Pha 1 (05/12 – 06/12 — làm song song trong lúc 3 bạn kia tìm hiểu thực tế): Seed v1 (DB đủ dữ liệu test)
1. **Dựng `seed/seed_data.json` (v1) & `seed/load.py`:**
   - Nạp đủ tài khoản cho tất cả vai trò mới: `sysadmin` (`SYSTEM_ADMIN`), `manager` (`HOSPITAL_MANAGER`), `coordinator`, `doctor`, `patient` (kèm 3 người thân mẫu rõ ràng), `fpt_enterprise`.
   - Nạp sẵn danh mục `service_points` mẫu (kèm `room_verify_code`), `exam_services` mẫu đủ Mức 1/2/3, bảng ràng buộc khung có `description`, các gói mẫu 4 cấp độ (`BASIC`, `STANDARD`, `ADVANCED`, `VIP`).
   - Nạp dữ liệu gói doanh nghiệp mẫu: 1 gói `PENDING_APPROVAL` (để Huy Hoàng test duyệt), 1 gói `APPROVED` kèm đợt khám có sẵn nhân viên ở đủ **4 trạng thái** (`AVAILABLE`, `BOOKED`, `USED`, `EXPIRED`).
   - Cấu hình `docker-compose.yml` + `seed/load.py` chạy idempotent để Huy Hoàng, Nhựt Huy, Nguyễn Hoàng kéo về chạy `docker compose up -d` là có ngay DB test cho UI/API.
2. **Cung cấp định dạng file mẫu để 3 thành viên gửi dữ liệu thực tế:**
   - Quy định rõ chuẩn **JSON (UTF-8)** cho Nhựt Huy & Huy Hoàng, và **CSV (UTF-8) + JSON** cho Nguyễn Hoàng (xem chi tiết tại [NV-06](../nghiep-vu/06-du-lieu-seed-docker-chung.md)).

### Pha 2 (Ngày 07/12 — sau khi 3 bạn nộp file): Tổng hợp thành Seed v2 hoàn chỉnh
1. Nhận các file `services_and_flow.json` (Nhựt Huy), `packages_and_tiers.json` (Huy Hoàng), `sample_employees.csv` + `company_batches.json` (Nguyễn Hoàng).
2. Kiểm tra chéo tính nhất quán (khớp `service_code`, không trùng ID), merge thẳng vào `seed/seed_data.json` và cập nhật `docs/DOMAIN_RULES.md`.
3. Đẩy bản Seed v2 lên nhánh chung để cả 4 người chạy lại seed, đồng bộ dữ liệu thực tế 100%.

---

## Phần B — Backend API phía Khách hàng (`backend/`)

1. **Xác thực trực tiếp Doanh nghiệp (`auth_router.py`, `patient_service.py`) — theo [NV-03](../nghiep-vu/03-xac-thuc-tai-khoan-truc-tiep.md):**
   - Sửa `register_company`: cấp mã xác thực trực tiếp (tương tự bệnh nhân) và endpoint `verify-company` kích hoạt `ACTIVE` ngay, bỏ trạng thái kẹt chờ Admin duyệt.
2. **Luồng gói khám Doanh nghiệp & Nhân viên (`patient_router.py`, `patient_service.py`) — theo [NV-01](../nghiep-vu/01-quy-trinh-kham-doanh-nghiep.md):**
   - Cập nhật `POST /companies/{id}/packages` nhận thêm `max_quantity`, `valid_from`, `valid_to` (trạng thái `PENDING_APPROVAL`).
   - Thêm `POST /companies/{id}/batches/{batch_id}/assign-all` (gán toàn bộ nhân viên công ty vào đợt, kiểm tra giới hạn `max_quantity`).
   - Thêm `POST /companies/{id}/members/import-csv` (parse CSV, validate, tạo/gắn nhân viên vào công ty & đợt).
   - Thêm bộ API cho nhân viên:
     - `GET /patients/me/enterprise-packages?status=...`
     - `GET /patients/me/enterprise-packages/{assignment_id}/available-schedules` (lọc theo `valid_from` → `valid_to`)
     - `POST /patients/me/enterprise-packages/{assignment_id}/book`
     - `PATCH /patients/me/enterprise-packages/{assignment_id}/reschedule`
     - `POST /patients/me/enterprise-packages/{assignment_id}/cancel-booking`
   - Viết logic tự động đánh dấu `EXPIRED` khi quá `valid_to` mà chưa sử dụng.
   - Cập nhật `CompanyExamBatch` có hạn mức riêng `max_quantity` và lý do xác nhận giao ngày `overlap_reason`; backend kiểm tra khoảng ngày nằm trong hiệu lực gói, giới hạn đợt/gói, nhân viên không được phân bổ trùng trong cùng đăng ký gói (trừ đợt đã hủy), và trả chi tiết đợt giao ngày để Web yêu cầu HR xác nhận.
3. **Xác nhận bước khám phía Bệnh nhân — theo [NV-02](../nghiep-vu/02-xac-nhan-buoc-kham-chong-nham.md):**
   - Thêm `POST /patients/me/visits/{visit_id}/progress/{progress_id}/confirm-arrival`: xác thực QR phòng, ghi nhận bệnh nhân đến, xếp vào hàng chờ và bắn WebSocket sang nhân viên. Bệnh nhân không có API `report-done`.

---

## Phần C — Frontend App Bệnh nhân & Doanh nghiệp (`frontend/patient-app/`)

1. **Cập nhật `AuthPage.tsx`:**
   - Khi đăng ký Doanh nghiệp, chuyển sang màn hình nhập mã xác thực trực tiếp để đăng nhập được ngay.
2. **Cổng Doanh nghiệp trên App (`CompanyManagementPortal.tsx`):**
   - Form đăng ký gói bổ sung nhập `Số lượng tối đa`, `Từ ngày` → `Đến ngày`, hiển thị trạng thái chờ Ban Điều Hành duyệt / đã duyệt.
   - Màn hình gán nhân viên vào đợt: thêm nút **"Gán toàn bộ nhân viên"** và **Upload CSV**.
3. **Mục chức năng mới "Gói khám doanh nghiệp":**
   - Thêm mục vào `FeatureMenu.tsx` / `HomePage.tsx` và route tương ứng.
   - Nếu chưa tham gia doanh nghiệp → hiện thông báo hướng dẫn tham gia doanh nghiệp.
   - Nếu đã tham gia → giao diện **4 tab riêng biệt**: *Khả dụng* | *Đã đặt lịch* | *Đã sử dụng* | *Hết hạn*.
   - Tab *Khả dụng*: xem lịch trống của bệnh viện trong khoảng hiệu lực → chọn giờ → đặt lịch.
   - Tab *Đã đặt lịch*: hiện QR check-in + nút **Đổi lịch** và **Thu hồi lịch** (nếu còn hạn đợt & chưa check-in).
4. **Màn hình Lộ trình (`JourneyPage.tsx`):**
   - Hiển thị rõ bước nào đang thực hiện, bước nào thuộc nhóm có thể đi song song ([NV-05](../nghiep-vu/05-rang-buoc-dich-vu-va-goi-kham-thuc-te.md)).
   - Bệnh nhân quét QR phòng để check-in khi dịch vụ ở `WAITING`; chỉ sau khi quét mới vào hàng chờ của phòng. Bệnh nhân không xác nhận đã khám xong; bác sĩ/bệnh viện cập nhật hoàn tất.

---

## Tiêu chí hoàn thành (Checklist)
- [ ] `docker compose up -d` nạp sạch dữ liệu mẫu cho cả nhóm không lỗi.
- [ ] Viết unit test backend (`pytest`) cho luồng đặt/đổi/thu hồi gói DN, giới hạn `max_quantity`, và check QR xác nhận bước.
- [ ] `npm run build` trong `frontend/patient-app` pass không lỗi TypeScript.
