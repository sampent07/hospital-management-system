# Dữ liệu tham khảo gói khám bệnh viện

`hospital_package_catalog.json` là bản chuẩn hóa có thể đọc bằng máy từ workbook
`docs/tong_hop_goi_kham_benh_vien_nguon_goc.xlsx`. File giữ nguyên tên gói, đối
tượng, giá được công bố dưới dạng văn bản, danh mục hạng mục, ghi chú, nguồn và
mức độ đầy đủ đã được ghi nhận trong tài liệu.

## Phạm vi sử dụng

Đây là **dữ liệu tham khảo, không phải seed vận hành**. `seed/load.py` không nạp
file này vào database. Các gói thuộc nhiều bệnh viện khác nhau nên không được
tự động coi là gói do bệnh viện của hệ thống cung cấp.

Trước khi chuyển một mục thành `Package`, `PackageServiceItem` hoặc
`ExamService`, cần xác nhận với bệnh viện mục tiêu:

- Gói nào thực sự được bệnh viện cung cấp và còn hiệu lực.
- Giá áp dụng, đối tượng, loại gói và cấp độ nội bộ.
- Ánh xạ từng hạng mục nguồn sang dịch vụ nội bộ và phòng thực hiện.
- Thứ tự, điều kiện, khả năng làm song song và yêu cầu chuyên môn; số thứ tự
  trên trang nguồn chỉ là thứ tự liệt kê.

Không dùng giá khuyến mại/lịch sử làm giá hiện hành; không suy ra giá khi nguồn
không công bố; không suy ra quy tắc lâm sàng, phòng khám hoặc cấp độ BASIC /
STANDARD / ADVANCED / VIP từ tên gói của bệnh viện khác. Workbook ghi rõ mức
độ thiếu dữ liệu và cần được xem cùng file JSON trước khi thiết kế seed vận hành.

## Kiểm kê bản tham khảo

- 24 dòng chương trình/gói trong sheet tổng hợp.
- 288 dòng hạng mục chi tiết trong sheet đối chiếu nguồn.
- Một số gói chỉ có nhóm dịch vụ, giá không công bố hoặc danh mục chưa đầy đủ;
  các trường đó được giữ đúng như nguồn và không được lấp bằng giả định.

Trường `runtime_seed_eligible` hiện đều là `false` cho tới khi có xác nhận và
ánh xạ với danh mục của bệnh viện mục tiêu.

## Bộ dữ liệu mô phỏng đang được nạp

Để kiểm thử các màn hình và luồng gói khám, `seed/admin_hospital_data.json` có
thêm 7 dịch vụ mẫu và 2 gói cá nhân mô phỏng từ danh mục Tâm Anh Bạc/Vàng. Seed
loader hiện có nạp file này qua `admin_demo.py`; các gói mới dùng các điểm khám
đang có để không tạo phòng/nhân sự chưa được cấu hình.

- Giá 1.450.000 VNĐ và 2.850.000 VNĐ là **giá giả lập**, do nguồn tham khảo
  không công bố giá cho các gói này.
- Hai gói mới có thể được chọn trong catalog demo nhưng được loại khỏi phân bố
  lượt khám lịch sử tự sinh, để giữ nguyên dữ liệu thống kê/seed lịch sử hiện có.
- Các hạng mục nguồn được gom thành bước dịch vụ nội bộ, nên không phải ánh xạ
  một-một. Gói Vàng mô phỏng chưa có bước đo mật độ xương vì seed hiện chưa có
  điểm dịch vụ tương ứng.
- Mục tiêu/biến thể Nam-Nữ trong workbook chỉ được giữ làm tham khảo; backend
  hiện chưa áp dụng ràng buộc giới tính/tuổi cho các gói mới.
- Không thêm thứ tự khám hoặc quy tắc lâm sàng từ workbook. Danh sách nguồn là
  danh mục hạng mục, không chứng minh thứ tự thực hiện.

Các gói này phục vụ demo và kiểm thử API/UI, không đại diện sản phẩm hay bảng
giá của bệnh viện thật. Khi có dữ liệu được bệnh viện xác nhận, thay bằng mã gói,
giá, dịch vụ, điều kiện đối tượng và quan hệ ràng buộc đã được đối chiếu.


## Nguồn dịch vụ và luồng khám của Huy

`seed/services_and_flow.json` được dùng trong `seed/admin_demo.py` làm nguồn ưu tiên cho các dịch vụ có mã trùng: tên, điểm thực hiện, giai đoạn, nhóm song song và quan hệ luồng. Các quan hệ được chuyển thành ràng buộc Manager khi backend hỗ trợ; hai bước tiếp nhận/kết luận đã thuộc luồng lượt khám nên không được tạo thành dịch vụ khám trùng. Thời lượng theo dịch vụ được tổng hợp trung bình theo điểm dịch vụ để phù hợp mô hình hiện tại.

Điều kiện giới tính được kiểm tra từ hồ sơ tại thời điểm chỉ định. Lưu ý thai kỳ liên quan X-quang được giữ ở mức cảnh báo SysAdmin vì hồ sơ chưa có dữ liệu thai kỳ. Workbook package vẫn là tài liệu tham khảo đa bệnh viện; các gói chưa được ánh xạ đủ sang dịch vụ/phòng nội bộ không được tự động nạp thành gói đang bán.
