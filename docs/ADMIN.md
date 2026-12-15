## Số chỗ khám và cảnh báo thiếu bác sĩ — 02/12/2026

Đã kiểm tra: 49 test backend liên quan, 80 test frontend đạt; Ruff, ESLint, TypeScript/Vite build đạt. API đang chạy trả số bác sĩ cần/có/thiếu nhất quán giữa danh sách và chi tiết điểm dịch vụ.

Trong **Điểm dịch vụ**, xem số chỗ khám và bác sĩ đủ điều kiện/cần có. Ví dụ phòng 2 chỗ có 1 bác sĩ thì hiển thị **1/2 — Thiếu 1 bác sĩ**. Nút phân công mở danh sách bác sĩ đủ chuyên môn để bổ sung.

Khóa hoặc cho nghỉ (xóa mềm) một bác sĩ vẫn thực hiện được theo kiểm tra hiện có và phải có lý do. Sau khi lưu, cảnh báo ghi rõ tên/mã phòng, số bác sĩ cần, số hiện có và số thiếu. Nếu số thiếu tăng, chuông Admin nhận thông báo, bấm để mở điểm dịch vụ. Mở lại/phân công thêm cập nhật số thiếu; không tự tuyển hoặc phân công bác sĩ.

Dùng số chỗ `resource_count` và cấu hình chuyên môn hiện có, không cần migration mới. Quầy tiếp nhận không yêu cầu bác sĩ; phòng chưa cấu hình được ghi rõ.

File sửa đợt này:
- Backend: `app/repositories/staffing_repository.py`, `app/services/staffing_service.py`, `app/services/admin_service.py`, `app/schemas/auth.py`, `app/schemas/staffing.py`, `app/api/v1/admin_router.py`.
- Frontend: `src/components/AdminEditor.tsx`, `RoomAssignment.tsx`, `AdminNotifications.tsx`, `AdminRecordTable.tsx`; `src/pages/AdminRecords.tsx`, `src/AdminApp.tsx`, `src/utils/adminResources.ts`, `src/types/admin-api.ts`.
- Test: `backend/tests/test_room_coverage.py`, `test_staffing.py`; `frontend/web-staff/src/components/RoomAssignment.test.tsx`, `src/pages/CompanyAccount.test.tsx`.
- Tài liệu: `docs/DOMAIN_RULES.md`, `docs/ADMIN.md`.

Kiểm thử backend: `..\.venv\Scripts\python.exe -m pytest tests/test_room_coverage.py tests/test_staffing.py -q` (từ backend).
Frontend: `npm.cmd run lint`, `npm.cmd run build`, `npm.cmd test -- --run` (từ frontend/web-staff).

---

## Gộp doanh nghiệp và rút gọn mã nhật ký — 02/12/2026

Đã đạt 25 test backend, 79 test frontend; Ruff, ESLint và build đạt. Mục duyệt gói đã đổi tên thành **Duyệt đăng ký đợt khám doanh nghiệp**. Quy tắc cảnh báo thiếu bác sĩ đã được triển khai theo phần cập nhật bên trên.

**Doanh nghiệp → Quản lý doanh nghiệp** hiển thị công ty và tài khoản đăng nhập trên cùng một dòng. Nút **Quản lý tài khoản** sửa/khóa/mở đúng tài khoản liên kết. Tìm theo tên doanh nghiệp, tên đăng nhập hoặc mã tài khoản. Hồ sơ chưa duyệt vẫn ở mục Duyệt tài khoản; công ty cũ chưa đăng ký tài khoản hiển thị rõ trạng thái này.

Nhật ký hiển thị mã NK và mã đối tượng thực tế thay UUID. Bản ghi người dùng nêu có mã **NK001746**; đối tượng là tài khoản Admin **AD1**. Giữ nguyên toàn bộ 1.746 bản ghi gốc khi cấp mã. UUID vẫn dùng nội bộ để bảo toàn liên kết.

File sửa/thêm:
- `backend/app/models/admin.py`, `models/__init__.py`, `core/public_codes.py`, `core/audit.py`, `repositories/admin_repository.py`.
- `backend/alembic/versions/0010_system_log_codes.py`, `0011_admin_public_codes.py`.
- `backend/tests/test_log_codes.py`, `test_company_accounts.py`.
- `frontend/web-staff/src/AdminApp.tsx`, `components/AdminNavigationSearch.tsx`, `components/AdminRecordTable.tsx`, `pages/AdminRecords.tsx`, `utils/adminResources.ts`, `pages/CompanyAccount.test.tsx`.
- `docs/ADMIN.md`, `docs/DOMAIN_RULES.md`.

Kiểm thử từ backend: `..\.venv\Scripts\python.exe -m pytest tests/test_log_codes.py tests/test_company_accounts.py tests/test_admin_company.py tests/test_display_codes.py -q`.
Từ frontend/web-staff: `npm.cmd run lint`, `npm.cmd run build`, `npm.cmd test -- --run`.

---

## Menu doanh nghiệp, nhật ký và biểu đồ — 02/12/2026

- Mở menu cha **Doanh nghiệp** để truy cập thông tin doanh nghiệp, duyệt tài khoản, tài khoản doanh nghiệp, quản lý gói và duyệt đăng ký gói.
- **Duyệt tài khoản doanh nghiệp** mặc định chờ duyệt, lọc Online/Offline. Nút **Tiếp nhận tài khoản doanh nghiệp offline** cho Admin nhập hồ sơ tại quầy. Cả online/offline phải duyệt trước khi đăng nhập.
- Vô hiệu hóa / xóa mềm tài khoản và ngừng hoạt động danh mục phải nhập lý do. Nhật ký có nội dung thao tác, đối tượng, mã nhật ký/ID đối tượng và dữ liệu trước/sau; không điền giả lý do cũ.
- Biểu đồ cột so sánh khám cá nhân (xanh) và khám doanh nghiệp (tím) theo ngày; biểu đồ tròn giữ phân bố trạng thái. Bấm một trong hai cột vẫn lọc toàn dashboard theo ngày.

Đã kiểm tra: 88 test backend, 77 test frontend đạt; Ruff check/format, ESLint và build TypeScript/Vite đạt. API local đã khởi động lại và xác nhận nguồn offline cùng tổng hai nhóm lượt khám.

Dữ liệu demo đã nạp vào database local:

| Tên đăng nhập | Nguồn | Trạng thái ban đầu |
|---|---|---|
| dn.demo.online | Online | Chờ duyệt |
| dn.demo.offline | Offline | Chờ duyệt |
| dn.demo.active | Online | Hoạt động |
| dn.demo.locked | Offline | Đã khóa |

Mật khẩu demo được cung cấp trong hội thoại, không lưu plaintext trong source. Script chạy lại giữ nguyên tài khoản đã tồn tại và không đặt lại trạng thái/mật khẩu.

Từ thư mục `backend`:

```powershell
..\.venv\Scripts\python.exe -m alembic upgrade head
..\.venv\Scripts\python.exe ../seed/company_accounts_demo.py
..\.venv\Scripts\python.exe -m pytest tests/test_company_accounts.py tests/test_admin_december.py tests/test_admin.py tests/test_admin_revision.py tests/test_admin_crossfilter.py tests/test_admin_company.py tests/test_company_online.py -q
```

Từ `frontend/web-staff`: `npm.cmd run lint`, `npm.cmd run build`, `npm.cmd test -- --run`.

File thay đổi đợt này:
- Backend: `app/models/customer.py`, `app/schemas/admin.py`, `app/services/admin_service.py`, `app/services/company_account_service.py`, `app/repositories/admin_repository.py`, `app/api/v1/company_account_router.py`, `alembic/versions/0009_company_request_source.py`.
- Frontend: `src/AdminApp.tsx`, `src/pages/AdminRecords.tsx`, `src/pages/AdminDashboard.tsx`, `src/components/AdminEditor.tsx`, `src/components/CompanyAccountRegistration.tsx`, `src/components/AdminDashboardCharts.tsx`, `src/components/AdminRecordTable.tsx`, `src/utils/adminResources.ts`, `src/utils/adminFormat.ts`, `src/types/admin-api.ts`, `src/admin-polish.css`.
- Test: `backend/tests/test_company_accounts.py`, `test_admin_december.py`, `test_admin.py`, `test_admin_revision.py`, `test_admin_crossfilter.py`; `frontend/web-staff/src/pages/CompanyAccount.test.tsx`, `Admin.test.tsx`, `AdminCrossfilter.test.tsx`, `src/utils/adminFormat.test.ts`.
- Seed/tài liệu: `seed/company_accounts_demo.py`, `docs/DOMAIN_RULES.md`, `docs/ADMIN.md`.

---

## Truy cập duyệt tài khoản doanh nghiệp online — 02/12/2026

- Trang đăng nhập có nút **Đăng ký tài khoản doanh nghiệp online**. Gửi form tạo yêu cầu chờ Admin duyệt; không phải thao tác nhập hồ sơ công ty thủ công.
- Trong Admin, mở **Doanh nghiệp** hoặc **Tài khoản doanh nghiệp**, bấm nút **Duyệt tài khoản doanh nghiệp online** ở đầu trang. Mục riêng cùng tên vẫn có trong menu bên trái và tìm kiếm Ctrl+K.
- Trang duyệt mặc định lọc **Chờ duyệt**. Bấm xem chi tiết, nhập lý do rồi duyệt/từ chối; chọn tất cả trạng thái để xem lịch sử.
- Khi nhận sự kiện cập nhật từ backend, danh sách đang mở tự tải lại, không cần rời trang để thấy yêu cầu mới. Chuông thông báo vẫn dẫn thẳng đến trang duyệt.

File sửa: `frontend/web-staff/src/utils/adminResources.ts`, `frontend/web-staff/src/pages/AdminRecords.tsx`, `frontend/web-staff/src/AdminApp.tsx`, `frontend/web-staff/src/pages/CompanyAccount.test.tsx`, `docs/ADMIN.md`.
Kiểm tra từ `frontend/web-staff/`: `npm.cmd run lint`, `npm.cmd run build`, `npm.cmd test -- --run`.

## Tài khoản doanh nghiệp — luồng đã sửa đúng yêu cầu ngày 01/12/2026

`reviewed_by_id_code` là mã tài khoản của người duyệt, đã có nhãn **Mã tài khoản người duyệt**. Không còn hiển thị tên trường kỹ thuật này.

Luồng hiện tại:
1. Tại trang đăng nhập chung, bấm **Đăng ký tài khoản doanh nghiệp**. Nhập thông tin công ty, người liên hệ, tên đăng nhập và mật khẩu (chính sách đăng ký hiện có: ít nhất 12 ký tự, tối đa 72 byte). Không cần chọn gói khám.
2. Tài khoản chờ duyệt không thể đăng nhập và nhận thông báo rõ lý do. Admin nhận chuông thông báo, bấm vào sẽ mở **Duyệt tài khoản doanh nghiệp**.
3. Admin đối chiếu pháp nhân/quyền đại diện, nhập lý do và duyệt hoặc từ chối. Chỉ khi duyệt mới kích hoạt tài khoản và liên kết công ty; chưa tạo đợt khám. Không duyệt lại, không bật ACTIVE để bỏ qua bước duyệt.
4. Tài khoản được duyệt đăng nhập tại trang chung, xem thông tin công ty của mình, gửi yêu cầu gói khám và xem các đợt khám đã duyệt. Backend giới hạn dữ liệu theo công ty, không lấy quyền sở hữu từ dữ liệu gửi lên.
5. Admin quản lý khóa/mở ở **Tài khoản doanh nghiệp**; ghi chú lưu trong nhật ký. Khóa thu hồi phiên hiện tại, mở lại cần đăng nhập mới. Từ chối đăng ký vẫn không đăng nhập được.

Trang **Duyệt đăng ký gói doanh nghiệp** giữ nghiệp vụ yêu cầu gói riêng và dữ liệu cũ. Nội dung dưới đây mô tả lần triển khai trước; form đăng ký công khai đã được thay bằng đăng ký tài khoản ở bước 1.

Đã áp dụng migration `0008_company_accounts`, có backup `.qa-admin.local/before-company-accounts-*.db`. Kiểm thử: **80 backend tests**, **73 frontend tests**, lint các file sửa và build đạt. Chrome kiểm chứng đăng ký không chọn gói → đăng nhập chờ duyệt bị từ chối → Admin duyệt → vào trang doanh nghiệp → Admin khóa làm mất phiên và chặn đăng nhập. Tài khoản QA đã khóa sau kiểm tra; không tạo đợt khám QA. Lỗi mypy toàn backend cũ vẫn như ghi ở phần trước, không tuyên bố kiểm tra kiểu toàn repo sạch.

