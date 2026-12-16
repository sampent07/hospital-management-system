# DOMAIN_RULES.md — Quy tắc nghiệp vụ bất biến

> Nguồn duy nhất cho quy tắc nghiệp vụ, phân quyền và thuật ngữ. Các file AGENTS.md tham chiếu file này, không lặp lại.
> Nhãn: **[ĐỀ XUẤT]** do BA/trưởng nhóm đề xuất; **[CHỜ CHỐT]** nhóm chưa quyết định, không tự chọn.
> Nếu code mâu thuẫn với file này, **file này đúng**; báo cho nhóm thay vì sửa file.

## 1. Bảng cấu hình (không viết cứng trong code)

| Khóa cấu hình | Mặc định | Ý nghĩa |
|---|---|---|
| `AI_INFERENCE_TIMEOUT_MS` | 500 | Thời gian tối đa cho **một lần** suy luận (đề cương) |
| `ROUTE_COMPUTE_TIMEOUT_MS` | [CHỜ CHỐT] | Thời gian tối đa tính cả lộ trình nhiều bước (cần lớn hơn một lần suy luận) |
| `REALTIME_PROPAGATION_SECONDS` | 2 | Mục tiêu cập nhật hàng đợi và trạng thái tới giao diện (đề cương) |
| `ROUTE_MIN_IMPROVEMENT_MINUTES` | 3 [ĐỀ XUẤT] | Chỉ đề xuất lộ trình mới khi tiết kiệm từ ngưỡng này trở lên |
| `ROUTE_RECALC_COOLDOWN_SECONDS` | [CHỜ CHỐT] | Giãn cách giữa hai lần yêu cầu tính lại (tránh dao động) |
| `WAIT_RETRY_SECONDS` | 60 [ĐỀ XUẤT] | Thử lại sau gợi ý «Chờ thêm» khi mọi hàng đợi đầy |
| `STATUS_UNDO_WINDOW_SECONDS` | 60 [ĐỀ XUẤT] | Thời gian cho phép hoàn tác thao tác trạng thái |
| `IN_PROGRESS_AUTO_COMPLETE_SECONDS` | 3600 | Tự hoàn tất lượt `IN_PROGRESS` nếu bác sĩ chưa thao tác sau 60 phút |
| `OVERDUE_FACTOR` | 1.5 [ĐỀ XUẤT] | Dịch vụ quá hạn khi thời gian thực hiện vượt hệ số này nhân thời gian phục vụ trung bình |

## 2. Quy tắc thời gian (UTC)

- Mọi thời điểm **lưu và tính toán ở UTC**. CSDL dùng kiểu có múi giờ (`timestamptz`); API trả ISO 8601 có hậu tố `Z`.
- Mọi logic về **thời gian chờ ước tính, quá hạn, cửa sổ hoàn tác, giãn cách tính lại, thời gian dự kiến của lộ trình, thời gian lưu viện** được tính ở **backend bằng UTC**. Khoảng thời gian (thời lượng) lưu dạng số giây hoặc số phút, không dùng chuỗi giờ địa phương.
- **Frontend chỉ đổi sang giờ địa phương khi hiển thị** (múi giờ của cơ sở, mặc định `Asia/Ho_Chi_Minh`). Frontend không tự tính lại thời gian chờ hay trạng thái quá hạn; chỉ hiển thị giá trị backend trả về.
- **Ngoại lệ có chủ đích:** các phép tính theo **ngày** (thống kê dashboard theo ngày, «lượt khám trong ngày») phải xác định ranh giới ngày theo **múi giờ của cơ sở** (lấy từ cấu hình) **ở backend**, rồi đổi về UTC để truy vấn. Không để frontend quyết định ranh giới ngày.
- Không dùng thời điểm không có múi giờ (ví dụ `datetime.now()` thiếu `tz`). Dùng một hàm lấy thời gian dùng chung để thay bằng đồng hồ giả trong test.

## 3. Vòng đời dịch vụ của lượt khám

- Trạng thái chuẩn: `NOT_STARTED → WAITING → IN_PROGRESS → COMPLETED`; lượt đang khám có thể chuyển sang `CANCELLED` nếu bác sĩ hủy do bệnh nhân phải rời đi đột xuất.
- Chỉ chuyển **đúng thứ tự, từng bước**. Sai thứ tự hoặc lặp thì từ chối bằng lỗi nghiệp vụ. Lượt đã hủy giữ nguyên lịch sử và không bị sửa thành hoàn tất.
- Bắt đầu (`IN_PROGRESS`) phải kiểm tra số người đang thực hiện chưa vượt số nguồn lực của điểm dịch vụ.
- Mỗi bác sĩ chỉ có tối đa một lượt `IN_PROGRESS` tại cùng thời điểm; phải hoàn tất hoặc hủy lượt hiện tại trước khi bắt đầu lượt khác.
- Bác sĩ là người bắt đầu và hoàn tất lượt. Nếu lượt `IN_PROGRESS` quá `IN_PROGRESS_AUTO_COMPLETE_SECONDS`, backend tự chuyển sang `COMPLETED`, ghi nguồn `AUTO_TIMEOUT`, thời điểm UTC và nhật ký; không giả danh bác sĩ hoặc tạo kết quả y khoa.
- Bệnh nhân chỉ được check-in tại điểm dịch vụ khi dịch vụ `WAITING`; check-in không đổi trạng thái và bệnh nhân không có thao tác check-out/báo hoàn tất.
- Mỗi lần chuyển ghi: người thực hiện, thời điểm, nguồn chuyển và cờ «cập nhật thay» khi người ghi không phải người phụ trách mặc định. Tự hoàn tất do hệ thống phải được nhận diện riêng.
- Hoàn tác trong cửa sổ `STATUS_UNDO_WINDOW_SECONDS`; sau đó chỉ sửa kèm nhật ký.
- Hủy lượt `IN_PROGRESS` do sự cố là thao tác nghiệp vụ riêng, không phải hoàn tác trạng thái: bác sĩ nhập lý do, lượt cũ được giữ ở `CANCELLED`; suất gói doanh nghiệp trở lại `AVAILABLE` và bệnh nhân có thể đặt lượt mới. Lượt mới xếp hàng theo thời điểm quay lại; không đổi lịch hoặc vị trí của bệnh nhân khác.
- Hai người cập nhật đồng thời: dùng khóa lạc quan (cột `version`), trả lỗi xung đột `409`, **không ghi đè**.
- Với AI, tiến độ chỉ tính dịch vụ `COMPLETED`; thời gian chờ chỉ tính `WAITING` đã check-in QR tại phòng và các lượt `IN_PROGRESS`.

