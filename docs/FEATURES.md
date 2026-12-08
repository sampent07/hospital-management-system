# DANH SÁCH TÍNH NĂNG HỆ THỐNG (SYSTEM FEATURES)
## Smart OPD Orchestration Platform — Hệ thống điều phối khám chữa bệnh thông minh

> **Tài liệu tham chiếu:** `docs/USE_CASES.md`, `docs/DOMAIN_RULES.md`, `docs/ERD.md`, `AGENTS.md`.  
> **Phiên bản:** 1.0  
> **Cập nhật:** Tháng 11/2026

---

## 1. TỔNG QUAN HỆ THỐNG & CÁC VAI TRÒ (ACTORS)

Hệ thống được thiết kế nhằm **tối ưu hóa quy trình khám ngoại trú, giảm tối đa thời gian chờ và thời gian lưu viện** của bệnh nhân thông qua cơ chế điều phối lộ trình động bằng Học tăng cường (Reinforcement Learning - RL) kết hợp thuật toán dự phòng Heuristic dựa trên luật (Rule-based Fallback).

### 4 Nhóm vai trò người dùng chính:
1. **Bệnh nhân (`PATIENT`)**: Ứng dụng Kiosk và Mobile Web/PWA (`patient-app`). Tự check-in tiếp nhận, xem lộ trình khám cá nhân hóa, xem hàng đợi theo thời gian thực, yêu cầu tính lại lộ trình và xem kết quả/đơn thuốc.
2. **Bác sĩ (`DOCTOR`)**: Ứng dụng quản trị tác nghiệp (`web-staff`). Tiếp nhận lượt khám tại phòng chỉ định, khám lâm sàng, chỉ định dịch vụ bổ sung theo triệu chứng, ghi nhận kết quả cận lâm sàng, kê đơn, kết luận khám và ủy quyền cho thư ký.
3. **Thư ký y khoa / Điều phối viên / Lễ tân (`COORDINATOR`)**: Ứng dụng quản trị tác nghiệp (`web-staff`). Tiếp nhận bệnh nhân tại quầy, quản trị hàng đợi phòng khám, chuyển trạng thái dịch vụ (bắt đầu/hoàn thành/hoàn tác trong 60s), hỗ trợ tính lại lộ trình hộ bệnh nhân, quản lý lịch hẹn và nhận ủy quyền từ bác sĩ.
4. **Quản trị viên (`ADMIN`)**: Cổng quản trị viện (`web-staff/admin`). Quản lý người dùng, phân quyền RBAC, cấu hình điểm dịch vụ, cấu hình danh mục gói/dịch vụ/ràng buộc lâm sàng, theo dõi dashboard thời gian chờ toàn viện và kiểm tra nhật ký kiểm toán bất biến.

---

## 2. MA TRẬN PHÂN CHIA TÍNH NĂNG THEO PHÂN HỆ NGHIỆP VỤ

### Phân hệ 1: Xác thực, Phân quyền & Quản lý Tài khoản (Auth & Identity)

