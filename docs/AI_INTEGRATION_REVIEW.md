# Rà soát tích hợp AI và dữ liệu bệnh nhân — 18/11/2026

## Kết luận

**Admin đã xem được hàng đợi và lịch sử lộ trình, nhưng chưa tích hợp mô hình học tăng cường đã huấn luyện từ khóa luận.** Thống kê chờ/hoàn thành trên Dashboard hiện được tính từ CSDL; không phải bằng chứng AI đã giảm thời gian chờ.

Theo xác nhận mới nhất của người dùng, đợt này **chỉ thêm dữ liệu, giữ nguyên API**. Không bổ sung endpoint, đổi schema, khởi chạy mô phỏng, huấn luyện hoặc tự áp dụng gợi ý AI. Các vấn đề AI dưới đây là kết quả rà soát, chưa được sửa trong đợt nạp dữ liệu này.

## Đối chiếu tài liệu người dùng cung cấp

- `Thesis_v2.pdf`: chương 4, bảng 4.2–4.3 (trang in 70–72) lựa chọn MultiStep DQN và so sánh với các phương pháp khác. Bảng 4.4 (trang in 74) ghi mức cải thiện **38,88% so với Random Baseline trong Random Dynamic, 400 bệnh nhân**. Đây là kết quả thí nghiệm cụ thể của khóa luận, không phải KPI được đo từ ứng dụng hiện tại.
- `De_cuong_Do_an_Smart_OPD_Orchestration.docx`: mục 4.2 yêu cầu đóng gói mô hình MultiStep DQN đã huấn luyện; mục 4.5 đề xuất Dashboard so sánh hiệu quả; mục 10 yêu cầu xác nhận định dạng/trọng số được bàn giao.
- Đề cương khởi điểm có Simulation Studio/SAS và tập hoạt động cố định. Các nội dung đó là tài liệu tham khảo; phạm vi hiện hành ở `AGENTS.md` và `DOMAIN_RULES.md` loại trừ mô phỏng, huấn luyện lại và hardcode tập hoạt động. Không tự mở rộng phạm vi theo tài liệu đính kèm.

## Tình trạng trong repo

| Hạng mục | Bằng chứng | Kết quả |
|---|---|---|
| Admin giám sát hàng đợi | `AdminService.dashboard`, `AdminRepository.queues`, `AdminDashboard.tsx` | Có số chờ/đang phục vụ, sức chứa và thời gian chờ ước tính từ dữ liệu hiện tại. |
| Admin xem lịch sử điều phối | `GET /admin/visits/{id}` và danh sách `decisions` | Có metadata lộ trình và lịch sử quyết định. Chưa có màn hình đánh giá hiệu quả RL/baseline riêng. |
| Backend gọi dịch vụ suy luận | `backend/app/integrations/ai_client.py` | Có gọi `/v1/routes/recalculate`, timeout và fallback heuristic. |
| Khởi động bằng một lệnh | `dev.mjs` | Chạy backend và frontend; không khởi động AI service. Kiểm tra cổng 8001 trong phiên rà soát không kết nối được. |
| Mô hình đã huấn luyện | `ai-service/app/services/routing_engine.py`; tìm tệp mô hình trong backend/ai-service | Không có nạp trọng số hay forward pass; không tìm thấy `.pt`, `.pth`, `.onnx` hoặc tệp model `.zip`. Môi trường `.venv` hiện tại không có PyTorch. |
| Thuật toán hiện tại | `RoutingEngine.infer_optimal_route` | Sắp xếp greedy theo chi phí chờ + phục vụ; không phải RL. Có hệ số ưu tiên viết cố định. |
| Nhãn và độ tin cậy | Cùng hàm, schema AI | Đang trả nhãn `AI_RL`, mô tả RL và confidence cố định `0.92` dù không suy luận bằng mạng. Đây là nhãn sai cần sửa trước khi trình diễn AI thật. |
| Health check | `ai-service/app/main.py` | Trả `is_model_loaded=True` cố định dù không nạp mô hình. Không thể dùng endpoint này làm bằng chứng mô hình đã sẵn sàng. |
| Ràng buộc trước suy luận | `RouteService.calculate_or_recalculate_route` | Đầu vào đang lấy các tiến độ chưa hoàn thành; chưa chứng minh đã lọc đầy đủ theo bảng ràng buộc/IAM như tài liệu. |
| Con người xác nhận gợi ý | Cùng service | Đề xuất mới đang được tạo với `status=ACTIVE`; cần sửa vòng đời trước khi dùng thật để bảo đảm chưa được áp dụng khi chưa có xác nhận. |
| KPI AI cũ | `frontend/web-staff/src/pages/AdminOverview.tsx` | Có chuỗi cố định “42 phút”, “Giảm 38% nhờ AI Routing”. Trang Admin mới dùng `AdminDashboard.tsx`, nhưng component cũ không phải bằng chứng hiệu quả thật. |

## Dữ liệu được bổ sung trong đợt này

