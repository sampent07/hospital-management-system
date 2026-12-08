# Đối chiếu đặc tả Admin — 17/11/2026

Cập nhật ngày **24/11/2026**: yêu cầu mới đã thay thế duyệt tài khoản bằng duyệt sửa hồ sơ, cố định vai trò, chỉ bệnh nhân tự đăng ký, tách hai trang tài khoản, kiểm tra phạm vi hành nghề bác sĩ, mã BS/DPS/ID và chi tiết đầy đủ lộ trình. Bảng dưới là bản đối chiếu lịch sử 17/11; các mô tả cũ về đổi vai trò/tạo bệnh nhân/thiếu kiểm tra chuyên môn không còn áp dụng. Xem hành vi và kết quả hiện tại tại [ADMIN.md](ADMIN.md). Các điểm ngoài yêu cầu mới như ca làm việc và chính sách giá từng dịch vụ vẫn cần thống nhất riêng.

Cập nhật UI/UX ngày **18/11/2026**: đồng bộ giao diện, bổ sung tìm chức năng/thu gọn thanh bên, bảng thích ứng điện thoại, chọn số dòng, sửa xóa bộ lọc và kết quả đến sai thứ tự, cảnh báo thay đổi chưa lưu. **22 test UI đạt**, lint/typecheck/build đạt; kiểm tra 12 màn hình danh mục/cấu hình với API thật trên máy tính và điện thoại. Danh sách file và lệnh kiểm tra tại [ADMIN.md](ADMIN.md). Backend không thay đổi trong đợt UI này; kết quả 63 test backend bên dưới thuộc lần kiểm tra 17/11. Các giới hạn nghiệp vụ trong bảng vẫn được giữ nguyên.

Nguồn đối chiếu: **Đặc tả UC GĐ2 (2).pdf**, 13 trang, ADM-01 đến ADM-18 do người dùng cung cấp. Quy tắc nghiệp vụ ưu tiên `docs/DOMAIN_RULES.md`. Không suy diễn chính sách phân ca, điều kiện chuyên môn hoặc quyền vận hành chưa được nhóm chốt.

**Kết luận:** các luồng đã triển khai được kiểm thử, nhưng **chưa đáp ứng trọn vẹn mọi yêu cầu của 18 UC**. Những chức năng cần thêm mô hình dữ liệu hoặc quyết định nghiệp vụ được ghi riêng dưới đây. “Đạt phạm vi hiện có” là kết quả kiểm tra code/test cho các luồng liệt kê, không thay thế nghiệm thu toàn hệ thống tại bệnh viện.

