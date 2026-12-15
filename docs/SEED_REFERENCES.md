# Nguồn và cách tạo ba file seed bàn giao

**Kiểm tra nguồn: 15/12/2026.** Tài liệu này là điểm truy cập chung cho [`packages_and_tiers.json`](../seed/packages_and_tiers.json), [`services_and_flow.json`](../seed/services_and_flow.json) và [`sample_employees.csv`](../seed/sample_employees.csv). Dữ liệu trong ba file phục vụ **demo Smart OPD**; không phải bảng giá, phác đồ, danh sách nhân viên hay quy trình chính thức của bất kỳ bệnh viện nào.

## 1. Bảng nguồn công khai đã đối chiếu

| Mã | Nguồn chính thức | Nội dung có thể kiểm tra tại nguồn | Phạm vi dùng trong seed |
| --- | --- | --- | --- |
| S01 | [BVĐK Tâm Anh – các gói khám tổng quát](https://tamanhhospital.vn/goi-kham-suc-khoe-tong-quat/) | Các gói theo đối tượng, nhóm khám lâm sàng, xét nghiệm và chẩn đoán hình ảnh. | Tham khảo tên nhóm dịch vụ và ý tưởng gói tổng quát. |
| S02 | [BV Hoàn Mỹ Đà Lạt – bảng gói tổng quát 2026 (PDF)](https://hoanmy.com/wp-content/uploads/2026/03/Goi-kham-tong-quat-2026-moi-nhat.pdf) | Ma trận hạng mục cho các mức Cơ bản, Nâng cao và Đặc biệt, có giá công bố tại thời điểm tài liệu. | Tham khảo cách phân tầng và nhóm dịch vụ; **không lấy giá PDF làm giá seed**. |
| S03 | [Vinmec – gói tổng quát nâng cao cho nữ](https://online.vinmec.com/vn/chuyen-khoa/suc-khoe-tong-quat/goi-kham-suc-khoe-tong-quat-nang-cao-cho-nu) | Ví dụ gói nâng cao kết hợp khám, xét nghiệm và chẩn đoán hình ảnh theo đối tượng. | Tham khảo phạm vi dịch vụ; không sao chép danh mục chuyên khoa nữ vào mọi gói. |
| S04 | [FV – khám sức khỏe định kỳ cho nhân viên](https://www.fvhospital.com/en/health-programme/annual-health-check-ups-for-employees/) | Chương trình doanh nghiệp được thiết kế theo nhu cầu/ngân sách, gồm khám lâm sàng, xét nghiệm và hình ảnh. | Căn cứ cho việc có loại gói doanh nghiệp và nhóm dịch vụ tương ứng; không lấy báo giá FV làm giá seed. |
| S05 | [Hồng Ngọc – khám sức khỏe doanh nghiệp](https://hongngochospital.vn/vi/kham-suc-khoe-doanh-nghiep) | Gói doanh nghiệp có thể tùy chỉnh, khám nhiều chuyên khoa và có báo cáo cho cá nhân/doanh nghiệp. | Tham khảo mô hình khám đoàn và thành phần dịch vụ. |
| S06 | [BV Đại học Y Dược TP.HCM – khoa khám theo yêu cầu](https://bvdaihoc.com.vn/chuyen-khoa/khoa-kham-suc-khoe-theo-yeu-cau) | Trang giới thiệu các mức Tiêu chuẩn, Nâng cao, Cao cấp và khám cho cá nhân/đoàn. | Bối cảnh tham khảo về tên mức; không có ma trận để xác nhận thành phần từng gói seed. |
| S07 | [Trung tâm Chợ Rẫy Việt Nhật HECI – danh mục gói](https://bvcrheci.vn/en/examination-menu/) | Có chương trình Gold/Platinum. Đây là trung tâm HECI liên kết Chợ Rẫy, cần ghi đúng tên cơ sở. | Bối cảnh tham khảo phân tầng cao; gói `VIP` của Smart OPD **không tương đương** gói HECI. |
| S08 | [MEDIC Hòa Hảo – khám chương trình cho cơ quan, đoàn thể](https://medic.com.vn/dang-ky-kham-chuong-trinh-tai-medic/) | Có dịch vụ khám theo chương trình cho đơn vị/doanh nghiệp. MEDIC là trung tâm y khoa. | Bối cảnh về khám đoàn; trang này không xác nhận ma trận hoặc giá trọn gói của seed. |
| S09 | [BV Từ Dũ – chăm sóc sức khỏe phụ nữ định kỳ cho đoàn](https://tudu.com.vn/vn/huong-dan-dich-vu/kham-phu-khoa/dich-vu-cham-soc-suc-khoe-phu-nu-dinh-ky-tai-benh-vien-tu-du-danh-cho-cac-co-quan-doan-the/) | Ví dụ gói khám chuyên khoa phụ nữ cho cơ quan, đoàn thể; bài đăng năm 2019. | Bối cảnh bổ sung về gói theo đối tượng; **không dùng giá lịch sử làm giá hiện hành**. |

Bảng đối chiếu chi tiết hơn theo từng chương trình, hạng mục và mã dịch vụ có trong [`docs/packages_and_tiers.json`](packages_and_tiers.json). Các nguồn S06–S09 là **nguồn khảo sát bổ sung**, không phải bằng chứng rằng 8 gói seed được sao chép nguyên từ những cơ sở đó.

## 2. Truy vết `packages_and_tiers.json`

| Phần dữ liệu | Nguồn gốc và giới hạn |
| --- | --- |
| `tier_code`, `name` | Bốn cấp `BASIC`, `STANDARD`, `ADVANCED`, `VIP` là cách phân loại **do nhóm Smart OPD đặt**; S01, S02, S06, S07 chỉ cho thấy các cơ sở thực tế cũng chia gói theo mức/đối tượng, không dùng cùng một hệ mã. |
| `max_services` = 8 / 15 / 25 / 35 | **Quyết định cấu hình demo đã được người dùng chốt**, không phải số hạng mục của bệnh viện. Một mã dịch vụ Smart OPD có thể gộp nhiều xét nghiệm thực tế, nên không so sánh số lượng trực tiếp. |
| `packages[].name`, `required_service_codes` | 8 gói `DEMO-*` do nhóm ghép từ danh mục dịch vụ hiện có. Nhóm Nội, Mắt, Tai Mũi Họng, máu, nước tiểu, X-quang, siêu âm, điện tim có thể đối chiếu với S01–S05; **tổ hợp chính xác của từng gói là thiết kế mẫu**, không phải bảng gói công bố. |
| `package_type = COMPANY` | Mô hình khám doanh nghiệp/đoàn tham khảo S04, S05, S08. Việc có gói cá nhân và gói doanh nghiệp cùng thành phần là lựa chọn demo. |
| `base_price` = 900.000 / 1.500.000 / 2.300.000 / 3.200.000 VNĐ | **Giá giả định của Smart OPD để thử nghiệp vụ**, không trích từ S01–S09. Không dùng các giá này để báo là giá bệnh viện. |
| `excluded_service_codes = []` | Chưa gán loại trừ cho 8 gói mẫu; không thể suy ra rằng bệnh viện không có loại trừ hoặc chỉ định riêng. |

Mã `DV-DINH-DUONG` trong gói VIP là dịch vụ của danh mục Smart OPD; các trang trên **chưa đủ để xác nhận nó là hạng mục độc lập của một gói bệnh viện cụ thể**. Danh mục thực tế và chỉ định y khoa cần bệnh viện xác nhận trước khi sử dụng ngoài demo.

## 3. Truy vết `services_and_flow.json`

| Phần dữ liệu | Nguồn gốc và giới hạn |
| --- | --- |
| `exam_services[].code` | Tham chiếu mã dịch vụ đã có trong danh mục Smart OPD, không phải mã của bệnh viện. |
| `stage_level` 1/2/3 | Nhãn phân nhóm **do nhóm đặt để thử giao diện và thuật toán**. Quy tắc nội bộ nằm ở [`docs/DOMAIN_RULES.md`](DOMAIN_RULES.md), mục “Gói khám, dịch vụ và ràng buộc”. Trang bệnh viện S01–S09 không công bố phân mức này. |
| `parallel_group = INDEPENDENT_DIAGNOSTICS` | Nhóm demo để thử khả năng đổi thứ tự các bước độc lập; **không phải tuyên bố các dịch vụ luôn được thực hiện song song ở bệnh viện**. |
| Hai quan hệ `PRECEDES` trước `DV-NOI` | **Kịch bản kiểm thử ràng buộc của Smart OPD**. Không có link bệnh viện nào trong bảng nguồn chứng minh xét nghiệm máu hoặc siêu âm bụng *luôn bắt buộc* hoàn tất trước khám Nội. Không áp dụng quy tắc này cho bệnh nhân thật nếu chưa được bệnh viện xác nhận. |

Các nguồn công khai cho thấy nhóm hạng mục và ví dụ quy trình, **không chứng minh thứ tự bắt buộc cho mọi cơ sở**. File này là cấu hình vận hành mẫu, không phải phác đồ hoặc chỉ định y khoa.

## 4. Truy vết `sample_employees.csv`

**Cả 3 dòng nhân viên là dữ liệu giả do nhóm tạo**, gồm tên có chữ “Mẫu”, số điện thoại, số giấy tờ, ngày sinh, mã `NV101`–`NV103` và phòng ban mẫu. **Không có và không nên có link đến danh sách nhân viên thật của bệnh viện hoặc doanh nghiệp.** File chỉ để thử quy trình nhập CSV, phát hiện dữ liệu trùng và gán suất khám.

Bảy tên cột của CSV khớp với bộ kiểm tra tại [`backend/app/services/enterprise_service.py`](../backend/app/services/enterprise_service.py), hàm `import_csv`. Giá trị từng dòng là placeholder, không phải dữ liệu được trích từ nguồn công khai.

## Cách trình bày ngắn khi được hỏi nguồn

> Nhóm tham khảo **cấu trúc và nhóm dịch vụ** từ các trang chính thức S01–S09. Nhóm tự thiết kế mã gói, giới hạn dịch vụ, giá demo, thứ tự kiểm thử và ba nhân viên giả để chạy Smart OPD. Tài liệu này tách rõ điều có nguồn công khai với điều do nhóm giả định; không nhận dữ liệu demo là dữ liệu của bệnh viện.
