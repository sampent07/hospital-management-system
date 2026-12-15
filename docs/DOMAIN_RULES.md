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
| `OVERDUE_FACTOR` | 1.5 [ĐỀ XUẤT] | Dịch vụ quá hạn khi thời gian thực hiện vượt hệ số này nhân thời gian phục vụ trung bình |

## 2. Quy tắc thời gian (UTC)

- Mọi thời điểm **lưu và tính toán ở UTC**. CSDL dùng kiểu có múi giờ (`timestamptz`); API trả ISO 8601 có hậu tố `Z`.
- Mọi logic về **thời gian chờ ước tính, quá hạn, cửa sổ hoàn tác, giãn cách tính lại, thời gian dự kiến của lộ trình, thời gian lưu viện** được tính ở **backend bằng UTC**. Khoảng thời gian (thời lượng) lưu dạng số giây hoặc số phút, không dùng chuỗi giờ địa phương.
- **Frontend chỉ đổi sang giờ địa phương khi hiển thị** (múi giờ của cơ sở, mặc định `Asia/Ho_Chi_Minh`). Frontend không tự tính lại thời gian chờ hay trạng thái quá hạn; chỉ hiển thị giá trị backend trả về.
- **Ngoại lệ có chủ đích:** các phép tính theo **ngày** (thống kê dashboard theo ngày, «lượt khám trong ngày») phải xác định ranh giới ngày theo **múi giờ của cơ sở** (lấy từ cấu hình) **ở backend**, rồi đổi về UTC để truy vấn. Không để frontend quyết định ranh giới ngày.
- Không dùng thời điểm không có múi giờ (ví dụ `datetime.now()` thiếu `tz`). Dùng một hàm lấy thời gian dùng chung để thay bằng đồng hồ giả trong test.

## 3. Vòng đời dịch vụ của lượt khám

- Trạng thái: `NOT_STARTED → WAITING → IN_PROGRESS → COMPLETED`.
- Chỉ chuyển **đúng thứ tự, từng bước**. Sai thứ tự hoặc lặp thì từ chối bằng lỗi nghiệp vụ.
- Bắt đầu (`IN_PROGRESS`) phải kiểm tra số người đang thực hiện chưa vượt số nguồn lực của điểm dịch vụ.
- Mỗi lần chuyển ghi: người thực hiện, thời điểm, cờ «cập nhật thay» khi người ghi không phải người phụ trách mặc định.
- Hoàn tác trong cửa sổ `STATUS_UNDO_WINDOW_SECONDS`; sau đó chỉ sửa kèm nhật ký.
- Hai người cập nhật đồng thời: dùng khóa lạc quan (cột `version`), trả lỗi xung đột `409`, **không ghi đè**.
- Với AI, tiến độ chỉ tính dịch vụ `COMPLETED`; `WAITING` và `IN_PROGRESS` tính vào hàng đợi.

## 4. Hàng đợi

- **Không có bảng hàng đợi riêng.** Hàng đợi của một điểm là các bản ghi `WAITING`, xếp theo ưu tiên rồi thời điểm vào hàng.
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
- Bảng ràng buộc có 4 loại: giữa các gói khám; giữa gói và cấp độ; giữa các bước khám (thứ tự, phụ thuộc, loại trừ); giữa bước khám với gói và cấp độ.
- **Kiểm tra nhất quán khi tạo hoặc sửa gói.** Gói vi phạm không được lưu.
- Mọi lộ trình và mọi chỉ định của bác sĩ **phải qua kiểm tra ràng buộc**. Hoạt động hợp lệ do hàm kiểm tra ràng buộc quyết định, **không do AI**.
- Các quy tắc trong khóa luận (HĐ-1 đến HĐ-5 đúng thứ tự, HĐ-21 làm cuối, khám phụ khoa chỉ cho nữ đã kết hôn, khám nhũ chỉ cho nữ) là **dữ liệu** trong bảng ràng buộc, không phải code.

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

