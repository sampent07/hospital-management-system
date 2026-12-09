# Core Business Workflows

Smart OPD hỗ trợ bệnh nhân cá nhân và doanh nghiệp đăng ký, sử dụng dịch vụ khám, theo dõi lượt khám và kết quả sức khỏe; nhân viên bệnh viện tiếp nhận, xử lý tiến độ và quản trị các yêu cầu nghiệp vụ. Tài liệu mô tả hành vi tìm thấy trong mã hiện tại, đồng thời đánh dấu các bước mới có API nhưng chưa thấy giao diện vận hành tương ứng.

## Domain Entities

| Entity | Service / Bounded Context | Ý nghĩa nghiệp vụ | Quan hệ chính |
|---|---|---|---|
| Account | Identity & Access | Danh tính đăng nhập của bệnh nhân, người đại diện doanh nghiệp và nhân viên bệnh viện | Có thể gắn hồ sơ Patient; mang vai trò và trạng thái tài khoản |
| Patient | Patient & Profile | Hồ sơ người bệnh, gồm hồ sơ chính chủ và hồ sơ người thân/doanh nghiệp tạo hộ | Có thể có Visit, Appointment, MedicalRecord; có thể thuộc Company và được phân vào CompanyExamBatch |
| PatientVerification | Identity & Access | Mã xác minh đăng ký cá nhân trong bản demo | Gắn với tài khoản, có hạn dùng và thời điểm xác minh |
| Company | Enterprise Partnership | Doanh nghiệp đăng ký làm đối tác và quản lý nhân viên khám đoàn | Có nhiều Patient, đăng ký gói, đợt khám và HealthSummary |
| CompanyProfileChangeRequest | Enterprise Partnership | Yêu cầu thay đổi thông tin liên hệ của doanh nghiệp chờ bệnh viện duyệt | Gắn Company và tài khoản admin đã duyệt/từ chối |
| CompanyJoinCode | Enterprise Partnership | Mã mời nhân viên vào đúng doanh nghiệp, có thời hạn và chỉ đổi được một lần | Gắn Company; lưu hash, hạn dùng và thời điểm đã sử dụng |
| CompanyPackageRegistration | Enterprise Checkup | Gói khám đoàn và hạn mức nhân sự mà doanh nghiệp đã đăng ký | Gắn Company, Package và các CompanyExamBatch |
| CompanyExamBatch | Enterprise Checkup | Đợt khám doanh nghiệp với thời gian, danh sách, trạng thái khóa và trạng thái duyệt của bệnh viện | Gắn Company, gói đăng ký, người duyệt và nhiều CompanyBatchPatient |
| CompanyBatchPatient | Enterprise Checkup | Phân bổ một nhân viên vào đợt khám, theo dõi trạng thái tham gia | Gắn CompanyExamBatch và Patient |
| Package / ExamService | Catalog & Clinical Configuration | Gói khám và các dịch vụ cấu thành | Package liên kết nhiều ExamService; dịch vụ ánh xạ tới ServicePoint |
| PatientPackageRegistration | Individual Booking | Yêu cầu mua gói khám cá nhân, trạng thái duyệt và thanh toán | Gắn Patient, Package và có thể tạo Appointment |
| Appointment / DoctorSchedule | Appointment Management | Lịch hẹn và khung giờ khám được đặt | Appointment gắn Patient, Package, tùy chọn DoctorSchedule; check-in sinh Visit |
| Visit / VisitProgress | Clinical Operations | Lượt khám và tiến độ từng dịch vụ trong lượt | Visit gắn Patient; VisitProgress gắn ExamService và ServicePoint |
| Route / RouteStep / RouteDecision | Patient Flow Orchestration | Lộ trình đề xuất, thứ tự dịch vụ và quyết định nhận/giữ phương án | Route thuộc Visit; RouteStep trỏ tới VisitProgress |
| MedicalRecord / ExamResult / Diagnosis / Prescription / Conclusion | Clinical Records | Tiền sử, kết quả xét nghiệm/chẩn đoán, đơn thuốc và kết luận khám | Gắn với Patient, Visit và nhân viên thực hiện |
| HealthSummary | Enterprise Health Reporting | Tóm tắt sức khỏe được công bố sau khám để doanh nghiệp xem trong phạm vi được đồng ý | Gắn Patient, Company và tùy chọn Visit |
| Notification | Notifications | Thông báo in-app và trạng thái đã đọc | Gắn tài khoản nhận; phát sinh từ hoạt động khám và doanh nghiệp |
| ServicePoint / Queue | Hospital Operations | Điểm dịch vụ và hàng đợi được tính từ tiến độ khám | ServicePoint nhận VisitProgress; QueueService tổng hợp trạng thái và thời gian chờ |