| UC theo PDF | Kết quả | Đối chiếu và bằng chứng |
|---|---|---|
| ADM-01 Đăng nhập | Đạt phạm vi hiện có | Đăng nhập bằng tài khoản hoạt động, lỗi sai thông tin, chặn tài khoản ngoài quyền Admin ở UI và API quản trị. UI có trạng thái đang gửi, hiện/ẩn mật khẩu, Caps Lock. Test xác thực backend và `Admin.test.tsx`. |
| ADM-02 Quản lý tài khoản | Đã bổ sung, đạt phạm vi hiện có | Tạo tài khoản, sửa họ tên, tìm kiếm, phân trang, lọc vai trò/trạng thái/điểm phụ trách. Theo yêu cầu mới: mã nhân viên bất biến sau khi tạo; Admin bị loại khỏi phạm vi quản lý. Tạo bệnh nhân yêu cầu hồ sơ tối thiểu. Chặn trùng và phân quyền, băm mật khẩu, nhật ký không chứa mật khẩu. `test_adm02_*`, `test_employee_code_*`, `test_admins_excluded_*`. |
| ADM-03 Vai trò và điểm phụ trách | Đạt phạm vi hiện có | Điểm phải tồn tại và hoạt động; chỉ bác sĩ/điều phối viên được gán điểm. Chặn tự sửa, giữ điểm nếu không gửi trường này, thu hồi phiên sau thay đổi. `test_role_change_*`, `test_adm03_*`, `test_adm02_edits_*`. Chưa kiểm tra chuyên môn/lịch làm việc như ADM-07. |
| ADM-04 Vô hiệu hóa/kích hoạt | Đạt phạm vi hiện có | Xác nhận trước khi lưu, kiểm tra chuyển trạng thái, không hồi sinh token cũ khi kích hoạt lại. Không cho thay đổi bất kỳ Admin nào qua chức năng kiểm soát tài khoản. `test_disabling_and_reenabling_*`, `test_self_change_*`, `test_admins_excluded_*`. |
| ADM-05 Xóa tài khoản | Đạt phạm vi hiện có | Xóa mềm, xác nhận và cảnh báo bảo toàn lịch sử. Chặn xóa nhân viên đang ghi nhận dịch vụ `IN_PROGRESS`, chặn sửa tài khoản đã xóa. `test_adm05_*`, `test_deleted_account_*`. |
| ADM-06 Cấu hình điểm dịch vụ | Một phần | Tạo/sửa điểm, phòng, số bàn, sức chứa, thời gian phục vụ/chờ kết quả, trạng thái; chặn giảm dưới tải hoặc ngừng điểm còn hoạt động. Có lối sang danh sách nhân sự của điểm. **Chưa có trường phân loại điểm riêng trong schema**. |
| ADM-07 Điều phối nhân sự | Một phần | Xem/lọc nhân sự theo điểm và đổi phân công, kiểm tra vai trò/điểm đang hoạt động. **Chưa có ca làm việc, phát hiện trùng lịch, kiểm tra điều kiện chuyên môn và cảnh báo chuyển nhân sự đang phục vụ**. Cần chốt mô hình lịch và quy tắc phân công. |
| ADM-08 Quản lý dịch vụ | Một phần | Tạo/sửa mã, tên, nhóm, điểm thực hiện, chờ kết quả và trạng thái; kiểm tra trùng/tham chiếu. **Schema chưa có giá từng dịch vụ**; giá gói đang có không thay cho giá dịch vụ. |
| ADM-09 Gói khám và cấp độ | Đạt phạm vi hiện có | Tạo/sửa gói, cấp độ, giá, thành phần, nhóm đối tượng và trạng thái. Chặn dịch vụ không hợp lệ/ràng buộc sai. Gói đã có lượt đăng ký không được đổi thành phần, cấp độ hoặc loại gói làm lệch lịch sử; tạo gói mới cho cấu hình mới. `test_adm09_*`, các test gói/ràng buộc. |
| ADM-10 Quản lý ràng buộc | Một phần | Bốn nhóm ràng buộc theo DOMAIN_RULES; kiểm tra chu trình, loại trừ, phụ thuộc, cấp độ. Sức chứa ở cấu hình điểm dịch vụ. **Lịch hoạt động và điều kiện đối tượng tổng quát trong PDF chưa được biểu diễn đầy đủ**; không hardcode hay tự bổ sung chính sách. |
| ADM-11 Kiểm tra nhất quán | Đạt cho bốn nhóm hiện có | Kiểm tra tự động khi lưu; rollback toàn bộ nếu mâu thuẫn; có nút kiểm tra riêng. `test_constraint_cycle_*`, `test_package_mutex_*`, `test_step_package_*`. Phụ thuộc phạm vi mô hình ở ADM-10. |
| ADM-12 Khách hàng và gói đăng ký | Một phần | Doanh nghiệp/hợp đồng: tìm theo tên doanh nghiệp/nhóm, lọc gói/trạng thái, số đã dùng, hiệu lực. Cá nhân: tra cứu lượt khám theo tên bệnh nhân hoặc mã. **Chưa có danh mục tổng hợp khách hàng cá nhân chưa đăng ký**. |
| ADM-13 Cập nhật gói đăng ký | Một phần | Hợp đồng doanh nghiệp: xác nhận cập nhật, kiểm tra gói hoạt động, số lượng không dưới số đã dùng; chặn đổi doanh nghiệp/gói sau khi sử dụng; có nhật ký. **Chưa có luồng đổi gói đăng ký cá nhân**; Admin không được vận hành lượt khám theo DOMAIN_RULES, cần chốt ranh giới nghiệp vụ trước khi thêm. |
| ADM-14 Dashboard | Đạt phạm vi hiện có | Thẻ chỉ số, biểu đồ cột theo ngày, vòng phân bố trạng thái/tỷ lệ hoàn thành, thanh sức chứa từng phòng và nhân viên chờ duyệt. Phân biệt số trong kỳ và hàng đợi hiện tại; không tính Admin vào nhân sự. Dữ liệu từ CSDL, xử lý kỳ rỗng. `test_dashboard_respects_vietnam_day_boundary`, `test_adm14_15_*`, `test_dashboard_summary_*`, `test_dashboard_distribution_*`. |
| ADM-15 Lọc Dashboard | Đã bổ sung, đạt theo điểm dịch vụ | Ngày, 7/30 ngày, điểm dịch vụ, đặt lại bộ lọc. Lọc tại backend, một lượt có nhiều tiến độ chỉ được đếm một lần. **Khoa/phòng tổ chức độc lập chưa có schema**, hiện dùng điểm dịch vụ. |
| ADM-16 Xuất báo cáo | Đạt với CSV | CSV UTF-8 theo cùng khoảng ngày và điểm đang lọc. Chặn xuất kỳ rỗng, báo lỗi để thử lại, không xuất thông tin bệnh nhân. Một định dạng được hỗ trợ: CSV; nút ghi rõ định dạng. `test_adm16_*`, test API danh mục. |
| ADM-17 Hàng đợi và tiến độ | Đạt luồng đọc chính | Số chờ/đang thực hiện hiện tại; số hoàn thành trong kỳ được ghi rõ. Chọn điểm để xem lượt khám và chi tiết tiến độ. Dashboard có WebSocket xác thực, thời điểm cập nhật, trạng thái mất kết nối và làm mới REST. **Chi tiết lượt khám chưa tự cập nhật khi đang mở; dùng Làm mới/mở lại chi tiết**. `test_adm17_*`, `test_admin_websocket_*`. |
| ADM-18 Nhật ký | Đã bổ sung, đạt phạm vi hiện có | Lọc ngày cơ sở, người thực hiện, loại hành động; hiển thị nhãn tên và chi tiết. Không có API/nút sửa xóa; ORM và trigger chặn sửa/xóa. `test_adm18_*`, `test_audit_*`, test migration và UI. |