| Mã | Tên tính năng | Mô tả chi tiết | Vai trò | Giao diện / API |
|---|---|---|---|---|
| **AUTH-01** | Đăng ký & Xác thực Bệnh nhân | Đăng ký tài khoản qua SĐT/Email, gửi mã OTP xác minh, đăng nhập bảo mật bằng JWT. | Patient | `patient-app/Login.tsx`<br>`/api/v1/auth/patient/register` |
| **AUTH-02** | Đăng ký & Duyệt Nhân viên | Bác sĩ/Thư ký đăng ký tài khoản (trạng thái ban đầu `PENDING`), Admin duyệt chuyển sang `ACTIVE` hoặc từ chối `REJECTED`. | Coordinator, Doctor, Admin | `web-staff/Login.tsx`<br>`/api/v1/auth/staff/register` |
| **AUTH-03** | Đăng nhập Đa vai trò | Hỗ trợ đăng nhập phân quyền RBAC cho Doctor, Coordinator, Admin. Tự động điều hướng đúng giao diện chức năng. | Tất cả | `web-staff/Login.tsx`<br>`/api/v1/auth/login` |
| **AUTH-04** | Quản lý Hồ sơ cá nhân | Xem, đổi mật khẩu và cập nhật thông tin cá nhân (họ tên, liên hệ, ảnh đại diện). | Tất cả | `ProfileModal.tsx`<br>`/api/v1/auth/me` |
| **AUTH-05** | Phân quyền & Gán điểm phụ trách | Admin gán vai trò (`DOCTOR`, `COORDINATOR`, `ADMIN`) và gán điểm dịch vụ mặc định (`assigned_service_point_id`) cho nhân viên. | Admin | `admin/Accounts.tsx`<br>`/api/v1/admin/accounts/{id}/role` |
| **AUTH-06** | Khóa & Xóa mềm tài khoản | Admin vô hiệu hóa (`DISABLED`) hoặc xóa mềm (`DELETED`) tài khoản. Chấm dứt phiên làm việc ngay lập tức. | Admin | `admin/Accounts.tsx`<br>`/api/v1/admin/accounts/{id}/status` |

---

### Phân hệ 2: Danh mục Gói khám, Dịch vụ & Hợp đồng Doanh nghiệp (Catalog & Packages)

| Mã | Tên tính năng | Mô tả chi tiết | Vai trò | Giao diện / API |
|---|---|---|---|---|
| **PKG-01** | Quản lý Danh mục Dịch vụ khám | CRUD danh mục dịch vụ (mã DV, tên, nhóm CLS/chuyên khoa, thời gian khám trung bình, giá, yêu cầu mẫu bệnh phẩm). | Admin | `admin/ExamServices.tsx`<br>`/api/v1/admin/exam-services` |
| **PKG-02** | Quản lý Gói khám & Cấp độ gói | Thiết lập các gói khám sức khỏe tổng quát/chuyên sâu và các cấp độ gói (Tiêu chuẩn, Nâng cao, VIP) kèm danh sách dịch vụ cấu thành. | Admin | `admin/Packages.tsx`<br>`/api/v1/admin/packages` |
| **PKG-03** | Xem & Tìm kiếm Gói khám | Bệnh nhân tra cứu thông tin chi tiết các gói khám, chi phí và danh mục quyền lợi trước khi đăng ký. | Patient | `patient-app/Packages.tsx`<br>`/api/v1/packages` |
| **PKG-04** | Trợ lý gợi ý gói khám theo triệu chứng | Trợ lý khảo sát nhanh (đối tượng, độ tuổi, giới tính, triệu chứng) để gợi ý gói khám phù hợp. Hiển thị cảnh báo phi y khoa chuẩn mực. | Patient | `patient-app/PackageAdvisor.tsx`<br>`/api/v1/packages/advise` |
| **PKG-05** | Quản lý Khách hàng Doanh nghiệp | Quản lý hồ sơ đối tác doanh nghiệp, hợp đồng khám sức khỏe định kỳ theo đợt, số lượng nhân viên và hạn mức gói. | Admin | `admin/Companies.tsx`<br>`/api/v1/admin/companies` |

---

### Phân hệ 3: Ràng buộc Lâm sàng & Tính nhất quán (Clinical Constraints)

| Mã | Tên tính năng | Mô tả chi tiết | Vai trò | Giao diện / API |
|---|---|---|---|---|
| **CST-01** | Quản lý Bảng Ràng buộc Quy tắc | Quản lý 4 nhóm ràng buộc: giữa gói khám, giữa gói & cấp độ, giữa các bước khám (thứ tự, phụ thuộc, loại trừ), giữa bước khám với gói/cấp độ. | Admin | `admin/Constraints.tsx`<br>`/api/v1/admin/constraints` |
| **CST-02** | Kiểm tra Tính nhất quán Ràng buộc | Thuật toán kiểm tra đồ thị phụ thuộc chu trình (cyclic dependency) hoặc mâu thuẫn ràng buộc trước khi lưu vào CSDL. | Admin | `admin/Constraints.tsx`<br>`/api/v1/admin/constraints/validate` |
| **CST-03** | Bộ thẩm định Ràng buộc động | Mọi lộ trình AI sinh ra hoặc chỉ định bổ sung của bác sĩ đều phải tự động đi qua bộ kiểm tra ràng buộc trước khi phê duyệt. | Hệ thống | Tích hợp trong Service layer |

