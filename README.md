# SMART OPD ORCHESTRATION PLATFORM

> **Nền Tảng Điều Phối Khám Chữa Bệnh Ngoại Trú Thông Minh (Smart Outpatient Department)**
> Hỗ trợ điều phối lượt khám, gợi ý lộ trình và theo dõi hàng đợi theo thời gian thực; mọi quyết định y khoa thuộc về nhân viên chuyên môn.

[![Python 3.12](https://img.shields.io/badge/Python-3.12-blue.svg)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/Backend-FastAPI-009688.svg)](https://fastapi.tiangolo.com/)
[![React 18](https://img.shields.io/badge/Frontend-React%2018%20%2B%20TS-61DAFB.svg)](https://react.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Style-Tailwind%20CSS-38B2AC.svg)](https://tailwindcss.com/)

---

## 1. CẤU TRÚC HỆ THỐNG

```
hospital-management-system/
├── backend/              # API nghiệp vụ (FastAPI, SQLAlchemy 2.0, Alembic, PostgreSQL)
│   ├── app/
│   │   ├── api/v1/       # Routers API RESTful (/api/v1)
│   │   ├── core/         # Cấu hình, bảo mật JWT, phân quyền, WebSocket, exceptions
│   │   ├── integrations/ # Tích hợp AI Service & Notifier (fallback tự động)
│   │   ├── models/       # SQLAlchemy models
│   │   ├── repositories/ # Truy vấn CSDL
│   │   ├── schemas/      # Pydantic v2 validation schemas
│   │   └── services/     # Logic nghiệp vụ, ranh giới transaction & optimistic locking
│   ├── tests/            # Bộ kiểm thử đơn vị độc lập (Pytest)
│   └── alembic/          # CSDL Migrations
├── ai-service/           # Dịch vụ suy luận lộ trình AI (FastAPI, Stateless RL baseline)
├── frontend/             # Giao diện người dùng
│   ├── web-staff/        # Cổng vận hành Bác sĩ, Thư ký/Điều phối và Quản trị viên
│   ├── web-patient/      # Cổng web bệnh nhân và doanh nghiệp
│   └── patient-app/      # Ứng dụng/PWA bệnh nhân và kiosk
├── seed/                 # Dữ liệu mẫu (Seed Data) & Script nạp tự động
├── docs/                 # Tài liệu thiết kế: ERD, Use Cases, DOMAIN_RULES
├── docker-compose.yml    # Khởi chạy toàn bộ hệ sinh thái (Postgres + Backend + AI)
├── DEVELOPER_GUIDE.md    # Cẩm nang hướng dẫn thành viên nhóm tiếp tục phát triển
└── AGENTS.md             # Bộ nguyên tắc cốt lõi khi Vibe Code
```

---

## 2. TÍNH NĂNG NỀN TẢNG NỔI BẬT

- **Điều phối lộ trình thông minh (AI & Heuristic Fallback)**:
  - Tự động sinh lộ trình khám ban đầu dựa trên lưu lượng hàng đợi các phòng.
  - Hỗ trợ tính lại lộ trình khi bệnh nhân yêu cầu hoặc hàng đợi quá tải.
  - Ngưỡng tối thiểu tiết kiệm $\ge 3$ phút mới đề xuất phương án mới.
  - Cơ chế dự phòng Heuristic tự động gắn nhãn khi AI quá hạn (500ms).
- **Quyền quyết định thuộc về bệnh nhân**:
  - Hệ thống chỉ đề xuất, bệnh nhân luôn là người bấm chấp nhận hoặc giữ lộ trình cũ.
  - Nhật ký quyết định bất biến (không UPDATE/DELETE).
- **Khóa lạc quan (Optimistic Locking)**:
  - Cột `version` trên tiến độ dịch vụ ngăn chặn hoàn toàn tình trạng 2 nhân viên ghi đè dữ liệu đồng thời (trả HTTP 409).
- **Hàng đợi thời gian thực (Realtime Queue)**:
  - Tính toán bằng một câu lệnh `GROUP BY` tổng hợp duy nhất, loại bỏ triệt để lỗi truy vấn N+1.
  - Cập nhật tự động tới màn hình nhân viên và bệnh nhân qua WebSocket.
- **Phân quyền theo vai trò**:
  - `SYSTEM_ADMIN`: Quản trị hệ thống và cấu hình cấp toàn hệ thống.
  - `HOSPITAL_MANAGER`: Quản lý hoạt động bệnh viện, điểm dịch vụ, danh mục và nhân sự.
  - `DOCTOR`: Khám bệnh, ghi nhận kết quả, chỉ định dịch vụ và hoàn tất lượt khám.
  - `COORDINATOR`: Tiếp nhận, điều phối hàng đợi, lịch hẹn và hỗ trợ nghiệp vụ được cấp quyền.
  - `PATIENT`: Dùng web/app bệnh nhân và chỉ truy cập hồ sơ được liên kết với tài khoản.
  - `COMPANY`: Dùng cổng doanh nghiệp để quản lý nhân viên, đợt khám và hóa đơn của công ty.

---

## 3. CÀI ĐẶT VÀ KHỞI TẠO LẦN ĐẦU

### Yêu cầu

- Docker Desktop có Docker Compose v2.
- Node.js và npm để chạy các giao diện web.
- Python 3.12 chỉ cần nếu chạy backend trực tiếp trên máy thay vì trong Docker.

### Tạo CSDL, chạy migration và nạp dữ liệu mẫu

Mở PowerShell tại thư mục gốc dự án. Tạo `.env` từ mẫu nếu máy chưa có, sau đó mở `.env` và đặt `OPD_DEMO_PASSWORD` thành mật khẩu dài 12–72 byte UTF-8. Không chia sẻ hoặc commit file `.env`.

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
docker compose up --build -d
```

Compose khởi động PostgreSQL, chờ database sẵn sàng, chạy Alembic tới migration mới nhất, nạp seed và chỉ sau đó mới khởi động backend. Seed có thể chạy lại mà không tạo lặp dữ liệu mẫu. Database được lưu trong Docker volume `pgdata` và còn nguyên sau `docker compose down`.

Kiểm tra trạng thái và log seed:

```powershell
docker compose ps -a
docker compose logs seed
```

Địa chỉ backend: [http://localhost:8000](http://localhost:8000), tài liệu API: [http://localhost:8000/api/v1/docs](http://localhost:8000/api/v1/docs). AI service: [http://localhost:8001/docs](http://localhost:8001/docs).

### Gửi OTP qua Gmail (tùy chọn)

Mặc định hệ thống dùng mã OTP demo hiển thị ngay trên giao diện. Để gửi OTP thật qua Gmail, bật các biến sau trong `.env` ở thư mục gốc:

```dotenv
OTP_EMAIL_ENABLED=true
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USERNAME=your-account@gmail.com
SMTP_APP_PASSWORD=your-google-app-password
SMTP_FROM_EMAIL=your-account@gmail.com
SMTP_FROM_NAME=Smart OPD
```

Tạo App Password trong tài khoản Google đã bật xác minh hai bước. Không dùng mật khẩu Gmail thường và không commit `.env`. Khi bật chế độ email, OTP đăng ký bệnh nhân/doanh nghiệp và cập nhật hồ sơ doanh nghiệp được gửi đến email đã đăng ký; API không trả mã OTP demo. Khởi động lại backend để nạp cấu hình mới. Nếu tắt `OTP_EMAIL_ENABLED`, luồng demo hiển thị mã tiếp tục hoạt động.

### Nạp lại migration và seed khi cần

```powershell
docker compose run --rm seed
```

Lệnh này giữ dữ liệu hiện có và bổ sung/sửa các bản ghi demo theo seed. Không dùng `docker compose down -v` nếu muốn giữ database; tham số `-v` xóa volume và toàn bộ dữ liệu trong đó.

## 4. CHẠY CÁC GIAO DIỆN

Để chạy giao diện, giữ Docker Compose hoạt động ở một terminal. Mỗi frontend chạy trong terminal PowerShell riêng; lần đầu mỗi thư mục cần `npm install`.

### Admin, manager, bác sĩ và thư ký/điều phối

```powershell
cd frontend\web-staff
npm install
npm run dev:web
```

Mở [http://localhost:5173](http://localhost:5173). Cổng quản trị dùng đăng nhập chung tại `/`; cổng bác sĩ và thư ký/điều phối ở `/staff`.

### Web bệnh nhân và doanh nghiệp

```powershell
cd frontend\web-patient
npm install
npm run dev
```

Mở [http://localhost:5175](http://localhost:5175). Đây là web riêng, không phải `patient-app`.

### Ứng dụng/PWA bệnh nhân

```powershell
cd frontend\patient-app
npm install
npm run dev
```

Mở [http://localhost:5174](http://localhost:5174). Dừng frontend bằng `Ctrl+C`; dừng các dịch vụ Docker bằng `docker compose down` (giữ lại volume database).

### Lối chạy nhanh cho backend cục bộ và web-staff

Để chạy backend bằng Python trên máy, tạo môi trường một lần từ thư mục gốc:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
docker compose up -d postgres ai-service
docker compose run --rm seed
cd frontend\web-staff
npm install
cd ..\..
npm run dev
```

`npm run dev` ở thư mục gốc mở backend bằng `.venv` và web-staff. Lệnh này không chạy `web-patient` hoặc `patient-app`; chạy từng giao diện theo lệnh ở trên.

## 5. DỮ LIỆU MẪU VÀ TÀI KHOẢN

Các tài khoản demo dùng mật khẩu đặt trong `OPD_DEMO_PASSWORD`; seed chỉ lưu hash. Tên đăng nhập:

| Vai trò | Tên đăng nhập |
|---|---|
| Quản trị hệ thống | `sysadmin` |
| Quản lý bệnh viện | `manager` |
| Bác sĩ | `doctor` |
| Thư ký/điều phối | `coordinator` |
| Bệnh nhân | `patient` |
| Doanh nghiệp mẫu | `fpt_enterprise` |
| Admin cũ giữ tương thích một số luồng | `admin` |

Seed gồm các vai trò, nhân viên, bệnh nhân có tài khoản, điểm dịch vụ, dịch vụ, gói khám, lịch bác sĩ/lịch hẹn, lượt khám, tiến độ/lộ trình, hồ sơ sức khỏe, doanh nghiệp, nhân viên doanh nghiệp, đợt khám, lượt sử dụng gói và hóa đơn. Bộ dữ liệu chính có 14 điểm dịch vụ, 18 dịch vụ, 12 gói khám, 20 nhân viên, 6 doanh nghiệp, 600 hồ sơ bệnh nhân có tài khoản và 1.800 lượt khám. Seed kiểm tra các liên kết, lịch theo ca và lịch sử sử dụng gói trước khi báo thành công. Tất cả là dữ liệu minh họa.

Nếu `fpt_enterprise` gặp dữ liệu legacy không khớp, seed có kiểm tra an toàn và dừng thay vì tự chuyển một tài khoản người dùng bất kỳ sang role doanh nghiệp.

## 6. CÁC PHẦN ĐÃ TÍCH HỢP

- Tách quyền `SYSTEM_ADMIN` và `HOSPITAL_MANAGER`; các phần quản lý nhân sự, điểm dịch vụ và danh mục thuộc khu vực manager theo phân quyền hiện tại.
- Web-staff có khu vực riêng cho quản trị/manager và cho bác sĩ/thư ký. Khu vực nhân viên hỗ trợ hàng đợi, tiếp nhận, khám, lịch hẹn, ủy quyền, thông báo và hồ sơ nhân viên.
- Tích hợp web riêng cho bệnh nhân và doanh nghiệp; giữ `patient-app` thành ứng dụng/PWA riêng.
- Bổ sung backend, migration và dữ liệu seed cho các luồng doanh nghiệp, nhân viên có tài khoản, đăng ký/đợt khám, lịch sử sử dụng suất khám và hóa đơn.
- Seed chạy và kiểm tra toàn vẹn trên PostgreSQL sạch; đã chạy lại trên cùng database để xác nhận không nhân đôi dữ liệu.
- Seed validation còn kiểm tra đủ role, bệnh nhân doanh nghiệp có tài khoản, đợt khám gắn nhân viên thật, lượt đã dùng có lịch hẹn/lượt khám hoàn tất, hóa đơn và lịch hẹn đúng ca.

**Tình trạng kiểm chứng (09/12/2026):** seed PostgreSQL trong Compose đã chạy thành công hai lượt; nhóm test backend liên quan seed đạt 21 test. Toàn bộ backend test suite hiện chưa xanh: lần chạy gần nhất có 74 lỗi, 143 đạt và 4 lỗi khởi tạo; trong đó có test còn kỳ vọng quyền `ADMIN` cũ và lỗi quyền truy cập thư mục tạm pytest trên máy kiểm tra. Đây là các hạng mục còn cần đồng bộ riêng, không che giấu bằng cách bỏ test.

## 7. TÀI LIỆU TIẾP TỤC PHÁT TRIỂN

- [DEVELOPER_GUIDE.md](DEVELOPER_GUIDE.md): quy trình, quy ước phát triển và kiểm tra.
- [docs/USE_CASES.md](docs/USE_CASES.md): danh sách use case.
- [docs/DOMAIN_RULES.md](docs/DOMAIN_RULES.md): quy tắc nghiệp vụ và phân quyền.
- [docs/ERD.md](docs/ERD.md): mô hình dữ liệu.
- [docs/ADMIN_UC_REVIEW.md](docs/ADMIN_UC_REVIEW.md): đối chiếu đặc tả Admin và giới hạn hiện tại.
- [docs/AI_INTEGRATION_REVIEW.md](docs/AI_INTEGRATION_REVIEW.md): tình trạng tích hợp mô hình AI.