## Những thay đổi đã thực hiện

- API `POST /api/v1/admin/accounts`; mở rộng thông tin sửa tài khoản. Mật khẩu mới cần 12 ký tự trở lên, tối đa 72 byte UTF-8; **không đổi điều kiện đăng nhập hay mật khẩu tài khoản hiện có**.
- Danh sách Admin bổ sung `role`, `service_point_id`, `package_id`, `actor_id`, `action_type`, `start_date`, `end_date` theo danh mục. Ngày được đổi sang UTC tại backend.
- Dashboard và báo cáo thêm `service_point_id`; số lượt đăng ký gói và số dịch vụ hoàn thành trong kỳ. `GET reports.csv` trả lỗi nghiệp vụ khi kỳ rỗng theo ADM-16.
- Bổ sung phòng/dịch vụ/gói/doanh nghiệp/nhân sự và 42 lượt khám mẫu có đủ thành phần gói, mốc thời gian và người thực hiện. Các bản ghi mẫu mới có lịch sử quyết định của điều phối viên; không tính lại hay thay lộ trình của lượt khám có sẵn.
- Trang đăng nhập mới, hỗ trợ điện thoại, thao tác bàn phím, hiện/ẩn mật khẩu, trạng thái chờ/lỗi.
- `npm run dev` tại gốc hoặc `frontend/web-staff` mở cả backend và Vite bằng dependency có sẵn, không tự seed, không yêu cầu đặt mật khẩu. Không thêm thư viện hoặc migration.

## Kiểm tra và giới hạn

