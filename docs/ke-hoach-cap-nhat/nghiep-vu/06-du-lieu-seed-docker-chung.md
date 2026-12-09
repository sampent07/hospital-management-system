# NV-06: Bộ Seed dữ liệu chung qua Docker cho cả nhóm

## 1. Mục tiêu
Đảm bảo cả 4 thành viên (`Khánh`, `Huy Hoàng`, `Nhựt Huy`, `Nguyễn Hoàng`) khi chạy `docker compose up` đều sử dụng **một bộ dữ liệu thống nhất 100%**, bám sát nghiệp vụ và bảng ràng buộc thực tế vừa chuẩn hóa, tránh tình trạng mỗi máy tự tạo dữ liệu test rời rạc gây lỗi khi tích hợp.

---

## 2. Yêu cầu kỹ thuật đối với bộ Seed (`seed/`)

1. **Chạy tự động / 1 lệnh qua Docker:**
   - Script `seed/load.py` phải đảm bảo tính **idempotent** (chạy lại nhiều lần không bị lỗi trùng khóa chính, không nhân đôi dữ liệu).
   - Tích hợp sẵn vào `docker-compose.yml` (hoặc service `seed` chạy sau khi `db` & `backend` migrate xong) để thành viên mới chỉ cần `docker compose up -d` là có sẵn dữ liệu dùng ngay.
2. **Đầy đủ tài khoản mẫu cho tất cả vai trò mới:**
   - `sysadmin` (Role `SYSTEM_ADMIN` — Quản trị kỹ thuật)
   - `manager` (Role `HOSPITAL_MANAGER` — Ban điều hành kinh tế & nghiệp vụ)
   - `coordinator` (Role `COORDINATOR` — Điều phối / Lễ tân)
   - `doctor` (Role `DOCTOR` — Bác sĩ)
   - `patient` (Role `PATIENT` — Bệnh nhân cá nhân, kèm 3 người thân mẫu rõ ràng)
   - `fpt_enterprise` (Tài khoản Doanh nghiệp đã kích hoạt trực tiếp)
3. **Dữ liệu Nghiệp vụ & Ràng buộc thực tế:**
   - Đầy đủ điểm dịch vụ (`ServicePoint`) kèm `room_verify_code` để test quét QR xác nhận bước khám ([NV-02](./02-xac-nhan-buoc-kham-chong-nham.md)).
   - Danh mục dịch vụ (`ExamService`) phân đủ **Mức 1, Mức 2, Mức 3** và **Nhóm song song**.
   - **Bảng Ràng Buộc** đầy đủ mô tả chi tiết tiếng Việt ([NV-05](./05-rang-buoc-dich-vu-va-goi-kham-thuc-te.md)).
   - **Các gói khám thực tế** phân theo 4 cấp độ (`BASIC`, `STANDARD`, `ADVANCED`, `VIP`) và gói khám doanh nghiệp.
4. **Dữ liệu mẫu cho luồng Doanh nghiệp 4 trạng thái ([NV-01](./01-quy-trinh-kham-doanh-nghiep.md)):**
   - 1 gói doanh nghiệp đang chờ duyệt (`PENDING_APPROVAL`) để Ban Điều Hành (Huy Hoàng) test duyệt.
   - 1 gói doanh nghiệp đã duyệt (`APPROVED`) kèm đợt khám mẫu và nhân viên nằm đủ ở 4 tab trạng thái: `AVAILABLE`, `BOOKED`, `USED`, `EXPIRED`.
   - 1 file `.csv` mẫu đặt trong `seed/sample_employees.csv` để Khánh & Nguyễn Hoàng dùng test Import CSV ngay.

---

## 3. Quy trình làm Seed 2 pha & Định dạng file bàn giao để dễ tổng hợp

Để **không bị nghẽn** trong lúc chờ khảo sát nghiệp vụ bệnh viện thực tế, bộ Seed được làm theo **2 pha**:

### Pha 1 (05/12 – 06/12 — Khánh làm song song): Seed v1 (Dữ liệu test khung)
- Trong khi **Nhựt Huy, Huy Hoàng, Nguyễn Hoàng** tìm hiểu nghiệp vụ thực tế, **Khánh** dựng trước bộ `seed/seed_data.json` (v1) có **đủ toàn bộ bảng, tài khoản các role mới, điểm dịch vụ, gói mẫu, đợt khám 4 trạng thái** để cả 4 người chạy Docker test code và dựng giao diện ngay.

### Pha 2 (Chậm nhất 07/12 — Tổng hợp từ 3 thành viên): Seed v2 (Dữ liệu thực tế hoàn chỉnh)
Để Khánh tổng hợp và nạp thẳng vào DB (`seed/seed_data.json`) không phải nhập tay lại, các thành viên bàn giao kết quả tìm hiểu theo đúng định dạng chuẩn sau:

| Thành viên | Nội dung tìm hiểu | Định dạng file bàn giao | Cấu trúc mẫu |
|---|---|---|---|
| **Nhựt Huy** | Quy trình khám, danh mục dịch vụ thực tế, phân mức, thứ tự trước–sau, nhóm song song | **JSON** (`services_and_flow.json`) | Gồm 2 mảng `exam_services` (`code`, `name`, `service_point_code`, `stage_level`, `parallel_group`, `avg_duration_seconds`) và `service_constraints` (`type`, `source_code`, `target_code`, `condition`, `description`) |
| **Huy Hoàng** | Gói khám thực tế, cấp độ gói, dịch vụ bắt buộc/loại trừ, giới hạn số dịch vụ | **JSON** (`packages_and_tiers.json`) | Gồm `package_tiers` (`tier_code`, `name`, `max_services`, `description`) và `packages` (`code`, `name`, `tier_code`, `package_type`, `base_price`, `required_service_codes`, `excluded_service_codes`, `description`) |
| **Nguyễn Hoàng** | Danh sách nhân viên mẫu khám đoàn & thông tin gói/đợt doanh nghiệp | **CSV** (`sample_employees.csv`, UTF-8) + **JSON** (`company_batches.json`) | CSV các cột: `full_name,phone_number,id_card_number,date_of_birth,gender,employee_code,department`; JSON gói & đợt DN mẫu |

> **Lưu ý chung:** Tất cả file JSON phải mã hóa **UTF-8**, dùng dấu nháy kép `"`, có sẵn trường `description` tiếng Việt rõ ràng để Khánh dùng script merge thẳng vào `seed/seed_data.json`.