File thay đổi lần sửa luồng tài khoản:
- Backend: `app/models/account.py`, `app/models/customer.py`, `app/models/__init__.py`, `alembic/versions/0008_company_accounts.py`, `app/core/permissions.py`, `app/core/public_codes.py`, `app/schemas/admin.py`, `app/services/auth_service.py`, `app/services/admin_service.py`, `app/services/company_account_service.py`, `app/services/company_online_service.py`, `app/repositories/admin_repository.py`, `app/repositories/company_online_repository.py`, `app/api/v1/company_account_router.py`, `app/api/v1/company_online_router.py`, `app/api/v1/admin_router.py`, `app/api/v1/api.py`, `generate_admin_types.py`, `tests/test_company_accounts.py`, `tests/test_company_online.py`.
- Frontend: `src/components/CompanyAccountRegistration.tsx`, `src/components/CompanyOnlineRegistration.tsx`, `src/components/AdminEditor.tsx`, `src/components/AdminRecordTable.tsx`, `src/components/AdminNotifications.tsx`, `src/pages/CompanyHome.tsx`, `src/pages/CompanyAccount.test.tsx`, `src/pages/AdminLogin.tsx`, `src/pages/AdminRecords.tsx`, `src/AdminApp.tsx`, `src/utils/adminApi.ts`, `src/utils/adminResources.ts`, `src/types/admin-api.ts`.
- Tài liệu: `docs/DOMAIN_RULES.md`, `docs/ADMIN.md`.

```powershell
# backend/
..\.venv\Scripts\python.exe -m alembic upgrade head
..\.venv\Scripts\python.exe -m pytest tests/test_company_accounts.py tests/test_company_online.py tests/test_admin_december.py tests/test_admin.py tests/test_admin_company.py tests/test_admin_revision.py -q
# frontend/web-staff/
npm.cmd run lint
npm.cmd run build
npm.cmd test -- --run
# Gốc repo
node dev.mjs
```

## Điều chỉnh ngày 01/12/2026 — đã triển khai

- Biểu đồ cột: tổng lượt xanh dương, số hoàn thành xanh lá; giữ tương tác lọc ngày và mô tả đúng nhóm lượt được tiếp nhận trong ngày.
- Biểu đồ tròn: tổng lượt ở giữa; số lượng, tỷ lệ từng trạng thái và tỷ lệ hoàn thành riêng. Đã hủy màu đỏ, đang thực hiện xanh dương, tiếp nhận vàng cam.
- Đổi tên trang thành Quản lý gói khám doanh nghiệp, thêm ngày bắt đầu vào bảng. Backend khóa sửa đợt từ thời điểm bắt đầu đang lưu, cả khi đã hết hạn.
- Giá gói tạo/sửa phải lớn hơn 0 ở form và API.
- Bỏ chặn ngừng hoạt động phòng chỉ vì dịch vụ tham chiếu. Vẫn chặn khi có bệnh nhân đang chờ/đang khám.
- Nhật ký mới có thao tác và trước/sau thay đổi, dịch vụ thêm/bỏ. Nhật ký cũ giữ nguyên.
- Đã bổ sung duyệt đăng ký doanh nghiệp online, ghi chú khóa tài khoản và cờ `can_edit` khóa nút sửa theo backend.

### Cách sử dụng phần vừa bổ sung

1. Mở `http://127.0.0.1:5173/`, bấm **Doanh nghiệp đăng ký khám** trên trang đăng nhập. Nhập thông tin, chọn gói doanh nghiệp và thời gian tương lai rồi gửi. Form giữ dữ liệu khi có lỗi; khi thành công hiển thị mã yêu cầu.
2. Admin đăng nhập, mở **Duyệt doanh nghiệp online** hoặc bấm thông báo mới. Xem chi tiết, nhập lý do, chọn duyệt/từ chối. Chấp thuận mới tạo đợt khám; gửi lại quyết định sẽ bị chặn. Doanh nghiệp cùng mã số thuế được đối chiếu tên/trạng thái, không ghi đè thông tin cũ.
3. Ở nhân sự/bệnh nhân, sửa trạng thái thành **Vô hiệu hóa**, nhập **Ghi chú vô hiệu hóa tài khoản**, xác nhận. Xem ghi chú trong chi tiết nhật ký ACCOUNT_UPDATE.
4. Ở **Quản lý gói khám doanh nghiệp**, nút sửa chỉ bật trước giờ bắt đầu khám; hết hạn vẫn xem chi tiết được.

Migration `0007_company_online` đã áp dụng lên CSDL mẫu, có bản sao lưu `.qa-admin.local/before-company-online-*.db`. Không thêm dependency. Khởi chạy bằng `node dev.mjs` tại gốc repo; máy khác cần chạy `..\.venv\Scripts\python.exe -m alembic upgrade head` từ `backend/` trước.

Kiểm chứng phần tiếp nối: **74 test backend, 69 test frontend đạt**; Ruff kiểm tra/format các file backend liên quan và ESLint/build frontend đạt. Chrome kiểm tra gửi online, mã biên nhận, Admin từ chối kèm lý do và nút sửa đợt đã khóa trên dữ liệu thật của CSDL mẫu. Yêu cầu QA đã từ chối, không để đợt khám QA mới. Kiểm tra kiểu toàn backend chưa sạch: lệnh mypy mặc định báo module trùng; dùng `--explicit-package-bases` còn lỗi cũ ở security, base/queue repository, visit/route/service-order và main. Không thêm thư viện hoặc bỏ qua lỗi để làm sạch giả.

File phần tiếp nối:
- Backend: `app/models/customer.py`, `app/models/__init__.py`, `alembic/versions/0007_company_online_requests.py`, `app/schemas/admin.py`, `app/repositories/company_online_repository.py`, `app/repositories/admin_repository.py`, `app/repositories/notification_repository.py`, `app/services/company_online_service.py`, `app/services/admin_service.py`, `app/api/v1/company_online_router.py`, `app/api/v1/admin_router.py`, `app/api/v1/api.py`, `generate_admin_types.py`, `tests/test_company_online.py`.
- Frontend: `src/components/CompanyOnlineRegistration.tsx`, `src/components/CompanyOnlineRegistration.test.tsx`, `src/components/AdminUI.tsx`, `src/components/AdminEditor.tsx`, `src/components/AdminRecordTable.tsx`, `src/components/AdminNotifications.tsx`, `src/pages/AdminLogin.tsx`, `src/pages/AdminRecords.tsx`, `src/AdminApp.tsx`, `src/utils/adminResources.ts`, `src/types/admin-api.ts`.
- Tài liệu: `docs/ADMIN.md`, `docs/DOMAIN_RULES.md`.

Lệnh regression đầy đủ của phần tiếp nối (từ backend):
```powershell
..\.venv\Scripts\python.exe -m pytest tests/test_company_online.py tests/test_admin_december.py tests/test_admin.py tests/test_admin_company.py tests/test_admin_revision.py -q
```


File sửa: `backend/app/services/admin_service.py`, `backend/app/schemas/admin.py`, `backend/tests/test_admin.py`, `backend/tests/test_admin_company.py`, `backend/tests/test_admin_december.py`, `frontend/web-staff/src/components/AdminDashboardCharts.tsx`, `frontend/web-staff/src/utils/adminResources.ts`, `frontend/web-staff/src/admin-polish.css`, `frontend/web-staff/src/pages/Admin.test.tsx`, `docs/DOMAIN_RULES.md`, `docs/ADMIN.md`.

Kiểm tra:
```powershell
# backend/
..\.venv\Scripts\python.exe -m pytest tests/test_admin_december.py tests/test_admin.py tests/test_admin_company.py -q
..\.venv\Scripts\python.exe -m ruff check app/services/admin_service.py app/schemas/admin.py tests/test_admin_december.py tests/test_admin.py tests/test_admin_company.py
# frontend/web-staff/
npm.cmd run lint
npm.cmd run build
npm.cmd test -- --run
```

# Phân hệ quản trị Smart OPD

Trang đăng nhập chung ở `/`; sau đăng nhập hệ thống hiển thị giao diện đúng vai trò. Stack hiện có: React/TypeScript, FastAPI, SQLAlchemy và Alembic. Dữ liệu chỉ dùng cho demo.

## Đăng nhập chung và hồ sơ cá nhân — chốt lại ngày 30/11/2026

Chỉ sử dụng **http://127.0.0.1:5173/** cho Admin, bác sĩ, điều phối viên và bệnh nhân. Bỏ các nút chọn cổng; các URL cũ như `/doctor`, `/coordinator`, `/patient`, `/staff-profile`, `/account-test`, `/admin` đều trở về trang chung. Backend trả vai trò sau xác thực, frontend chọn đúng màn hình. Nhân viên/bệnh nhân không gọi API dashboard, thông báo hay WebSocket của Admin.

Dùng trường **Tên đăng nhập** hiện có của từng tài khoản, không dùng mã BS/DPS/ID thay cho tên đăng nhập. Đã đối chiếu toàn bộ **692 tài khoản mẫu** bác sĩ/điều phối viên/bệnh nhân: tên đăng nhập duy nhất, mật khẩu đúng theo yêu cầu trong hội thoại. Không ghi mật khẩu vào source. Tài khoản không ACTIVE vẫn bị backend từ chối; thông báo vô hiệu hóa xuất hiện khi tài khoản bị Admin khóa. Tên đăng nhập/mật khẩu nhập sai có thông báo riêng, không bị gán nhầm là khóa tài khoản. Admin giữ mật khẩu hiện có.

Bác sĩ/điều phối viên đăng nhập → Trang chủ → **Thông tin cá nhân** (chỉ xem) → **Chỉnh sửa thông tin** → **Gửi yêu cầu duyệt**. Có nút hủy để bỏ nội dung đang nhập. Thông tin đang dùng và nội dung đề nghị hiển thị riêng; chưa duyệt thì hồ sơ cũ giữ nguyên. Khi có PENDING, không gửi yêu cầu thứ hai. Admin nhận thông báo và xử lý ở **Duyệt thay đổi hồ sơ**:

- Duyệt: áp dụng dữ liệu mới, thu hồi phiên cũ theo nghiệp vụ hiện có; đăng nhập lại để thấy thông tin mới.
- Không duyệt: giữ nguyên dữ liệu cũ; lịch sử hiển thị kết quả và lý do. Quay lại tab nhân viên hoặc bấm Làm mới để xem kết quả.

Bệnh nhân xem thông tin tài khoản của chính mình. Để thử khóa/mở, dùng Admin ở tab khác; sau khi khóa, quay lại tab tài khoản hoặc bấm Làm mới để xác thực lại. Phiên bị thu hồi trở về trang đăng nhập chung. Mở lại tài khoản cần đăng nhập mới.

Kiểm tra: frontend 63 test, TypeScript, ESLint và build đạt; Chrome dùng API thật đã thử đăng nhập cả ba vai trò, hồ sơ chỉ xem/chỉnh sửa/gửi, duyệt bác sĩ và từ chối điều phối viên, khóa/mở và đăng nhập lại. Thông tin liên hệ mẫu được khôi phục sau kiểm thử; không còn yêu cầu kiểm thử đang chờ duyệt.

File sửa đợt thống nhất đăng nhập: `frontend/web-staff/src/main.tsx`, `AdminApp.tsx`, `pages/AdminLogin.tsx`, `pages/StaffProfile.tsx`, `pages/AccountAccessTest.tsx`, `utils/adminApi.ts`, `utils/adminResources.ts`, `admin-polish.css`; các test `pages/RolePortals.test.tsx`, `pages/Admin.test.tsx`, `pages/AdminCrossfilter.test.tsx`, `components/RoomAssignment.test.tsx`. Xóa component chọn cổng `components/PortalLinks.tsx`. Tài liệu: `docs/ADMIN.md`. Không đổi schema, quyền hoặc API backend trong đợt này.

Lệnh kiểm thử: tại `frontend/web-staff`, `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test`, `npm.cmd run build`; tại `backend`, `..\.venv\Scripts\python.exe -m pytest tests/test_admin_revision.py tests/test_admin_crossfilter.py tests/test_admin_final_workflows.py -q`.

Việc đặt mật khẩu mẫu ở lượt trước dùng `seed/reset_demo_passwords.py`, giữ trạng thái/quyền và thu hồi phiên cũ, có audit. Backup trước khi đặt mật khẩu nằm tại `.qa-admin.local/before-role-password-reset-*.db`.

## Mã ngắn, CSV doanh nghiệp và đăng nhập — cập nhật tiếp 27/11/2026