## Service-to-Domain Mapping

Đây là ánh xạ theo module trong mã, không phải các microservice độc lập. Backend nghiệp vụ chính chạy trong một ứng dụng FastAPI; các module/service dùng chung database.

| Service / Module | Domain Context | Dữ liệu sở hữu hoặc xử lý | Phụ thuộc / trao đổi |
|---|---|---|---|
| `AuthService` và `auth_router` | Identity & Access | Đăng nhập, xác minh tài khoản, đăng ký nhân viên | AccountRepository, Account, JWT và kiểm tra trạng thái/role |
| `PatientService` và `patient_router` | Patient, Enterprise, Booking, Records | Hồ sơ bệnh nhân, doanh nghiệp, mã tham gia, gói cá nhân/đoàn, lịch hẹn, consent, summaries, notifications | SQLAlchemy models/repositories; nhiều use case hiện được điều phối chung trong service này |
| `VisitService` và `visit_router` | Clinical Operations | Tạo lượt khám, cập nhật tiến độ dịch vụ | Visit/VisitProgress, QueueService và WebSocket events |
| `RouteService` và `route_router` | Patient Flow Orchestration | Tính, lưu và thay phiên bản lộ trình; ghi quyết định | QueueService, AIClient, RouteRepository và WebSocket |
| `QueueService` và `queue_router` | Hospital Operations | Tổng hợp số người chờ, đang khám, thời gian chờ | VisitProgress, ServicePoint; kết quả được dùng bởi nhân viên và bộ định tuyến |
| `PackageService`, `package_router`, `doctor_router`, `service_order_router` | Catalog & Clinical Configuration | Gói khám, dịch vụ, lịch bác sĩ và chỉ định dịch vụ | Package, ExamService, DoctorSchedule, VisitProgress |
| `admin_router` và `configuration_router` | Administration & Configuration | Quản lý tài khoản/cấu hình; duyệt hồ sơ doanh nghiệp theo API | Kiểm tra quyền; PatientService và database |
| `AIClient` + `ai-service` | Route Inference | Sắp thứ tự dịch vụ theo thời gian chờ và thời gian phục vụ; dự phòng heuristic | Backend gọi HTTP đồng bộ tới AI service; AI service không sở hữu database nghiệp vụ |
| `patient-app` | Patient & Enterprise Experience | UI đăng ký cá nhân/doanh nghiệp, đặt lịch, thông báo, hồ sơ, cổng doanh nghiệp | REST `/api/v1`, WebSocket theo lượt khám và dữ liệu backend |
| `web-staff` | Staff Experience | UI tiếp nhận, điểm dịch vụ, tư vấn và tổng quan hàng đợi | REST/WebSocket; mã nguồn hiện vẫn có luồng demo/token giả lập |

Các miền hiện chưa tách thành service sở hữu dữ liệu riêng. Các luồng REST trong cùng backend chia sẻ schema PostgreSQL; chỉ phần suy luận route được triển khai thành service riêng.

## Current System Architecture

### Kiến trúc đang chạy

