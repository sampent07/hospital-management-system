# NV-05: Nghiệp vụ Thực tế & Hệ thống Ràng buộc Dịch vụ / Gói khám

## 1. Mục tiêu
Khắc phục tình trạng các ràng buộc hiện tại mới chỉ là giả định (số lượng/mã cứng). Hệ thống cần bám sát **quy trình khám chữa bệnh thực tế của bệnh viện**, cấu trúc hóa thành dữ liệu động trong CSDL, và hiển thị **mô tả nghiệp vụ chi tiết** trong chức năng **"Các ràng buộc"** để Admin / Ban Điều Hành dễ hiểu và chỉnh sửa được.

---

## 2. Nhóm 1: Ràng buộc Dịch vụ & Luồng thực hiện

### 2.1. Phân mức dịch vụ (Service Levels / Stages)
Mỗi dịch vụ khám (`ExamService`) được gắn một **mức giai đoạn (`stage_level`)**:
- **Mức 1 — Đầu vào & Thủ tục nhịn ăn:** Tiếp nhận/Sinh hiệu, Lấy mẫu xét nghiệm máu (sinh hóa, đường huyết, mỡ máu), Tổng phân tích nước tiểu, Siêu âm ổ bụng tổng quát (cần nhịn ăn/nhịn tiểu).
- **Mức 2 — Cận lâm sàng & Chuyên khoa độc lập:** Chụp X-quang ngực, Đo điện tim (ECG), Siêu âm tuyến giáp/tuyến vú, Đo mật độ xương, Khám Mắt, Khám Tai-Mũi-Họng, Khám Răng-Hàm-Mặt.
- **Mức 3 — Khám tổng hợp & Kết luận:** Khám Nội tổng quát cuối lượt / Bác sĩ tư vấn kết luận sức khỏe (chỉ mở khi các kết quả Mức 1 & Mức 2 liên quan đã hoàn tất).

### 2.2. Thứ tự bắt buộc vs Thực hiện song song
- **Tuần tự bắt buộc (`PRECEDENCE`):** Dịch vụ A phải hoàn tất (`COMPLETED`) trước khi bệnh nhân vào thực hiện dịch vụ B.
  - *Ví dụ thực tế:* Sinh hiệu phải hoàn thành trước Khám lâm sàng; Lấy máu nhịn ăn & Siêu âm bụng phải xong trước khi bệnh nhân đi ăn sáng / Nội soi dạ dày; Kết quả xét nghiệm & CĐHA phải có trước bước Kết luận cuối.
- **Thực hiện song song / Linh hoạt (`PARALLEL_GROUP`):** Các dịch vụ trong cùng nhóm song song (không phụ thuộc kết quả của nhau, ví dụ: *Đo ECG*, *Chụp X-quang*, *Khám Mắt*, *Khám Răng*) có thể được AI hoặc Điều phối viên hoán đổi thứ tự linh hoạt tùy theo phòng nào đang ít người chờ nhất.
- **Điều kiện đối tượng & Loại trừ (`ELIGIBILITY` / `EXCLUSION`):**
  - Ràng buộc theo giới tính (ví dụ: *Siêu âm tuyến tiền liệt* chỉ cho Nam; *Khám phụ khoa / Siêu âm vú* ưu tiên/áp dụng cho Nữ).
  - Ràng buộc độ tuổi hoặc tình trạng đặc biệt (ví dụ: *Không chụp X-quang* đối với phụ nữ mang thai hoặc nghi ngờ mang thai).

---

## 3. Nhóm 2: Ràng buộc Gói khám Thực tế & Cấp độ Gói (Package Tiers)

Tham khảo cấu trúc gói khám thực tế tại bệnh viện để xây dựng 4 cấp độ chuẩn:

| Cấp độ gói (`Tier`) | Số dịch vụ tối đa (`max_services`) | Dịch vụ bắt buộc (`required_services`) | Dịch vụ không được thêm (`excluded_services`) | Đối tượng phù hợp |
|---|---|---|---|---|
| **Cơ bản** (`BASIC`) | Tối đa 6–8 dịch vụ | Sinh hiệu, Khám Nội tổng quát, Công thức máu, Đường huyết, Tổng phân tích nước tiểu | Các dịch vụ chuyên sâu đắt tiền (MRI, CT, Tầm soát ung thư chuyên sâu) | Khám sức khỏe định kỳ cơ bản, chi phí thấp |
| **Tiêu chuẩn** (`STANDARD`) | Tối đa 12–15 dịch vụ | Toàn bộ gói Cơ bản + Chức năng gan/thận, Mỡ máu, Siêu âm bụng, X-quang ngực, ECG | Các dịch vụ can thiệp/chuyên khoa đặc thù không thuộc gói tổng quát | Nhân viên văn phòng, khám đoàn tiêu chuẩn |
| **Nâng cao** (`ADVANCED`) | Tối đa 20–25 dịch vụ | Toàn bộ gói Tiêu chuẩn + Tầm soát tuyến giáp, Viêm gan B/C, Mắt/TMH/RHM, Siêu âm tim | Dịch vụ trái giới tính (cấu hình theo loại gói Nam/Nữ) | Người trên 35 tuổi, gói quản lý |
| **VIP / Chuyên sâu** (`VIP`) | Tối đa 35 dịch vụ | Toàn bộ gói Nâng cao + Tầm soát dấu ấn ung thư, Đo loãng xương, Siêu âm mạch máu | Dịch vụ xung đột y khoa trực tiếp | Gói cao cấp, lãnh đạo |

> Lưu ý: Các con số cụ thể sẽ được nhóm chốt cuối cùng trong `docs/DOMAIN_RULES.md` sau khi đối chiếu bảng giá tham khảo từ bệnh viện thực tế, và **lưu toàn bộ trong CSDL** (không hardcode).

---

## 4. Yêu cầu bắt buộc cho chức năng "Các ràng buộc" trên giao diện Quản lý
Mỗi ràng buộc trong bảng CSDL bắt buộc có:
- `code` & `name`: Tên quy tắc rõ ràng.
- `constraint_type`: `STAGE_LEVEL` | `PRECEDENCE` | `PARALLEL_GROUP` | `EXCLUSION` | `PACKAGE_TIER_LIMIT` | `PACKAGE_REQUIRED` | `PACKAGE_FORBIDDEN`.
- `description` *(Bắt buộc)*: **Mô tả chi tiết bằng tiếng Việt** giải thích quy tắc áp dụng cho dịch vụ/gói nào, điều kiện cụ thể và *lý do nghiệp vụ* (ví dụ: *"Bệnh nhân cần nhịn ăn ít nhất 8 tiếng trước khi lấy máu định lượng đường huyết và siêu âm bụng, do đó 2 dịch vụ này thuộc Mức 1 và phải làm trước khi ăn sáng"*).
- `is_active`: Bật/tắt quy tắc không cần sửa code.
- `updated_by` & `updated_at`: Lưu người chỉnh sửa và thời điểm (ghi nhận vào Audit Log bất biến).