- Đã được người dùng duyệt migration `0006_display_codes`: cột `display_code` riêng, duy nhất, bắt buộc; lượt khám `LK000001…`, ràng buộc `RB001…`. Backfill theo thứ tự ổn định, cấp số mới trong transaction. UUID và `visit_code`/`code` cũ giữ nguyên. Danh sách, chi tiết, quyết định và CSV sử dụng mã ngắn; tìm kiếm chấp nhận cả mã ngắn và mã cũ.
- Đã sao lưu trước migration. So sánh toàn bộ cột cũ với backup: 2.215 lượt, 78 ràng buộc, 2.208 quyết định và 953 nhật ký cũ không bị sửa; kiểm tra khóa ngoại đạt.
- CSV doanh nghiệp: cấu trúc cũ có dòng metadata, dữ liệu và tổng hợp khác số cột, cùng chỉ thị `sep=,` không thuộc CSV chuẩn. Bản mới dùng một dòng tiêu đề, 17 cột thống nhất, UTF-8 BOM/CRLF, escape dấu phẩy/dấu nháy/xuống dòng và chặn ô công thức. Các cột tổng hợp lặp theo phạm vi báo cáo, **không cộng lại các cột tổng hợp giữa các dòng**. File không có lượt chỉ gồm tiêu đề. Giữ tên file có ngày giờ tải theo Asia/Ho_Chi_Minh. Chưa có thông báo lỗi cụ thể từ phần mềm người dùng; không khẳng định đã tái hiện lỗi Excel của họ.
- Kiểm tra trình duyệt đã tải `smart-opd-doanh-nghiep_2026-11-27_21-17-50.csv` (120.879 byte), đọc lại đủ 171 lượt/17 cột. Không có Excel trên máy kiểm thử nên chưa xác nhận mở trực tiếp bằng Excel; cần tải lại file mới.
- Nhật ký: đổi `actor_id_code` thành “Mã người thực hiện”, hiển thị thao tác/người/đối tượng ở mục Nội dung khi lịch sử không có dữ liệu trước-sau; ghi rõ giới hạn dữ liệu cũ. Không tạo giá trị lịch sử giả. Ẩn `constraint_id` nội bộ trong chi tiết ràng buộc.
- Cấu hình chỉ hiển thị các tham số đã thống nhất; backend vẫn từ chối sửa tham số chờ chốt.
- Trang `/staff-profile` chỉ dành bác sĩ/điều phối viên. Nếu nhập Admin/bệnh nhân, hiện hướng dẫn và không gọi API hồ sơ nhân viên. Trang `/account-test` dùng để thử khóa/mở cho cả ba vai trò; `/admin` dùng tài khoản Admin. Ba tài khoản đã xác nhận đăng nhập API thật thành công, mật khẩu cung cấp riêng trong hội thoại.
- `seed/admin_decision_examples.py` thêm 12 lượt mẫu hoàn thành với người xác nhận khác nhau; sao chép thứ tự dịch vụ của lộ trình mẫu đã có, không sửa quyết định/lượt khám cũ. Chạy lại không thêm trùng.

File thay đổi trong đợt này:

- Backend: `alembic/versions/0006_display_codes.py`; `app/core/public_codes.py`; `app/models/visit.py`, `package.py`; `app/repositories/admin_repository.py`; `app/services/admin_service.py`.
- Frontend: `src/components/AdminRecordTable.tsx`, `AdminJourneyDetail.tsx`; `src/pages/AdminRecords.tsx`, `AdminSettings.tsx`, `StaffProfile.tsx`; `src/utils/adminResources.ts`.
- Seed: `seed/access_test_accounts.py`, `seed/admin_decision_examples.py`.
- Test: `backend/tests/test_display_codes.py`, `test_admin_company.py`, `test_admin_final_workflows.py`, `test_account_names.py`, `test_admin_crossfilter.py`, `test_admin_revision.py`; `frontend/web-staff/src/pages/Admin.test.tsx`.
- Tài liệu: `docs/ADMIN.md`, `docs/DOMAIN_RULES.md`.

Kết quả cuối: toàn bộ backend **136 test đạt** (gồm CLI seed, 711,83 giây); nhóm `test_display_codes.py` chạy riêng sau khi thêm test bảo toàn lịch sử: **3 test đạt**. Frontend **58 test đạt**; lint, TypeScript, build và Ruff/format các file sửa đạt. Chrome kiểm tra mã ngắn, nhật ký, tìm kiếm, phân công và tải CSV thật đạt. Cả BS29/DPS19/ID644 đã qua API thật: đăng nhập → khóa → 403, token cũ 401 → mở lại → đăng nhập thành công; hiện cả ba ACTIVE.

Lệnh kiểm tra: tại `backend`, chạy `..\.venv\Scripts\python.exe -m pytest -q`; tại `frontend/web-staff`, chạy `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test`, `npm.cmd run build`. Kiểm tra mypy các file Admin còn báo 24 lỗi sẵn có trong `security.py` (thiếu stub jose), `queue_repository.py` và `queue_service.py`; chưa đổi thư viện hoặc che lỗi.

## Tài khoản thử, CSV Excel, tìm tên và phân công — 27/11/2026

### Thao tác sử dụng

- Trang thử đăng nhập dành cho cả bác sĩ/bệnh nhân: `http://127.0.0.1:5173/account-test`. Ba tài khoản thử: `bs.nguyen.minh.an.test`, `bn.tran.an.binh.test` và `dps.le.minh.khang.test`; mật khẩu được gửi riêng trong hội thoại, không đưa vào source. Hiện cả ba đang ACTIVE. Admin khóa/mở ở Nhân sự bệnh viện hoặc Tài khoản bệnh nhân. Có thể mở trang thử ở tab khác để giữ phiên Admin.
- Đã kiểm tra bằng API thật: đăng nhập thành công → khóa → đăng nhập trả 403 với thông báo tiếng Việt → token cũ trả 401 → mở lại → đăng nhập thành công nhưng token cũ vẫn bị thu hồi. Tài khoản thử không có quyền quản trị.
- Quyết định lộ trình: tìm **mã lượt**, **tên/mã bệnh nhân**, **tên/mã/tên đăng nhập người quyết định**. “An” và “AN bình” hiện trả kết quả (người quyết định An Bình xuất hiện trong nhiều lượt mẫu). Trước sửa API chỉ tìm mã lượt.
- Điểm dịch vụ: bấm **Phân công nhân sự** ở dòng phòng để mở hộp thoại riêng. Xem nhân sự hiện tại, chọn nhóm **Bác sĩ đủ điều kiện** hoặc **Điều phối viên**, tìm tên/mã, xem phòng cũ → phòng mới, nhập lý do và xác nhận. Danh sách có phân trang, làm mới nhân sự sau lưu. Backend giữ nguyên kiểm tra bằng cấp/lịch chưa xử lý của bác sĩ; không cho thao tác phân công tự mở lại nhân sự đang bị khóa. Lý do được ghi cùng audit cập nhật.
- Xuất CSV: file có UTF-8 BOM; báo cáo doanh nghiệp đã được chuẩn hóa lại theo cập nhật bên trên, không còn dòng `sep=,`, giữ xuống dòng CRLF và bảo vệ ô công thức. Tên tải xuống gồm ngày/giờ `Asia/Ho_Chi_Minh`: `smart-opd-dashboard_YYYY-MM-DD_HH-mm-ss.csv` hoặc `smart-opd-doanh-nghiep_YYYY-MM-DD_HH-mm-ss.csv`. Cần tải lại file mới; file đã tải trước sửa không tự thay đổi.
- Sửa thêm đường tải file: bỏ tham số ngày rỗng tránh HTTP 422, hiện lỗi cụ thể/hết phiên thay vì thông báo chung; gắn liên kết tải vào DOM và chỉ thu hồi URL sau khi trình duyệt đã bắt đầu tải. Chrome đã tải thật file `smart-opd-doanh-nghiep_2026-11-27_16-25-43.csv`, 101.394 byte. Máy kiểm thử không có Excel; đã xác nhận byte UTF-8 BOM, chỉ thị phân cột và nội dung bằng bộ đọc CSV, chưa mở trực tiếp trong Excel.

### Gói và ràng buộc bổ sung

Thêm 7 gói, đưa tổng số lên **19 gói**: tổng quát cơ bản, tiêu chuẩn, nam giới, nữ giới, người cao tuổi, kiểm tra gan–thận và khám định kỳ doanh nghiệp. Chi tiết liệt kê đúng dịch vụ/phòng của từng gói. Chỉ thêm danh mục, không sửa thành phần gói cũ đã có lượt khám.