- Kết quả cập nhật: **63 test backend đạt; 15 test UI đạt**. Mypy của 4 file backend vừa sửa đạt; Ruff/lint của phần Python đã sửa đạt khi chạy từ `backend`; ESLint, TypeScript và build frontend đạt. Các kiểm tra seed và `dev.mjs` đã đạt ở lần thay đổi trước.
- Kiểm tra Dashboard với API thật trong Chrome ở 1440px, 1024px và 390px: không tràn ngang, không lỗi JavaScript; biểu đồ 30 ngày cuộn trong khung, nút xem tiến độ truyền đúng điểm dịch vụ, danh sách không có Admin và form khóa mã nhân viên. Phiên kiểm thử giao diện được dựng tạm trong bộ nhớ; không đổi mật khẩu/tài khoản hiện có và không thay thế kiểm thử luồng đăng nhập.
- Kiểm tra trực tiếp qua Vite proxy: 11 danh sách Admin trả HTTP 200; CSDL có 10 tài khoản (gồm Admin cũ), 10 điểm, 12 dịch vụ, 6 gói, 3 doanh nghiệp, 3 hợp đồng, 42 lượt khám, 42 quyết định mẫu và 6 hồ sơ bác sĩ. So sánh với bản sao lưu xác nhận hash mật khẩu và phiên Admin cũ không đổi.
- Test backend chạy trên SQLite độc lập; không sửa tài khoản hoặc dữ liệu của người dùng để kiểm thử.
- Test giao diện dùng Vitest/Testing Library. TypeScript, ESLint và build Vite được chạy.
- Chrome đã kiểm tra trang đăng nhập ở **1440 × 1000** và **390 × 844**; không tràn ngang. Ảnh trong `.qa-admin.local/login-desktop.png` và `login-mobile.png` (không đưa vào Git).
- CSDL mẫu đang dùng đã được sao lưu trong `.qa-admin.local/before-hospital-seed-*.db` trước khi nạp. Có test chạy seed hai lần giữ nguyên tài khoản/mật khẩu và không nhân đôi lượt.
- Chưa kiểm chứng PostgreSQL, nhiều worker hoặc tải đồng thời trong lần rà soát này. Không kết luận đạt các phần cần thêm schema/quy tắc nêu ở bảng.

## Chạy lại kiểm tra

Tại `backend`:

```powershell
..\.venv\Scripts\python.exe -m pytest -q
..\.venv\Scripts\python.exe -m ruff check app/api/v1/admin_router.py app/services/admin_service.py app/repositories/admin_repository.py app/schemas/admin.py tests/test_admin.py tests/test_admin_acceptance.py tests/test_admin_seed_cli.py ../seed/admin_demo.py
..\.venv\Scripts\python.exe -m mypy app/api/v1/admin_router.py app/services/admin_service.py app/repositories/admin_repository.py app/schemas/admin.py ../seed/admin_demo.py --follow-imports=silent --ignore-missing-imports --explicit-package-bases --check-untyped-defs
```

Tại `frontend/web-staff`:

```powershell
npm run lint
npm run typecheck
npm test
npm run build
```

## File trong lần chỉnh sửa này

- Chạy ứng dụng: `package.json`, `dev.mjs`, `frontend/web-staff/package.json`, `frontend/web-staff/vite.config.ts`.
- Backend: `app/schemas/admin.py`, `app/api/v1/admin_router.py`, `app/services/admin_service.py`, `app/repositories/admin_repository.py`.
- Giao diện: `src/AdminApp.tsx`, `src/admin.css`, `src/pages/AdminLogin.tsx`, `src/pages/AdminRecords.tsx`, `src/pages/AdminDashboard.tsx`, `src/components/AdminDashboardCharts.tsx`, `src/components/AdminEditor.tsx`, `src/utils/adminResources.ts`, `src/types/admin-api.ts` (sinh từ OpenAPI).
- Dữ liệu: `seed/admin_demo.py`, `seed/admin_hospital_data.json`.
- Kiểm thử: `backend/tests/test_admin.py`, `backend/tests/test_admin_acceptance.py`, `backend/tests/test_admin_seed_cli.py`, `frontend/web-staff/src/pages/Admin.test.tsx`.
- Tài liệu: `README.md`, `docs/ADMIN.md`, `docs/ADMIN_UC_REVIEW.md`, `docs/DOMAIN_RULES.md`.