- 600 hồ sơ bệnh nhân mẫu có ngày sinh, giới tính, thông tin liên hệ minh họa và tài khoản `PATIENT` liên kết. Có 60 tên cơ sở kèm số mẫu để phân biệt, nhiều năm sinh và địa chỉ minh họa. Email dùng tên miền `example.invalid`, điện thoại dùng mã `DEMO-*`.
- Liên kết tài khoản cho hồ sơ mẫu cũ có lượt khám mang tiền tố `HOSP-DEMO-`; giữ nguyên tên, ngày sinh và các thông tin đã có.
- Theo yêu cầu tiếp tục tăng dữ liệu, cấu hình được mở rộng lên 90 ngày với 1.800 lượt khám trong một lần nạp mới; khối lượng theo chu kỳ 12–28 lượt/ngày. Giữ nguyên các lượt đã tồn tại, không xóa lịch sử; số cộng dồn có thể khác nếu đã nạp ở ngày khác.
- Danh mục có 14 điểm dịch vụ, 18 dịch vụ, 12 gói khám, 20 nhân viên và 6 doanh nghiệp/hợp đồng. Có các kênh tiếp nhận `COUNTER`, `APP`, `KIOSK`; giới hạn hàng đợi/nguồn lực và hạn mức/ngày hiệu lực hợp đồng được kiểm tra khi nạp.
- Không ghi đè tài khoản, mật khẩu, phiên hoặc mã nhân viên hiện có. Tài khoản bệnh nhân mẫu có mật khẩu ngẫu nhiên không công bố; dùng để xem dữ liệu, không cung cấp bộ thông tin đăng nhập dùng chung.
- Nguồn lộ trình mẫu là **MANUAL**. Không tạo bản ghi `AI_RL`, confidence hoặc phần trăm cải thiện giả để làm Dashboard trông như đã tích hợp mô hình.
- Không tạo thêm API danh mục bệnh nhân theo lựa chọn của người dùng. Vào **Tài khoản & nhân sự → Vai trò: Bệnh nhân** để xem tài khoản; vào **Theo dõi lượt khám** để tìm tên và xem tiến độ/lịch sử lộ trình.

## Kiểm chứng dữ liệu tại máy ngày 18/11/2026

- CSDL sau nạp: **642 bệnh nhân** (600 hồ sơ trong bộ mới và 42 hồ sơ cũ), **1.800 lượt khám**, **10.116 tiến độ dịch vụ**, 1.800 lộ trình và 1.800 quyết định. Tất cả bệnh nhân đều có tài khoản liên kết.
- Lượt khám: 1.770 hoàn thành, 23 đang khám, 7 đã đăng ký. Kênh tiếp nhận: 861 tại quầy, 483 app, 456 kiosk.
- Tại thời điểm kiểm tra có 15 người chờ, 8 người đang được phục vụ; không vượt sức chứa/nguồn lực. Hợp đồng không vượt hạn mức và các lượt liên kết nằm trong thời gian hiệu lực. Mốc tiến độ đúng thứ tự và không ở tương lai.
- Đối chiếu bản sao lưu trước mở rộng: 5.324 bản ghi cũ giữ nguyên toàn bộ trường, bao gồm tài khoản, mã nhân viên, lượt khám, tiến độ và nhật ký. Bản sao lưu nằm trong thư mục cục bộ được Git bỏ qua `.qa-admin.local/`.
- Gọi qua Vite `/api/v1/admin/`: danh sách tài khoản bệnh nhân, lượt khám, quyết định và Dashboard đều HTTP 200; Dashboard với khoảng 90 ngày trả đúng 1.800 lượt.
- Chạy lại seed cùng ngày: thêm **0 lượt khám, 0 tài khoản bệnh nhân**. Không tạo nhật ký seed mới khi không có dữ liệu bổ sung.
- Kiểm thử backend: **64 passed**. Ruff check/format và mypy cho phần seed đã qua. Chạy lại từ `backend`: `..\.venv\Scripts\python.exe -m pytest -q`.
- Xem toàn kỳ trên Dashboard bằng bộ lọc **Khoảng ngày tùy chọn** từ **21/08/2026 đến 18/11/2026**; các lựa chọn hôm nay/7 ngày/30 ngày chỉ hiển thị phần tương ứng.

## Cần có để tích hợp RL thật

1. Checkpoint đã huấn luyện, kiến trúc mạng/mã inference gốc, chuẩn hóa đầu vào và ánh xạ giữa hành động của mô hình với dịch vụ trong hệ thống. PDF mô tả thuật toán không thay thế các tệp này.
2. Bàn giao phiên bản và bộ đầu vào/đầu ra kiểm chứng; chốt cách xử lý dịch vụ ngoài tập hành động mô hình (đang chờ quyết định trong DOMAIN_RULES).
3. Sửa nhãn nguồn/health theo tình trạng thật; backend kiểm tra ràng buộc và chỉ kích hoạt lộ trình sau xác nhận; kiểm thử fallback/quá hạn.
4. Sau khi luồng đúng, thống nhất phạm vi API quan sát cho Admin: phiên bản mô hình, nguồn thực dùng, độ trễ, quyết định, thời gian ước tính và số liệu thực đo. Chỉ báo mức cải thiện khi có baseline và phép so sánh phù hợp; không lấy số của khóa luận làm số đo trong ứng dụng.

Các bước này cần một đợt tích hợp riêng, với các tệp mô hình và phạm vi được chốt. Giữ nguyên cách chạy hiện tại bằng `npm run dev`.