Tên nhóm gói tham khảo danh mục công khai của [Vinmec](https://www.vinmec.com/vie/san-pham-dich-vu/dich-vu-suc-khoe-tong-quat) và [Tâm Anh](https://tamanhhospital.vn/goi-kham-suc-khoe-tong-quat/). Thành phần được giới hạn theo dịch vụ đang có trong Smart OPD; giá là số liệu mẫu, **không phải gói/bảng giá chính thức của hai bệnh viện**. Không gắn nhãn nội soi, sàng lọc ung thư hoặc tầm soát đột quỵ khi chưa có các dịch vụ tương ứng. Gói nữ hiện là khám tổng quát, chưa có phụ khoa.

Bổ sung **74 ràng buộc**, gồm 66 thành phần bắt buộc, 7 cấp độ phù hợp và 1 quan hệ gói tiêu chuẩn bao gồm dịch vụ gói cơ bản. Tổng hiện có **78 ràng buộc**; `validate_constraints` trả hợp lệ. Test xác nhận bỏ dịch vụ bắt buộc khỏi gói bị từ chối và rollback. Chạy lại seed tạo 0 gói/0 ràng buộc, giữ nguyên chỉnh sửa của Admin.

**Giới hạn còn lại:** đây là kiểm tra nhất quán cấu hình Admin. Chưa có mô hình điều kiện tuổi/giới/hôn nhân đầy đủ, và luồng sinh lộ trình/chỉ định chưa đọc toàn bộ bảng ràng buộc như đã ghi ở phần rà soát dưới. Việc có 78 dòng không chứng minh toàn bộ quy tắc y khoa hay tích hợp AI đã hoàn chỉnh. Không tự bổ sung chỉ định y khoa hoặc sửa schema để suy diễn các điều kiện chưa được đặc tả.

### File và kiểm thử đợt này

Kết quả cuối: **121 test backend, 57 test frontend đạt**; Ruff/format Python, ESLint, TypeScript và build frontend đạt. Chrome đã kiểm tra hộp thoại phân công riêng trên máy tính/390px, tìm “AN bình”, chi tiết gói nữ 10 dịch vụ và tải CSV thật. Nhóm CLI seed cũ không chạy lại trong đợt này; seed mở rộng mới có test riêng về lặp lại/bảo toàn chỉnh sửa và rollback ràng buộc.

- Backend: `app/repositories/admin_repository.py`, `app/services/admin_service.py`, `app/services/auth_service.py`, `tests/test_admin_final_workflows.py`.
- Frontend: `src/components/RoomAssignment.tsx` và `RoomAssignment.test.tsx` (mới), `AdminRecordTable.tsx`, `src/pages/AdminRecords.tsx`, `AccountAccessTest.tsx`, `src/utils/adminApi.ts`, `adminApi.test.ts`, `adminResources.ts`, `src/admin-polish.css`.
- Dữ liệu/tài liệu: `seed/admin_catalog_extension.json`, `seed/admin_catalog_extension.py`, `docs/ADMIN.md`.

Đã sao lưu CSDL trong `.qa-admin.local/before-admin-final-*.db` trước khi bổ sung. Kết quả kiểm tra API/file được lưu `.qa-admin.local/admin-final-acceptance.json`; ảnh Chrome `acceptance-*.png`, file tải thật trong `.qa-admin.local/downloads/`. Không lưu mật khẩu vào Git.

```powershell
# Từ gốc repo, máy khác cần có danh mục mẫu nền trước
cd backend
..\.venv\Scripts\python.exe ../seed/admin_catalog_extension.py
..\.venv\Scripts\python.exe -m pytest -q --ignore=tests/test_admin_seed_cli.py
..\.venv\Scripts\python.exe -m ruff check app/repositories/admin_repository.py app/services/admin_service.py app/services/auth_service.py tests/test_admin_final_workflows.py ../seed/admin_catalog_extension.py
cd ../frontend/web-staff
npm.cmd test
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run build
```

Kiểm tra mypy với `--explicit-package-bases` còn 25 lỗi ở các phần nền không sửa trong đợt này: kiểu generic ở `repositories/base.py`, kiểu ORM ở `queue_repository.py`/`queue_service.py` và thiếu stub `jose` ở `core/security.py`. Không đổi cấu hình để che lỗi hoặc thêm thư viện khi chưa được yêu cầu.

## Tối ưu lọc phòng, văn bằng và tra cứu — 27/11/2026

- **Chậm khi kết hợp điểm khám + khám cá nhân:** truy vấn `EXISTS` tương quan quét tiến độ theo phòng lặp lại cho từng lượt. Chuyển sang tập `visit_id` trong truy vấn con không tương quan, tận dụng chỉ mục phòng hiện có. Không JOIN nhân đôi lượt và không đổi dữ liệu/migration. Kết quả đếm của 14 phòng giữ nguyên; ví dụ Nội 1.504, Mắt 405, Xét nghiệm 1.322 lượt cá nhân trên CSDL mẫu hiện tại. Các trường hợp trước mất 2,7–4,7 giây nay khoảng 9–19 ms ở tầng service; Chrome đo request kết hợp qua Vite khoảng 59–61 ms. Đây là đo cục bộ, không phải cam kết tốc độ mọi môi trường.
- **Văn bằng:** gõ tên/mã chuyên ngành, kể cả không dấu, để hiện các lựa chọn từ danh mục CSDL. Chọn gợi ý cập nhật chuyên ngành và chỉ hiện loại bằng được cấu hình; đổi chuyên ngành xóa loại bằng cũ và đưa xác minh về chờ. Có gợi ý cách nhập số hiệu/cơ sở/căn cứ. Không tự điền bằng hay xác minh thay Admin.
- **Thoát form:** xác nhận bỏ thay đổi hiện ngay trong hộp thoại, thay cho cảnh báo ở cuối form dài. Bấm X/Hủy/Esc hoạt động cả khi văn bằng chưa nhập đủ; chọn tiếp tục giữ nguyên bản nháp, chọn bỏ mới đóng. Xử lý Escape trước hành vi đóng mặc định của trình duyệt. Giữ nguyên form ẩn khi xác nhận để không mất thông tin chuyên môn đang nhập.
- **Quyết định lộ trình:** hiển thị và tìm kiếm theo mã lượt đã có (`HOSP-DEMO-YYYYMMDD-NNN`) thay cho UUID, chi tiết cũng hiện mã này; sắp theo thời điểm quyết định mới nhất. Không đánh lại số, đổi khóa ngoại hoặc sửa lịch sử.
- **Nhật ký:** “Đối tượng” là nhóm dữ liệu (tài khoản, doanh nghiệp, dịch vụ…). “Bản ghi bị tác động” là mã/tên cụ thể của đối tượng bị thao tác; ví dụ `BS… · tên bác sĩ` hoặc mã và tên công ty. Nhãn được tra theo lô khi đọc; UUID gốc và nhật ký bất biến giữ nguyên. Nếu bản ghi không còn, hiện rõ thay vì đưa UUID khó hiểu.
- **Bảng ràng buộc:** thêm cột nguồn → quan hệ → đích bằng tên dịch vụ/gói. Dữ liệu mẫu hiện có 4 ràng buộc, kiểm tra trả `valid=true`, không có lỗi. Test bao phủ chu trình, mâu thuẫn phụ thuộc/loại trừ, thành phần gói và rollback khi lưu sai.

### Kết luận kiểm tra ràng buộc

Phần Admin kiểm tra tính nhất quán của các ràng buộc **ACTIVE + STRICT** và thành phần gói. Kết quả hợp lệ này **không có nghĩa toàn bộ luồng vận hành đã tuân thủ ràng buộc**: `RouteService.calculate_or_recalculate_route` hiện lấy các dịch vụ chưa hoàn thành để gửi AI mà chưa đọc bảng ràng buộc; endpoint `service_order_router.py` cũng chưa kiểm tra ràng buộc trước khi thêm chỉ định. Hai điểm này thuộc luồng vận hành, chưa được sửa trong đợt tối ưu/hiển thị Admin này. Chưa đủ cơ sở xác nhận toàn bộ cơ chế ràng buộc hoàn thiện 100%.

### File sửa trong đợt này

- `backend/app/repositories/admin_repository.py`
- `backend/tests/test_admin_filter_targets.py` (mới), `backend/tests/test_admin_revision.py`
- `frontend/web-staff/src/components/AdminEditor.tsx`, `AdminUI.tsx`, `DoctorCredentialsEditor.tsx`, `DoctorCredentialsEditor.test.tsx`, `AdminJourneyDetail.tsx`, `AdminRecordTable.tsx`
- `frontend/web-staff/src/pages/AdminRecords.tsx`, `src/utils/adminResources.ts`, `src/admin-polish.css`
- `docs/ADMIN.md`

### Kiểm thử

Kết quả cuối: **116 test backend và 53 test frontend đạt**; Ruff, kiểm tra định dạng Python, mypy file repository, ESLint, TypeScript và build frontend đạt. Không chạy lại nhóm CLI seed vì không sửa seed trong đợt này. Backend còn các cảnh báo deprecated thư viện hiện hữu, không có test lỗi.

Chrome dùng API/CSDL thật đã kiểm tra lọc phòng + cá nhân, gợi ý không dấu, đóng/tiếp tục form/Esc, mã lượt, tên bản ghi nhật ký và các cột ràng buộc. Không ghi hồ sơ nhân sự thử vào CSDL. Ảnh kiểm tra lưu tại `.qa-admin.local/final-*.png` (thư mục được Git bỏ qua).

Từ gốc repo:

```powershell
cd backend
..\.venv\Scripts\python.exe -m pytest -q --ignore=tests/test_admin_seed_cli.py
..\.venv\Scripts\python.exe -m ruff check app/repositories/admin_repository.py tests/test_admin_filter_targets.py tests/test_admin_revision.py
..\.venv\Scripts\python.exe -m ruff format --check app/repositories/admin_repository.py tests/test_admin_filter_targets.py tests/test_admin_revision.py
..\.venv\Scripts\python.exe -m mypy app/repositories/admin_repository.py
cd ../frontend/web-staff
npm.cmd test
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run build
```

## Sửa bộ lọc cá nhân và form nhân sự — 26/11/2026

- Nguyên nhân lọc cá nhân rỗng: giao diện vẫn gửi `company_id` của công ty đang chọn cùng `visit_kind=INDIVIDUAL`, tạo hai điều kiện loại trừ nhau. Chọn **Khám cá nhân** nay tự xóa công ty và khóa ô doanh nghiệp/nút xuất doanh nghiệp. Các bộ lọc phòng, ngày và trạng thái giữ nguyên; bảng về trang 1. Chuyển lại khám doanh nghiệp cho chọn công ty bình thường.
- Danh mục phòng/doanh nghiệp được tái sử dụng trong phiên để không tải lại khi mở các màn hình hoặc form. Cache được xóa sau lưu thành công, khi đổi phiên, nhận sự kiện WebSocket/kết nối lại hoặc quay lại cửa sổ. Request cũ không được ghi lại cache sau khi đã bị xóa; request kiểm tra phòng cũ được hủy khi bản nháp bằng cấp thay đổi. Dữ liệu lượt khám vẫn truy vấn theo đúng bộ lọc, không cache bảng.
- **Bằng cấp bác sĩ đã có**: dùng **Thêm văn bằng** để nhập chuyên ngành, loại bằng, số hiệu, cơ sở đào tạo, năm, trạng thái/căn cứ xác minh; có giấy phép và phạm vi hành nghề riêng. Đưa **Điểm phụ trách** xuống sau hồ sơ chuyên môn. Khi chưa có phòng hợp lệ, hiện rõ lý do và lựa chọn **Chưa phân công phòng**. Bác sĩ chỉ chọn phòng backend xác định đủ điều kiện; điều phối viên chọn các phòng hoạt động. Chuyển vai trò trong form tạo mới xóa phân công và trạng thái tải chuyên môn cũ để không bị kẹt nút lưu.
- Trang duyệt hồ sơ ẩn người duyệt và bỏ dòng “Hồ sơ đang dùng giữ nguyên cho tới khi Admin duyệt…” ở phần tóm tắt/form duyệt. Nhật ký người duyệt trong CSDL vẫn giữ nguyên.
- Kiểm chứng: 51 test UI đạt; ESLint, TypeScript và build đạt. Chrome với API/CSDL thật đã chuyển Sao Mai → khám cá nhân và nhận đúng bệnh nhân; request lọc cá nhân khoảng 10 ms, các request danh sách khác 7–22 ms trong lần đo tại máy. Đã kiểm tra form bác sĩ/điều phối viên, màn hình duyệt ở 390px và không có lỗi JavaScript. Không thay đổi backend/schema/dữ liệu trong đợt này.

File sửa: `frontend/web-staff/src/pages/AdminRecords.tsx`, `AdminCrossfilter.test.tsx`, `src/components/AdminEditor.tsx`, `DoctorCredentialsEditor.tsx`, `DoctorCredentialsEditor.test.tsx`, `src/utils/adminApi.ts`, `adminApi.test.ts` (mới), `adminResources.ts`, `src/AdminApp.tsx`, `docs/ADMIN.md`.

Chạy kiểm tra từ `frontend/web-staff`: `npm.cmd test`, `npm.cmd run lint`, `npm.cmd run build`.

## Cập nhật doanh nghiệp, lượt khám và tốc độ tải — 26/11/2026

### Nguyên nhân đã xác định

- Form danh mục dùng điều kiện hiển thị `phone_number` dành cho PATIENT cho cả doanh nghiệp: số điện thoại bị ẩn và không gửi khi lưu. DTO cũ mặc định trường thiếu thành `None`, có thể làm mất số liên hệ cũ khi sửa trường khác. Không phát hiện toàn bộ input doanh nghiệp bị `readOnly`; mã doanh nghiệp trước đây còn cho sửa tự do.
- Form/API cũ thiếu xác nhận điều chỉnh mã số thuế, lý do đổi trạng thái, kiểm tra trùng mã số thuế và thông báo lỗi cụ thể theo trường. Dữ liệu `DEMO-TAX-*` là dữ liệu mẫu chưa chuẩn hóa; validation cũ chỉ kiểm tra độ dài. Không kết luận `example.invalid` tự gây lỗi ở trình duyệt; email demo đã được chuẩn hóa về `example.com`.
- Bảng lượt khám rộng làm nút xem ở cột cuối nằm ngoài phần đang nhìn thấy. CSDL có 43 lượt đang thực hiện nhưng chưa có lượt đã hủy.
- Lượt khám thiếu chỉ mục ngày/trạng thái/doanh nghiệp; tra tên và mã bệnh nhân đang thực hiện hai truy vấn riêng. Khi đổi bộ lọc nhanh, request danh sách cũ vẫn chạy dù đã bị bỏ kết quả. Backend đang chạy cũng giữ API cũ; đã khởi động lại và đối chiếu OpenAPI thực tế.

### Hành vi mới

- Doanh nghiệp dùng form riêng, hiện đầy đủ tên, mã số thuế, người liên hệ, điện thoại, email, địa chỉ và trạng thái. Mã doanh nghiệp chỉ đọc khi sửa; API từ chối đổi mã/ID. Sửa mã số thuế cần mã cũ đối chiếu, lý do và xác nhận cùng pháp nhân; kiểm tra trùng ở service và chỉ mục UNIQUE. Đây là xác nhận của Admin dựa trên hồ sơ đối chiếu, chưa tích hợp tra cứu pháp nhân bên ngoài.
- Mã số thuế được kiểm tra định dạng 10 chữ số hoặc 10 chữ số kèm `-` và 3 chữ số chi nhánh. Không bỏ validation để chấp nhận `DEMO-TAX-*`. Email/điện thoại được kiểm tra cả hai phía. Khi lỗi, giữ bản nháp và hiển thị lỗi theo trường; đang lưu khóa nút và chặn double submit. Chưa thay đổi dữ liệu thì nút lưu không hoạt động. Lưu thành công đóng modal và tải lại danh sách tại chỗ.
- Đổi trạng thái cần modal xác nhận và lý do; lưu người thực hiện, UTC, trạng thái trước/sau vào nhật ký bất biến. Ngừng hoạt động chặn tạo đăng ký/đợt khám mới; không hủy hoặc đổi liên kết các đợt đang có. Vẫn cho sửa đợt hiện hữu của chính doanh nghiệp. Có thể kích hoạt lại; không thêm xóa cứng.
- Bấm **mã lượt khám** hoặc nút mắt để xem bệnh nhân, bác sĩ, mã, khoa/phòng, dịch vụ, thời điểm bắt đầu/hoàn thành và lộ trình. Cột thao tác cố định bên phải trên máy tính. Chi tiết hiện rõ khám cá nhân/doanh nghiệp và trạng thái đã hủy; trường chưa ghi nhận có thông báo rõ.
- Ẩn **Mã nhân viên** khỏi form tạo/sửa và chi tiết nhân sự; dùng mã tài khoản BS/DPS ổn định. Dữ liệu mã nhân viên cũ trong CSDL vẫn giữ nguyên. Đổi 23 tên nhân sự seed dạng tên phòng thành tên người; tên đăng nhập và mật khẩu không đổi.
- Bổ sung mô tả 18 dịch vụ. Chuẩn hóa 6 doanh nghiệp demo và thêm 7 lượt đã hủy độc lập (6 hợp đồng doanh nghiệp và 1 cá nhân), có audit/lý do; không sửa trạng thái lượt cũ. Script cập nhật lại trả 0 thay đổi.
- Lọc **Hình thức khám** hoặc **Doanh nghiệp**, rồi bấm **Tải báo cáo doanh nghiệp**. CSV UTF-8 BOM gồm đủ trang theo bộ lọc, tên/mã người khám, gói, dịch vụ/khoa, trạng thái/mốc hoàn thành, tổng lượt và số người không trùng. Đã kiểm tra file thật [báo cáo Sao Mai](../.qa-admin.local/company-report-sao-mai.csv), 171 lượt tại thời điểm kiểm tra. Không tự gửi báo cáo ra ngoài.
- **Chưa có dữ liệu kết luận sức khỏe/xét nghiệm tổng hợp trong hệ thống.** File xuất phản ánh tiếp nhận và tiến độ đã lưu, không tự tạo chẩn đoán hoặc phân loại sức khỏe.

### Tốc độ và bảo toàn dữ liệu

Thêm chỉ mục truy vấn lượt khám; gộp tra tên/mã thành một truy vấn; gộp request danh mục đồng thời; hủy request danh sách cũ khi chuyển bộ lọc/trang. Đo qua Vite proxy trên máy cục bộ sau khởi động: danh sách lượt 7–11 ms, doanh nghiệp 4–68 ms, dashboard 42–93 ms (3 lần đo, gồm lần đầu); Chrome ghi nhận dashboard 88 ms. Trước sửa đo dashboard 182–201 ms. Đây là số đo cục bộ, không phải cam kết cho mạng hoặc dữ liệu lớn hơn.

Đã sao lưu `.qa-admin.local/before-company-refinement-20261126T150219Z.db` trước migration/seed. So sánh sau cập nhật: mật khẩu, tên đăng nhập, mã tài khoản, phân công, trạng thái khóa, toàn bộ lượt khám cũ và đăng ký doanh nghiệp đều giữ nguyên. Thử sửa tên/điện thoại trên trình duyệt đã lưu thành công rồi trả lại giá trị ban đầu bằng API; nhật ký kiểm thử vẫn giữ nguyên.

### Chạy và kiểm thử

Máy hiện tại đã áp migration `0005_company_indexes`, cập nhật seed và chạy backend mới. Trên máy khác, từ gốc repo:

```powershell
cd backend
..\.venv\Scripts\python.exe -m alembic upgrade head
..\.venv\Scripts\python.exe ../seed/admin_refinements.py
..\.venv\Scripts\python.exe -m pytest -q --ignore=tests/test_admin_seed_cli.py
..\.venv\Scripts\python.exe -m pytest -q tests/test_admin_seed_cli.py -k "not reseeding_preserves"
cd ../frontend/web-staff
npm.cmd test
npm.cmd run lint
npm.cmd run build
cd ../..
npm.cmd run dev
```

Kết quả: 114 test backend chính và 10 test CLI nhẹ đạt (2 ca seed toàn bộ dữ liệu lớn không chạy lại); 44 test UI đạt. Ruff, mypy các file Python sửa, ESLint, TypeScript/build và `alembic check` đạt. Chrome thật ở 1440px/390px đã kiểm tra mở lượt đang thực hiện/đã hủy, sửa và mở lại doanh nghiệp, modal xác nhận, nhân sự không có mã dư; không lỗi JavaScript/tràn ngang. Ảnh `.qa-admin.local/company-fix-*.png` được Git bỏ qua. Kiểm thử CSV 105 lượt xác nhận đủ phân trang, tiếng Việt, BOM, tổng số và không lẫn công ty/cá nhân khác.

### File sửa trong đợt này

- Backend: `app/schemas/admin.py`, `app/services/admin_service.py`, `app/repositories/admin_repository.py`, `app/models/customer.py`, `app/models/visit.py`, `alembic/versions/0005_company_validation_visit_indexes.py` (mới), `tests/test_admin_company.py` (mới), `tests/test_admin.py` (chuẩn hóa dữ liệu test).
- Frontend: `src/components/AdminCompanyEditor.tsx` và `AdminCompanyEditor.test.tsx` (mới), `AdminEditor.tsx`, `AdminRecordTable.tsx`, `AdminJourneyDetail.tsx`, `src/pages/AdminRecords.tsx`, `Admin.test.tsx`, `src/utils/adminApi.ts`, `adminResources.ts`, `src/types/admin-api.ts` (sinh từ OpenAPI), `src/admin-polish.css`.
- Seed/tài liệu: `seed/admin_refinements.py` (mới), `seed/admin_hospital_data.json`, `seed/staffing_catalog.json`, `seed/staffing_demo.py`, `docs/DOMAIN_RULES.md`, `docs/ADMIN.md`.

## Điều chỉnh tiếp ngày 26/11/2026: thông báo và tên đăng nhập

- Bỏ dòng “Chọn cột ngày để lọc số liệu trên dashboard.”; tương tác lọc ngày giữ nguyên.
- Thông báo chỉ hiện nội dung và thời gian. Bấm trực tiếp thông báo yêu cầu hồ sơ để mở **Duyệt thay đổi hồ sơ**, lọc chờ duyệt và tự đánh dấu đã đọc. Không còn hai nút hành động riêng; chỉ hiện phân trang khi có hơn một trang.
- Đã đổi 689 tên đăng nhập trong CSDL mẫu: 643 bệnh nhân, 28 bác sĩ, 18 điều phối viên. Tên theo họ tên không dấu, nối bằng dấu chấm; trùng tên thêm `.2`, `.3`… Ví dụ Minh An → `minh.an`, Ngọc Lam → `ngoc.lam`, An Bình → `an.binh`. Mật khẩu, mã tài khoản, họ tên, vai trò, phòng và trạng thái khóa giữ nguyên. Admin giữ tên đăng nhập hiện tại.
- Danh sách đối chiếu tên cũ/mới: [account-usernames-20261126T102305Z.csv](../.qa-admin.local/account-usernames-20261126T102305Z.csv). File chỉ ở máy cục bộ, được Git bỏ qua. Bản sao CSDL trước đổi nằm cùng thư mục. Đăng nhập bằng tên mới và mật khẩu cũ.
- Tài khoản thử khóa: bác sĩ `mau.kiem.thu.khoa`, bệnh nhân `mau.kiem.thu.khoa.2`; file `.qa-admin.local/access-test-accounts.json` đã cập nhật tên mới. Các script seed nhận diện tài khoản đã đổi tên qua nhật ký bất biến, tránh tạo trùng hoặc mở lại tài khoản khóa.
- Trên CSDL mẫu khác, chạy từ `backend`: `..\.venv\Scripts\python.exe ../seed/account_names.py`. Script không đổi thêm khi chạy lại; mỗi lần có thay đổi xuất CSV đối chiếu vào `.qa-admin.local`.

Kiểm tra đợt này: 7 test đổi tên/seed nhân sự và 10 test CLI nhẹ đạt; 38 test UI đạt; Ruff, mypy, ESLint, TypeScript và build đạt. Chrome thật ở 1440px/390px xác nhận bỏ dòng hướng dẫn, thông báo gọn và bấm chuyển đúng trang duyệt, không tràn ngang hay lỗi JavaScript. Hai tài khoản thử đăng nhập thành công bằng tên mới. Đã đối chiếu các trường cần giữ nguyên với bản sao CSDL trước đổi.

File sửa trong đợt này: `frontend/web-staff/src/pages/AdminDashboard.tsx`, `components/AdminNotifications.tsx`, `pages/AdminCrossfilter.test.tsx`, `pages/AdminRecords.tsx`, `utils/adminResources.ts`, `admin-polish.css`; `seed/account_names.py` (mới), `seed/admin_demo.py`, `seed/staffing_demo.py`, `seed/access_test_accounts.py`; `backend/tests/test_account_names.py` (mới); `docs/ADMIN.md`.

```powershell
cd backend
..\.venv\Scripts\python.exe -m pytest -q tests/test_account_names.py
cd ../frontend/web-staff
npm.cmd test
npm.cmd run lint
npm.cmd run build
```

## Cập nhật 26/11/2026: Dashboard tương tác, thông báo và doanh nghiệp

- Click cột **Lượt khám** hoặc **Đã hoàn thành** của một ngày để lọc chung KPI, trạng thái, tỷ lệ hoàn thành, thời gian chờ, thống kê phòng và bảng lượt khám ngay dưới dashboard. Cột được chọn có viền/nền, các ngày khác mờ đi nhưng vẫn chọn được. Enter/Space cũng hoạt động.
- Click lại ngày đó hoặc **Xóa bộ lọc ngày** để trở về khoảng gốc. Lọc phòng và trạng thái được giữ nguyên. Thay bộ lọc đưa bảng về trang đầu. Khi đang tải, dữ liệu chi tiết cũ được ẩn; biểu đồ toàn kỳ vẫn cho chuyển ngày. Request cũ bị hủy và có kiểm tra thứ tự phản hồi.
- API `/admin/dashboard-stats` nhận thêm `selected_date`, `status`, `page`, `page_size`; trả cả trang `visits` cùng thống kê. Biểu đồ `trend` giữ khoảng gốc. Tất cả chỉ số lượt khám dùng ngày tiếp nhận theo `Asia/Ho_Chi_Minh`, kể cả dịch vụ hoàn thành sang ngày khác. Nhân sự hoạt động và hồ sơ chờ duyệt vẫn là tình trạng quản trị hiện tại, có nhãn riêng.
- Chuông trên thanh đầu trang hiển thị thông báo từ yêu cầu sửa hồ sơ thật, số chưa đọc và thời gian. Bấm thông báo để đánh dấu đọc và mở trang duyệt. Trạng thái đọc lưu ở CSDL theo từng người nhận. App dùng chung một kết nối WebSocket cho dashboard và chuông. Không thêm nhà cung cấp thông báo ngoài hệ thống.
- Chi tiết tài khoản ẩn UUID nội bộ, giữ mã công khai BS…/DPS…/ID…; bệnh nhân không hiển thị mã nhân viên. UUID và dữ liệu cũ không bị đổi.
- Chi tiết gói có phần giới thiệu, giá, đối tượng, số dịch vụ và thẻ từng dịch vụ/phòng trong đúng gói. Lộ trình trình bày theo các bước dọc, có thời điểm vào hàng, bắt đầu và hoàn thành thật; chưa hoàn thành thì ghi rõ.
- Theo dõi lượt khám có nhãn **Khám theo doanh nghiệp**, tên doanh nghiệp, bộ lọc hình thức/doanh nghiệp/ngày. Chọn doanh nghiệp rồi **Tải báo cáo doanh nghiệp** để lấy CSV UTF-8 mở bằng Excel, gồm toàn bộ trang theo bộ lọc, mã/tên bệnh nhân, gói, trạng thái, số dịch vụ hoàn thành và chi tiết dịch vụ/khoa/thời gian. **Đây là báo cáo tiếp nhận và tiến độ khám, chưa phải báo cáo kết luận sức khỏe** vì hệ thống chưa lưu kết quả đó. Không tự gửi báo cáo.

### Tài khoản thử vô hiệu hóa

Đã tạo hai tài khoản thử với định danh seed ban đầu `doctor-lock-test` và `patient-lock-test`, hiện đều ACTIVE. Tên đăng nhập hiện tại đã đổi như mục cập nhật phía trên. Mật khẩu ngẫu nhiên nằm trong file cục bộ **`.qa-admin.local/access-test-accounts.json`**, được Git bỏ qua, không nằm trong source. Mở `http://127.0.0.1:5173/account-test` để thử đăng nhập. Trong tab Admin, khóa tài khoản rồi thử đăng nhập/kiểm tra phiên; mở lại thì đăng nhập mới, token cũ vẫn bị thu hồi. Trang thử không cấp quyền nghiệp vụ mới. Tài khoản bác sĩ này chỉ dùng thử đăng nhập/khóa, chưa được xác minh chuyên môn hay phân công phòng.

Một yêu cầu sửa hồ sơ mẫu của bác sĩ thử khóa (mã BS28) đã được gửi qua API thật và để chờ duyệt, giúp xem ngay chuông thông báo. Có thể duyệt hoặc từ chối trong Admin. Trên máy khác, chạy từ `backend`: `..\.venv\Scripts\python.exe ../seed/access_test_accounts.py`, nhập mật khẩu mẫu ít nhất 12 ký tự. Script không đổi mật khẩu, trạng thái hoặc tạo trùng tài khoản cũ.

### Kiểm thử và chạy

Đã kiểm tra 98 test backend (không chạy lại 12 test CLI/seed dữ liệu lớn không thuộc thay đổi này), 38 test giao diện; ESLint, TypeScript, Ruff, mypy 8 file Python và build Vite. API/CSDL cục bộ thật đã kiểm tra chọn ngày, giữ 30 ngày biểu đồ, xuất doanh nghiệp, thông báo và khóa/mở cả hai vai trò. Chrome thật ở 1440px và 390px đã kiểm tra cột ngày, KPI/bảng đồng bộ, bỏ chọn, bấm nhanh nhiều ngày, chuông, gói khám và mốc thời gian lộ trình; không thấy tràn ngang trang hay ngoại lệ JavaScript. Ảnh nằm trong `.qa-admin.local/crossfilter-*.png`, không đưa vào Git. Bước Chrome đã chạy sau khi hệ thống duyệt tự động được đặt lại hạn mức.

```powershell
# Thư mục gốc: chạy backend + giao diện, không cần seed lại
npm.cmd run dev
# Kiểm thử backend
cd backend
..\.venv\Scripts\python.exe -m pytest -q --ignore=tests/test_admin_seed_cli.py
# Kiểm thử giao diện
cd ../frontend/web-staff
npm.cmd test
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run build
```

Nếu đang chạy server cũ, dừng bằng Ctrl+C rồi chạy lại lệnh dev để nhận API mới. Không thêm dependency hoặc migration trong đợt này; bảng thông báo đã tồn tại.

### File thay đổi trong đợt này

- Backend: `app/api/v1/admin_router.py`, `app/schemas/admin.py`, `app/repositories/admin_repository.py`, `app/repositories/notification_repository.py` (mới), `app/services/admin_service.py`, `app/services/profile_service.py`, `app/services/notification_service.py` (mới), `tests/test_admin_crossfilter.py` (mới).
- Frontend: `src/AdminApp.tsx`, `src/main.tsx`, `src/hooks/useWebSocket.ts`, `src/pages/AdminDashboard.tsx`, `src/pages/AdminRecords.tsx`, `src/pages/AccountAccessTest.tsx` (mới), `src/pages/AdminCrossfilter.test.tsx` (mới), `src/components/AdminDashboardCharts.tsx`, `AdminJourneyDetail.tsx`, `AdminRecordTable.tsx`, `AdminNotifications.tsx` (mới), `AdminPackageDetail.tsx` (mới), `src/utils/adminApi.ts`, `adminResources.ts`, `src/types/admin-api.ts` (sinh từ OpenAPI), `src/admin-polish.css`.
- Seed/tài liệu: `seed/access_test_accounts.py` (mới), `docs/DOMAIN_RULES.md`, `docs/ADMIN.md`.

## Cập nhật ngày 25–26/11/2026: hồ sơ chuyên môn và nhân sự phòng

Các quy tắc mới trong mục này thay thế cách chọn phòng bằng checkbox và tự xóa phân công khi đổi bằng cấp ở bản cũ.

### Sử dụng

- Trong **Nhân sự bệnh viện → Chỉnh sửa bác sĩ**, nhập số giấy phép hành nghề, thêm nhiều văn bằng, tìm chuyên ngành rồi chọn loại bằng thuộc danh mục đã cấu hình. Ghi cơ sở đào tạo, số văn bằng, năm tốt nghiệp; trạng thái đã xác minh bắt buộc có căn cứ. Có thể chỉnh sửa/gỡ từng văn bằng; bản gỡ được lưu trữ trong CSDL.
- Mở **Phạm vi hành nghề và năng lực đã xác minh** để ghi nhận giấy phép/phạm vi đã đối chiếu. Phòng đủ điều kiện được tính ở backend. Phạm vi của một phòng không đủ để cấp quyền nếu thiếu bằng phù hợp. Phòng khóa có lý do bằng chữ và tooltip; dropdown chuyển phòng chỉ cho chọn phòng đủ điều kiện.
- Gỡ/thay bằng không tự đổi phòng hiện tại: form hiện cảnh báo. Lưu chuyển phòng phải có lý do; còn bệnh nhân chưa xong hoặc lịch chưa xử lý tại phòng khác thì backend từ chối và rollback cả thay đổi hồ sơ.
- Trong **Chi tiết nhân sự**, xem văn bằng hiện tại, lịch sử điều chuyển, tạo lịch làm việc/lịch khám và hoàn thành/hủy lịch. Hai lịch chồng thời gian bị chặn. Lịch chưa xử lý dù quá giờ vẫn chặn chuyển, theo lựa chọn của người dùng.
- Trong **Chi tiết điểm dịch vụ**, “Nhân sự đang phục vụ” gồm bác sĩ và điều phối viên hoạt động đã phân công tại phòng; “Bác sĩ đủ chuyên môn” là ứng viên có thể chuyển đến. Nút xem nhân sự mặc định lọc ACTIVE; tài khoản bị khóa chỉ còn trong trang quản lý và bộ lọc tương ứng để mở khóa/tra cứu.
- Cột số nhân sự là số tài khoản hoạt động thực tế; năng lực phục vụ đồng thời vẫn là tham số riêng dùng cho hàng đợi.
- Đổi tên 12 gói theo đúng thành phần đã có, ví dụ **Gói khám tổng quát cơ bản** gồm khám Nội, tổng phân tích tế bào máu và nước tiểu; **Gói khám tổng quát và chức năng gan – thận** gồm Nội, máu, chức năng gan/thận, siêu âm bụng và tư vấn dinh dưỡng. Chi tiết gói lấy thành phần thật từ quan hệ CSDL, không liệt kê toàn bộ dịch vụ bệnh viện.

### Migration và dữ liệu mẫu

Từ thư mục gốc, chạy lần lượt:

```powershell
cd backend
..\.venv\Scripts\python.exe -m alembic upgrade head
..\.venv\Scripts\python.exe ../seed/staffing_demo.py
cd ..
npm.cmd run dev
```

Migration `0004_staffing` chỉ thêm bảng, không đánh dấu bằng cũ đã xác minh. `doctor_degrees` là bảng văn bằng mới; bảng `doctor_qualifications` cũ được giữ nguyên đối chiếu. Các bảng còn lại gồm loại bằng/chuyên ngành, cặp loại bằng–chuyên ngành, mapping phòng, yêu cầu phòng, hồ sơ giấy phép, phạm vi hành nghề, lịch làm việc và lịch sử điều chuyển. Lịch sử được bảo vệ ở ORM và trigger SQL.

`seed/staffing_catalog.json` có 40 chuyên ngành và 6 loại bằng. Cặp loại bằng–chuyên ngành là cấu hình mẫu hữu hạn, không mặc định mọi bằng tồn tại ở mọi chuyên ngành. Seed chỉ liên kết phòng đang tồn tại bằng mã/alias đã cấu hình; hiện 12 chuyên ngành có phòng tương ứng và 28 chưa có, không tạo thêm phòng. Cần đối chiếu cấu hình chuyên môn chính thức trước khi dùng ngoài demo.

`staffing_demo.py` đã thêm 23 tài khoản mẫu mới có căn cứ mẫu rõ ràng, bảo đảm 14 phòng hoạt động có điều phối viên; phòng khám/kỹ thuật có bác sĩ phù hợp đã xác minh. Không tự mở khóa tài khoản mẫu đã bị khóa hoặc tự chuyển người đã được Admin phân công lại. Mật khẩu ngẫu nhiên không lưu source hay in ra màn hình.

Đã so sánh với bản sao lưu `.qa-admin.local/before-structured-staffing-*.db`: 665 tài khoản cũ giữ nguyên hash mật khẩu, trạng thái và phòng; thành phần các gói cũ không thay đổi. Chạy lại seed: 0 tài khoản mới, 0 gói đổi lại.

### Kiểm chứng và giới hạn

- 105 kiểm thử backend đạt: 93 ca nghiệp vụ/migration và 12 ca CLI/seed. Xác nhận giữ bằng dạng chữ, trigger chống sửa/xóa lịch sử, lịch quá hạn vẫn chặn chuyển, lịch có offset được chuẩn hóa UTC, seed không mở lại tài khoản bị khóa và không đổi mật khẩu/nhân đôi dữ liệu cũ khi chạy lại.
- 32 kiểm thử UI đạt; TypeScript, ESLint, build, Ruff và mypy các file Python liên quan đạt. Alembic không phát hiện chênh lệch schema.
- Trình duyệt thật với API/CSDL thật ở 1440px và 390px: form văn bằng, phòng bị khóa, gỡ bằng giữ nguyên phòng, nhân sự đang phục vụ và thành phần gói đều hoạt động. Phiên preview chỉ đọc; thao tác gỡ bằng thử nghiệm không được lưu. Ảnh `.qa-admin.local/staffing-*.png` không đưa vào Git.
- Dự án chưa có upload tài liệu văn bằng; hiện ghi căn cứ xác minh bằng văn bản. Không thêm upload giả. Lịch mới quản lý theo bác sĩ/phòng; bảng hẹn bệnh nhân cũ chưa có liên kết bác sĩ nên không suy đoán người phụ trách từ đó.
- Chưa kiểm chứng PostgreSQL hoặc tải nhiều worker. Phạm vi y khoa và loại văn bằng ở seed là dữ liệu demo, không phải cơ chế xác minh văn bằng với đơn vị bên ngoài.

Các file chính: `backend/app/models/staffing.py`, `schemas/staffing.py`, `repositories/staffing_repository.py`, `services/staffing_service.py`, `services/admin_service.py`, `services/profile_service.py`, `services/visit_service.py`, `repositories/admin_repository.py`, `api/v1/admin_router.py`, `core/audit.py`, migration `0004_staffing_structured_doctor_credentials.py`; `frontend/web-staff/src/components/DoctorCredentialsEditor.tsx`, `DoctorStaffingPanel.tsx`, `AdminEditor.tsx`, `pages/AdminRecords.tsx`, `AdminApp.tsx`, `utils/adminResources.ts`, `admin-polish.css`, kiểu `types/admin-api.ts`; hai file seed staffing, `admin_hospital_data.json`, các test staffing/Admin và tài liệu quy tắc.

Chạy kiểm thử:

```powershell
cd backend
..\.venv\Scripts\python.exe -m pytest -q
cd ../frontend/web-staff
npm.cmd test
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build
```

## Cập nhật ngày 24/11/2026

Các quy tắc dưới đây thay thế mô tả duyệt tài khoản và đổi vai trò trong bản kiểm tra cũ:

- Chọn cột ngày trong biểu đồ bằng chuột hoặc Enter/Space để tải lại dashboard và CSV theo đúng ngày, giữ bộ lọc khoa/phòng. Hàng đợi hiển thị trạng thái hiện tại của các lượt được tiếp nhận trong kỳ; không phải ảnh chụp lịch sử tại thời điểm đó.
- Tách **Nhân sự bệnh viện** và **Tài khoản bệnh nhân**. Admin chỉ tạo bác sĩ/điều phối viên. Bệnh nhân tự đăng ký qua `POST /api/v1/auth/register-patient`; trang quản lý bệnh nhân không có nút tạo mới.
- Vai trò cố định cả ở UI và API. Mã hiển thị `BS…`, `DPS…`, `ID…` giữ ổn định; UUID nội bộ không thay đổi.
- **Duyệt thay đổi hồ sơ** thay cho duyệt tài khoản mới. Nhân viên đăng nhập ở `/staff-profile`, gửi sửa thông tin; Admin xem nội dung cũ/mới, duyệt hoặc từ chối kèm lý do. API tại `/auth/profile`, `/auth/profile-requests`, `/admin/profile-requests/{id}`.
- Bác sĩ có bằng cấp, chuyên môn, chứng chỉ và phạm vi khoa/phòng được Admin xác nhận. Trong chi tiết điểm dịch vụ chỉ hiện bác sĩ đủ phạm vi để chuyển tới. Không suy đoán khả năng hành nghề từ tên bằng cấp bằng AI.
- Chi tiết lượt khám hiện tên/mã bệnh nhân, dịch vụ, khoa/phòng và bác sĩ thực hiện đã được ghi nhận. Khi chưa có bác sĩ thực hiện thì ghi rõ, không tự gán từ danh sách trực phòng. Chi tiết quyết định hiện người chấp nhận và toàn bộ bước lộ trình theo thứ tự.
- Bỏ trang cấp độ gói; giữ dữ liệu cấp độ phục vụ ràng buộc hiện có. Bỏ trường phục vụ trung bình khỏi UI, giữ tham số nội bộ cho tính thời gian chờ. Số bàn đổi nhãn thành số lượng nhân sự phục vụ trong phòng. Chi tiết gói chỉ liệt kê các dịch vụ thuộc gói.
- Nút đăng xuất ở góc phải dùng biểu tượng màu đỏ. Hai tài khoản mẫu `doctor-test`, `coordinator-test` đã được tạo trong CSDL cục bộ để thử khóa/mở và sửa hồ sơ; mật khẩu không lưu trong tài liệu hay source.

Migration mới: `0003_admin_profiles`. Trước khi chạy trên CSDL khác, sao lưu và chạy `..\.venv\Scripts\python.exe -m alembic upgrade head` từ `backend`. Chạy lại seed cập nhật tên các gói mẫu và hồ sơ chuyên môn mẫu; không đổi mật khẩu hiện có. Các tệp chính: `admin_service.py`, `profile_service.py`, `admin_repository.py`, `AdminDashboard.tsx`, `AdminRecords.tsx`, `AdminEditor.tsx`, `AdminJourneyDetail.tsx`, `StaffProfile.tsx` và `adminResources.ts`.

Kiểm thử thay đổi: `python -m pytest tests/test_admin_revision.py tests/test_admin.py tests/test_admin_acceptance.py tests/test_admin_seed_cli.py -q` trong backend; `npm test`, `npm run typecheck`, `npm run lint`, `npm run build` trong `frontend/web-staff`.

## Kiểm chứng ngày 24/11/2026

- 86 kiểm thử backend đạt: 74 ca nghiệp vụ (72 ca trong lần chạy toàn bộ, thêm 2 ca kiểm tra bằng cấp và xung đột hồ sơ), 12 ca seed; 29 kiểm thử giao diện đạt. Các ca mới kiểm tra duyệt/từ chối hồ sơ, phân quyền, vai trò bất biến, chuyên môn bác sĩ, khóa/mở và thu hồi phiên, mã hiển thị ổn định, chi tiết lộ trình và tên bác sĩ khi điều phối viên cập nhật thay.
- Seed được kiểm tra nạp hai lần, giữ nguyên mật khẩu và không nhân đôi lượt khám. ESLint, TypeScript, build Vite, Ruff và mypy của 9 file Python liên quan đạt. Alembic kiểm tra không còn chênh lệch giữa model và schema CSDL cục bộ.
- Kiểm tra trình duyệt thật với API cục bộ: chọn cột ngày, màu nút đăng xuất, bảy trang quản lý liên quan ở 1440px và 390px; chi tiết nhân sự, bệnh nhân, phòng, gói, lượt khám và quyết định. Không phát hiện tràn ngang trang hoặc ngoại lệ JavaScript. Ảnh kiểm tra nằm trong `.qa-admin.local/revision-*.png`, không đưa vào Git.
- Các kiểm thử chạy trên SQLite. Chưa kiểm chứng PostgreSQL hoặc tải đồng thời nhiều worker; không coi các phần ngoài yêu cầu mới trong bản đối chiếu UC là đã hoàn thành.

## Chạy hằng ngày: một lệnh

Từ thư mục gốc dự án:

```powershell
npm.cmd run dev
```

Mở **http://127.0.0.1:5173** và đăng nhập bằng tài khoản hiện có. Lệnh mở backend cổng 8000 và Vite cổng 5173. Cũng có thể chạy `npm.cmd run dev` trong `frontend/web-staff`. Không chạy seed hay nhập mật khẩu ở terminal mỗi lần khởi động.

`Ctrl+C` dừng các server do lần chạy này tạo. Nếu đã có server Smart OPD, lệnh dùng lại và không dừng server đó. Cổng bị ứng dụng khác chiếm sẽ được báo lỗi. Muốn chạy riêng giao diện, dùng `npm.cmd run dev:web` tại `frontend/web-staff`.

Backend luôn chạy với thư mục làm việc `backend`, vì SQLite mặc định là `backend/hospital.db`. Vite chuyển `/api` và `/ws` tới `127.0.0.1:8000`.

## Thiết lập lần đầu trên máy mới

Máy cần Node và Python 3.12 trở lên. Từ gốc repo:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
npm --prefix frontend/web-staff ci
cd backend
..\.venv\Scripts\python.exe -m alembic upgrade head
..\.venv\Scripts\python.exe ../seed/admin_demo.py
..\.venv\Scripts\python.exe ../seed/staffing_demo.py
cd ..
npm.cmd run dev
```

Script seed ưu tiên sử dụng Admin đang hoạt động hiện có và giữ nguyên mật khẩu, trạng thái, phiên. Chỉ khi không có Admin hoạt động mới hỏi đặt mật khẩu cho `admin-demo` (ít nhất 12 ký tự, tối đa 72 byte UTF-8, nhập hai lần; terminal không hiện ký tự). Có thể truyền mật khẩu lần đầu bằng `OPD_DEMO_PASSWORD` từ công cụ quản lý secret. Không lưu mật khẩu trong code hay tài liệu.

CSDL cũ chưa dùng Alembic cần sao lưu và đối chiếu baseline trước khi stamp; không tự stamp schema khác baseline. Không sửa migration đã merge. `npm.cmd run dev` không tự thay đổi schema.

## Dữ liệu mẫu bệnh viện

`seed/admin_hospital_data.json` chứa 14 điểm dịch vụ, 18 dịch vụ khám/xét nghiệm/chẩn đoán hình ảnh/tư vấn, 3 cấp độ, 12 gói cá nhân/doanh nghiệp, 20 nhân viên, 6 doanh nghiệp và bốn nhóm ràng buộc minh họa. Nhân viên mới hoạt động ngay; dùng khóa/mở tài khoản để kiểm tra truy cập. Trạng thái chờ duyệt dành cho yêu cầu sửa hồ sơ. Tên và mức giá là dữ liệu mẫu, không dùng làm chỉ định y tế.

`seed/admin_demo.py` nạp 600 hồ sơ bệnh nhân với tài khoản `PATIENT` liên kết và 1.800 lượt khám trong 90 ngày khi nạp mới. Khối lượng thay đổi 12–28 lượt/ngày; có tiếp nhận tại quầy, app, kiosk, lượt ưu tiên, lượt hoàn thành và các tiến độ đang chờ/đang thực hiện/chưa bắt đầu. Mỗi lượt chứa đủ dịch vụ của gói; mốc chờ/bắt đầu/hoàn thành nhất quán, có người thực hiện. Không vượt số nguồn lực, sức chứa hàng đợi hoặc hạn mức/ngày hiệu lực hợp đồng doanh nghiệp. Khi hợp đồng không còn dùng được, lượt mẫu mới dùng gói cá nhân.

Hồ sơ bệnh nhân mẫu cũ được giữ nguyên và bổ sung liên kết tài khoản nếu còn thiếu. Vào **Tài khoản bệnh nhân** hoặc **Theo dõi lượt khám** để xem dữ liệu qua API hiện có. Tài khoản mẫu mới có mật khẩu ngẫu nhiên không công bố; không đổi thông tin đăng nhập, mã nhân viên hoặc phiên của tài khoản cũ.

Chạy lại trong cùng ngày bỏ qua bản ghi đã có, không nhân đôi hay ghi đè dữ liệu đã chỉnh. Chạy vào ngày khác bổ sung mã lượt còn thiếu trong cửa sổ 90 ngày; không biến đổi trạng thái các lượt cũ, nên tổng cộng dồn có thể lớn hơn 1.800. Script không gọi AI, không chạy mô phỏng và không áp dụng lộ trình mới cho lượt khám có sẵn. Lộ trình mẫu mang nguồn `MANUAL`; xem [rà soát tích hợp AI](AI_INTEGRATION_REVIEW.md) để phân biệt giám sát hàng đợi với suy luận RL thật.

## API và kiểm chứng

Xem hợp đồng OpenAPI tại **http://127.0.0.1:8000/api/v1/docs**. Các API quản trị kiểm tra quyền ở backend. `POST /admin/accounts` tạo tài khoản; `PUT /admin/accounts/{id}` sửa thông tin, trạng thái hoặc phân công; vai trò không được thay đổi. Mật khẩu tài khoản tạo mới theo chính sách 12 ký tự/72 byte; không thay đổi mật khẩu hay điều kiện đăng nhập của tài khoản cũ.

Danh sách trả `{items,total,page,page_size}`. Bộ lọc mới theo vai trò/điểm/gói/người thực hiện/thao tác/ngày tùy danh mục. Dashboard và CSV dùng cùng `service_point_id`, `start_date`, `end_date`. Ngày theo múi giờ cơ sở được xử lý ở backend và truy vấn bằng UTC. CSV rỗng bị từ chối theo ADM-16.

Theo yêu cầu đã chốt ngày 17/11/2026, **mã nhân viên chỉ được nhập lúc tạo tài khoản**. Form chỉnh sửa hiển thị mã ở ô chỉ đọc, không gửi mã trong payload; API từ chối trường `employee_code` khi cập nhật, kể cả đổi thành rỗng/null. Các trường hợp lệ khác vẫn sửa bình thường.

Vai trò hiển thị chỉ đọc khi sửa mọi tài khoản. Danh sách hiển thị mã `BS…`, `DPS…`, `ID…`; có thể tìm theo mã này. UUID vẫn được giữ trong dữ liệu và URL để bảo toàn liên kết lịch sử. Các xác nhận cũ cho phép đổi vai trò đã được thay thế.

Chạy kiểm tra từ `backend`: `..\.venv\Scripts\python.exe -m pytest -q --ignore=tests/test_admin_seed_cli.py`. Từ `frontend/web-staff`: `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test`, `npm.cmd run build`. Trên PowerShell chặn `npm.ps1`, dùng `npm.cmd run dev` để chạy cùng script dev.

**Admin không thuộc phạm vi quản lý tài khoản nhân sự**: không xuất hiện trong danh sách, bộ lọc hoặc lựa chọn vai trò tạo/sửa. API chặn sửa/vô hiệu hóa/xóa Admin khác, tạo Admin hoặc nâng tài khoản khác lên Admin. `GET /admin/log-actors` chỉ trả ID/tên người có nhật ký để giữ khả năng lọc lịch sử theo Admin. Thống kê nhân sự chỉ tính bác sĩ/điều phối viên; chờ duyệt đếm yêu cầu sửa hồ sơ của hai nhóm này.

Dashboard có biểu đồ cột theo ngày, vòng trạng thái lượt khám và thanh sức chứa mỗi điểm. Phòng đang đầy/nhiều người chờ được đưa lên đầu; có liên kết xem tiến độ theo phòng. Lượt khám và tỷ lệ hoàn thành dùng kỳ báo cáo; số đang chờ/đang phục vụ là trạng thái hiện tại của các lượt tiếp nhận trong khoảng ngày đã chọn. Các số tổng hợp được tính tại backend. Bộ lọc ngày giữ nguyên điểm đang chọn; CSV xuất theo cùng bộ lọc. Có bố cục điện thoại, chú giải và thao tác bàn phím trên biểu đồ.

Sinh lại kiểu TypeScript từ `backend` khi đổi schema:

```powershell
..\.venv\Scripts\python.exe generate_admin_types.py
```

**Kết quả đối chiếu 18 UC, các phần còn thiếu và lệnh test:** [ADMIN_UC_REVIEW.md](ADMIN_UC_REVIEW.md). Các giới hạn về giá từng dịch vụ, ca làm việc, khách hàng cá nhân chưa đăng ký và ràng buộc lịch chưa được coi là hoàn thành.

## Nâng cấp giao diện 18/11/2026

- Thanh điều hướng xanh đậm có thể thu gọn. `Ctrl + K` hoặc nút **Tìm chức năng** mở danh sách màn hình; tìm được bằng tiếng Việt có dấu hoặc không dấu, dùng phím mũi tên/Enter/Escape.
- Dashboard, đăng nhập, danh sách, biểu mẫu và cấu hình dùng cùng màu sắc, khoảng cách và kiểu chữ. Bảng chuyển thành các thẻ có nhãn ở màn hình nhỏ, giữ đầy đủ dữ liệu và thao tác.
- Danh sách có số kết quả, chọn 12/24/48 dòng mỗi trang. **Xóa bộ lọc** xóa cả từ khóa, trạng thái và bộ lọc tham chiếu; kết quả yêu cầu cũ không ghi đè bộ lọc mới.
- Form cảnh báo khi đóng với thay đổi chưa lưu, cho phép tiếp tục hoặc bỏ thay đổi. Mã nhân viên vẫn chỉ đọc. Modal khóa cuộn trang nền và dùng hộp thoại gốc của trình duyệt.
- Cấu hình tách tham số chỉnh sửa được và tham số đang chờ thống nhất; không thêm quy tắc, API hoặc thư viện.
- Kiểm chứng: **22 test giao diện đạt**, ESLint, TypeScript và build đạt. Kiểm tra 12 màn hình danh mục/cấu hình với API thật ở 1440px và 390px, Dashboard thêm 1024px; không phát hiện lỗi JavaScript hoặc tràn ngang. Phiên kiểm thử tạm chỉ phục vụ kiểm tra giao diện, không thay đổi mật khẩu hay lưu chỉnh sửa lên CSDL.

File thay đổi trong đợt nâng cấp: `src/AdminApp.tsx`, `src/admin-polish.css`, `src/components/AdminNavigationSearch.tsx`, `src/components/AdminRecordTable.tsx`, `src/components/AdminUI.tsx`, `src/components/AdminEditor.tsx`, `src/pages/AdminDashboard.tsx`, `src/pages/AdminRecords.tsx`, `src/pages/AdminSettings.tsx`, `src/pages/Admin.test.tsx`, `src/utils/adminResources.ts`, `docs/ADMIN.md` và `docs/ADMIN_UC_REVIEW.md`.

Chạy kiểm tra tại `frontend/web-staff`:

```powershell
npm run lint
npm run typecheck
npm test
npm run build
```

## Quản trị và điều hành — cập nhật 09/12/2026

Áp dụng quy tắc mới nhất trong DOMAIN_RULES.md theo tài liệu phân công đã được xác nhận. Mô tả ADMIN toàn quyền và doanh nghiệp phải chờ duyệt trước đăng nhập phía trên là lịch sử.

- `SYSTEM_ADMIN`: tài khoản, hồ sơ nhân viên, dịch vụ/điểm khám, ràng buộc kỹ thuật, cấu hình, nhật ký và hậu kiểm doanh nghiệp.
- `HOSPITAL_MANAGER`: gói/cấp độ, ràng buộc gói, duyệt đợt khám, báo cáo kinh tế/công suất và xem lượt khám. Menu và API đều kiểm tra quyền.
- Migration 0012 chuyển ADMIN cũ sang SYSTEM_ADMIN, giữ ID/mã, thu hồi phiên cũ và thêm nhật ký. Cần đăng nhập lại.
- Đăng ký doanh nghiệp mới kích hoạt tài khoản và tạo hồ sơ hậu kiểm. Từ chối hậu kiểm khóa tài khoản, thu hồi phiên. Không tự liên kết vào pháp nhân đã tồn tại chỉ dựa trên mã số thuế.
- Cấp độ cấu hình số dịch vụ tối đa, dịch vụ bắt buộc/loại trừ; kiểm tra cả gói đang hoạt động và rollback toàn bộ nếu vi phạm.
- Dashboard điều hành có tab giá trị đăng ký/công suất và tab lượt khám giữ bộ lọc đồng bộ, biểu đồ cột/tròn. Giá trị kinh tế dùng giá chốt khi đăng ký.
- Chi tiết xét duyệt đợt khám có tải dự kiến theo lịch bác sĩ và số chỗ. Thiếu lịch được ghi rõ, không tự giả định giờ phục vụ.

### Chạy và thử

Tại gốc repo chạy `node dev.mjs`, mở http://127.0.0.1:5173. Máy hiện tại đã áp migration và nạp dữ liệu mẫu. Quản trị cũ giữ thông tin đăng nhập; tài khoản điều hành mới là `ban.dieu.hanh`, mật khẩu lưu riêng tại `.qa-admin.local/management-demo-account.json`.

Trên máy khác, chạy từ `backend`:

```powershell
..\.venv\Scripts\python.exe -m alembic upgrade head
..\.venv\Scripts\python.exe ../seed/management_demo.py
```

Script hỏi mật khẩu khi cần tạo tài khoản điều hành. Có 4 cấp độ, 8 gói cá nhân/doanh nghiệp, đợt khám tương lai/đang diễn ra/hết hạn và lượt khám có giá chốt. Chạy lại không nhân bản dữ liệu mẫu. `seed/packages_and_tiers.json` ghi nguồn tham khảo tên nhóm dịch vụ; giá chỉ để minh họa.

### Kiểm tra và giới hạn

- Kết quả ngày 09/12: 199 test backend toàn bộ đạt; 22 test hậu kiểm/phân quyền chạy lại đạt; 1 test công suất bổ sung đạt. Frontend 83 test đạt, lint và build (kèm TypeScript) đạt. Ruff các file Python thay đổi đạt.
- Frontend: tại `frontend/web-staff` chạy `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test`, `npm.cmd run build`.
- Backend: tại `backend` chạy `..\.venv\Scripts\python.exe -m pytest -q`. Test mới ở `tests/test_management_split.py` kiểm tra phân quyền, hậu kiểm/thu hồi phiên, duyệt một lần, giá chốt và rollback cấp độ không hợp lệ.
- Ruff kiểm tra các file Python thay đổi. Mypy dùng `--explicit-package-bases app`: còn 67 lỗi nền trong 10 file, đối chiếu HEAD không có lỗi mới; kiểm tra kiểu toàn backend chưa đạt.
- Trình duyệt tại 1440px và 390px dùng API đọc dữ liệu thực: không ghi nhận lỗi JavaScript hoặc tràn ngang. Phiên thử được cấp cục bộ, không thay mật khẩu người dùng.
- Chưa có thanh toán: báo cáo giá trị gói đăng ký, không phải tiền thực thu. Giá lịch sử thiếu được đếm và cảnh báo. Công suất chưa tính bệnh nhân cá nhân chưa đặt lịch; nhu cầu doanh nghiệp tính toàn bộ suất của đợt giao khoảng xem.
- `stage_level` và `parallel_group` là nhãn quản trị; thứ tự thực thi vẫn theo quan hệ ràng buộc hiện hữu, không tự suy diễn quy tắc y khoa.

### Files changed (09/12/2026)

- `backend/alembic/versions/0012_management_roles.py`
- `backend/app/api/v1/admin_router.py`
- `backend/app/api/v1/api.py`
- `backend/app/api/v1/company_account_router.py`
- `backend/app/api/v1/company_online_router.py`
- `backend/app/api/v1/management_router.py`
- `backend/app/core/permissions.py`
- `backend/app/core/public_codes.py`
- `backend/app/core/websocket.py`
- `backend/app/main.py`
- `backend/app/models/customer.py`
- `backend/app/models/package.py`
- `backend/app/models/visit.py`
- `backend/app/repositories/account_repository.py`
- `backend/app/repositories/admin_repository.py`
- `backend/app/repositories/management_repository.py`
- `backend/app/repositories/notification_repository.py`
- `backend/app/schemas/admin.py`
- `backend/app/schemas/management.py`
- `backend/app/services/admin_service.py`
- `backend/app/services/company_account_service.py`
- `backend/app/services/company_online_service.py`
- `backend/app/services/management_service.py`
- `backend/app/services/profile_service.py`
- `backend/app/services/staffing_service.py`
- `backend/app/services/visit_service.py`
- `backend/generate_admin_types.py`
- `backend/tests/conftest.py`
- `backend/tests/test_admin.py`
- `backend/tests/test_admin_acceptance.py`
- `backend/tests/test_admin_company.py`
- `backend/tests/test_admin_crossfilter.py`
- `backend/tests/test_admin_december.py`
- `backend/tests/test_admin_filter_targets.py`
- `backend/tests/test_admin_final_workflows.py`
- `backend/tests/test_admin_revision.py`
- `backend/tests/test_admin_seed_cli.py`
- `backend/tests/test_auth.py`
- `backend/tests/test_company_accounts.py`
- `backend/tests/test_company_online.py`
- `backend/tests/test_log_codes.py`
- `backend/tests/test_management_split.py`
- `docs/ADMIN.md`
- `docs/DOMAIN_RULES.md`
- `frontend/web-staff/src/AdminApp.tsx`
- `frontend/web-staff/src/admin-polish.css`
- `frontend/web-staff/src/components/AdminEditor.tsx`
- `frontend/web-staff/src/components/AdminNavigationSearch.tsx`
- `frontend/web-staff/src/components/AdminRecordTable.tsx`
- `frontend/web-staff/src/components/Header.tsx`
- `frontend/web-staff/src/pages/AdminDashboard.tsx`
- `frontend/web-staff/src/pages/AdminRecords.tsx`
- `frontend/web-staff/src/pages/CompanyAccount.test.tsx`
- `frontend/web-staff/src/pages/ConstraintsWorkspace.tsx`
- `frontend/web-staff/src/pages/ManagementDashboard.test.tsx`
- `frontend/web-staff/src/pages/ManagementDashboard.tsx`
- `frontend/web-staff/src/types/admin-api.ts`
- `frontend/web-staff/src/types/index.ts`
- `frontend/web-staff/src/utils/adminApi.ts`
- `frontend/web-staff/src/utils/adminResources.ts`
- `seed/access_test_accounts.py`
- `seed/account_names.py`
- `seed/admin_catalog_extension.py`
- `seed/admin_decision_examples.py`
- `seed/admin_demo.py`
- `seed/admin_refinements.py`
- `seed/company_accounts_demo.py`
- `seed/company_registration_demo.py`
- `seed/load.py`
- `seed/management_demo.py`
- `seed/packages_and_tiers.json`
- `seed/reset_demo_passwords.py`
- `seed/staffing_demo.py`

## Cập nhật NV-01–NV-06 (14/12/2026)

### Chạy bộ dữ liệu thống nhất

Tại thư mục gốc, chạy `docker compose up -d --build`. Compose áp migration trước, nạp seed sau và chỉ khởi động backend khi seed thành công. Khi Docker chưa chạy được, tại `backend` dùng:

```powershell
..\.venv\Scripts\python.exe -m alembic upgrade head
..\.venv\Scripts\python.exe ..\seed\shared_demo.py
```

Seed dùng chung tạo `sysadmin`, `manager`, `coordinator`, `doctor`, `patient`, `fpt_enterprise` cùng một mật khẩu demo sinh ngẫu nhiên. File chứa mật khẩu nằm ở đường dẫn `SEED_CREDENTIAL_FILE` (mặc định `/seed-output/accounts.json` trong Docker). Với chạy cục bộ, đặt `SEED_CREDENTIAL_FILE` đến một file riêng ngoài Git trước khi nạp; không ghi mật khẩu vào source. Chạy lại seed không ghi đè mật khẩu hoặc trạng thái tài khoản đã có.

### Nghiệp vụ và quyền

- `SYSTEM_ADMIN` quản trị tài khoản, điểm dịch vụ, ràng buộc kỹ thuật, cấu hình và nhật ký. `HOSPITAL_MANAGER` quản lý gói/cấp độ, duyệt yêu cầu đợt khám doanh nghiệp và xem báo cáo kinh tế/công suất. Cả hai không vận hành tiến độ khám của bệnh nhân.
- Bệnh nhân và doanh nghiệp đăng ký rồi nhập mã OTP demo trước khi `ACTIVE`. Doanh nghiệp đã xác thực đăng nhập ngay; System Admin hậu kiểm sau, chỉ khóa có lý do. Yêu cầu gói doanh nghiệp do Ban điều hành duyệt riêng.
- Doanh nghiệp chọn đăng ký đã duyệt để mở đợt, nhập danh sách nhân viên từ CSV, gán suất. Bệnh nhân tự đặt/đổi/hủy lịch; mã QR check-in chỉ hiện sau khi đặt. Nhân viên tiếp nhận xác nhận đúng một lần.
- Bệnh nhân có thể báo có mặt hoặc báo đã khám xong bằng mã phòng đổi theo ca. Đây chỉ là tín hiệu; nhân viên phải kiểm tra và xác nhận hoàn tất chuyên môn. Giao diện bệnh nhân yêu cầu giữ nút 1,5 giây để tránh bấm nhầm.
- Seed mẫu có các mức dịch vụ 1/2/3, hai quan hệ thứ tự `PRECEDES`, và giới hạn cấp độ gói 8/15/25/35 trong CSDL. Quan hệ đang bật chặn bắt đầu bước sai thứ tự; lộ trình AI được sắp lại theo quan hệ. Lộ trình tính lại giữ `PROPOSED` tới khi có quyết định xác nhận.
- Chỉ định bổ sung của bác sĩ kiểm tra dịch vụ trùng, trạng thái dịch vụ/điểm khám và quan hệ loại trừ `MUTEX` đang bật; chỉ định hợp lệ được ghi cùng nhật ký.

Chi tiết đối chiếu và giới hạn thực tế: [REQUIREMENTS_01_06_REVIEW.md](REQUIREMENTS_01_06_REVIEW.md).