```text
┌────────────────────┐       ┌───────────────────────────────┐
│ patient-app        │──────▶│ FastAPI backend               │──────▶ PostgreSQL
│ React + TypeScript │ REST  │ Routers → Services → Repos/ORM│
└────────────────────┘       │                               │
                             │ WebSocket /ws, /ws/patient     │
┌────────────────────┐       │                               │
│ web-staff          │──────▶│ AIClient ── HTTP ──▶ ai-service│
│ React + TypeScript │       └───────────────────────────────┘
└────────────────────┘
```

- Hai frontend React/TypeScript dùng Vite: `frontend/patient-app` cho người bệnh/doanh nghiệp và `frontend/web-staff` cho nhân viên.
- Backend là ứng dụng FastAPI dạng **modular monolith**, phân lớp API router → service → repository/SQLAlchemy ORM. REST được gom dưới `/api/v1`; WebSocket phát cập nhật hàng đợi, tiến độ và lộ trình.
- Docker Compose hiện khai báo PostgreSQL 16, backend và AI service. Backend dùng SQLAlchemy; Alembic có migration files. Database layer cũng hỗ trợ SQLite cho local/test.
- AI service là ứng dụng FastAPI riêng cho inference lộ trình. Mã routing hiện tại tính cost từ thời gian chờ + thời gian phục vụ, có ưu tiên bệnh nhân; khi service timeout/lỗi, backend tự chọn heuristic fallback. Nhãn `AI_RL` trong response không đồng nghĩa repo có pipeline huấn luyện hoặc model RL đã triển khai.
- Cấu hình Compose hiện đặt `DEMO_MODE=true`; giao diện `web-staff` còn có account/token demo. Đây là trạng thái chạy demo/phát triển, không nên xem mặc định là cấu hình production.

### Đánh giá cho quy mô bệnh viện lớn

Mã hiện tại là nền tảng prototype/modular monolith có các module nghiệp vụ hữu ích, nhưng chưa thể kết luận đã sẵn sàng cho bệnh viện lớn hoặc nhiều cơ sở. Trong Compose chỉ có một backend và một PostgreSQL; chưa thấy broker/message queue, cache/distributed session, API gateway riêng, object storage/PACS integration, HA/read replicas hay deployment orchestration. WebSocket connections được giữ trong bộ nhớ của một process, nên muốn chạy nhiều backend replicas cần cơ chế pub/sub hoặc event broker dùng chung.

Hướng thiết kế nên giữ modular monolith lúc đầu nhưng đặt boundary rõ cho Identity, Patient/Consent, Appointment, Clinical/Visit, Queue/Route, Enterprise, Billing và Notifications. Trước khi scale ngang: làm backend stateless, tách secret/demo flags khỏi cấu hình mặc định, áp dụng migrations có kiểm soát thay vì dựa vào tạo bảng tự động lúc startup, thêm audit/observability, backups/HA và kiểm tra concurrency/transaction cho booking, quota và check-in. Chỉ tách các domain thành microservices khi có nhu cầu scale/độc lập phát hành rõ; khi đó dùng API/event contracts, outbox/idempotency và chính sách dữ liệu/consent xuyên service. Nội dung này là khuyến nghị thiết kế, không phải thành phần đang có trong repo.

## Primary Workflows

### Workflow 1: Đăng ký tài khoản cá nhân

1. Người dùng chọn tab **Tài khoản cá nhân** trong `AuthPage`, nhập thông tin tài khoản và hồ sơ chính chủ.
2. `POST /api/v1/auth/register-patient` kiểm tra trùng username, tạo Account `PENDING`, hồ sơ Patient chính chủ và mã xác minh có hạn dùng.
3. Luồng hiện tại là **demo verification**: mã được trả về cho giao diện, không gửi SMS/email. Gửi mã hợp lệ qua `/auth/verify-patient` xác minh tài khoản và cấp JWT; đăng nhập sau đó yêu cầu trạng thái `ACTIVE`.
4. Người dùng có thể quản lý hồ sơ chính và tạo/liên kết hồ sơ người thân. Quyền truy cập dữ liệu phải theo account sở hữu hồ sơ.

