# Kế hoạch: Khánh — Admin, Manager và điều hành

**Thời gian:** 17–30/12/2026
**Phạm vi:** nghiệp vụ `SYSTEM_ADMIN` và `HOSPITAL_MANAGER`, biểu đồ vận hành, cấu hình gói và quan hệ giữa dịch vụ.

> Process Mining là hướng phân tích event log, không phải dashboard realtime. Manager cần một biểu đồ riêng hiển thị tình trạng hiện tại và cập nhật gần thời gian thực. Manager quản lý ràng buộc gói/dịch vụ; System Admin quản lý ràng buộc cấp hệ thống.

## Giai đoạn thực hiện và mốc bàn giao

### 1. Giai đoạn 17–20/12 — Chốt nghiệp vụ và dựng bản nền

**Việc cần làm**

- Rà soát Admin/Manager, API và dữ liệu hiện có; xác định ranh giới ràng buộc của Manager và System Admin.
- Thống nhất với Nhựt Huy và Huy Hoàng dữ liệu điểm dịch vụ, nhân sự, hàng đợi và cơ chế cập nhật chart.
- Phác thảo riêng chart vận hành và chart quan hệ dịch vụ; dựng UI mẫu, ưu tiên trang riêng/toàn màn hình nếu biểu đồ không vừa modal.

**Mốc 20/12 — Sản phẩm cần đạt**

- Đặc tả/wireframe và UI mẫu của hai chart chạy bằng dữ liệu demo.
- Chart vận hành thể hiện nhân sự, hàng đợi, bệnh nhân đang phục vụ, trạng thái và thời điểm cập nhật.
- Ranh giới quyền Manager/System Admin được ghi rõ.

### 2. Giai đoạn 21–27/12 — Tích hợp và hoàn thiện nghiệp vụ

**Việc cần làm**

- Hoàn thiện tạo/sửa/tải quan hệ dịch vụ trong gói; kiểm tra lựa chọn hợp lệ ở giao diện và phối hợp kiểm tra ở backend.
- Nối chart vận hành với backend, bổ sung trạng thái tải/lỗi/rỗng và cơ chế cập nhật theo API đã thống nhất.
- Tích hợp gợi ý quá tải nếu AI/API sẵn sàng; Manager vẫn là người quyết định điều phối.

**Mốc 27/12 — Sản phẩm cần đạt**

- Tạo/sửa gói giữ đúng quan hệ dịch vụ và thực thi ràng buộc.
- Chart vận hành đọc dữ liệu backend và cập nhật theo cơ chế đã thống nhất.
- Hiển thị gợi ý AI kèm căn cứ nếu endpoint khả dụng.

### 3. Giai đoạn 28–30/12 — Ổn định và chuẩn bị demo

**Việc cần làm**

- Diễn tập với dữ liệu chung; kiểm tra quyền, trạng thái chart, cập nhật khi queue thay đổi và lỗi kết nối.
- Chuẩn bị cách giải thích riêng cho chart realtime và Process Mining.

**Mốc 30/12 — Sản phẩm cần đạt**

- Luồng Manager/Admin sẵn sàng trình diễn cấu hình quan hệ gói và theo dõi điểm dịch vụ.
- Nếu event log chưa đủ, nêu rõ giới hạn Process Mining; không mô tả dữ liệu mô phỏng như realtime.

## Đặc tả biểu đồ

### Biểu đồ vận hành của Manager

- Mỗi cột/nhóm đại diện một điểm dịch vụ; thể hiện nhân sự phụ trách, số người chờ, bệnh nhân đang được phục vụ và trạng thái.
- Cập nhật gần thời gian thực theo cơ chế backend hỗ trợ; hiển thị lần cập nhật gần nhất và giữ giao diện sử dụng được khi mất kết nối.
- Gợi ý dự đoán quá tải chỉ hỗ trợ quyết định điều phối.

### Biểu đồ quan hệ dịch vụ của gói khám

- Hiển thị các dịch vụ và quan hệ backend hỗ trợ: trước/sau, song song, điều kiện, loại trừ.
- Chọn dịch vụ ở cột trái để tạo quan hệ với lựa chọn hợp lệ bên phải; quy tắc không hợp lệ phải được chặn hoặc giải thích.
- Có đủ diện tích thao tác, ưu tiên trang riêng/toàn màn hình; lưu và tải lại đúng cấu hình.

### Process Mining

- Chỉ phân tích event log để nhìn luồng thực tế, điểm nghẽn và sai khác theo thời gian; không dùng nhãn này cho trạng thái realtime.
- Chỉ đưa vào demo nếu event log có mã lượt khám, dịch vụ, trạng thái và timestamp đáng tin cậy. Nếu chưa đủ, bàn giao yêu cầu dữ liệu thay vì tạo biểu đồ gây hiểu nhầm.

## Phối hợp

- **Nhựt Huy:** mã điểm dịch vụ, trạng thái queue, nhân sự, event chuyển bước.
- **Nguyễn Hoàng:** tên/mã phòng và điểm dịch vụ cần thống nhất với bản đồ bệnh nhân.
- **Huy Hoàng:** hợp đồng gợi ý quá tải, căn cứ và fallback; không tự thay đổi phân công.