---

### Phân hệ 4: Tiếp nhận & Quản lý Lượt khám (Reception & Visits)

| Mã | Tên tính năng | Mô tả chi tiết | Vai trò | Giao diện / API |
|---|---|---|---|---|
| **VST-01** | Tiếp nhận tại Quầy Lễ tân | Thư ký tra cứu mã BN/CCCD, chọn gói khám hoặc diện khám theo chỉ định, tạo lượt khám mới (`Visit`) và kích hoạt lộ trình. | Coordinator | `web-staff/Reception.tsx`<br>`/api/v1/visits/reception` |
| **VST-02** | Tự Tiếp nhận (Kiosk / Mobile Check-in) | Bệnh nhân quét mã QR hẹn khám hoặc quét CCCD trên Kiosk/App để tự mở lượt khám, không cần xếp hàng tại quầy lễ tân. | Patient | `patient-app/CheckIn.tsx`<br>`/api/v1/visits/self-check-in` |
| **VST-03** | Xem Hồ sơ & Lịch sử Khám bệnh | Tra cứu toàn bộ hồ sơ bệnh án điện tử (`MedicalRecord`), tiền sử dị ứng, các lần khám trước và kết quả chi tiết. | Doctor, Coordinator, Patient | `PatientDetailModal.tsx`<br>`/api/v1/patients/{id}/history` |
| **VST-04** | Quản lý Vòng đời Tiến độ Dịch vụ | Chuyển dịch vụ qua các trạng thái tuần tự: `NOT_STARTED` → `WAITING` → `IN_PROGRESS` → `COMPLETED`. | Doctor, Coordinator | `MyServicePoint.tsx`<br>`/api/v1/visits/progress/{id}/status` |
| **VST-05** | Hoàn tác Trạng thái Dịch vụ (Undo) | Cho phép đảo ngược thao tác nhầm trong cửa sổ vàng 60 giây (`STATUS_UNDO_WINDOW_SECONDS`) kèm khóa phiên bản lạc quan. | Doctor, Coordinator | `MyServicePoint.tsx`<br>`/api/v1/visits/progress/{id}/undo` |

---

### Phân hệ 5: Hàng đợi Động & Điểm Dịch vụ (Queue & Service Points)

| Mã | Tên tính năng | Mô tả chi tiết | Vai trò | Giao diện / API |
|---|---|---|---|---|
| **QUE-01** | Cấu hình Điểm Dịch vụ | Thiết lập số bàn khám/thiết bị, công suất phục vụ, sức chứa hàng đợi tối đa và thời gian khám trung bình chuẩn. | Admin | `admin/ServicePoints.tsx`<br>`/api/v1/admin/service-points` |
| **QUE-02** | Điều phối Nhân lực theo Điểm | Phân bổ bác sĩ/thư ký trực tiếp vào các phòng khám, bàn lấy mẫu hoặc buồng chẩn đoán hình ảnh. | Admin | `admin/ServicePoints.tsx`<br>`/api/v1/admin/service-points/{id}/staff` |
| **QUE-03** | Bảng Hàng đợi Điểm phụ trách | Nhân viên xem danh sách bệnh nhân đang chờ (`WAITING`), đang khám (`IN_PROGRESS`) tại phòng mình phụ trách, hỗ trợ đổi phòng linh hoạt. | Doctor, Coordinator | `MyServicePoint.tsx`<br>`/api/v1/queue/service-point/{id}` |
| **QUE-04** | Bảng Hàng đợi Điện tử (Bệnh nhân) | Bệnh nhân xem số thứ tự cá nhân, số người đang chờ phía trước và thời gian ước tính đến lượt khám qua điện thoại/Kiosk. | Patient | `patient-app/QueueBoard.tsx`<br>`/api/v1/queue/patient-status` |
| **QUE-05** | Giám sát Hàng đợi Toàn viện Realtime | Màn hình trung tâm hiển thị tải trọng, độ dài hàng đợi và cảnh báo ùn ứ của toàn bộ các điểm dịch vụ trong bệnh viện. | Admin | `admin/HospitalQueueOverview.tsx`<br>`/api/v1/queue/overview` |

