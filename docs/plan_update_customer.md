# KẾ HOẠCH NÂNG CẤP NGHIỆP VỤ: DOANH NGHIỆP - HỒ SƠ NHÂN VIÊN, ĐỢT KHÁM & TÓM TẮT SỨC KHỎE
> **Mã kế hoạch:** `PLAN-UPDATE-CUSTOMER-20261129-V2`  
> **Tài liệu tham chiếu:** `docs/ERD.drawio.png`, `docs/DOMAIN_RULES.md`, `.agent/AGENTS.md`  
> **Trạng thái:** [ĐÃ THỐNG NHẤT THEO ERD VÀ 19 USE CASES MỚI]

---

## 1. Mục tiêu và Bối cảnh nghiệp vụ

### 1.1. Bối cảnh
Hệ thống mở rộng hỗ trợ toàn diện phân hệ Doanh nghiệp (B2B Health Checkup) hoạt động trực tiếp trên nền tảng:
- Nhân viên tự gia nhập doanh nghiệp trên App hoặc Doanh nghiệp tạo hộ nhân viên.
- Doanh nghiệp đăng ký gói khám đoàn và tổ chức các **Đợt khám sức khỏe** (`DOTKHAMDOANHNGHIEP`).
- Phân bổ danh sách nhân viên vào đợt khám và theo dõi tiến độ thời gian thực (`[TongSoNhanVien]`, `[SoDaKham]`, `[SoVang]`).
- Doanh nghiệp xem báo cáo tóm tắt sức khỏe tổng quát (`TOMTATSUCKHOE`) nhưng **tuyệt đối tuân thủ quyền riêng tư y tế** (chỉ xem khi nhân viên đã đồng ý chia sẻ).

### 1.2. Danh mục 19 Use Cases của Doanh nghiệp (9 chính, 10 con)
| Mã | Tên Use Case | Quan hệ | Ghi chú / Ánh xạ kỹ thuật |
| :--- | :--- | :--- | :--- |
| **D01** | Đăng nhập (dùng chung) | `<<extend>>` D01.1, D01.2 | Đăng nhập trực tiếp trên App / Web; màn hình đăng ký tách tab cá nhân và doanh nghiệp |
| **D01.1** | Đăng ký tài khoản doanh nghiệp | extend D01 | Gửi thông tin pháp nhân (tên, MST, địa chỉ), người đại diện và tài khoản đăng nhập; doanh nghiệp ở trạng thái chờ bệnh viện xét duyệt, tài khoản chỉ kích hoạt sau khi duyệt |
| **D01.2** | Quên mật khẩu | extend D01 | Khôi phục mật khẩu qua email người liên hệ |
| **D02** | Quản lý hồ sơ doanh nghiệp | — | Xem/sửa thông tin pháp nhân (MST, địa chỉ, người liên hệ). Không có dữ liệu cá nhân |
| **D03** | Duyệt yêu cầu tham gia | — | Xem yêu cầu chờ, đối chiếu mã nhân viên (`employee_code`), bộ phận (`department`), duyệt hoặc từ chối kèm lý do (`rejection_reason`) |
| **D04** | Quản lý danh sách nhân viên | `<<extend>>` D04.1, D04.2, D04.3 | Danh sách nhân sự chính thức của doanh nghiệp |
| **D04.1** | Thêm nhân viên chưa dùng app | extend D04 | Doanh nghiệp tạo hộ (`creator_type = 'COMPANY'`), cờ chia sẻ mặc định `False` |
| **D04.2** | Nhập danh sách từ file | extend D04 | Import hàng loạt nhân sự từ file CSV/Excel |
| **D04.3** | Xóa nhân viên khỏi doanh nghiệp | extend D04 | Hủy liên kết nhân viên (`company_join_status = 'DA_ROI'`), thu hồi ngay quyền xem |
| **D05** | Tạo đợt khám cho nhân viên | `<<include>>` D05.1 | Tạo bản ghi `DOTKHAMDOANHNGHIEP`, gán nhân viên vào đợt khám |
| **D05.1** | Kiểm tra ràng buộc gói | include D05 | Kiểm tra điều kiện gói (đối tượng, độ tuổi, giới tính, không trùng đợt) |
| **D06** | Quản lý đợt khám | `<<extend>>` D06.1, D06.2 | Quản lý vòng đời khám và duyệt bệnh viện; doanh nghiệp khóa để gửi duyệt danh sách nhân sự |
| **D06.1** | Chỉnh sửa đợt khám | extend D06 | Mở lại đợt chưa được duyệt (bắt buộc lý do); yêu cầu duyệt bị hủy và phải khóa lại để gửi lại |
| **D06.2** | Hủy đợt khám | extend D06 | Hủy đợt khám trước khi bắt đầu |
| **D07** | Theo dõi tiến độ đợt khám | — | Bảng đếm số lượng: `[TongSoNhanVien]`, `[SoDaKham]`, `Chưa khám`, `[SoVang]` |
| **D08** | Xem sức khỏe tổng quát nhân viên | `<<extend>>` D08.1, D08.2 | Xem `TOMTATSUCKHOE` (chỉ nhân viên có `DongYChiaSeSucKhoe = True`) |
| **D08.1** | Lọc dữ liệu sức khỏe | extend D08 | Lọc theo phân loại I-V, phòng ban, tình trạng cần tái khám / khám chuyên khoa |
| **D08.2** | Xuất báo cáo tổng hợp | extend D08 | Xuất bảng tổng hợp kết quả khám đoàn (Excel/PDF) |
| **D09** | Xem thông báo | — | Nhận thông báo khi có yêu cầu mới, đợt khám sắp đến, nhân viên chưa khám |

