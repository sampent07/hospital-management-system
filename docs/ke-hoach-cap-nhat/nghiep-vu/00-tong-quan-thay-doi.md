# Tổng quan các điểm nghiệp vụ điều chỉnh sau buổi họp

Tài liệu này tổng hợp 6 nhóm thay đổi trọng tâm sau buổi trao đổi với giảng viên hướng dẫn nhằm giúp hệ thống **Smart OPD Orchestration Platform** sát với quy trình thực tế bệnh viện, giảm thời gian chờ (thời gian chết) và tách bạch rõ vai trò người dùng.

## Danh sách các chủ đề nghiệp vụ

| Mã | Chủ đề | File chi tiết |
|---|---|---|
| **NV-01** | Quy trình khám Doanh nghiệp: Đăng ký gói → Bệnh viện duyệt → Mở đợt (Gán toàn bộ / CSV) → Nhân viên tự chọn lịch (4 tab trạng thái) | [01-quy-trinh-kham-doanh-nghiep.md](./01-quy-trinh-kham-doanh-nghiep.md) |
| **NV-02** | Bệnh nhân xác nhận bước khám: Mở rộng có kiểm soát & Cơ chế chống bấm nhầm | [02-xac-nhan-buoc-kham-chong-nham.md](./02-xac-nhan-buoc-kham-chong-nham.md) |
| **NV-03** | Xác thực tài khoản trực tiếp: Bỏ bước chờ Admin duyệt gây thời gian chết | [03-xac-thuc-tai-khoan-truc-tiep.md](./03-xac-thuc-tai-khoan-truc-tiep.md) |
| **NV-04** | Phân tách vai trò quản lý bệnh viện: Quản trị Hệ thống (kỹ thuật) vs Ban Điều Hành (kinh tế & nghiệp vụ) | [04-phan-tach-role-quan-ly-benh-vien.md](./04-phan-tach-role-quan-ly-benh-vien.md) |
| **NV-05** | Nghiệp vụ & Ràng buộc thực tế: Phân mức dịch vụ, tuần tự/song song, cấu trúc gói khám thực tế & mô tả trên UI | [05-rang-buoc-dich-vu-va-goi-kham-thuc-te.md](./05-rang-buoc-dich-vu-va-goi-kham-thuc-te.md) |
| **NV-06** | Chuẩn hóa dữ liệu Seed dùng chung qua Docker cho cả 4 thành viên | [06-du-lieu-seed-docker-chung.md](./06-du-lieu-seed-docker-chung.md) |

## Nguyên tắc bất biến cần giữ (theo `docs/DOMAIN_RULES.md`)
1. **AI chỉ gợi ý, con người quyết định:** Không tự áp dụng lộ trình mới khi chưa có xác nhận.
2. **Hệ thống không quyết định y khoa:** Bác sĩ chỉ định; hệ thống tối ưu thứ tự và thời gian chờ.
3. **Không hardcode quy tắc nghiệp vụ:** Mọi thứ tự, phân mức, loại trừ, giới hạn gói đều nằm trong **Bảng Ràng Buộc** có mô tả chi tiết và chỉnh sửa được.
4. **Mọi thay đổi trạng thái & ràng buộc phải ghi nhật ký bất biến** (người thực hiện + thời điểm UTC).