## 4. Hàng đợi

- **Không có bảng hàng đợi riêng.** Hàng đợi của một điểm gồm bản ghi `WAITING` đã có `patient_arrived_at`, xếp theo ưu tiên rồi thời điểm quét QR phòng. Bản ghi `WAITING` chưa quét QR chưa được tính vào số chờ hoặc danh sách nhân viên.
- Độ dài hàng đợi, số đang thực hiện, thời gian chờ ước tính là **giá trị dẫn xuất**, tính từ dữ liệu, không lưu trùng.
- Sức chứa hàng đợi lấy từ cấu hình điểm dịch vụ. Đầy thì không xếp thêm.
- Xếp vào hàng đợi chỉ qua **một hàm dùng chung** trong tầng service.
- **Cách tính (kỹ thuật):** lấy số người chờ và số đang thực hiện của **mọi điểm dịch vụ trong một truy vấn tổng hợp** (`GROUP BY` với `COUNT(*) FILTER (...)`) hoặc một SQL View thường khai báo trong migration. Vị trí trong hàng dùng window function (`ROW_NUMBER() OVER (PARTITION BY ... ORDER BY ...)`).
- **Không** truy vấn từng điểm trong vòng lặp (N+1) và **không** tải toàn bộ bản ghi lên để đếm trong code. Vòng lặp trên kết quả nhỏ (khoảng số điểm dịch vụ) để áp công thức là chấp nhận được.
- **Không dùng materialized view** cho dữ liệu này (mục tiêu cập nhật 2 giây). Đặt chỉ mục theo (dịch vụ, trạng thái, thời điểm vào hàng).
- Công thức ước lượng thời gian chờ nằm trong **một hàm duy nhất**, dùng chung cho giao diện và cho đầu vào của AI, để hai nơi không lệch số liệu.

## 5. Gói khám, dịch vụ và ràng buộc

- Gói khám là tập dịch vụ, có **cấp độ**; đối tượng là cá nhân hoặc doanh nghiệp.
- Doanh nghiệp đăng ký gói theo nhóm nhân viên: mỗi dòng nêu gói, nhóm đối tượng, số người. Số đã dùng không vượt số đăng ký.
- Mỗi đăng ký gói doanh nghiệp tạo một bản ghi hóa đơn nội bộ cùng giao dịch, lưu ảnh chụp thông tin doanh nghiệp, gói, số lượng, đơn giá, tổng tiền và thời gian đăng ký. Giá của đăng ký mới được chốt theo giá tại thời điểm đặt; đăng ký cũ được điền theo giá gói hiện tại và phải đánh dấu là ước tính. Bản ghi này không xác nhận thanh toán và không thay thế hóa đơn VAT.
- **Đợt khám doanh nghiệp:** doanh nghiệp khóa danh sách để gửi đợt sang bệnh viện (`approval_status = PENDING_APPROVAL`). `HOSPITAL_MANAGER` mới được duyệt (tài khoản `ADMIN` chỉ giữ tương thích trong lúc tích hợp nhánh) và chỉ khi đợt còn khóa, đang chờ duyệt, chưa hoàn tất/hủy. Mở lại đợt chưa duyệt bắt buộc có lý do, hủy trạng thái chờ duyệt; đợt mở không thể được duyệt, phải khóa lại để gửi lại. Khi duyệt, hệ thống lưu `APPROVED`, người duyệt/thời điểm duyệt và tạo thông báo in-app cho doanh nghiệp. Đợt đã `APPROVED` không được mở lại, chỉnh sửa, thay đổi nhân sự hoặc hủy. Đợt `CANCELLED` cùng các phân công nhân sự của đợt được tự động xóa sau 24 giờ; hồ sơ nhân sự và nhật ký hệ thống bất biến, bao gồm nhật ký tự động xóa, vẫn được giữ lại. Bệnh nhân chỉ nhận mã QR/check-in sau khi đợt được duyệt.
- Đợt được tạo ở trạng thái vận hành `CONFIRMED` và có thể để trống trong lúc HR thêm nhân viên; không có trạng thái `DRAFT`. Trạng thái duyệt bệnh viện là luồng riêng: `NOT_SUBMITTED` → `PENDING_APPROVAL` → `APPROVED`. Chỉ cho gửi bệnh viện duyệt khi đợt có ít nhất một nhân viên. Migration chuẩn hóa các đợt cũ `DRAFT` sang `CONFIRMED`, giữ nguyên trạng thái duyệt và dữ liệu phân bổ.
- Bảng ràng buộc có 5 loại: giữa các gói khám; giữa gói và cấp độ; giữa các bước khám (thứ tự, phụ thuộc, loại trừ); giữa bước khám với gói/cấp độ; và điều kiện áp dụng cho dịch vụ (giới tính, tuổi, tình trạng hôn nhân, loại lượt).
- **Kiểm tra nhất quán khi tạo hoặc sửa gói.** Gói vi phạm không được lưu.
- Mọi lộ trình và mọi chỉ định của bác sĩ **phải qua kiểm tra ràng buộc**. Hoạt động hợp lệ do hàm kiểm tra ràng buộc quyết định, **không do AI**.
- Dữ liệu Huy được ưu tiên cho các dịch vụ và quan hệ luồng đã được đối chiếu. Điều kiện giới tính/tuổi/loại lượt có thể đối chiếu từ hồ sơ thì được kiểm tra khi xem trước và lưu chỉ định. Nội dung thai kỳ chưa có trường dữ liệu nên chỉ hiển thị cảnh báo, không tự động chặn; quyết định chuyên môn thuộc bác sĩ.

## 6. Lộ trình và AI