---

## 2. Chi tiết Lược đồ Thực thể (Schema & Attributes theo ERD mới)

```mermaid
erDiagram
    TAIKHOANDOANHNGHIEP ||--o{ TAIKHOANBENHNHAN : "quan ly nhan su"
    TAIKHOANDOANHNGHIEP ||--o{ GOIDOANHNGHIEP : "dang ky hop dong goi"
    TAIKHOANDOANHNGHIEP ||--o{ DOTKHAMDOANHNGHIEP : "to chuc cac dot kham"
    TAIKHOANDOANHNGHIEP ||--o{ TOMTATSUCKHOE : "xem ket qua tong quat (neu duoc phep)"
    
    GOIDOANHNGHIEP ||--o{ DOTKHAMDOANHNGHIEP : "su dung cho dot kham"
    DOTKHAMDOANHNGHIEP ||--o{ PHANBODOTKHAM : "danh sach nhan vien duoc kham"
    TAIKHOANBENHNHAN ||--o{ PHANBODOTKHAM : "duoc chi dinh vao dot"
    
    TAIKHOANBENHNHAN ||--o{ TOMTATSUCKHOE : "co tom tat suc khoe"
    LUOTKHAM ||--o| TOMTATSUCKHOE : "ket luan sau kham"
    PHANBODOTKHAM ||--o| LUOTKHAM : "kich hoat thanh luot kham"

    TAIKHOANBENHNHAN {
        string MaBenhNhan PK
        string MaDoanhNghiep FK "Toi da 1 doanh nghiep"
        string MaNhanVien "Ma NV noi bo cong ty (D03)"
        string PhongBan "Bo phan / Phong ban (D03, D08.1)"
        string HoTen
        date NgaySinh
        string GioiTinh
        string SoDienThoai
        string Email
        string DiaChi
        string TrangThaiThamGiaDN "CHO_DUYET | DA_THAM_GIA | TU_CHOI | DA_ROI"
        string LyDoTuChoi "Ly do neu bi reject (D03)"
        datetime ThoiDiemThamGiaDN
        boolean DongYChiaSeSucKhoe "Mac dinh: Tu tao=tuy chon, Tao ho=False"
        string NguonTao "PATIENT | COMPANY"
    }

    TAIKHOANDOANHNGHIEP {
        string MaDoanhNghiep PK
        string TenDoanhNghiep
        string MaSoThue
        string NguoiLienHe
        string SoDienThoai
        string Email
        string DiaChi
        string TrangThai "PENDING_APPROVAL | ACTIVE | INACTIVE"
        string MaTaiKhoan FK "Lien ket Account dai dien"
    }

    GOIDOANHNGHIEP {
        string MaDangKyGoi PK
        string MaDoanhNghiep FK
        string MaGoiKham FK
        string NhomDoiTuong
        int SoLuong
        int SoDaSuDung
        datetime HieuLucTu
        datetime HieuLucDen
        string TrangThai "ACTIVE | EXPIRED | CANCELLED"
    }

    DOTKHAMDOANHNGHIEP {
        string MaDotKham PK
        string MaDoanhNghiep FK
        string MaDangKyGoi FK
        string TenDot
        date TuNgay
        date DenNgay
        text GhiChuChung
        string TrangThai "CONFIRMED | IN_PROGRESS | COMPLETED | CANCELLED"
        bool DaKhoaDanhSach
        string TrangThaiDuyet "NOT_SUBMITTED | PENDING_APPROVAL | APPROVED"
        datetime ThoiDiemKhoa
        datetime ThoiDiemDuyet
        string MaAdminDuyet FK
        datetime ThoiDiemTao
        datetime ThoiDiemXacNhan
        int TongSoNhanVien "Thuoc tinh dan xuat"
        int SoDaKham "Thuoc tinh dan xuat"
        int SoVang "Thuoc tinh dan xuat"
    }

    PHANBODOTKHAM {
        string MaPhanBo PK
        string MaDotKham FK
        string MaBenhNhan FK
        string TrangThai "ASSIGNED | CHECKED_IN | COMPLETED | ABSENT"
        datetime ThoiDiemGan
    }

    TOMTATSUCKHOE {
        string MaTomTat PK
        string MaBenhNhan FK
        string MaDoanhNghiep FK
        string MaLuotKham FK
        string PhanLoaiSucKhoe "LOAI_1 | LOAI_2 | LOAI_3 | LOAI_4 | LOAI_5"
        boolean CanTaiKham
        boolean CanKhamChuyenKhoa
        text GhiChuTongQuat
        string TrangThaiCongBo "DRAFT | PUBLISHED"
        datetime ThoiDiemCongBo
    }
```