---

### Phân hệ 6: Điều phối & Tối ưu Lộ trình Thông minh (AI Route Orchestration)

| Mã | Tên tính năng | Mô tả chi tiết | Vai trò | Giao diện / API |
|---|---|---|---|---|
| **RTE-01** | Khởi tạo Lộ trình Khám Tối ưu | Tự động tính toán lộ trình khám đa dịch vụ tối ưu ngay khi bệnh nhân tiếp nhận (gọi mô hình RL qua `ai-service`). | Hệ thống | `/api/v1/routes/generate` |
| **RTE-02** | Heuristic Rule-based Fallback | Cơ chế dự phòng thông minh khi AI timeout (>500ms), lỗi mạng hoặc dịch vụ nằm ngoài tập hoạt động của mô hình RL. | Hệ thống | Logic nội bộ Backend |
| **RTE-03** | Theo dõi Tiến độ Lộ trình Trực quan | Giao diện bản đồ tiến trình khám động (`Live Journey`): hiển thị bước hiện tại, điểm đến tiếp theo, vị trí phòng và trạng thái từng dịch vụ. | Patient | `patient-app/LiveJourney.tsx`<br>`/api/v1/routes/my-route` |
| **RTE-04** | Yêu cầu Tính lại Lộ trình Động | Cho phép bệnh nhân yêu cầu tính lại lộ trình khi phát sinh chậm trễ (áp dụng giãn cách cooldown 30s giữa các lần gọi). | Patient | `patient-app/LiveJourney.tsx`<br>`/api/v1/routes/recalculate` |
| **RTE-05** | Quyết định Đổi / Giữ Lộ trình | Khi AI tìm thấy lộ trình tiết kiệm $\ge$ 3 phút (`ROUTE_MIN_IMPROVEMENT_MINUTES`), giao diện hiển thị hộp thoại so sánh để bệnh nhân tự quyết định. | Patient | `RouteDecisionModal.tsx`<br>`/api/v1/routes/decision` |
| **RTE-06** | Thư ký Hỗ trợ Đổi Lộ trình | Nhân viên điều phối thực hiện thao tác tính lại và đổi lộ trình hộ bệnh nhân lớn tuổi/khó khăn công nghệ (ghi nhận cờ `is_assisted`). | Coordinator | `RouteSupportModal.tsx`<br>`/api/v1/routes/assist-decision` |

---

### Phân hệ 7: Khám Lâm sàng, Chỉ định & Đơn thuốc (Doctor Clinical Workflow)

