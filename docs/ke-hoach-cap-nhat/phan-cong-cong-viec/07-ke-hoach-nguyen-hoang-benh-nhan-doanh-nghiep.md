# Kế hoạch: Nguyễn Hoàng — Bệnh nhân và doanh nghiệp

**Thời gian:** 17–30/12/2026
**Phạm vi:** web/app bệnh nhân, web doanh nghiệp; QR check-in tại phòng, trang dịch vụ hiện tại và bản đồ mô phỏng bệnh viện.

## Giai đoạn thực hiện và mốc bàn giao

### 1. Giai đoạn 17–20/12 — Chốt trải nghiệm và dựng giao diện nền

**Việc cần làm**

- Rà soát web/app, luồng đặt lịch và API; thiết kế QR check-in, trang “Dịch vụ hiện tại” và bản đồ.
- Thống nhất payload QR với Nhựt Huy và mã phòng/điểm với Khánh; bản đồ mô phỏng do module bệnh nhân tự quản lý, không phụ thuộc API map từ Huy Hoàng.
- Dựng UI mẫu cho dịch vụ, trạng thái check-in và bản đồ mô phỏng.

**Mốc 20/12 — Sản phẩm cần đạt**

- Có wireframe/hợp đồng API và schema bản đồ.
- UI mẫu chạy bằng dữ liệu demo; mã phòng/điểm trên bản đồ khớp danh mục hệ thống.

### 2. Giai đoạn 21–27/12 — Tích hợp QR, tiến độ, bản đồ và AI

**Việc cần làm**

- Nối QR với backend để xác minh lượt và phòng; check-in ghi nhận có mặt nhưng không đánh dấu hoàn tất khám.
- Nối trang dịch vụ hiện tại với trạng thái thật.
- Hoàn thiện bản đồ mô phỏng và cách hướng dẫn bệnh nhân đến phòng; hiển thị thời gian chờ/thời gian khám ước tính do AI cung cấp nếu API sẵn sàng. Thời gian AI trả về không bao gồm thời gian di chuyển. Thêm lựa chọn chấp nhận/từ chối gợi ý bước tiếp theo nếu API sẵn sàng.

**Mốc 27/12 — Sản phẩm cần đạt**

- App/web bệnh nhân đọc tiến độ thật; QR hợp lệ ghi nhận có mặt đúng điểm.
- Bản đồ hiển thị được vị trí phòng và hướng dẫn đến điểm khám theo dữ liệu của module bệnh nhân, không phụ thuộc API map từ AI.
- Nếu tích hợp dự báo thời gian, giao diện ghi rõ đây là thời gian chờ/thời gian khám ước tính, không bao gồm di chuyển.
- Gợi ý dịch vụ ghi nhận lựa chọn nếu API đã tích hợp.

### 3. Giai đoạn 28–30/12 — Ổn định và diễn tập

**Việc cần làm**

- Kiểm tra QR sai/hết hiệu lực, thiếu tuyến, lỗi mạng và đồng bộ trạng thái.
- Diễn tập trên thiết bị/tài khoản demo và rà soát các luồng web doanh nghiệp liên quan.

**Mốc 30/12 — Sản phẩm cần đạt**

- Bệnh nhân demo được xem dịch vụ, check-in QR, biết phòng và theo chỉ dẫn bản đồ.
- Web doanh nghiệp không bị ảnh hưởng; các lỗi chính có phản hồi rõ ràng.

## Yêu cầu bản đồ mô phỏng

- Mỗi phòng/điểm có mã ổn định, tên, tầng/khu vực, dịch vụ thực hiện.
- Mạng lưới đường đi gồm các nút và cạnh để thuật toán tính tuyến; hỗ trợ chọn điểm xuất phát nếu chưa có định vị tự động.
- Nếu không có tuyến, giao diện báo rõ và cho phép chọn điểm xuất phát khác.
- Trình bày đây là bản đồ mô phỏng của đồ án, không phải sơ đồ chính thức bệnh viện.

## Phối hợp

- **Nhựt Huy:** QR, sự kiện check-in, trạng thái và điểm dịch vụ.
- **Khánh:** mã điểm dùng chung với biểu đồ Manager.
- **Huy Hoàng:** API ước tính thời gian chờ/thời gian khám nếu cần hiển thị trên trang bệnh nhân; không phụ thuộc API bản đồ.
