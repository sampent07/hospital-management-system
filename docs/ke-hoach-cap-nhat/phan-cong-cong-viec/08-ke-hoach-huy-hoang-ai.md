# Kế hoạch: Huy Hoàng — Nghiên cứu và tích hợp AI

**Thời gian:** 17–30/12/2026
**Phạm vi:** nghiên cứu, mô phỏng/đánh giá và tích hợp AI ước tính thời gian chờ/thời gian khám vào sản phẩm để hỗ trợ bệnh nhân và Manager.

> Ước tính của AI không cộng thời gian di chuyển giữa các điểm dịch vụ. Đầu vào chính là hàng đợi và thời lượng khám dự kiến; dữ liệu máy móc có thể bổ sung nếu sẵn có nhưng không bắt buộc. Phần bản đồ/tìm đường của bệnh nhân do Nguyễn Hoàng phụ trách độc lập, không cần API bản đồ chuẩn hóa từ Huy Hoàng.

## Giai đoạn thực hiện và mốc bàn giao

### 1. Giai đoạn 17–20/12 — Khảo sát và prototype ước tính thời gian

**Việc cần làm**

- Đọc đồ án khóa trước, rà soát ai-service để xác định phần kế thừa và giới hạn; liệt kê các phương pháp có thể dùng để ước tính thời gian.
- Chốt dữ liệu đầu vào với Khánh và Nhựt Huy: kích thước hàng đợi, trạng thái lượt, thời lượng khám dự kiến và (nếu có) tình trạng máy móc.
- Xác định đầu ra, đơn vị thời gian, cách xử lý dữ liệu thiếu và tạo prototype trên dữ liệu mẫu.

**Mốc 20/12 — Sản phẩm cần đạt**

- Có ghi chú khảo sát, đặc tả đầu vào/đầu ra và prototype ước tính thời gian.
- Prototype thể hiện được ảnh hưởng của hàng đợi và thời lượng dự kiến; máy móc được đánh dấu là dữ liệu tùy chọn.
- Nêu rõ kết quả không bao gồm thời gian di chuyển.

### 2. Giai đoạn 21–27/12 — Tích hợp và đánh giá

**Việc cần làm**

- Tích hợp phương pháp ước tính vào service thật để app/web và Manager sử dụng; tách lớp thuật toán để có thể thay phương pháp khi cần.
- Bổ sung kiểm tra đầu vào, dữ liệu thiếu, lỗi service và phương án fallback.
- Mô phỏng, so sánh ít nhất hai phương pháp trên cùng kịch bản hàng đợi/thời lượng khám; chỉ đưa tình trạng máy móc vào kịch bản khi có dữ liệu phù hợp.
- Thống nhất với Nguyễn Hoàng cách hiển thị kết quả ước tính nếu cần, nhưng không phụ thuộc API bản đồ hoặc dữ liệu map từ module bệnh nhân.

**Mốc 27/12 — Sản phẩm cần đạt**

- Ít nhất một phương pháp ước tính thời gian được tích hợp và app/web hoặc Manager gọi được; có xử lý dữ liệu thiếu/lỗi/fallback.
- Kết quả dựa trên hàng đợi và thời lượng khám dự kiến, không cộng thời gian di chuyển; máy móc là biến đầu vào tùy chọn.
- Có bảng so sánh mô phỏng cùng thước đo, dữ liệu và giới hạn rõ ràng; gợi ý quá tải được bàn giao nếu dữ liệu đủ.

### 3. Giai đoạn 28–30/12 — Ổn định và demo AI

**Việc cần làm**

- Kiểm tra kết quả ước tính với các tình huống hàng đợi khác nhau, dữ liệu thiếu, lỗi service và đầu vào không hợp lệ.
- Hoàn thiện hướng dẫn chạy, ví dụ API và phần giải thích kết quả/giới hạn.

**Mốc 30/12 — Sản phẩm cần đạt**

- Hệ thống hiển thị được thời gian chờ/thời gian khám ước tính từ dữ liệu vận hành hoặc dữ liệu demo; không bao gồm thời gian di chuyển.
- Trình bày được kết quả so sánh phương pháp và phân biệt dữ liệu mô phỏng với vận hành.

## Phạm vi AI

### Bắt buộc: ước tính thời gian

- Ước tính thời gian chờ/thời gian khám dựa trên hàng đợi và thời lượng khám dự kiến.
- Không tính thời gian di chuyển giữa các điểm dịch vụ.
- Máy móc có thể là biến bổ sung nếu dữ liệu sẵn có; chức năng cốt lõi không được phụ thuộc trường này.
- Tích hợp ít nhất một phương pháp vào service thật; có thể so sánh phương pháp thứ hai bằng mô phỏng nếu chưa đủ thời gian tích hợp.

### Gợi ý quá tải cho Manager

- Chỉ thực hiện khi dữ liệu hàng đợi, thời lượng dự kiến, năng lực và nhân sự đủ nhất quán.
- Trả gợi ý kèm căn cứ; Manager quyết định. Không tự đổi phân công.

### Mô phỏng nhiều thuật toán

- Chạy cùng bộ kịch bản và công bố thước đo/giới hạn; không chọn một “quán quân” chung cho mọi tình huống.
- Tách rõ kết quả mô phỏng khỏi kết quả vận hành thật.

## Phối hợp

- **Nguyễn Hoàng:** thống nhất vị trí hiển thị kết quả ước tính trên giao diện bệnh nhân nếu cần; không có phụ thuộc API bản đồ.
- **Khánh:** hợp đồng đầu ra gợi ý thời gian/quá tải cho Manager và cách thể hiện trên chart.
- **Nhựt Huy:** cung cấp ý nghĩa trạng thái queue, thời lượng khám dự kiến và dữ liệu máy móc nếu có.