| Mã | Tên tính năng | Mô tả chi tiết | Vai trò | Giao diện / API |
|---|---|---|---|---|
| **CLN-01** | Bàn Khám Bác sĩ (Consultation Desk) | Không gian làm việc tích hợp: xem tiền sử, ghi nhận triệu chứng, khám thể lực, nhịp tim, huyết áp, cân nặng, chiều cao. | Doctor | `DoctorConsultation.tsx`<br>`/api/v1/clinical/consultations` |
| **CLN-02** | Chỉ định Dịch vụ theo Triệu chứng | Bác sĩ chỉ định các xét nghiệm máu, nước tiểu, X-quang, siêu âm bổ sung (`ServiceOrder`). Hệ thống tự động nạp vào lộ trình khám. | Doctor (chỉ BS) | `DoctorConsultation.tsx`<br>`/api/v1/service-orders` |
| **CLN-03** | Ghi nhận Kết quả Cận lâm sàng | Bác sĩ/KTV cận lâm sàng cập nhật chỉ số xét nghiệm, kết luận chẩn đoán hình ảnh và đính kèm liên kết kết quả. | Doctor | `DoctorConsultation.tsx`<br>`/api/v1/clinical/results` |
| **CLN-04** | Kê Đơn thuốc Điện tử | Lập đơn thuốc (`Prescription`) gồm danh mục thuốc, hàm lượng, liều dùng, đường dùng, số ngày uống và lời dặn bác sĩ. | Doctor | `DoctorConsultation.tsx`<br>`/api/v1/clinical/prescriptions` |
| **CLN-05** | Chẩn đoán & Kế hoạch Điều trị | Ghi mã chẩn đoán ICD-10, kết luận tình trạng sức khỏe tổng quát và thiết lập kế hoạch điều trị ngoại trú (`TreatmentPlan`). | Doctor | `DoctorConsultation.tsx`<br>`/api/v1/clinical/diagnoses` |
| **CLN-06** | In Phiếu khám & Xuất Báo cáo PDF | Xuất toàn bộ kết quả lượt khám, bảng chỉ số xét nghiệm, chẩn đoán và đơn thuốc ra định dạng PDF in ấn chuẩn y tế. | Doctor, Coordinator, Patient | `PrintVisitModal.tsx`<br>`/api/v1/visits/{id}/export-pdf` |

---

### Phân hệ 8: Đặt lịch Hẹn & Tái khám (Appointments)

| Mã | Tên tính năng | Mô tả chi tiết | Vai trò | Giao diện / API |
|---|---|---|---|---|
| **APT-01** | Quản lý Lịch hẹn Khám | Bệnh nhân đặt trước ngày giờ khám trực tuyến; Thư ký tiếp nhận, xác nhận hoặc hủy lịch hẹn khám ngoại trú. | Patient, Coordinator | `web-staff/Appointments.tsx`<br>`/api/v1/appointments` |
| **APT-02** | Đặt lịch Hẹn Tái khám | Bác sĩ thiết lập lịch hẹn tái khám cho bệnh nhân sau khi kết thúc lượt khám lâm sàng; hệ thống đồng bộ vào lịch hẹn cá nhân. | Doctor | `DoctorConsultation.tsx`<br>`/api/v1/appointments/follow-up` |

---

### Phân hệ 9: Ủy quyền Nghiệp vụ Y khoa (Delegation & Authorization)

| Mã | Tên tính năng | Mô tả chi tiết | Vai trò | Giao diện / API |
|---|---|---|---|---|
| **ATH-01** | Bác sĩ Ủy quyền cho Thư ký | Bác sĩ tạo giấy ủy quyền điện tử (`Authorization`) cho Thư ký thực hiện một số thao tác hành chính trong khoảng thời gian xác định. | Doctor | `web-staff/Authorization.tsx`<br>`/api/v1/authorizations` |
| **ATH-02** | Thư ký Tiếp nhận & Thực hiện Ủy quyền | Thư ký kiểm tra danh sách ủy quyền hiệu lực và thực hiện tác vụ theo phạm vi cho phép; ghi nhật ký minh bạch. | Coordinator | `web-staff/Authorization.tsx`<br>`/api/v1/authorizations/accept` |
| **ATH-03** | Hủy & Thu hồi Ủy quyền | Bác sĩ chủ động chấm dứt hiệu lực ủy quyền trước hạn; hệ thống tự động hết hạn khi quá khung thời gian. | Doctor | `web-staff/Authorization.tsx`<br>`/api/v1/authorizations/{id}/revoke` |

---

