# Lộ trình triển khai song song & Các mốc đồng bộ (4 thành viên)

Kế hoạch này ánh xạ trực tiếp từ các đặc tả nghiệp vụ trong thư mục [nghiep-vu](../nghiep-vu/00-tong-quan-thay-doi.md) sang công việc cụ thể cho từng thành viên để cả 4 người phát triển song song, không chặn nhau.

---

## 1. Phân công tổng quan

| Thành viên | Phạm vi chính | Tài liệu chi tiết |
|---|---|---|
| **Khánh** | App Bệnh nhân Cá nhân & Doanh nghiệp (`frontend/patient-app`) + **Docker Seed dữ liệu chung (`seed/`)** + API luồng B2C/B2B phía khách hàng | [01-khanh-app-benh-nhan-va-seed.md](./01-khanh-app-benh-nhan-va-seed.md) |
zxcv | **Huy Hoàng** | Web Quản lý bệnh viện (`frontend/web-staff` phần Quản lý) — Tách 2 role **Quản trị Hệ thống (`SYSTEM_ADMIN`)** & **Ban Điều Hành (`HOSPITAL_MANAGER`)**, chức năng **Các ràng buộc** & **Duyệt gói DN** | [02-huy-hoang-web-admin-va-dieu-hanh.md](./02-huy-hoang-web-admin-va-dieu-hanh.md) |
| **Nhựt Huy** | App/Web Nhân viên Bệnh viện (`frontend/web-staff` phần Bác sĩ, Thư ký, Điều phối viên) — QR phòng khám, tín hiệu bệnh nhân, chỉ định theo ràng buộc, tiếp nhận lịch đoàn | [03-nhut-huy-app-nhan-vien-benh-vien.md](./03-nhut-huy-app-nhan-vien-benh-vien.md) |
| **Nguyễn Hoàng** | Web Bệnh nhân Cá nhân & Doanh nghiệp — Xác thực trực tiếp, Web Doanh nghiệp (đăng ký gói, Import CSV, Gán toàn bộ), Web Bệnh nhân (mục *Gói khám doanh nghiệp* 4 tab) | [04-nguyen-hoang-web-benh-nhan-va-doanh-nghiep.md](./04-nguyen-hoang-web-benh-nhan-va-doanh-nghiep.md) |

---

## 2. Quy tắc chia vùng Backend (Tránh xung đột code)

Vì cả nhóm dùng chung `backend/`, mỗi thành viên chịu trách nhiệm đúng nhóm file sau:
- **Khánh:** `seed/`, `patient_router.py` & `patient_service.py` (phần self-booking doanh nghiệp, đổi/thu hồi lịch, xác nhận bước khám phía bệnh nhân, xác thực trực tiếp).
- **Huy Hoàng:** `core/permissions.py` (tách 2 role quản lý), `admin_router.py` / `management_router.py` (quản lý ràng buộc chi tiết, duyệt gói doanh nghiệp, dashboard kinh tế, audit log).
- **Nhựt Huy:** `visit_router.py`, `queue_router.py`, `doctor_router.py` (mã QR điểm dịch vụ, nhận tín hiệu nhắc từ bệnh nhân, kiểm tra ràng buộc khi bác sĩ chỉ định bổ sung).
- **Nguyễn Hoàng:** Ưu tiên dùng chung các API do Khánh và Backend đã chuẩn hóa; nếu bổ sung API đặc thù cho bảng biểu/CSV Web thì phối hợp thêm trong `company` endpoints mà không sửa đè logic của Khánh.

---

## 3. Các giai đoạn & Mốc kiểm tra (11 ngày: 05/12 – 15/12, sẵn sàng cho 16/12)