---

## 3. Quy tắc Nghiệp vụ Bất biến (Domain Rules)

### 3.1. Quy tắc Gia nhập & Quản lý Nhân sự (D03, D04)
1. **Duyệt gia nhập:** Doanh nghiệp đối chiếu `MaNhanVien` và `PhongBan`. Nếu không đúng nhân sự của công ty, Doanh nghiệp bấm từ chối và bắt buộc nhập `LyDoTuChoi` (`rejection_reason`).
2. **Tạo hộ hồ sơ:** Dành cho nhân viên chưa dùng app (`NguonTao = 'COMPANY'`). Khởi tạo với `TrangThaiThamGiaDN = 'DA_THAM_GIA'` và **bắt buộc `DongYChiaSeSucKhoe = False`**. Doanh nghiệp không được bật thay.

### 3.2. Quy tắc Đợt khám & Phân bổ (D05, D06, D07)
1. **Điều kiện gán vào đợt khám:** Bệnh nhân phải có `TrangThaiThamGiaDN == 'DA_THAM_GIA'` và khớp với nhóm đối tượng của gói (D05.1).
2. **Giới hạn số lượng:** Tổng số nhân viên gán vào các đợt khám của một hợp đồng gói không vượt quá `SoLuong` của `GOIDOANHNGHIEP`.
3. **Ch?nh s?a / H?y ??t:** ??t ???c t?o ? tr?ng th?i `CONFIRMED`; HR ???c ch?nh s?a khi ??t ch?a kh?a v? b?nh vi?n ch?a duy?t. H?y theo c?c quy t?c tr?ng th?i t?i `docs/DOMAIN_RULES.md`.
4. **Gửi bệnh viện duyệt:** Khi doanh nghiệp khóa đợt, hệ thống chốt danh sách và đặt `TrangThaiDuyet = 'PENDING_APPROVAL'`; admin bệnh viện thấy đợt trong danh sách chờ duyệt.
5. **Điều kiện duyệt:** Admin chỉ duyệt đợt đang khóa và đang `PENDING_APPROVAL`. Khi duyệt, lưu người duyệt/thời điểm duyệt và chuyển sang `APPROVED`.
6. **Mở lại / gửi lại:** Đợt chưa được duyệt có thể mở lại với lý do bắt buộc; trạng thái chờ duyệt bị hủy, đợt đang mở không thể được duyệt. Doanh nghiệp phải khóa lại để gửi yêu cầu mới. Đợt `APPROVED` không được mở lại.
7. **Công thức tính tiến độ thời gian thực (D07):**
   - `TongSoNhanVien` = `COUNT(PHANBODOTKHAM WHERE MaDotKham = X)`
   - `SoDaKham` = `COUNT(PHANBODOTKHAM WHERE MaDotKham = X AND TrangThai = 'COMPLETED')`
   - `ChuaKham` = `COUNT(PHANBODOTKHAM WHERE MaDotKham = X AND TrangThai IN ('ASSIGNED', 'CHECKED_IN'))`
   - `SoVang` = `COUNT(PHANBODOTKHAM WHERE MaDotKham = X AND TrangThai = 'ABSENT')`