### Workflow 2: Bệnh nhân cá nhân mua gói, đặt hẹn và đi khám

1. Bệnh nhân chọn gói cá nhân đang hoạt động. Backend tạo PatientPackageRegistration `PENDING_APPROVAL`.
2. Điều phối viên có quyền duyệt chuyển trạng thái sang `APPROVED`; người bệnh thực hiện bước thanh toán **demo**, chuyển sang `PAID`. Repo có API duyệt và thanh toán demo; chưa xác nhận có thanh toán cổng thật.
3. Người bệnh đặt lịch từ gói đã thanh toán. Backend kiểm tra múi giờ, thời điểm tương lai, giờ/ngày làm việc, khung bác sĩ và trùng lịch đang hiệu lực; sinh mã lịch hẹn/QR.
4. Ngày hẹn, người bệnh check-in bằng QR/mã. Backend kiểm tra chủ hồ sơ, ngày hẹn và trạng thái; nếu chưa có Visit thì tạo một Visit duy nhất và đánh dấu Appointment `CHECKED_IN`.
5. Backend tạo lộ trình ban đầu bằng RouteService. Service lấy hàng đợi hiện tại, gọi AI service; khi lỗi/timeout dùng heuristic fallback. Lộ trình được lưu, sự kiện được phát qua WebSocket.
6. Nhân viên cập nhật VisitProgress qua các trạng thái; thay đổi hàng đợi/tiến độ được phát realtime. Người bệnh xem lượt khám, lộ trình và các hồ sơ/kết quả được lưu trong hệ thống.

### Workflow 3: Bệnh nhân cá nhân tham gia doanh nghiệp

1. Đại diện doanh nghiệp tạo mã từ thẻ **Mã tham gia doanh nghiệp** trên trang chủ (cũng có thể mở lại trong hồ sơ doanh nghiệp). Mã dài 16 ký tự, dùng một lần; backend chỉ trả mã rõ lúc tạo, lưu hash cùng doanh nghiệp và đặt hạn 10 phút.
2. Bệnh nhân tra cứu/chọn doanh nghiệp đang hoạt động, nhập mã. Backend kiểm tra mã tồn tại, thuộc đúng doanh nghiệp, chưa hết hạn và chưa dùng; sau đó đánh dấu đã dùng trong cùng transaction với việc tạo yêu cầu để hai lượt đồng thời không thể cùng đổi mã.
3. Nếu mã không hợp lệ, hết hạn hoặc đã dùng, API trả thông báo riêng để bệnh nhân yêu cầu doanh nghiệp tạo mã mới. Nếu hợp lệ, hồ sơ nhận trạng thái `CHO_DUYET`; UI báo gửi thành công và cập nhật trạng thái chờ duyệt.
4. Đại diện doanh nghiệp xem yêu cầu và duyệt thành `DA_THAM_GIA` hoặc từ chối. Khi rời công ty, consent và liên kết doanh nghiệp được xóa.
5. Consent có thể cập nhật riêng sau đó. Không được coi việc tham gia doanh nghiệp là consent chia sẻ sức khỏe mặc định; truy vấn summaries chỉ lấy hồ sơ đã tham gia, đã đồng ý và summary đã publish.
6. Doanh nghiệp cũng có thể tạo hồ sơ nhân viên hộ. Hồ sơ này không có account cá nhân và được tạo với consent chia sẻ sức khỏe tắt; nhân viên chỉ tự nhận thông báo in-app nếu có tài khoản phù hợp.

### Workflow 4: Doanh nghiệp đăng ký đối tác và tổ chức khám đoàn