| Nhóm quyền | `ADMIN` | `COORDINATOR` và `DOCTOR` | `PATIENT` |
|---|---|---|---|
| Quản lý tài khoản, gói, dịch vụ, ràng buộc, doanh nghiệp, cấu hình | ✅ | ❌ | ❌ |
| Dashboard thống kê, kiểm soát nhân viên | ✅ | ❌ | ❌ |
| Tiếp nhận bệnh nhân, cập nhật trạng thái dịch vụ | ❌ | ✅ | ❌ |
| Xem danh sách, tiến độ, hàng đợi, lịch sử hành trình | ✅ chỉ xem | ✅ | Chỉ của mình |
| Hỗ trợ lộ trình (xem, yêu cầu tính lại hộ) | ❌ | ✅ | ✅ của mình |
| **Chỉ định dịch vụ** | ❌ | ✅ chỉ `DOCTOR` | ❌ |
| Quyết định lộ trình mới hoặc giữ cũ | ❌ | ✅ thao tác hộ, ghi rõ | ✅ |
| Xem nhật ký quyết định | ✅ tất cả | ✅ phần của mình | ❌ |

- Phân quyền **luôn kiểm tra ở backend**, theo **tên quyền** (ví dụ `progress:update_status`), gán quyền cho vai trò ở **một chỗ duy nhất**. Không rải `if role == ...`.
- Bệnh nhân chỉ truy cập dữ liệu của chính mình; mọi truy vấn dữ liệu bệnh nhân lọc theo chủ sở hữu.
- Theo yêu cầu ngày 21/11/2026: Admin xác nhận chuyên môn, bằng cấp, chứng chỉ và danh sách khoa/phòng được phép cho mỗi bác sĩ. Chỉ phân công/chuyển tới phòng trong danh sách; backend kiểm tra lại. Quy tắc này được thay thế ngày 25/11/2026: hồ sơ cần xác minh lại nhưng không tự xóa phân công hiện tại. Điều phối viên không có ràng buộc bằng cấp bác sĩ.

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
| Doanh nghiệp, đăng ký gói của doanh nghiệp | `Company`, `CompanyPackageRegistration` |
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


### Tách Quản trị hệ thống và Ban điều hành — xác nhận 09/12/2026

Phần này thay thế quy định ADMIN kiêm toàn bộ quyền và duyệt tài khoản trước đăng nhập ở các mục trước, theo tài liệu phân công Huy Hoàng được người dùng chấp thuận.

- `SYSTEM_ADMIN`: tài khoản nhân viên (kể cả HOSPITAL_MANAGER), cấu hình kỹ thuật, dịch vụ/điểm khám, ràng buộc thứ tự dịch vụ, nhật ký và hậu kiểm doanh nghiệp. Không duyệt đợt khám hoặc truy cập báo cáo kinh tế.
- `HOSPITAL_MANAGER`: gói/cấp độ, ràng buộc gói, duyệt đợt khám, thống kê kinh tế/công suất và theo dõi lượt khám chỉ đọc. Không quản lý tài khoản, cấu hình hệ thống hoặc nhật ký kỹ thuật. Vai trò không được đổi từ màn hình sửa tài khoản.
- Migration chuyển ADMIN hiện có sang SYSTEM_ADMIN, giữ mã/ID, thu hồi phiên, thêm nhật ký mới; không sửa nhật ký cũ. Không giữ ADMIN như vai trò toàn quyền.
- Đăng ký doanh nghiệp mới tạo pháp nhân và tài khoản ACTIVE, hồ sơ PENDING để hậu kiểm. Không tự liên kết vào mã số thuế đã tồn tại: cần bệnh viện xác minh đại diện. Chấp nhận hậu kiểm giữ ACTIVE; từ chối khóa tài khoản và thu hồi phiên kèm lý do. Hồ sơ cũ chưa kích hoạt vẫn duyệt được, không tự chuyển toàn bộ dữ liệu cũ.
- Chỉ Ban điều hành duyệt/từ chối yêu cầu đợt khám; lý do bắt buộc, quyết định nguyên tử, không xử lý hai lần. API management và màn hình quản lý dùng cùng service và cùng bản ghi.
- Giá trị báo cáo là giá trị gói đăng ký theo giá chốt lúc tiếp nhận/duyệt, chưa phải tiền đã thanh toán. Giá lịch sử thiếu hiển thị số bản ghi chưa có giá, không dùng giá hiện tại điền giả. Loại lượt đã hủy và đợt ngừng hoạt động khỏi tổng giá trị. Số suất đã dùng tính lượt không hủy; suất hết hạn chưa dùng bằng phần còn lại của đợt đã kết thúc.
- Công suất ước lượng từ lịch bác sĩ SCHEDULED đang hoạt động, cắt theo khoảng xem, giới hạn đồng thời bằng số chỗ của phòng. Nhu cầu là số dịch vụ của các đợt ACTIVE trùng khoảng, thêm yêu cầu đang xét. Thiếu lịch trả null; không coi là 0 hay tự giả định giờ mở cửa. Chưa tính lượt cá nhân chưa đặt lịch, không tự quyết định duyệt.
- Cấp độ cấu hình max_services, required_service_ids, excluded_service_ids; không cho bắt buộc và loại trừ cùng dịch vụ, không vượt giới hạn và kiểm tra toàn bộ gói đang hoạt động trước khi lưu. Thứ tự/phụ thuộc/loại trừ dùng quan hệ ràng buộc hiện hữu; stage_level/parallel_group là nhãn mức/nhóm cho người quản trị, không tự tạo thứ tự khám hoặc bỏ qua quan hệ đã lưu.
- Bảng ràng buộc ghi updated_by_id/updated_at và audit trước/sau bất biến; mỗi vai trò chỉ sửa phạm vi được giao, không đổi scope để chiếm quyền sửa của vai trò khác.