### 3.3. Quy tắc Bảo mật Dữ liệu Sức khỏe (D08)
1. Doanh nghiệp chỉ được xem `TOMTATSUCKHOE` khi:
   - Nhân viên đang ở trạng thái `DA_THAM_GIA`.
   - Nhân viên đã BẬT `DongYChiaSeSucKhoe = True`.
   - Lượt khám đó thuộc đợt khám/gói khám do chính doanh nghiệp đó đài thọ.
2. Khi nhân viên tắt chia sẻ hoặc rời doanh nghiệp: Toàn bộ kết quả tóm tắt lập tức bị ẩn khỏi portal doanh nghiệp.

---

## 4. Kế hoạch Triển khai Kỹ thuật (Action Plan)

### Bước 1: Backend Data Models & Database Migration
- Bổ sung vào model `Patient`: `employee_code`, `department`, `rejection_reason`.
- Thêm 2 Model mới vào `backend/app/models/customer.py`:
  - `CompanyExamBatch` (`DOTKHAMDOANHNGHIEP`)
  - `CompanyBatchPatient` (`PHANBODOTKHAM`)
- Thiết lập quan hệ ORM giữa `Company`, `CompanyPackageRegistration`, `CompanyExamBatch`, `CompanyBatchPatient`, `Patient`.
- Viết file migration Alembic an toàn và nâng cấp dữ liệu mẫu `seed/load.py`.

### Bước 2: Schemas & Backend Services (D05, D06, D07, D08)
- Thêm schemas: `CompanyExamBatchCreate`, `CompanyExamBatchUpdate`, `CompanyExamBatchResponse`, `CompanyBatchProgressResponse`, `BatchAssignPatientsRequest`.
- Thêm methods vào `PatientService`:
  - `create_exam_batch`, `list_exam_batches`, `get_exam_batch_detail`, `update_exam_batch`, `cancel_exam_batch`.
  - `assign_patients_to_batch`, `remove_patient_from_batch`.
  - `get_batch_progress` (tự động tính 3 thuộc tính dẫn xuất).
- Bổ sung trường `employee_code`, `department`, `rejection_reason` vào luồng duyệt/từ chối nhân viên (D03).

### Bước 3: Unit Test Tự động
- Viết test suite `test_company_exam_batch.py`:
  - Test tạo đợt khám, gán nhân viên hợp lệ / vượt hạn mức.
  - Test tính toán tiến độ dẫn xuất: `TongSoNhanVien`, `SoDaKham`, `SoVang`.
  - Test hủy đợt và kiểm tra quyền quản lý.

### Bước 4: Nâng cấp Giao diện Cổng Doanh nghiệp trên App
- Bổ sung tab **"Đợt khám"** trong component `CompanyManagementPortal.tsx`:
  - Nút "+ Tạo đợt khám mới" (chọn gói, ngày bắt đầu, ngày kết thúc).
  - Chọn và gán danh sách nhân viên vào đợt khám.
  - Hiển thị thẻ tiến độ đợt khám trực quan (Thanh tiến độ `[TongSoNhanVien]`, `[SoDaKham]`, `Chưa khám`, `[SoVang]`).