1. Người đại diện chọn tab **Doanh nghiệp**, gửi thông tin pháp nhân, MST, địa chỉ, người đại diện và thông tin đăng nhập qua `/auth/register-company`.
2. Backend tạo Company `PENDING_APPROVAL` và Account `PENDING_COMPANY`. Đăng nhập bị chặn tới khi admin duyệt; API admin có danh sách chờ, approve và reject. Trong `web-staff` hiện chưa thấy màn hình vận hành duyệt doanh nghiệp, vì vậy luồng duyệt có API nhưng cần giao diện/quy trình admin thực tế.
3. Sau khi kích hoạt, thay đổi người đại diện/liên hệ được gửi thành CompanyProfileChangeRequest; hồ sơ Company hiện tại chỉ đổi khi admin approve. Admin reject kèm lý do. Có endpoint demo approve được bảo vệ bằng `DEMO_MODE`; frontend hiển thị công cụ này trong môi trường development.
4. Đại diện đăng ký gói khám đoàn; theo code hiện tại, thao tác tạo CompanyPackageRegistration đánh dấu `ACTIVE` ngay, không có bước duyệt gói bệnh viện riêng.
5. Đại diện tạo đợt `DRAFT`, phân nhân viên đã `DA_THAM_GIA` trong giới hạn số lượng gói. Khi gán người đầu tiên, đợt chuyển `CONFIRMED`.
6. Khi doanh nghiệp khóa đợt, danh sách được chốt, trạng thái duyệt chuyển `PENDING_APPROVAL` và đợt xuất hiện trong hàng đợi duyệt của admin bệnh viện. Nhân viên có account nhận thông báo in-app về trạng thái chờ duyệt.
7. Admin bệnh viện chỉ có thể duyệt đợt đang khóa và chờ duyệt. Khi duyệt, database lưu `APPROVED`, admin và thời điểm duyệt; doanh nghiệp và nhân viên có account nhận thông báo in-app. Đợt đã duyệt hiển thị nhãn đã duyệt và không thể mở lại, chỉnh sửa, thay đổi nhân sự hoặc hủy. Nếu doanh nghiệp mở lại một đợt chưa duyệt, yêu cầu chờ duyệt bị hủy và đợt không thể được duyệt khi đang mở; doanh nghiệp phải khóa lại để gửi lại.
8. Nhân viên xem trạng thái và ngày khám trong trang Lịch hẹn. Chỉ đợt `APPROVED` mới hiển thị QR/mã check-in; đợt đang chờ duyệt chưa có mã check-in.
9. Admin bệnh viện dùng mục **Duyệt đợt khám đoàn** trong `web-staff`. Khi chạy Vite ở development, ứng dụng mở thẳng trang admin với dữ liệu demo đã nạp; nút **Làm mới** đặt lại các đợt mẫu. Thao tác demo chỉ đổi trạng thái trên trang, không gọi API và không ghi database. Có thể thoát demo để chuyển sang danh sách backend thật.
10. Sau khám, bệnh viện publish HealthSummary. Doanh nghiệp chỉ xem summaries đã publish của nhân viên đã được duyệt và còn bật consent.

## Cross-Service Data Flows

