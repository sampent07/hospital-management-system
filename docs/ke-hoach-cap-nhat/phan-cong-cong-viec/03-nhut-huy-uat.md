# Bộ test UAT — Phần việc Nhựt Huy

## Phạm vi

Đối chiếu phần khảo sát quy trình, Backend vận hành phòng khám và Web Staff theo [phân công 03-Nhựt Huy](./06-ke-hoach-nhut-huy-nhan-vien-benh-vien.md), cùng các yêu cầu nghiệp vụ NV-01, NV-02 và NV-05.

Chỉ sử dụng tài khoản và hồ sơ giả. Mỗi ca ghi `Đạt`, `Không đạt` hoặc `Chưa kiểm tra`; lưu mã lượt khám, thời điểm và ảnh màn hình/log cần thiết.

## Chuẩn bị dữ liệu

- Tài khoản mẫu: `PATIENT`, `COORDINATOR`, `DOCTOR` được phân công tại điểm dịch vụ, và tài khoản có quyền quản lý cấu hình.
- Hai điểm dịch vụ khác nhau, mỗi điểm có mã QR/PIN riêng.
- Hồ sơ bệnh nhân mẫu và lượt có dịch vụ `WAITING`; chuẩn bị thêm lượt `IN_PROGRESS`.
- Một lịch cá nhân hôm nay; một lịch doanh nghiệp hôm nay trong đợt `APPROVED`, suất `BOOKED`; một lịch doanh nghiệp của đợt chưa duyệt; một lịch doanh nghiệp tương lai.
- Các quy tắc cấu hình mẫu đang bật: dịch vụ A phải trước B, một cặp dịch vụ loại trừ, điều kiện đối tượng cho dịch vụ D, giới hạn số dịch vụ của gói và dịch vụ bị loại khỏi gói.
- Chuẩn bị hai phiên Web Staff để thử cập nhật bằng phiên bản cũ. Dùng đồng hồ/cửa sổ hoàn tác theo cấu hình môi trường.

## Phần 0 — Khảo sát và dữ liệu luồng dịch vụ

| ID | Thao tác | Kết quả kỳ vọng | Kết quả / bằng chứng |
|---|---|---|---|
| UAT-00 | Mở `seed/services_and_flow.json`; kiểm tra JSON UTF-8, các trường dịch vụ/ràng buộc và đối chiếu mã nguồn/đích với danh sách dịch vụ. | JSON đọc được; dịch vụ có `code`, `name`, `service_point_code`, `stage_level`, `parallel_group`, `avg_duration_seconds`; ràng buộc có `type`, `source_code`, `target_code`, `condition`, `description`; mức thuộc 1–3, thời lượng dương, mô tả có nội dung và mã tham chiếu tồn tại. | ____ |

## Phần A — Backend vận hành phòng khám

### A1 — Xác nhận có mặt bằng QR/PIN

| ID | Thao tác | Kết quả kỳ vọng | Kết quả / bằng chứng |
|---|---|---|---|
| UAT-A1.1 | Đăng nhập bệnh nhân, mở lượt của chính mình có bước `WAITING`, nhập PIN đúng của phòng, đọc nội dung xác nhận và bấm xác nhận có mặt. Lặp lại với QR của đúng phòng. | Có ghi nhận thời điểm bệnh nhân đến; trạng thái vẫn `WAITING`; không tự bắt đầu/hoàn tất dịch vụ. Mã QR và PIN đúng phòng được chấp nhận. | ____ |
| UAT-A1.2 | Thử PIN/QR của điểm khác, mã đã hết hạn, lượt của bệnh nhân khác, và một bước không ở `WAITING`. | Từng thao tác sai bị từ chối; không ghi thời điểm có mặt và không đổi trạng thái. Bệnh nhân không có chức năng check-out hoặc báo đã khám xong. | ____ |
| UAT-A1.3 | Khi đang đăng nhập nhân viên có quyền xem hàng đợi, xác nhận có mặt từ tài khoản bệnh nhân ở phiên khác. Sau đó thử mở kênh WebSocket nhân viên bằng tài khoản không có quyền xem hàng đợi. | Nhân viên có quyền nhận sự kiện `visit_progress.patient_signal`/cập nhật hàng đợi sau khi ghi nhận thành công; giao diện nhận badge trong ngưỡng realtime đã cấu hình. Tài khoản không có quyền bị từ chối kết nối. | ____ |

### A2 — Check-in lịch cá nhân và lịch doanh nghiệp