- Hai chức năng:
  1. **Lộ trình ban đầu:** sinh khi bệnh nhân bắt đầu khám.
  2. **Tính lại theo yêu cầu:** bệnh nhân (hoặc nhân viên hỗ trợ) yêu cầu; chỉ đề xuất lộ trình mới **khi tối ưu hơn lộ trình hiện tại** (theo `ROUTE_MIN_IMPROVEMENT_MINUTES`) và vẫn đúng ràng buộc.
- Lộ trình dựa trên chỉ số hàng đợi và thời gian ước lượng **thời gian thực**: số người chờ, số đang thực hiện, số nguồn lực, thời gian chờ ước tính, thời gian phục vụ trung bình, thời gian chờ kết quả.
- Mỗi lộ trình có phiên bản và trạng thái `ACTIVE`, `REPLACED`, `REJECTED` [ĐỀ XUẤT]. Không xóa lộ trình cũ.
- Bệnh nhân chọn: chấp nhận lộ trình mới hoặc giữ lộ trình cũ. Quyết định ghi nhật ký bất biến: người quyết định, nhãn nguồn (AI hay dự phòng), độ tin cậy, thời điểm. Nhân viên thao tác hộ phải ghi rõ.
- **Không có lộ trình tốt hơn** thì trả «lộ trình hiện tại đã tối ưu», không tạo lộ trình mới.
- **Mọi hàng đợi hợp lệ đều đầy:** trả «Chờ thêm», thông báo nhân viên, thử lại sau `WAIT_RETRY_SECONDS`.
- **Dự phòng:** AI quá `AI_INFERENCE_TIMEOUT_MS` hoặc lỗi thì dùng phương án không dùng AI (chọn hoạt động hợp lệ có thời gian chờ ngắn nhất), gắn nhãn «Dự phòng». Không trả lỗi 500 cho người dùng.
- Dịch vụ nằm ngoài tập hoạt động của mô hình: **[CHỜ CHỐT]**, không tự suy diễn.
- Thời gian dự kiến trên lộ trình luôn là **ước lượng**, hiển thị như vậy.

## 7. Chỉ định của bác sĩ (khám theo triệu chứng)

- Lượt khám có hai loại: theo gói; theo chỉ định của bác sĩ.
- **Chỉ `DOCTOR` được tạo chỉ định.** Chỉ định phải qua kiểm tra ràng buộc, sau đó lộ trình được tính lại cho tập dịch vụ mới.
- Phân biệt được dịch vụ đến từ gói hay từ chỉ định.
- Khi khám theo chỉ định, danh sách dịch vụ của lượt khám **không cố định** lúc tiếp nhận.

## 8. Gợi ý gói cho bệnh nhân chưa biết chọn gì

- Chỉ là **gợi ý theo quy tắc** từ vài câu hỏi (tuổi, giới tính, mục đích khám...). Không chẩn đoán.
- **Bắt buộc hiển thị cảnh báo** ở mọi nơi hiển thị gợi ý: đây chỉ là gợi ý, có thể không phù hợp; muốn được tư vấn trực tiếp thì đến quầy tư vấn. Có triệu chứng nguy hiểm thì đến cấp cứu ngay.

## 9. Nhật ký (ba loại, không gộp)

- **Nhật ký hệ thống:** thao tác quản trị (xác thực, đổi vai trò, vô hiệu hóa, xóa, cấu hình, đổi phương thức).
- **Nhật ký quyết định lộ trình:** bất biến.
- **Mốc dịch vụ:** vào hàng đợi, bắt đầu, hoàn thành (nằm trong tiến độ dịch vụ).

## 10. Tài khoản

- Theo yêu cầu ngày 21/11/2026: vai trò cố định sau khi tạo tài khoản, không chuyển `DOCTOR`, `COORDINATOR` hay `PATIENT`, kể cả gọi trực tiếp API. Quy tắc này thay thế xác nhận ngày 19/11.
- UUID nội bộ giữ nguyên. Mã hiển thị ổn định, cấp tăng dần trong transaction: bệnh nhân `ID1…`, bác sĩ `BS1…`, điều phối viên `DPS1…`. Hồ sơ bệnh nhân và tài khoản liên kết dùng chung mã. Không đánh lại số khi khóa hoặc xóa mềm.
- Theo xác nhận của người dùng ngày 17/11/2026: **mã nhân viên chỉ được gán lúc tạo tài khoản, không được sửa hoặc xóa sau đó** (kể cả tài khoản cũ chưa có mã).
- **Tài khoản `ADMIN` nằm ngoài màn hình/API kiểm soát tài khoản:** không liệt kê, tạo, sửa, chuyển vai trò, vô hiệu hóa hay xóa Admin tại đây; không chuyển tài khoản khác thành Admin. Thống kê nhân viên/chờ duyệt chỉ tính `DOCTOR` và `COORDINATOR`. Nhật ký vẫn ghi và cho phép lọc theo người thực hiện là Admin; tra cứu nhãn người thực hiện không cấp quyền quản lý tài khoản đó.
- Nhân viên mới hoạt động ngay, không chờ duyệt tài khoản. Không được chọn `ADMIN` khi đăng ký. Admin chỉ tạo tài khoản bác sĩ/điều phối viên; bệnh nhân tự đăng ký. Hai nhóm quản lý nằm ở hai trang riêng.
- Nhân viên gửi yêu cầu sửa thông tin cá nhân; hồ sơ cũ giữ nguyên cho tới khi Admin duyệt. Mỗi nhân viên có tối đa một yêu cầu `PENDING`. Quyết định `APPROVED`/`REJECTED` được ghi người duyệt, thời điểm, lý do; không duyệt lại yêu cầu đã xử lý. Hồ sơ thay đổi trong lúc chờ thì phải gửi yêu cầu mới.
- Tài khoản mới: `ACTIVE`, `DISABLED`, `DELETED` (xóa mềm). `PENDING`/`REJECTED` chỉ còn để đọc dữ liệu cũ; migration chuyển nhân viên chờ duyệt sang hoạt động và ghi audit.
- Luôn còn ít nhất một `ADMIN`. Admin không đổi vai trò, vô hiệu hóa hay xóa chính mình.
- Vô hiệu hóa, xóa mềm hoặc cập nhật hồ sơ đã duyệt thì kết thúc các phiên đang mở. Mở lại tài khoản không khôi phục token cũ.
- Bệnh nhân tự đăng ký, có bước xác minh riêng [ĐỀ XUẤT: số điện thoại và mã xác nhận].

