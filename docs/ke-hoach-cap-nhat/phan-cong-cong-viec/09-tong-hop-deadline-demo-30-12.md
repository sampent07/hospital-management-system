# Lộ trình chung đến demo 30/12/2026

## Kế hoạch chi tiết theo người

- [Khánh — Admin, Manager và điều hành](./05-ke-hoach-khanh-admin-manager.md)
- [Nhựt Huy — Nhân viên và quy trình bệnh viện](./06-ke-hoach-nhut-huy-nhan-vien-benh-vien.md)
- [Nguyễn Hoàng — Bệnh nhân và doanh nghiệp](./07-ke-hoach-nguyen-hoang-benh-nhan-doanh-nghiep.md)
- [Huy Hoàng — Nghiên cứu và tích hợp AI](./08-ke-hoach-huy-hoang-ai.md)

## Giai đoạn chung và mốc bàn giao

### 1. Giai đoạn 17–20/12 — Khảo sát, thống nhất hợp đồng và dựng prototype

**Việc cần làm**

- Các thành viên rà soát phần mình phụ trách.
- Thống nhất mã phòng/điểm/dịch vụ, payload QR, trạng thái, schema bản đồ mô phỏng, API ước tính thời gian và dữ liệu chart.
- Nhựt Huy xác minh role bệnh viện; mỗi module dựng giao diện/prototype để phát hiện sớm điểm chưa khớp.

**Mốc 20/12 — Kết quả chung cần đạt**

- Có hợp đồng liên module và prototype các luồng chính.
- Role chưa xác minh được đánh dấu rõ, không tự coi là đã chốt.

### 2. Giai đoạn 21–27/12 — Phát triển và tích hợp đầu-cuối

**Việc cần làm**

- Hoàn thiện check-in QR, trang dịch vụ hiện tại, bản đồ mô phỏng/hướng dẫn đến phòng, ước tính thời gian khám, quan hệ gói dịch vụ, chart Manager và luồng nhân viên từ chỉ định đến kết quả/kết luận.
- Kết nối các module trên cùng dữ liệu; xử lý lỗi làm gián đoạn demo và đóng băng API/schema chính.

**Mốc 27/12 — Kết quả chung cần đạt**

- Luồng khám đầu-cuối hoạt động.
- Bệnh nhân dùng QR, xem bản đồ/hướng dẫn đến phòng và thời gian chờ/thời gian khám ước tính nếu đã tích hợp; AI không tính thời gian di chuyển.
- Chart Manager hiển thị dữ liệu vận hành; quan hệ dịch vụ gói lưu/tải đúng.

### 3. Giai đoạn 28–30/12 — Ổn định, diễn tập và trình bày

**Việc cần làm**

- Dùng chung tài khoản/seed demo; kiểm tra quyền và lỗi QR/AI/kết nối.
- Diễn tập kịch bản liên tục; chuẩn bị cách nêu giới hạn và phân biệt dữ liệu thật với mô phỏng.

**Mốc 30/12 — Kết quả chung cần đạt**

- Có sản phẩm demo xuyên suốt và xử lý được lỗi chính.
- Trình bày rõ chức năng đã tích hợp, kết quả AI, dữ liệu mô phỏng và giới hạn còn lại.

## Kịch bản demo chung

1. Manager tạo/chỉnh sửa gói khám và thiết lập quan hệ dịch vụ trên biểu đồ đủ rộng.
2. Bệnh nhân mở trang dịch vụ hiện tại để xem phòng cần đến.
3. Bệnh nhân mở bản đồ mô phỏng của module bệnh nhân và xem hướng dẫn đến phòng. Phần bản đồ không phụ thuộc API AI; AI tập trung ước tính thời gian chờ/thời gian khám, không tính thời gian di chuyển.
4. Bệnh nhân quét QR tại phòng để xác nhận có mặt.
5. Bác sĩ khám và chỉ định xét nghiệm/chẩn đoán hình ảnh; nhân viên chuyên môn nhập kết quả; bác sĩ kết luận/kê thuốc.
6. Manager xem chart điểm dịch vụ gồm nhân sự, hàng đợi, bệnh nhân đang thực hiện và cập nhật gần thời gian thực.
7. Nếu gợi ý AI bước tiếp theo sẵn sàng, bệnh nhân chủ động chấp nhận hoặc từ chối.

## Quy tắc phạm vi

- Dashboard realtime cho biết trạng thái đang diễn ra; Process Mining phân tích event log/luồng đã ghi nhận. Không gộp hai mục tiêu hoặc gọi dashboard realtime là Process Mining.
- AI ước tính thời gian chờ/thời gian khám cần được tích hợp vào hệ thống cho demo; đầu vào chính là hàng đợi và thời lượng khám dự kiến, tình trạng máy móc là tùy chọn. Không cộng thời gian di chuyển. Các thuật toán khác có thể được trình bày qua mô phỏng/báo cáo nếu chưa sẵn sàng trong giao diện.
- Vai trò trưởng phòng ban, y tá, tiếp tân và role chuyên môn vẫn cần Nhựt Huy xác minh trước khi chốt quyền.
- AI chỉ gợi ý, không tự chỉ định y khoa, đổi phân công hoặc tự xác nhận hoàn tất khám.
- Dữ liệu mô phỏng phải được nói rõ là mô phỏng; không trình bày như dữ liệu vận hành thật.
