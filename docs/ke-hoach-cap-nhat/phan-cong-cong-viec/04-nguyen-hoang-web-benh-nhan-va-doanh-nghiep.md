# Phân công công việc: Nguyễn Hoàng
**Phạm vi:** Web Bệnh nhân Cá nhân & Doanh nghiệp (Giao diện trình duyệt Desktop/Web cho B2C & B2B)

---

## Liên kết nghiệp vụ phụ trách
- [NV-01: Quy trình khám Doanh nghiệp (Web HR & Web Nhân viên)](../nghiep-vu/01-quy-trinh-kham-doanh-nghiep.md)
- [NV-02: Xác nhận bước khám & Chống bấm nhầm](../nghiep-vu/02-xac-nhan-buoc-kham-chong-nham.md)
- [NV-03: Xác thực tài khoản trực tiếp](../nghiep-vu/03-xac-thuc-tai-khoan-truc-tiep.md)
- [NV-05: Hiển thị thông tin gói khám & Lưu ý ràng buộc thực tế](../nghiep-vu/05-rang-buoc-dich-vu-va-goi-kham-thuc-te.md)

---

## Phần 0 — Khảo sát Dữ liệu Khám đoàn Doanh nghiệp thực tế (05/12 – 06/12)
*(Làm song song trong lúc Khánh dựng Seed v1)*
- Đối chiếu quy trình khám sức khỏe định kỳ cho doanh nghiệp thực tế để chuẩn hóa danh sách trường thông tin nhân viên khi đăng ký đoàn.
- Xuất 2 file **UTF-8** bàn giao cho Khánh nạp vào Seed v2:
  1. `sample_employees.csv`: File CSV mẫu dùng chung cho tính năng Import CSV (cột: `full_name,phone_number,id_card_number,date_of_birth,gender,employee_code,department`).
  2. `company_batches.json`: Mẫu 1–2 đợt khám doanh nghiệp sát thực tế (`batch_name`, `max_quantity`, `valid_from`, `valid_to`, `description`).

---

## Nguyên tắc phối hợp API
- Dùng chung toàn bộ API Backend đã thống nhất với Khánh và Huy Hoàng (không tự ý tạo API trùng lặp hay khác hợp đồng dữ liệu).
- Toàn bộ thời gian nhận từ Backend là UTC (ISO 8601), chỉ chuyển sang giờ địa phương của cơ sở khi hiển thị.

---

## Phần A — Luồng Đăng ký & Xác thực trực tiếp (theo [NV-03](../nghiep-vu/03-xac-thuc-tai-khoan-truc-tiep.md))
1. **Trang Đăng ký chia 2 lựa chọn rõ ràng:** *Khách hàng Cá nhân* và *Khách hàng Doanh nghiệp*.
2. **Xác thực trực tiếp không chờ Admin duyệt:**
   - Cả 2 luồng sau khi điền form đều chuyển sang bước xác nhận OTP/mã trực tiếp và kích hoạt `ACTIVE` để đăng nhập ngay, loại bỏ trạng thái chờ duyệt gây thời gian chết.

---

## Phần B — Web Doanh nghiệp (Tối ưu cho HR thao tác trên máy tính — theo [NV-01](../nghiep-vu/01-quy-trinh-kham-doanh-nghiep.md))
1. **Đăng ký gói khám với Bệnh viện:**
   - Form chọn gói khám đoàn, nhập `Số lượng nhân viên tối đa`, `Thời gian hiệu lực (Từ ngày → Đến ngày)`, xem tổng chi phí dự kiến và gửi **Ban Điều Hành bệnh viện** duyệt.
   - Bảng theo dõi trạng thái các gói đã đăng ký (*Chờ duyệt*, *Đã duyệt*, *Từ chối kèm lý do*).