## 10a. Doanh nghiệp và hiển thị mã — chốt ngày 26/11/2026

- Xác nhận bổ sung ngày 27/11/2026: lượt khám và ràng buộc dùng cột `display_code` riêng (`LK000001…`, `RB001…`), cấp tăng dần, duy nhất và không thay đổi khi cập nhật. UUID và mã cũ giữ nguyên để bảo toàn liên kết/tích hợp; không đánh lại số khi hủy hoặc ngừng hoạt động.

- Giao diện nhân sự chỉ hiển thị mã tài khoản BS/DPS; mã nhân viên cũ giữ nguyên ở CSDL, không còn trường nhập hoặc hiển thị thêm trong Admin.
- ID và mã doanh nghiệp cố định sau tạo. Điều chỉnh mã số thuế chỉ để sửa sai cho cùng pháp nhân: Admin đối chiếu hồ sơ, xác nhận, nhập lý do và gửi mã số thuế cũ để tránh ghi đè thay đổi mới. Mã số thuế duy nhất giữa các doanh nghiệp; không gán sang doanh nghiệp có mã số thuế đó. Chưa tích hợp tra cứu pháp nhân bên ngoài.
- Thay đổi ACTIVE/DISABLED cần lý do/xác nhận và audit bất biến gồm người thực hiện, UTC, trạng thái trước/sau. Doanh nghiệp DISABLED không tạo đợt đăng ký mới; đợt đã có và hồ sơ/lịch sử liên quan giữ nguyên, vẫn sửa được thông tin đợt hiện hữu thuộc chính doanh nghiệp. Có thể kích hoạt lại. Không xóa cứng.
- CSV doanh nghiệp xuất toàn bộ trang trong bộ lọc, phân biệt bằng liên kết hợp đồng; UTF-8 BOM, chặn ô công thức và thống kê người không trùng. Chỉ xuất dữ liệu đã lưu, không suy diễn kết luận sức khỏe khi chưa có kết quả.

## 11. Phân quyền

| Nhóm quyền | `SYSTEM_ADMIN` | `HOSPITAL_MANAGER` | `COORDINATOR` | `DOCTOR` | `PATIENT` | `COMPANY` |
|---|---|---|---|---|---|---|
| Quản trị hệ thống, tài khoản và cấu hình kỹ thuật | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Quản lý vận hành bệnh viện, gói/giá, doanh nghiệp và duyệt đợt khám | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ |
| Tiếp nhận, check-in và điều phối bệnh nhân | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ |
| Bắt đầu, hoàn tất hoặc hủy lượt khám đang thực hiện | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ |
| Xem và quản lý lượt khám của mình | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ |
| Tạo, khóa và gửi danh sách nhân viên khám doanh nghiệp | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |

- Các quyền phải được kiểm tra ở backend theo permission name và được ánh xạ tập trung theo vai trò.
- `ADMIN` là vai trò tương thích tạm thời còn tồn tại trong code hiện tại; tài khoản seed mới dùng `SYSTEM_ADMIN` và `HOSPITAL_MANAGER` theo NV-04/NV-06. Việc ánh xạ quyền của `ADMIN` cũ cần được xử lý khi tích hợp nhánh.
- Bệnh nhân chỉ truy cập dữ liệu của chính mình; mọi truy vấn dữ liệu bệnh nhân phải lọc theo chủ sở hữu.
- `SYSTEM_ADMIN` phụ trách cấu hình kỹ thuật và quản trị tài khoản hệ thống. `HOSPITAL_MANAGER` phụ trách nghiệp vụ vận hành, danh mục gói/giá, doanh nghiệp và phê duyệt đợt khám.
- Theo thống nhất khi tích hợp: `HOSPITAL_MANAGER` quản lý điểm dịch vụ/phòng khám và danh mục dịch vụ khám. `SYSTEM_ADMIN` chỉ được đọc điểm dịch vụ để tham chiếu khi phân công nhân sự, không được tạo hoặc sửa hai danh mục vận hành này.
- Theo thống nhất khi tích hợp: `HOSPITAL_MANAGER` quản lý nhân sự bệnh viện gồm bác sĩ, điều phối viên, phân công, lịch làm việc và duyệt thay đổi hồ sơ nhân sự. `SYSTEM_ADMIN` quản trị kỹ thuật và tài khoản bệnh nhân; không tạo/sửa nhân sự vận hành.

## 11b. Ràng buộc theo vai trò và quản trị doanh nghiệp — chốt ngày 15/12/2026

### Phân quyền ràng buộc

- Ràng buộc được chia thành hai danh mục dữ liệu tách biệt, có API, bảng dữ liệu và quyền truy cập độc lập:
  - `constraints`: ràng buộc nghiệp vụ gói khám/dịch vụ, do `HOSPITAL_MANAGER` xem, tạo, sửa, bật/tắt và kiểm tra tính nhất quán.
  - `system_constraints`: quy tắc bảo mật/kỹ thuật và quy tắc nghiệp vụ lớn chạy xuyên nhiều module ở backend mà không thuộc danh mục gói/dịch vụ, do `SYSTEM_ADMIN` xem, tạo, sửa và lưu trạng thái danh mục. Ví dụ: xác thực OTP, phân quyền, phạm vi dữ liệu, hạn mức hợp đồng, hiệu lực đợt và chống gán nhân viên trùng.
