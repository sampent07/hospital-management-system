# Đối chiếu nghiệp vụ NV-01–NV-06 — 14/12/2026

Nguồn là bộ tài liệu `.md` người dùng gửi ngày 14/12/2026, gồm NV-02 xác nhận bước khám. Các tài liệu này là yêu cầu nghiệp vụ; trạng thái bên dưới dựa trên source và kiểm thử hiện tại.

| Tài liệu | Đã triển khai và kiểm tra | Giới hạn còn lại |
|---|---|---|
| NV-01, khám doanh nghiệp | Hậu kiểm tài khoản riêng với duyệt yêu cầu gói; doanh nghiệp quản lý thành viên và mở đợt từ đăng ký đã duyệt; nhập CSV có kiểm tra trước và ghi nguyên tử; gán suất, bệnh nhân đặt/đổi/hủy lịch, check-in một lần, QR, bốn trạng thái suất; kiểm tra chủ sở hữu và sức chứa trong transaction. | Khung đặt lịch hiện do Ban điều hành cấu hình số chỗ. Chưa tự khớp số chỗ theo lịch bác sĩ tại từng phòng hoặc kiểm tra xung đột với lịch khám cá nhân. |
| NV-02, tín hiệu bệnh nhân | Hai mốc UTC riêng `patient_arrived_at` và `patient_reported_done_at`; PIN/QR phòng thay theo ca, kiểm tra đúng phòng và chủ hồ sơ; backend không cho bệnh nhân ghi `COMPLETED`; UI cảnh báo và giữ nút 1,5 giây; badge trên hàng đợi nhân viên. | Trình duyệt dùng mã PIN hoặc đầu đọc QR nhập mã; chưa tích hợp camera quét QR trong ứng dụng. |
| NV-03, xác thực trực tiếp | OTP demo có hạn, giới hạn thử/cấp lại, kích hoạt bệnh nhân và doanh nghiệp rồi đăng nhập ngay; xác thực thay mật khẩu/liên hệ; liên kết hồ sơ cũ khi khớp mã bệnh nhân và SĐT/CCCD; hậu kiểm doanh nghiệp chỉ sau khi xác thực. | Kênh SMS/email thật chưa cấu hình; khi tắt chế độ demo, API trả lỗi rõ thay vì kích hoạt không xác thực. |
| NV-04, tách vai trò | `SYSTEM_ADMIN` và `HOSPITAL_MANAGER` có quyền/backend/menu riêng; Ban điều hành duyệt đợt, giá chốt và báo cáo công suất/giá trị; System Admin quản trị tài khoản, cấu hình, điểm dịch vụ và nhật ký. | Chỉ số sức khỏe AI/WebSocket của dashboard kỹ thuật chưa có số liệu đo riêng; hiện là lối vào các màn quản trị. |
| NV-05, ràng buộc | Phân mức/nhóm trên dịch vụ; bảng ràng buộc có mô tả, người cập nhật, audit và phân quyền theo phạm vi; giới hạn cấp độ 8/15/25/35 từ seed/CSDL; quan hệ `PRECEDES` đang bật chặn bắt đầu sai thứ tự và sắp lại lộ trình AI; bác sĩ không thể chỉ định dịch vụ trùng hoặc cặp `MUTEX` đang bật. | `ELIGIBILITY` theo thai kỳ, tuổi hoặc giới tính chưa thể áp dụng an toàn khi thiếu dữ liệu và điều kiện đã được bệnh viện xác nhận. Seed hiện có hai quan hệ thứ tự mẫu; chưa gọi đó là danh mục y khoa đầy đủ. |
| NV-06, seed/Docker | Compose chạy migration → seed → backend; loader chạy lặp không ghi đè mật khẩu; sáu tài khoản vai trò mẫu, ba người thân, phòng có mã, ba mức dịch vụ, bốn trạng thái phân bổ, CSV mẫu; kiểm tra nạp lặp trên SQLite mới. | Chưa chạy tích hợp Docker PostgreSQL trên máy hiện tại vì Docker daemon không hoạt động. `seed/seed_data.json` cũ vẫn là dữ liệu khung độc lập; bộ dùng chung chạy từ `shared_demo.py` và các file JSON/CSV tương ứng. |

## Bằng chứng kiểm tra

- `backend/tests/test_verification.py`, `test_company_accounts.py`: tài khoản chưa xác thực không đăng nhập/hậu kiểm; mã đúng mới kích hoạt; khóa/thu hồi phiên.
- `backend/tests/test_enterprise_flow.py`: gán suất, lịch, đổi/hủy, QR, check-in một lần và truy cập chéo.
- `backend/tests/test_patient_signals.py`, `test_constraint_engine.py`: tín hiệu không đổi trạng thái y khoa, mã phòng, chủ hồ sơ, thứ tự dịch vụ.
- `backend/tests/test_service_order_constraints.py`: bác sĩ chỉ định dịch vụ theo quan hệ loại trừ, chống trùng, không ghi vào lượt đã hủy.
- `backend/tests/test_shared_seed.py` và chạy migration + `seed/shared_demo.py` hai lần trên CSDL SQLite mới; không nhân đôi bản ghi mẫu.
- Backend: toàn bộ suite đạt 216/216 trước khi bổ sung kiểm tra chỉ định dịch vụ; sau thay đổi, 19/19 bài liên quan ràng buộc, phân quyền Ban điều hành và seed đạt. Ruff trên toàn bộ file Python đã sửa/thêm đạt.
- Frontend `web-staff`: build và lint đạt; 85/85 bài test đạt.
- `docker compose config --quiet` đạt. Chưa kiểm thử container PostgreSQL thật vì Docker daemon chưa hoạt động trên máy này.