2. **Mở đợt khám & Quản lý nhân viên quy mô lớn:**
   - Tạo đợt khám (`CompanyExamBatch`) từ các gói đã được duyệt; đợt mở ngay ở trạng thái `CONFIRMED` để HR tiếp tục gán nhân viên, không có tab/trạng thái bản nháp. Trạng thái duyệt bệnh viện hiển thị riêng (`NOT_SUBMITTED`, `PENDING_APPROVAL`, `APPROVED`); không thể gửi duyệt nếu chưa gán nhân viên. `max_quantity` được giữ chỗ ngay khi tạo. Chỉ cho nhập tối đa bằng số suất còn có thể dành (`quantity_registered` trừ hạn mức các đợt chưa hủy/chưa hoàn thành và số người đã khám ở đợt hoàn thành). Hiển thị số đã dành, còn có thể dành, và số đã gán/hạn mức đợt. Hủy đợt giải phóng chỗ; hoàn thành đợt chỉ giữ số suất đã khám.
   - Ngày đợt phải nằm trong thời hạn gói. Nếu ngày của đợt giao với một đợt chưa hủy thuộc cùng đăng ký gói, hiển thị cảnh báo và tên/khoảng ngày đợt liên quan; yêu cầu HR nhập lý do tối thiểu 5 ký tự rồi xác nhận. Cho phép tiếp tục sau xác nhận, không cấm đợt trùng ngày vô điều kiện.
   - **Nút "Gán toàn bộ nhân viên":** Chỉ chọn nhân viên chưa được phân bổ vào đợt khác thuộc cùng đăng ký gói. Trước khi gán, hiển thị số còn khả dụng theo cả hạn mức đợt và gói; nếu danh sách vượt sức chứa thì báo và không ghi một phần.
   - **Import danh sách nhân viên bằng file CSV (trọng tâm trên Web):**
     - Cho phép tải file `.csv` mẫu (dùng chuẩn của `seed/sample_employees.csv`).
     - Kéo-thả hoặc chọn file CSV → **hiển thị bảng xem trước (Preview)** đánh dấu rõ dòng hợp lệ / dòng lỗi (thiếu SĐT, sai định dạng ngày sinh, trùng CCCD, nhân viên đã được phân bổ vào đợt khác trong cùng gói...) trước khi bấm xác nhận gửi lên Backend.
3. **Theo dõi tiến độ khám đoàn:**
   - Bảng thống kê số nhân viên theo 4 trạng thái (*Chưa đặt lịch*, *Đã đặt lịch*, *Đã khám*, *Hết hạn*) và chỉ xem kết quả sức khỏe tổng hợp đối với nhân viên đã đồng ý chia sẻ (`is_health_share_consented`).

---

## Phần C — Web Bệnh nhân Cá nhân (theo [NV-01](../nghiep-vu/01-quy-trinh-kham-doanh-nghiep.md), [NV-02](../nghiep-vu/02-xac-nhan-buoc-kham-chong-nham.md), [NV-05](../nghiep-vu/05-rang-buoc-dich-vu-va-goi-kham-thuc-te.md))
1. **Mục chức năng "Gói khám doanh nghiệp":**
   - Nếu tài khoản chưa tham gia doanh nghiệp nào → hiển thị thông báo rõ ràng hướng dẫn tham gia doanh nghiệp để sử dụng chức năng.
   - Nếu đã tham gia → thiết kế giao diện **4 tab trạng thái riêng biệt**:
     - **Khả dụng:** Chọn gói → xem lịch trống bệnh viện trong khoảng `valid_from` → `valid_to` → đặt lịch.
     - **Đã đặt lịch:** Hiển thị chi tiết lịch hẹn, mã QR check-in, cùng nút **Đổi thời gian khám** và **Thu hồi lịch** (khi chưa hết hạn đợt & chưa check-in).
     - **Đã sử dụng:** Xem lại lịch sử khám của suất gói đó.
     - **Hết hạn:** Lưu trữ tra cứu các suất đã quá hạn `valid_to`.
2. **Hiển thị Gói khám & Ràng buộc thực tế:**
   - Ở màn hình chọn gói cá nhân, hiển thị rõ cấp độ gói (*Cơ bản / Tiêu chuẩn / Nâng cao / VIP*), danh sách dịch vụ bắt buộc, số lượng dịch vụ tối đa và **lưu ý chuẩn bị theo ràng buộc** (ví dụ nhịn ăn trước xét nghiệm máu/siêu âm bụng).
3. **Lộ trình khám & Xác nhận bước an toàn trên Web:**
   - Đồng bộ với App của Khánh: khóa nút xác nhận ở bước `NOT_STARTED`, yêu cầu nhập **mã xác nhận 4 ký tự tại phòng khám** + hộp thoại cảnh báo 2 bước chống bấm nhầm trước khi gửi tín hiệu nhắc sang phòng khám.

---

## Tiêu chí hoàn thành (Checklist)
- [ ] Flow Import CSV hiển thị preview lỗi/hợp lệ chuẩn và nạp thành công danh sách nhân viên vào đợt.
- [ ] Mục *Gói khám doanh nghiệp* hiển thị đúng 4 tab trạng thái và đồng bộ dữ liệu với App của Khánh.
- [ ] Đăng ký tài khoản mới (cá nhân & doanh nghiệp) xác thực trực tiếp và đăng nhập được ngay.
- [ ] Tạo/sửa đợt có hạn mức riêng, kiểm tra ngày thuộc hiệu lực gói, cảnh báo chồng ngày cần lý do, và chặn gán nhân viên trùng giữa các đợt cùng đăng ký gói.
- [ ] Build & typecheck trên Web Bệnh nhân pass hoàn toàn không lỗi.