- **Patient app → backend:** REST mang thông tin đăng ký, yêu cầu gói/lịch hẹn, hồ sơ, consent và đọc dữ liệu lượt khám. Backend dùng account/role và quyền sở hữu hồ sơ trước khi trả dữ liệu.
- **Patient app ↔ WebSocket backend:** app theo dõi sự kiện cho visit của mình; backend giới hạn kênh bệnh nhân theo visit đã xác thực, trong khi kênh staff nhận sự kiện hàng đợi/tiến độ.
- **Backend → AI service:** RouteService kết hợp trạng thái visit, dịch vụ còn lại và QueueService metrics rồi gọi HTTP inference. Nếu AI không phản hồi đúng giới hạn, backend tự tính phương án heuristic; dữ liệu AI không phải source-of-truth, Route và RouteStep đã lưu trong database mới là trạng thái nghiệp vụ.
- **Staff web → backend:** giao diện nhân viên nhận queue/visit state; cập nhật trạng thái dịch vụ làm thay đổi VisitProgress và cập nhật số liệu queue được tổng hợp từ database.
- **Enterprise → patient/clinical:** CompanyBatchPatient nối đợt khám tới Patient; notification gửi lịch/chốt/hủy tới account chính chủ. HealthSummary lấy thông tin từ Patient, Company và Visit, nhưng API doanh nghiệp lọc theo membership + consent + publish status.
- **Không có giao tiếp service-to-service giữa các domain nghiệp vụ hiện nay:** các module dùng chung database và gọi service trong process. PostgreSQL là source of truth trung tâm.

## Business Workflow Sequence

<!-- mermaid-checked: every participant uses `participant Id as "Label"`, no \n in aliases/messages/notes, every alt/opt/loop closed by end, no `:` inside any alias -->
```mermaid
sequenceDiagram
    participant Patient as "Bệnh nhân"
    participant App as "Patient App"
    participant API as "FastAPI Backend"
    participant DB as "PostgreSQL"
    participant Coord as "Điều phối viên"
    participant AI as "AI Route Service"
    participant Staff as "Nhân viên bệnh viện"
    participant WS as "WebSocket"

    Patient->>App: Đăng ký tài khoản cá nhân
    App->>API: POST /auth/register-patient
    API->>DB: Tạo account pending, patient profile và mã xác minh
    DB-->>API: Lưu thành công
    API-->>App: Trả mã xác minh demo
    Patient->>App: Nhập mã xác minh
    App->>API: POST /auth/verify-patient
    API->>DB: Kiểm tra mã và kích hoạt tài khoản
    DB-->>API: Tài khoản hợp lệ
    API-->>App: Cấp JWT

    Patient->>App: Chọn gói khám cá nhân
    App->>API: Tạo yêu cầu đăng ký gói
    API->>DB: Lưu registration pending approval
    Coord->>API: Duyệt đăng ký gói
    API->>DB: Chuyển registration sang approved
    Patient->>App: Xác nhận thanh toán demo
    App->>API: Hoàn tất thanh toán demo
    API->>DB: Chuyển registration sang paid
    Patient->>App: Chọn ngày và đặt lịch
    App->>API: Tạo appointment
    API->>DB: Kiểm tra điều kiện và lưu appointment
    Patient->>App: Check in bằng QR hoặc mã hẹn
    App->>API: Check in appointment
    API->>DB: Tạo Visit và chuyển appointment sang checked in

    API->>DB: Đọc dịch vụ cần khám và queue metrics
    API->>AI: Tính thứ tự dịch vụ phù hợp
    alt AI service phản hồi
        AI-->>API: Trả route và thời gian dự kiến
    else AI lỗi hoặc timeout
        API->>API: Tính route bằng heuristic fallback
    end
    API->>DB: Lưu Route và RouteStep
    API-)WS: Phát route applied và queue events
    Staff->>API: Cập nhật tiến độ dịch vụ
    API->>DB: Lưu VisitProgress mới
    API-)WS: Phát sự kiện tiến độ và hàng đợi
    App-->>Patient: Hiển thị lộ trình và tiến độ khám
```

## Business Rules & Decision Logic

### Trạng thái và quyết định nghiệp vụ