| ID | Thao tác | Kết quả kỳ vọng | Kết quả / bằng chứng |
|---|---|---|---|
| UAT-A2.1 | Tải danh sách lịch doanh nghiệp sắp tới tại quầy; đối chiếu lịch thuộc đợt đã duyệt với lịch thuộc đợt chưa duyệt. | Danh sách chỉ hiển thị lịch doanh nghiệp thuộc đợt đã được duyệt và còn suất `BOOKED`. | ____ |
| UAT-A2.2 | Tại quầy, nhập mã hoặc dùng đầu đọc QR dạng bàn phím cho lịch doanh nghiệp hôm nay đang `BOOKED`. | Tạo một `Visit` gắn đúng bệnh nhân/lịch/gói; lịch hẹn được check-in; suất doanh nghiệp chuyển `BOOKED → USED`; giao diện mở lượt vừa tạo. | ____ |
| UAT-A2.3 | Check-in lịch cá nhân hôm nay; sau đó gửi lại cùng mã lịch. | Lần đầu tạo lượt và các tiến độ tương ứng. Gửi lại không tạo thêm lượt trùng; trả lại lượt hiện có hoặc báo trạng thái đã check-in. | ____ |
| UAT-A2.4 | Sau check-in, kiểm tra lộ trình ban đầu. Nếu môi trường thử nghiệm cho phép, làm dịch vụ lộ trình tạm lỗi rồi dùng chức năng thử lại. | Lượt vẫn được tạo nếu lộ trình lỗi; giao diện báo có thể thử lại. Khi dịch vụ hoạt động, lộ trình được tạo mà không check-in lần nữa hoặc tạo lượt trùng. Ghi nhận nguồn lộ trình trả về. | ____ |
| UAT-A2.5 | Thử check-in lịch doanh nghiệp tương lai từ danh sách; thử cả lịch thuộc đợt chưa duyệt. | Backend không cho check-in trước ngày hẹn hoặc khi đợt chưa duyệt; không tạo lượt và không đổi suất. Lịch tương lai có thể hiện để quầy chuẩn bị, nhưng không nên cho thao tác check-in sớm. | ____ |

### A3 — Kiểm tra bảng ràng buộc khi bác sĩ chỉ định

| ID | Thao tác | Kết quả kỳ vọng | Kết quả / bằng chứng |
|---|---|---|---|
| UAT-A3.1 | Thử mở chức năng chỉ định bằng bác sĩ, điều phối viên và Admin. Với điều phối viên/Admin, thử gọi trực tiếp thao tác chỉ định qua API/OpenAPI bằng token tương ứng. | Chỉ bác sĩ có quyền chỉ định. Vai trò khác không thấy chức năng và bị backend từ chối khi gọi trực tiếp. | ____ |
| UAT-A3.2 | Trong lượt khám mẫu, chỉ định B khi A chưa hoàn tất; thử chọn đồng thời cặp dịch vụ có ràng buộc loại trừ. Bấm xem trước phiếu. | Backend chặn vi phạm; giao diện trả đúng mô tả tiếng Việt lấy từ ràng buộc đang bật; chỉ định không được lưu. | ____ |
| UAT-A3.3 | Chọn dịch vụ D với hồ sơ mẫu không đạt điều kiện giới tính/độ tuổi; thử vượt `max_services` và chọn dịch vụ thuộc danh sách bị loại khỏi gói. | Mỗi vi phạm bị backend chặn với mô tả cấu hình tương ứng; không lưu chỉ định không hợp lệ. | ____ |
| UAT-A3.4 | Tắt một quy tắc mẫu trong cấu hình, rồi lặp lại thao tác trước đó. | Quy tắc đã tắt không còn chặn thao tác; những quy tắc khác vẫn được kiểm tra. | ____ |

## Phần B — Web Staff

### B1 — Màn hình Điểm dịch vụ của tôi