### Đối chiếu NV-02, NV-03 và NV-05 — cập nhật 14/12/2026

- Tài khoản bệnh nhân và doanh nghiệp mới ở `UNVERIFIED` cho tới khi nhập đúng mã xác thực trực tiếp. Khi thành công, tài khoản chuyển `ACTIVE`, cờ `SELF_VERIFIED`; doanh nghiệp có thể đăng nhập và gửi yêu cầu gói ngay. Hậu kiểm của Quản trị hệ thống chỉ thực hiện sau xác thực, không chặn đăng nhập. Lý do khóa và người thực hiện luôn ghi nhật ký; khóa thu hồi phiên hiện có.
- Bệnh nhân có thể gửi hai **tín hiệu riêng** cho bước khám: báo có mặt khi `WAITING`, báo đã thực hiện xong khi `IN_PROGRESS` hoặc sau khi đã báo có mặt ở phòng. Hai tín hiệu chỉ ghi `patient_arrived_at`/`patient_reported_done_at` theo UTC và phát sự kiện; chúng **không** đổi `VisitProgress.status`, `completed_at` hoặc người thực hiện chuyên môn. Chỉ nhân viên có quyền mới xác nhận `COMPLETED`.
- Mọi tín hiệu bệnh nhân phải kèm PIN bốn chữ số hoặc mã QR của đúng điểm dịch vụ. Mã được sinh từ khóa riêng của phòng theo ngày và ca địa phương `Asia/Ho_Chi_Minh`; độ dài ca là cấu hình `ROOM_VERIFY_SHIFT_HOURS`. Nhân viên chỉ xem mã phòng đang được phân công. Bệnh nhân chỉ xem lượt khám của hồ sơ thuộc tài khoản mình.
- Quan hệ `StepConstraint` loại `PRECEDES` đang bật và `STRICT` chặn bắt đầu bước sau tới khi bước trước `COMPLETED`. Khi AI đề xuất thứ tự chưa đúng, backend sắp lại theo các quan hệ đang lưu, giữ ưu tiên AI giữa các bước độc lập. `stage_level`/`parallel_group` là nhãn dữ liệu, không tự tạo chỉ định hoặc điều kiện lâm sàng mới. Gói mẫu lưu mức giới hạn 8/15/25/35 dịch vụ trong CSDL.
- Bác sĩ chỉ định thêm dịch vụ cho lượt đang mở; không cho thêm dịch vụ đã có, dịch vụ ngừng hoạt động hoặc cặp dịch vụ thuộc quan hệ `MUTEX` đang bật và `STRICT`. Chỉ định và nhật ký cùng transaction; không bỏ qua mã dịch vụ sai.
- Lộ trình tính lại có trạng thái `PROPOSED`; lộ trình cũ còn `ACTIVE` cho tới khi bệnh nhân hoặc người được hỗ trợ xác nhận. Không tự áp dụng đề xuất mới.