- Mỗi vai trò chỉ được xem danh mục mình quản lý. Không có trang tổng hợp liên vai trò, API đọc chéo hoặc quyền sửa danh mục còn lại. Quyền này phải được chặn ở backend, không chỉ ẩn liên kết trên giao diện.
- Ràng buộc gói/dịch vụ dùng đối tượng tham chiếu thật trong danh mục bệnh viện. Mỗi quy tắc phải ghi rõ phạm vi, nguồn, loại quan hệ, đích, mức áp dụng, trạng thái và mô tả nghiệp vụ đủ để người khác hiểu vì sao quy tắc tồn tại.
- Ràng buộc hệ thống phải ghi rõ phạm vi áp dụng, đối tượng nguồn, quan hệ, đối tượng đích, mức `STRICT`/`WARNING`, trạng thái, mô tả chi tiết và vị trí thực thi trong backend khi đã có mã kiểm tra. Nguồn và đích là hai đầu mối của cùng một quan hệ; không dùng tên chung chung hoặc chỉ ghi mô tả tự do thay cho các trường này.
- Danh mục SysAdmin là sổ theo dõi/audit các quy tắc cấp hệ thống và quy tắc backend liên module. Trạng thái hoặc mô tả tại danh mục không tự bật/tắt logic đang viết trong mã; muốn thay đổi cách thực thi phải cập nhật logic backend tương ứng và giữ hai nơi đồng bộ. Ràng buộc cấu thành gói/dịch vụ vẫn do `HOSPITAL_MANAGER` quản lý trong danh mục riêng.
- Mọi thay đổi phải ghi audit gồm người thực hiện, thời điểm, thao tác và các trường trước/sau. Danh sách và trang chi tiết phải trình bày các đầu mối/quan hệ/mô tả nhất quán để tiện kiểm tra.

### Quản trị doanh nghiệp

- Doanh nghiệp đăng ký tài khoản qua luồng xác minh OTP; OTP hợp lệ kích hoạt trực tiếp tài khoản và pháp nhân. Không có bước Admin duyệt/chấp thuận đăng ký ban đầu.
- `SYSTEM_ADMIN` được tra cứu thông tin pháp nhân, mã số thuế, thông tin liên hệ, tài khoản liên kết và trạng thái. System Admin được khóa, mở khóa hoặc xóa mềm doanh nghiệp; thao tác phải yêu cầu lý do, ghi audit và thu hồi phiên đăng nhập liên quan.
- Xóa doanh nghiệp là xóa mềm để giữ hợp đồng, đợt khám, lịch sử và audit; không xóa vật lý dữ liệu đã phát sinh. Trạng thái đã xóa không được tự chuyển lại ACTIVE. Khóa/mở khóa là trạng thái có thể đảo ngược.
- `HOSPITAL_MANAGER` không quản trị trạng thái pháp nhân/tài khoản. Manager tiếp tục xử lý nghiệp vụ gói/hợp đồng và duyệt đợt khám theo các quy tắc tương ứng; dữ liệu doanh nghiệp chỉ được dùng làm tham chiếu trong các màn hình nghiệp vụ cần thiết.
- Các màn hình duyệt đăng ký gói/hợp đồng hoặc duyệt đợt khám là quy trình nghiệp vụ riêng, không phải bước duyệt doanh nghiệp gia nhập hệ thống.

## 11a. Bằng cấp, phân công và lịch nhân sự — chốt ngày 25/11/2026

- Mỗi bác sĩ có nhiều văn bằng có cấu trúc: loại bằng, chuyên ngành, số hiệu, cơ sở đào tạo, năm, trạng thái và căn cứ xác minh. Danh mục loại bằng/chuyên ngành và cặp được cấu hình là dữ liệu mẫu, không phải danh mục văn bằng chính thức.
- Điều kiện phân công là giao của: tài khoản bác sĩ hoạt động, chức danh phù hợp, ít nhất một bằng phù hợp đã xác minh, mapping chuyên ngành/phòng, giấy phép đã xác minh, phạm vi phòng đã xác minh và năng lực kỹ thuật nếu phòng yêu cầu. Phòng phải hoạt động. Backend dùng chung `StaffingService` cho preview, danh sách ứng viên, cập nhật phân công và cập nhật tiến độ của bác sĩ.
- Không nhận danh sách phòng từ frontend để cấp quyền. Không suy đoán chuyên môn từ tên bằng dạng chữ. `doctor_qualifications` cũ và `doctors.degree_name` giữ lại đối chiếu, không dùng làm bằng chứng đã xác minh. Văn bằng có cấu trúc nằm trong `doctor_degrees`; gỡ văn bằng chỉ chuyển sang lưu trữ, không xóa hồ sơ.
- Khi sửa/gỡ bằng làm mất điều kiện, giữ phòng công tác hiện tại và cảnh báo Admin. Không tự điều chuyển. Đổi thông tin nghề nghiệp/giấy phép qua yêu cầu cá nhân làm giấy phép trở lại chờ xác minh; phải xác minh lại trước khi phân công mới.
- Theo xác nhận của người dùng: **chặn điều chuyển tới khi xử lý xong lịch cũ**. Lịch `SCHEDULED` ở phòng khác (kể cả quá hạn chưa xử lý), hoặc bệnh nhân `WAITING`/`IN_PROGRESS` đang giao bác sĩ đều chặn chuyển. Lịch chồng thời gian bị từ chối. Chỉ hoàn thành/hủy lịch bằng thao tác có audit; không tự coi quá giờ là đã hoàn thành.
- Phân công ban đầu/điều chuyển cần lý do. Phòng cũ, phòng mới, bác sĩ, người thực hiện, lý do và UTC được ghi cùng transaction vào `doctor_transfer_history` bất biến. Lỗi ở bất kỳ bước nào phải rollback cả hồ sơ và phân công.
- Danh sách nhân sự đang phục vụ tại phòng chỉ gồm bác sĩ/điều phối viên `ACTIVE` được gán phòng đó. Tài khoản bị khóa vẫn giữ nguyên phân công lịch sử và có thể xem bằng bộ lọc trạng thái trong trang quản lý; không tính vào số nhân sự hoạt động hoặc danh sách ứng viên.
- Số nhân sự hoạt động lấy từ tài khoản thực tế; `resource_count` vẫn là năng lực phục vụ đồng thời của phòng, không lấy số tài khoản thay thế tham số hàng đợi.

## 12. Bảng thuật ngữ Việt–Anh (đồng bộ với ERD)

### Bổ sung Dashboard và báo cáo ngày 26/11/2026