- **Tài khoản cá nhân:** `PENDING` trong lúc chờ xác minh demo; đăng nhập chỉ khi `ACTIVE`. Mã xác minh lưu dạng hash và có TTL.
- **Tài khoản doanh nghiệp:** `PENDING_COMPANY` và Company `PENDING_APPROVAL`; login từ chối khi chưa được admin duyệt. MST và username phải duy nhất theo kiểm tra hiện tại.
- **Đổi hồ sơ doanh nghiệp:** một request `PENDING_APPROVAL` cho mỗi doanh nghiệp tại một thời điểm; dữ liệu Company gốc không thay đổi cho tới khi admin approve. Trạng thái request gồm chờ duyệt, đã duyệt, từ chối.
- **Gói cá nhân:** `PENDING_APPROVAL → APPROVED → PAID`; chỉ đăng ký đã trả demo mới đủ điều kiện đặt lịch theo UI chuẩn.
- **Lịch hẹn:** phải ở tương lai, đúng giờ hoạt động của cơ sở, không trùng lịch `CONFIRMED` cùng hồ sơ/gói; check-in đúng ngày hẹn và chỉ tạo tối đa một Visit cho Appointment.
- **Thời gian tiếp nhận hiện hard-code trong service:** Chủ nhật nghỉ; thứ Hai–thứ Sáu 06:30–11:00 và 13:30–15:30; thứ Bảy chỉ 06:30–11:00 theo múi giờ cơ sở.
- **Company membership:** nhân viên yêu cầu → `CHO_DUYET` → `DA_THAM_GIA` hoặc `TU_CHOI`; quyền chia sẻ health summary là consent riêng, có thể rút lại hoặc bị tắt khi rời doanh nghiệp.
- **Company join code:** mỗi mã có 16 ký tự hex, chỉ lưu dạng SHA-256 hash, gắn với một doanh nghiệp, hết hạn sau 10 phút và chỉ được đổi một lần. Mã đã dùng bị từ chối kể cả khi còn hạn; mã không tồn tại và mã thuộc doanh nghiệp khác cũng bị từ chối. Không cho đổi mã nếu hồ sơ đã có yêu cầu đang chờ hoặc đã tham gia.
- **Đợt khám đoàn:** `DRAFT` chuyển `CONFIRMED` khi có phân bổ; khóa sẽ gửi duyệt (`PENDING_APPROVAL`); chỉ admin bệnh viện duyệt được đợt đang khóa và chờ duyệt. Mở lại đợt chưa duyệt hủy trạng thái chờ duyệt; phải khóa lại để gửi lại. Đợt `APPROVED` không được mở lại, sửa, thay đổi nhân sự hoặc hủy; duyệt ghi người duyệt/thời điểm và tạo thông báo cho doanh nghiệp. Không sửa/gán khi locked hoặc đợt đã hoàn tất/hủy; không vượt quota; mở lại phải có lý do.
- **HealthSummary:** doanh nghiệp chỉ đọc summary `PUBLISHED` của nhân viên `DA_THAM_GIA` đã consent.
- **Routing:** tối ưu theo queue wait + service time và ưu tiên; đề xuất route mới chỉ được áp dụng khi tiết kiệm ít nhất ngưỡng cấu hình (mặc định 3 phút). Fallback được gắn nhãn `HEURISTIC_FALLBACK`.

### Transaction, authorization và audit

- Các thay đổi nghiệp vụ quan trọng ghi SystemLog và commit qua SQLAlchemy session; check-in tạo Visit và cập nhật Appointment trong cùng luồng xử lý.
- JWT xác định account và role; `require_permission` kiểm tra quyền theo role. Endpoints doanh nghiệp xác minh company do account đó quản lý; API patient kiểm tra hồ sơ/lượt khám thuộc account trước khi trả dữ liệu.
- Role ADMIN có quyền toàn cục theo permission map; API duyệt đợt khám doanh nghiệp dùng quyền `company:manage` và có trang quản trị trong `web-staff`. Chế độ demo trên trang chỉ mô phỏng giao diện; quy trình thật vẫn dùng dữ liệu và API backend.
- Không có event broker/outbox được phát hiện. Notification in-app được lưu database; WebSocket là kênh realtime riêng trong process và không thay thế bản ghi notification bền vững.