| Giai đoạn | Thời gian | Nội dung thực hiện | Điều kiện qua mốc (Done) |
|---|---|---|---|
| **GĐ 0: Đồng bộ nền tảng** | **05/12 – 07/12** *(3 ngày)* | **Song song 2 luồng:**<br>1. *05/12 – 06/12:* **Nhựt Huy, Huy Hoàng, Nguyễn Hoàng** khảo sát thực tế và nộp file **JSON / CSV** chậm nhất cuối ngày **06/12**. Song song đó **Khánh** dựng xong **Seed v1** + Docker Compose.<br>2. *07/12:* Chốt Schema & API Contract; **Khánh** tổng hợp file của 3 bạn thành **Seed v2** & cập nhật `docs/DOMAIN_RULES.md`. | Cả 4 máy chạy `docker compose up -d` ra cùng 1 DB đồng nhất: đủ 2 role quản lý mới, bảng ràng buộc có mô tả thực tế, và dữ liệu gói DN 4 trạng thái. |
| **GĐ 1: Backend & Giao diện lõi** | **08/12 – 12/12** *(5 ngày)* | 4 thành viên code song song:<br>- *08/12 – 09/12:* Hoàn thiện các API mới & phân quyền Backend.<br>- *10/12 – 12/12:* Hoàn thiện các màn hình Frontend theo từng phân hệ trên dữ liệu Seed v2. | Mỗi người chạy pass unit test / lint / build cho phân hệ mình phụ trách trên nhánh riêng (`feature/...`). |
| **GĐ 2: Tích hợp & Kiểm thử toàn hệ thống** | **13/12 – 15/12** *(3 ngày)* | - *13/12 – 14/12:* Ghép nhánh, chạy kiểm thử liên thông 3 kịch bản Cross-flow.<br>- *15/12 (Chốt hạn):* Fix bug tồn đọng, chạy lại toàn bộ test/build & đóng gói Docker sạch để kịp Thứ 4 (**16/12**). | 3 kịch bản liên thông chạy thông suốt không lỗi; `docker compose up` chạy sạch 100%. |

---

## 4. Kịch bản kiểm thử liên thông bắt buộc ở GĐ 2

1. **Kịch bản Doanh nghiệp (Nguyễn Hoàng / Khánh ↔ Huy Hoàng ↔ Nhựt Huy):**
   - Đăng ký tài khoản doanh nghiệp mới → xác thực trực tiếp vào dùng ngay (**NV-03**).
   - Gửi yêu cầu gói khám `max_quantity=20`, `valid_from` → `valid_to` → **Huy Hoàng** đăng nhập `HOSPITAL_MANAGER` duyệt gói (**NV-01, NV-04**).
   - Doanh nghiệp mở đợt, Import CSV / Gán toàn bộ nhân viên → Nhân viên mở mục *Gói khám doanh nghiệp*, thấy gói ở tab *Khả dụng*, chọn lịch trong đợt để đặt → đổi lịch → đến quầy **Nhựt Huy** quét QR check-in → gói chuyển sang *Đã sử dụng* (**NV-01**).
2. **Kịch bản Xác nhận bước & Chống nhầm (Khánh / Nguyễn Hoàng ↔ Nhựt Huy):**
   - Bệnh nhân đang ở trạng thái `WAITING`/`IN_PROGRESS` tại phòng → quét mã QR dán ở phòng trên màn hình của **Nhựt Huy** + giữ nút xác nhận 2 lớp → màn hình của **Nhựt Huy** hiện tín hiệu nhắc → Bác sĩ/Điều phối 1 chạm hoàn tất `COMPLETED` (**NV-02**).
3. **Kịch bản Ràng buộc & Phân quyền (Huy Hoàng ↔ Nhựt Huy ↔ Khánh):**
   - `HOSPITAL_MANAGER` sửa mô tả/giới hạn dịch vụ của Gói Tiêu Chuẩn trên giao diện **Các ràng buộc** (**NV-04, NV-05**); `SYSTEM_ADMIN` kiểm tra Audit Log ghi nhận thay đổi.
   - `HOSPITAL_MANAGER` thử gọi API cấu hình kỹ thuật AI/ngưỡng hệ thống → Backend trả `403 Forbidden` (**NV-04**).
   - **Nhựt Huy** (Bác sĩ) thử chỉ định dịch vụ vi phạm ràng buộc gói/thứ tự → Hệ thống hiển thị đúng cảnh báo & mô tả ràng buộc từ DB (**NV-05**).