- Dashboard giữ khoảng gốc và ngày được chọn riêng biệt. Ngày tiếp nhận `Visit.check_in_at`, đổi ranh giới ngày theo `Asia/Ho_Chi_Minh`, xác định chung tập lượt cho KPI, trạng thái, tỷ lệ, thời gian chờ, bảng lượt khám và thống kê dịch vụ tại phòng. Không lấy ngày hoàn thành dịch vụ thay cho ngày tiếp nhận. Biểu đồ lưu lượng giữ toàn kỳ và các bộ lọc phòng/trạng thái để chuyển ngày hoặc bỏ chọn.
- Nhân sự hoạt động và yêu cầu hồ sơ chờ duyệt là tình trạng quản trị hiện tại, không phải chỉ số lượt khám theo ngày; UI ghi rõ phạm vi này.
- Khám doanh nghiệp được xác định bằng hợp đồng `Visit.company_registration_id`, không suy diễn từ loại hoặc tên gói. Báo cáo doanh nghiệp xuất theo đúng doanh nghiệp, ngày tiếp nhận, trạng thái, tìm kiếm và phòng được chọn; bao gồm tiến độ dịch vụ, không tạo kết luận sức khỏe khi CSDL chưa có kết quả khám tương ứng. Xuất file không tự gửi ra ngoài.
- Gửi yêu cầu sửa hồ sơ tạo thông báo trong ứng dụng cho Admin hoạt động trong cùng transaction. Chỉ người nhận được xem/đánh dấu đã đọc thông báo; thao tác đọc ghi audit. Sự kiện làm mới được phát sau commit.


| Tiếng Việt | Tên trong code |
|---|---|
| Tài khoản | `Account` |
| Vai trò | `Role` (`ADMIN`, `COORDINATOR`, `DOCTOR`, `PATIENT`) |
| Bệnh nhân | `Patient` |
| Lượt khám | `Visit` |
| Dịch vụ khám (trước là «hoạt động») | `ExamService` |
| Tiến độ dịch vụ của lượt khám | `VisitProgress` |
| Gói khám, cấp độ gói | `Package`, `PackageTier` |
| Ràng buộc | `Constraint` |
| Doanh nghiệp, đăng ký gói, hóa đơn gói doanh nghiệp | `Company`, `CompanyPackageRegistration`, `CompanyPackageInvoice` |
| Hàng đợi | `Queue` (dẫn xuất, không có bảng) |
| Lộ trình, bước lộ trình, quyết định lộ trình | `Route`, `RouteStep`, `RouteDecision` |
| Chỉ định của bác sĩ | `ServiceOrder` |
| Thông báo | `Notification` |
| Phương thức điều phối | `DispatchMethod` |
| Nhật ký hệ thống | `SystemLog` |

Ghi chú: tên `ExamService` tránh nhầm với tầng `services/` ở backend. ERD đổi tên thì sửa bảng này trước.


### Điều chỉnh Admin theo yêu cầu ngày 01/12/2026

- Giá gói khi tạo hoặc sửa phải lớn hơn 0; không sửa giá dữ liệu lịch sử tự động.
- Đợt gói khám doanh nghiệp chỉ được chỉnh sửa trước `valid_from` đang lưu. Từ thời điểm bắt đầu, kể cả đã hết hạn, backend từ chối chỉnh sửa; không cho đổi ngày để vượt khóa. Quy tắc này giới hạn quyền sửa đợt hiện hữu trong mục 10a.
- Điểm dịch vụ có thể ngừng hoạt động khi không có bệnh nhân WAITING/IN_PROGRESS, kể cả còn dịch vụ tham chiếu. Giữ các liên kết lịch sử; phòng ngừng hoạt động không thuộc danh sách phòng phục vụ hiện tại.
- Nhật ký danh mục mới ghi trường thay đổi và giá trị trước/sau, dịch vụ thêm/bỏ trong gói. Trường liên hệ cá nhân chỉ ghi tên trường thay đổi; không sao chép giá trị liên hệ vào nhật ký. Không sửa hoặc điền giả nội dung nhật ký cũ.


### Đăng ký doanh nghiệp online và ghi chú khóa — xác nhận ngày 01/12/2026

- Doanh nghiệp gửi yêu cầu công khai gồm tên pháp nhân, mã số thuế, liên hệ, gói doanh nghiệp hoạt động có giá dương, số người và khoảng khám trong tương lai. Yêu cầu lưu riêng trạng thái PENDING, chưa tạo pháp nhân/đợt khám. API công khai không cho tra cứu danh sách yêu cầu hay thông tin doanh nghiệp khác.
- Chỉ Admin duyệt APPROVED/REJECTED kèm lý do. Cập nhật trạng thái có điều kiện PENDING để chống duyệt lại; toàn bộ quyết định, pháp nhân mới (nếu có), đợt khám và nhật ký cùng transaction. Thất bại thì giữ PENDING, không tạo dữ liệu một phần.
- Duyệt lại kiểm tra gói, thời gian và doanh nghiệp. Mã số thuế có sẵn chỉ liên kết khi tên pháp nhân khớp và doanh nghiệp đang hoạt động, không ghi đè thông tin liên hệ hiện có. Không khớp thì cần đối chiếu hoặc từ chối và đề nghị gửi lại.
- Yêu cầu online tạo thông báo COMPANY_REQUEST cho Admin, bấm thông báo mở trang duyệt doanh nghiệp. Không tự gửi email/tin nhắn ra ngoài.
- AccountUpdate có ghi chú `disable_note` tùy chọn (3–1000 ký tự nếu nhập), lưu trong nhật ký thao tác khóa, không thêm cột tài khoản. Vẫn thu hồi phiên và chặn đăng nhập theo trạng thái tài khoản.
- API danh sách đợt khám có `can_edit` do backend xác định theo thời điểm hiện tại UTC so với valid_from. Frontend khóa nút sửa, backend luôn kiểm tra lại khi ghi để không phụ thuộc cờ đã tải trước đó.


### Tài khoản doanh nghiệp — làm rõ và phê duyệt ngày 01/12/2026

- **Điều chỉnh theo phân công Khánh ngày 14/12/2026:** tài khoản COMPANY tự đăng ký được kích hoạt `ACTIVE` ngay sau khi xác minh OTP demo qua `/auth/verify-company`; không chờ Admin duyệt tài khoản. Quy tắc này thay thế các dòng bên dưới nói rằng tài khoản chỉ đăng nhập sau khi duyệt. Admin vẫn duyệt yêu cầu đăng ký gói khám và đợt khám theo các luồng riêng.
- Doanh nghiệp cập nhật người đại diện và thông tin liên hệ trực tiếp sau khi xác minh OTP một lần; không cần Admin duyệt. Tên pháp nhân và mã số thuế giữ nguyên, điều chỉnh sai mã số thuế vẫn theo quy trình đối chiếu riêng tại mục 10a.

