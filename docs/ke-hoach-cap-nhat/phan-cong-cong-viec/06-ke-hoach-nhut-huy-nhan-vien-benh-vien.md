# Kế hoạch: Nhựt Huy — Nhân viên và quy trình bệnh viện

**Thời gian:** 17–30/12/2026
**Phạm vi:** vai trò nhân viên bệnh viện, phân quyền và luồng khám có xét nghiệm/chẩn đoán hình ảnh.

> Trưởng phòng ban, y tá, tiếp tân và nhân viên chuyên môn là các vai trò đang khảo sát, chưa phải danh sách đã chốt. Cần dựa trên thông tin bệnh viện/tài liệu thực tế trước khi thêm role và quyền.

## Giai đoạn thực hiện và mốc bàn giao

### 1. Giai đoạn 17–20/12 — Khảo sát và chốt luồng

**Việc cần làm**

- Rà soát role, quyền, màn hình và API hiện có; xác minh các vai trò dự kiến như trưởng phòng ban, y tá, tiếp tân và nhân viên xét nghiệm/chẩn đoán hình ảnh.
- Lập ma trận role–quyền–bước, ghi căn cứ khảo sát và đánh dấu thông tin chưa xác minh.
- Thống nhất luồng tiếp nhận/check-in → bác sĩ khám/chỉ định → nhân viên chuyên môn nhập kết quả → bác sĩ kết luận/kê thuốc, cùng API và trạng thái.

**Mốc 20/12 — Sản phẩm cần đạt**

- Sơ đồ luồng thể hiện actor, điều kiện chuyển bước và dữ liệu.
- Ma trận vai trò có căn cứ khảo sát, ghi rõ phần chưa chốt.
- Quy trình không cho bệnh nhân tự xác nhận đã khám xong.

### 2. Giai đoạn 21–27/12 — Xây dựng và tích hợp luồng nhân viên

**Việc cần làm**

- Hoàn thiện tiếp nhận/check-in gắn đúng lịch/lượt; phối hợp QR phòng với Nguyễn Hoàng.
- Hoàn thiện bác sĩ mở lượt, khám và chỉ định; nhân viên chuyên môn nhập kết quả; bác sĩ xem kết quả, kết luận/kê thuốc.
- Kiểm tra quyền ở backend, ghi actor/thời điểm và đồng bộ trạng thái cho chart Manager.

**Mốc 27/12 — Sản phẩm cần đạt**

- Luồng nhân viên đầu-cuối chạy trên hệ thống và bộ dữ liệu demo; dịch vụ, kết quả và lượt khám liên kết đúng.
- Chuyển trạng thái có kiểm tra quyền, actor và timestamp; trạng thái được phản ánh sang Manager.

### 3. Giai đoạn 28–30/12 — Ổn định và diễn tập

**Việc cần làm**

- Kiểm tra tình huống sai role, thiếu kết quả, QR sai phòng và trạng thái không hợp lệ.
- Chạy thử toàn bộ kịch bản và chuẩn bị giải thích phân vai.

**Mốc 30/12 — Sản phẩm cần đạt**

- Luồng nhân viên sẵn sàng demo, không bị kẹt do quyền/trạng thái.
- Trình bày được ai thực hiện từng bước và vai trò nào còn chờ xác minh.

## Luồng tối thiểu phải demo

1. Nhân viên tiếp nhận xác nhận bệnh nhân đến khám.
2. Bệnh nhân quét QR tại phòng để ghi nhận có mặt đúng điểm.
3. Bác sĩ khám và chỉ định xét nghiệm/chẩn đoán hình ảnh.
4. Nhân viên chuyên môn nhập kết quả vào đúng dịch vụ/lượt.
5. Bác sĩ xem kết quả, kết luận và kê thuốc.
6. Các trạng thái được phản ánh trên biểu đồ điều hành.

## Phối hợp và quy tắc

- **Khánh:** cung cấp mã điểm, queue, trạng thái và timestamp cho biểu đồ; Manager sở hữu ràng buộc nghiệp vụ gói/dịch vụ.
- **Nguyễn Hoàng:** thống nhất payload QR, mã phòng và phản hồi check-in.
- **Huy Hoàng:** AI chỉ là gợi ý; không tự chỉ định y khoa hoặc tự kết luận.
- Quyền phải được kiểm tra ở backend; thay đổi trạng thái cần lưu người thực hiện và thời điểm.