### Phân hệ 10: Giám sát, Thống kê & Kiểm toán (Analytics & Audit Logs)

| Mã | Tên tính năng | Mô tả chi tiết | Vai trò | Giao diện / API |
|---|---|---|---|---|
| **ADM-01** | Dashboard Thống kê Hiệu suất | Biểu đồ trực quan về thời gian chờ trung bình, thời gian lưu viện, số lượt khám hoàn thành và hiệu suất từng điểm dịch vụ. | Admin | `admin/AdminOverview.tsx`<br>`/api/v1/admin/analytics/summary` |
| **ADM-02** | Nhật ký Hệ thống Bất biến (Audit Log) | Lưu vết toàn bộ thao tác quan trọng: đăng nhập, phân quyền, cấu hình hệ thống. Dữ liệu chỉ ghi (`Insert-Only`), không sửa/xóa. | Admin | `admin/SystemLogs.tsx`<br>`/api/v1/admin/audit-logs` |
| **ADM-03** | Nhật ký Quyết định Lộ trình (Route Log) | Lưu vết mọi quyết định đổi lộ trình: thuật toán (RL vs Heuristic), độ tin cậy, lý do đổi, người bấm chọn (bệnh nhân hay thư ký). | Admin | `/api/v1/admin/route-logs` |
| **ADM-04** | Cảnh báo Quá hạn Dịch vụ (Overdue Alert) | Tự động phát hiện và cảnh báo các dịch vụ vượt quá `1.5` lần (`OVERDUE_FACTOR`) thời gian trung bình để điều phối viên can thiệp. | Admin, Coordinator | Tự động qua WebSocket |

---

## 3. CÁC TÍNH NĂNG KỸ THUẬT & PHI CHỨC NĂNG CỐT LÕI

1. **Điều phối Lộ trình 2 tầng (Two-Tier Optimization):**
   - *Tầng 1 (RL Model):* Mô hình PPO/DQN được đóng gói trong container `ai-service`, suy luận với độ trễ $\le 500$ ms.
   - *Tầng 2 (Heuristic Fallback):* Tự động kích hoạt khi timeout hoặc khi lượt khám chứa dịch vụ ngoài bảng hoạt động RL. Ưu tiên: Khám lâm sàng đầu tiên $\rightarrow$ Cận lâm sàng theo hàng đợi ngắn nhất $\rightarrow$ Kết luận cuối cùng.
2. **Hàng đợi Dẫn xuất Thời gian thực (Derived Realtime Queue):**
   - Không lưu bảng hàng đợi dư thừa; hàng đợi được tính tức thời qua truy vấn tổng hợp SQL View với `GROUP BY` và Window Function `ROW_NUMBER()`.
   - Cập nhật biến động hàng đợi đến Client qua WebSocket trong mục tiêu $\le 2$ giây.
3. **Khóa Phiên bản Lạc quan (Optimistic Concurrency Control):**
   - Mọi bản ghi `VisitProgress` đều chứa cột `version`. Khi 2 nhân viên cùng thao tác, hệ thống trả mã lỗi `409 Conflict`, bảo vệ tính toàn vẹn trạng thái.
4. **Chuẩn hóa Thời gian Toàn cầu (UTC Consistency):**
   - Mọi phép tính toán (thời gian chờ, cửa sổ hoàn tác 60s, giãn cách 30s) và lưu trữ CSDL dùng chuẩn `timestamptz` (UTC).
   - Frontend chỉ làm nhiệm vụ hiển thị theo múi giờ `Asia/Ho_Chi_Minh` qua hàm định dạng dùng chung.
5. **Nguyên tắc Quyết định Lộ trình:**
   - Hệ thống **chỉ gợi ý, người dùng quyết định**. Không tự ý đổi lộ trình của bệnh nhân khi chưa có sự xác nhận rõ ràng.
   - Chỉ hiển thị đề xuất khi lộ trình mới giúp tiết kiệm $\ge 3$ phút so với lộ trình cũ.