- Bổ sung vai trò `COMPANY` (Doanh nghiệp), mã tài khoản `DN1…`. Không đồng nhất đăng ký tài khoản với đăng ký gói khám.
- Doanh nghiệp đăng ký tên đăng nhập, mật khẩu và thông tin pháp nhân/liên hệ, không cần chọn gói. Mật khẩu băm, không lưu vào yêu cầu/nhật ký. Tài khoản `PENDING` chưa đăng nhập được. Trạng thái PENDING/REJECTED được dùng cho tài khoản COMPANY mới, ngoại lệ đối với quy tắc tài khoản nhân viên mục 10.
- Admin duyệt/từ chối trong trang Duyệt tài khoản doanh nghiệp; lý do, người duyệt, thời điểm và trạng thái được lưu. APPROVED tạo/liên kết công ty và kích hoạt tài khoản, không tạo đợt khám. REJECTED không được đăng nhập. Chốt một lần bằng cập nhật có điều kiện; xung đột/không khớp pháp nhân rollback toàn bộ.
- Công ty cùng mã số thuế chỉ liên kết sau khi Admin đối chiếu tên khớp và trạng thái hoạt động; không tự sửa pháp nhân/liên hệ cũ. Admin phải xác minh người đăng ký được đại diện doanh nghiệp khi duyệt. Chưa có dịch vụ xác thực pháp nhân bên ngoài.
- `Account.company_id` xác định chủ sở hữu ở backend. COMPANY chỉ có `company:self_manage` và `account:view_profile`, không có quyền Admin, nhân viên hay xem bệnh nhân. Chỉ xem công ty và đăng ký gói/đợt khám thuộc công ty của chính mình; không nhận company_id từ client để cấp quyền.
- Đăng nhập dùng trang chung. Admin khóa/mở tài khoản doanh nghiệp đã duyệt, ghi chú lưu audit, thu hồi phiên. Không bật ACTIVE trực tiếp cho tài khoản chưa duyệt.
- Form công khai ở trang đăng nhập là đăng ký tài khoản. Endpoint tiếp nhận yêu cầu gói cũ `/company-online/requests` nay chỉ Admin được dùng; doanh nghiệp đã đăng nhập gửi qua `/company-account/package-requests`, thông tin pháp nhân lấy từ công ty đã liên kết. Giữ nguyên yêu cầu gói cũ và nhật ký, không chuyển giả thành yêu cầu tài khoản.


### Quản trị doanh nghiệp và lý do vô hiệu hóa — xác nhận ngày 02/12/2026

- Một mục cha Doanh nghiệp chứa thông tin pháp nhân, duyệt tài khoản, tài khoản, quản lý gói khám và duyệt đăng ký gói. Yêu cầu tài khoản online và offline nằm chung `company_account_requests`, có nguồn ONLINE/OFFLINE. API công khai chỉ tạo ONLINE; OFFLINE do Admin tiếp nhận qua endpoint có phân quyền, ghi Admin là người thực hiện. Cả hai đều PENDING và chỉ đăng nhập sau khi được duyệt.
- Bắt buộc lý do khi chuyển tài khoản sang DISABLED/DELETED và khi ngừng hoạt động điểm dịch vụ, dịch vụ, gói, ràng buộc, doanh nghiệp, đợt đăng ký. Backend kiểm tra trước khi lưu; lý do lưu trong audit cùng transaction. Đây là quy định thay thế ghi chú tùy chọn ngày 01/12. Các chặn nghiệp vụ hiện có vẫn áp dụng.
- Nhật ký hiển thị người thao tác, đối tượng với mã/tên và ID, thao tác cụ thể, trước/sau và lý do đã ghi. Không sửa lịch sử hay suy diễn lý do cho bản ghi cũ; hiển thị không được ghi nhận nếu thiếu.
- Biểu đồ cột so sánh cá nhân/doanh nghiệp theo ngày tiếp nhận và múi giờ cơ sở; xác định doanh nghiệp bằng `company_registration_id`. Hai nhóm không giao nhau, tổng bằng tổng lượt. Giữ bộ lọc ngày dùng chung và giữ biểu đồ tròn phân bố trạng thái.


### Gộp quản lý doanh nghiệp và mã nhật ký — bổ sung 02/12/2026

- Giao diện quản lý doanh nghiệp hiển thị thông tin pháp nhân và các tài khoản liên kết trên cùng một dòng; sửa công ty và khóa/mở tài khoản ngay tại trang này. Bỏ trang tài khoản doanh nghiệp khỏi menu và tìm kiếm điều hướng. Giữ liên kết Account.company_id hiện có, không gộp vật lý bảng hoặc thay đổi phân quyền, lịch sử hay hợp đồng. Doanh nghiệp cũ chưa có tài khoản được ghi rõ; hồ sơ chưa duyệt nằm ở trang duyệt.
- Mã nhật ký NK000001… lưu riêng tại system_log_codes, cấp duy nhất cùng transaction. Migration điền mã cho bản ghi cũ, không UPDATE system_logs. Mã không thay đổi theo phân trang hoặc bộ lọc. Tìm kiếm được bằng mã NK.
- Nhật ký hiển thị mã đối tượng hiện có (BS/DPS/ID/DN/LK/RB hoặc mã danh mục), không hiển thị UUID kỹ thuật. Bổ sung mã AD1… trong cột public_code hiện có cho Admin để tra cứu nhật ký; không cấp thêm quyền quản lý Admin.


### Số chỗ khám và cảnh báo thiếu bác sĩ — người dùng làm rõ 02/12/2026