| ID | Thao tác | Kết quả kỳ vọng | Kết quả / bằng chứng |
|---|---|---|---|
| UAT-B1.1 | Đăng nhập nhân viên có quyền xem hàng đợi, mở điểm dịch vụ; đối chiếu các khối đang thực hiện, đang chờ, vừa hoàn thành. Cho bệnh nhân xác nhận có mặt bằng PIN/QR. | Hiện QR và PIN của điểm đang chọn; badge hàng đợi đổi sang “đã xác nhận có mặt”. Việc bệnh nhân xác nhận không tự đổi trạng thái. | ____ |
| UAT-B1.2 | Bằng bác sĩ được phân công, bấm bắt đầu rồi hoàn thành một lượt phù hợp. Thử các thao tác này bằng điều phối viên. | Bác sĩ chuyển trạng thái đúng trình tự, thấy cập nhật hàng đợi; điều phối viên không thấy nút và backend không cho bắt đầu/hoàn tất thay bác sĩ. | ____ |
| UAT-B1.3 | Mở cùng lượt ở hai phiên. Cập nhật từ phiên thứ nhất, rồi gửi phiên bản cũ từ phiên thứ hai. Sau đó hoàn tác trong cửa sổ cấu hình và thử lại sau khi cửa sổ hết hạn. | Cập nhật bằng phiên bản cũ bị từ chối, không ghi đè. Hoàn tác còn trong cửa sổ thì thành công; sau cửa sổ thì bị từ chối. Nhật ký ghi nhận thao tác. | ____ |
| UAT-B1.4 | Bắt đầu lượt thứ nhất bằng một bác sĩ, thử bắt đầu lượt thứ hai khi lượt đầu vẫn `IN_PROGRESS`. Sau đó hoàn tất hoặc hủy lượt đầu. | Bác sĩ không thể có hai lượt đang khám cùng lúc; lượt tiếp theo chỉ bắt đầu được sau khi lượt hiện tại được xử lý. | ____ |
| UAT-B1.5 | Với lượt doanh nghiệp đang `IN_PROGRESS`, bác sĩ hủy lượt và nhập lý do; kiểm tra lượt cũ, suất doanh nghiệp và hàng đợi của bệnh nhân khác. | Lượt cũ giữ trạng thái/lịch sử hủy; lý do được lưu; suất trở về `AVAILABLE` để đặt lượt mới. Thao tác không đổi lịch hoặc vị trí của bệnh nhân khác. | ____ |
| UAT-B1.6 | Để lượt ở `IN_PROGRESS` vượt `IN_PROGRESS_AUTO_COMPLETE_SECONDS` theo cấu hình; kiểm tra sau khi tác vụ nền chạy. | Backend chuyển lượt sang `COMPLETED`, ghi nguồn `AUTO_TIMEOUT`, thời điểm và nhật ký; không giả danh bác sĩ và không tạo kết quả y khoa. Đây là ca chạy dài nếu dùng cấu hình mặc định. | ____ |

### B2 — Quầy tiếp nhận

| ID | Thao tác | Kết quả kỳ vọng | Kết quả / bằng chứng |
|---|---|---|---|
| UAT-B2.1 | Mở Reception, xem tab lịch doanh nghiệp; nhập mã lịch cá nhân/doanh nghiệp. Nếu có, dùng đầu đọc QR dạng bàn phím để điền mã. | Danh sách lịch doanh nghiệp đã duyệt hiển thị đúng; mã nhập/đọc được nhận và đưa đến đúng lượt vừa tiếp nhận. | ____ |
| UAT-B2.2 | Làm dịch vụ lộ trình tạm lỗi trong môi trường thử nghiệm, check-in lịch rồi dùng chức năng thử lại lộ trình. | Lượt tiếp nhận vẫn còn; lỗi lộ trình được thông báo; thử lại không check-in lần hai và không nhân đôi lượt. | ____ |
| UAT-B2.3 | Thử bấm check-in lịch hẹn tương lai đang xuất hiện trong danh sách. | Kỳ vọng: giao diện chặn/khóa check-in trước ngày hẹn và backend không tạo lượt. Nếu nút vẫn bấm được nhưng backend trả lỗi ngày hẹn, ghi **Không đạt UI**. | ____ |

### B3 — Màn hình Khám và Chỉ định

| ID | Thao tác | Kết quả kỳ vọng | Kết quả / bằng chứng |
|---|---|---|---|
| UAT-B3.1 | Đăng nhập bác sĩ, mở danh sách chỉ định và đối chiếu các dịch vụ mẫu ở Mức 1, 2, 3; kiểm tra các dịch vụ có `parallel_group`. Mở lộ trình bệnh nhân có nhóm song song. | Dịch vụ được gom đúng theo mức; nhóm song song được nhận diện trên màn hình chỉ định và thể hiện trên lộ trình để nhân viên điều phối. | ____ |
| UAT-B3.2 | Tạo vi phạm thứ tự/đối tượng/giới hạn gói từ UI và bấm xem trước phiếu. | Cảnh báo hiển thị chính xác mô tả do backend trả về; thao tác vi phạm không được lưu như chỉ định hợp lệ. | ____ |
| UAT-B3.3 | Đăng nhập điều phối viên, mở màn hình Khám và Chỉ định. | Không hiển thị phần chỉ định dịch vụ bổ sung; không thể lưu chỉ định bằng thao tác backend. | ____ |

## Lưu ý khi kết luận

- Nếu lộ trình trả `HEURISTIC_FALLBACK` hoặc health báo `is_model_loaded: false`, chỉ đánh giá luồng tạo lộ trình/dự phòng; **chưa xác nhận suy luận RL** cho tới khi có checkpoint được bàn giao và đầu ra kiểm chứng. Xem [báo cáo nghiệm thu](../bao-cao-hoan-thanh-phan-0-va-phan-viec-nhut-huy.md).
- Ô check-in tại quầy hỗ trợ nhập mã và đầu đọc QR hoạt động như bàn phím. Nếu tiêu chí yêu cầu camera quét QR trực tiếp tại quầy, ghi ca đó là `Chưa đạt/Chưa có chức năng`.
- Theo NV-02, chỉ bác sĩ bắt đầu/hoàn tất/hủy lượt đang khám; check-in của bệnh nhân chỉ ghi nhận có mặt.