- Một điểm dịch vụ có nhiều chỗ khám. Với điểm có cấu hình `RoomStaffRequirement.required_title=DOCTOR`, số bác sĩ cần có bằng `ServicePoint.resource_count` (2 chỗ cần 2, 3 chỗ cần 3, v.v.). Dùng cấu hình chuyên môn và số chỗ hiện có, không thêm bảng định biên riêng, không suy diễn từ tên phòng.
- Bác sĩ phục vụ được tính khi tài khoản ACTIVE, đang được phân công tại điểm đó, có giấy phép xác minh, ít nhất một văn bằng đang dùng đã xác minh phù hợp mapping chuyên ngành/phòng, phạm vi hành nghề xác minh, đúng chức danh và xác minh kỹ thuật nếu phòng yêu cầu. Điều phối viên không thay thế bác sĩ.
- Làm rõ của người dùng thay cho phương án chặn khi thiếu người: khóa/xóa mềm vẫn được thực hiện với lý do và các kiểm tra nghiệp vụ hiện có. Nếu phòng còn thiếu bác sĩ, trả cảnh báo số cần/có/thiếu; khi thao tác làm tăng số thiếu, gửi thông báo cho Admin trong cùng transaction. Thông báo dẫn tới điểm dịch vụ để bổ sung nhân sự. Không tự phân công người hoặc tạo tài khoản giả.
- Mở lại/phân công thêm/thay số chỗ cập nhật số thiếu. Nhật ký và thông báo cũ được giữ như lịch sử, còn số thiếu hiện tại luôn truy vấn lại từ CSDL. Không thay năng lực hàng đợi bằng số nhân viên; thiếu bác sĩ là cảnh báo quản trị, không tự điều chỉnh lộ trình/bệnh nhân.
- Điểm chưa có cấu hình nhân sự hiển thị rõ chưa cấu hình, không kết luận là đủ người. Quầy tiếp nhận không bị áp yêu cầu bác sĩ.


### Đợt khám doanh nghiệp: hạn mức, ngày giao nhau và phân bổ nhân viên — người dùng xác nhận 14/12/2026

- Một đợt bao quát nhân viên cùng chương trình khám trong một khoảng thời gian. Không bắt buộc tách đợt chỉ vì lịch thuộc cùng tháng.
- `CompanyPackageRegistration.quantity_registered` là tổng số suất của đăng ký gói. Mỗi `CompanyExamBatch.max_quantity` là số nhân viên tối đa riêng của đợt và được giữ chỗ ngay khi tạo đợt. Tổng hạn mức các đợt chưa hủy/chưa hoàn thành cộng số nhân viên thực tế đã dùng ở các đợt hoàn thành không được vượt tổng gói. Đợt đã hủy giải phóng toàn bộ hạn mức; đợt hoàn thành chỉ giữ số suất có trạng thái đã khám (`USED`, `COMPLETED`, `CHECKED_IN`) và giải phóng phần chưa dùng. Khi sửa đợt, hệ thống loại trừ chính đợt đó khỏi phép tính phần còn có thể dành. Backend khóa và kiểm tra đăng ký gói khi tạo/sửa để không vượt tổng hạn mức; khi gán nhân viên vẫn kiểm tra cả hạn mức riêng của đợt lẫn nhân viên đã được phân bổ duy nhất trong toàn đăng ký.
- Ngày bắt đầu/kết thúc của đợt phải nằm trong hiệu lực `valid_from`–`valid_to` của đăng ký gói. Backend kiểm tra khi tạo và sửa đợt; lúc đặt lịch cũng phải nằm trong cả khoảng ngày của đợt và gói.
- Các đợt thuộc cùng đăng ký gói có thể giao nhau về ngày nếu phục vụ nhóm, địa điểm hoặc mục đích tổ chức khác nhau. Khi tạo/sửa có giao nhau với đợt chưa hủy, backend trả cảnh báo kèm đợt liên quan; người dùng phải xác nhận bằng lý do tối thiểu 5 ký tự. Lý do được lưu trên đợt để HR và bệnh viện xem lại. Không cấm giao nhau tự động.
- Một nhân viên chỉ có một phân bổ còn hiệu lực cho cùng một `CompanyPackageRegistration`, bất kể số lượng đợt hoặc khoảng ngày. Phân bổ ở đợt đã hủy không tính là còn hiệu lực. Chuyển nhân viên sang đợt khác phải gỡ/chuyển phân bổ cũ trước; giữ lịch sử và không tạo hai suất hay hai lịch khám cho cùng quyền lợi.
- Gán thủ công, gán toàn bộ và import CSV dùng chung các kiểm tra backend trên; giao diện chỉ hỗ trợ nhập liệu/cảnh báo, không thay thế kiểm tra nghiệp vụ phía server.


## Seed Huy và mức độ áp dụng dữ liệu tham khảo

`seed/services_and_flow.json` là nguồn ưu tiên cho tên dịch vụ, điểm thực hiện, giai đoạn, nhóm chạy song song và các quan hệ thứ tự khi trùng mã. Seed cập nhật lại các trường này khi nạp lại, kể cả khi mã dịch vụ đã tồn tại.

Thời lượng Huy ghi theo dịch vụ được quy đổi thành thời lượng phục vụ trung bình của điểm dịch vụ vì mô hình hiện lưu thời lượng ở cấp phòng/điểm, không ở cấp dịch vụ. Trung bình được tính từ các dịch vụ tham khảo cùng điểm; hai bước tiếp nhận và kết luận không được tính vào hàng đợi.

Các quan hệ thứ tự chỉ được kiểm tra khi cả hai dịch vụ đều thuộc lượt khám. Quan hệ chạy song song lấy từ `parallel_group`; loại trừ giới tính được lưu ở `SERVICE_ELIGIBILITY` để backend kiểm tra cùng lúc xem trước và lưu chỉ định. Đây là kiểm tra cấu hình dữ liệu, không thay thế quyết định bác sĩ.

Điều kiện về thai kỳ của X-quang được ghi nhận là cảnh báo tại danh mục ràng buộc hệ thống. Hồ sơ hiện không có trường tình trạng thai kỳ, vì vậy backend không thể xác minh và không chặn tự động dựa trên suy luận.

`seed/reference/hospital_package_catalog.json` và workbook chỉ là dữ liệu nguồn của nhiều cơ sở y tế. Tên, thành phần, giá và đối tượng được giữ làm căn cứ đối chiếu; không gán chúng thành gói đang bán tại bệnh viện mô phỏng khi còn thiếu ánh xạ đầy đủ giữa hạng mục nguồn và danh mục/phòng nội bộ. Các gói vận hành trong seed vẫn là gói demo và phải được nhận diện như dữ liệu mô phỏng.
