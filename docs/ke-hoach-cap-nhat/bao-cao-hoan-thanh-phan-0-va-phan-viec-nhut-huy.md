# Báo cáo nghiệm thu phần việc Nhựt Huy

Đối chiếu [phân công 03](phan-cong-cong-viec/06-ke-hoach-nhut-huy-nhan-vien-benh-vien.md) với [NV-01](nghiep-vu/01-quy-trinh-kham-doanh-nghiep.md), [NV-02](nghiep-vu/02-xac-nhan-buoc-kham-chong-nham.md) và [NV-05](nghiep-vu/05-rang-buoc-dich-vu-va-goi-kham-thuc-te.md). Dữ liệu nghiệm thu là dữ liệu mẫu.

| Hạng mục | Kết quả kiểm tra |
| --- | --- |
| Phần 0 — Khảo sát và bàn giao seed | `services_and_flow.json` đọc được bằng UTF-8, gồm 26 dịch vụ và 71 quy tắc. Đã kiểm tra mã duy nhất, tham chiếu, ba mức và chu trình thứ tự. Hai danh mục seed đang dùng nhận mức và nhóm song song từ các mã trùng khớp. Toàn bộ JSON sẵn sàng để tích hợp vào Seed v2. |
| A1, B1 — QR/PIN và WebSocket | Cả Web và App bệnh nhân có form xác nhận có mặt bằng QR hoặc PIN cho bước `WAITING`. Test gọi API với QR từ đúng phòng, nhận `visit_progress.patient_signal` trên WebSocket đã xác thực và kiểm tra REST trả thời điểm có mặt trong hàng đợi. Kênh nhân viên kiểm tra quyền xem hàng đợi và đóng kết nối khi phiên bị thu hồi. Test giao diện xác nhận badge xuất hiện và nút bắt đầu gửi đúng phiên bản. Bộ giải mã jsQR 1.4.0 đọc đúng 9/9 ảnh dựng từ SVG của Web Staff, gồm ba payload mẫu ở ba kích thước. Kiểm thử chưa dùng camera vật lý. |
| A2, B2 — Lễ tân check-in lịch cá nhân/doanh nghiệp | Ô nhập mã chung nhận mã gõ tay hoặc đầu đọc QR dạng bàn phím. Danh sách doanh nghiệp lấy lịch từ đợt đã duyệt. Test check-in xác nhận lượt gắn hợp đồng và suất `BOOKED → USED`. Đã thử API backend gọi HTTP tới dịch vụ lộ trình đang chạy, lưu và đọc lại cùng lộ trình `HEURISTIC_FALLBACK`. Test giao diện mở đúng lượt vừa tiếp nhận, hiển thị nguồn và nhóm song song, thử lại bước tạo lộ trình khi API tạm lỗi mà không check-in lại. |
| A3, B3 — Chỉ định, đối tượng và giới hạn gói | Cả xem trước và lưu chỉ định dùng cùng bộ kiểm tra. API danh mục cho bác sĩ gồm cả dịch vụ chưa thuộc gói. Test xác nhận lỗi trả đúng mô tả từ CSDL và quy tắc ngừng hoạt động được bỏ qua. Bảng mới kiểm tra đối tượng của dịch vụ lẻ độc lập với gói. Test giao diện xác nhận bác sĩ thấy đủ Mức 1–3, điều phối viên không thấy phần chỉ định và cảnh báo xem phiếu giữ nguyên mô tả của backend. Lộ trình đã áp dụng hiển thị nhóm song song. |
| Xác nhận của người vận hành | Hoàn tất bởi bác sĩ dùng phiên bản tiến độ. Test kiểm tra hoàn tác trong cửa sổ cấu hình, trạng thái lượt sau hoàn tác và nhật ký. Khi nhiều bước của một lượt hết giờ cùng lúc, hệ thống đóng lượt sau khi tất cả bước kết thúc và ghi nguồn `AUTO_TIMEOUT`. Lộ trình tính lại được lưu ở `PROPOSED` đến khi có quyết định. Backend giữ thứ tự `PRECEDES` đã cấu hình và chặn bắt đầu bước sau khi bước trước của lượt chưa hoàn tất. Theo NV-02 đã chốt, tín hiệu bệnh nhân là **đã có mặt**. |

Phần khảo sát dùng mô tả công khai của bệnh viện để đối chiếu thứ tự tiếp nhận, các nhóm xét nghiệm/chẩn đoán hình ảnh và bước tổng hợp kết quả. Thời lượng trong JSON là tham số demo. [Bệnh viện Đại học Y Dược TP.HCM](https://demobvdaihoc.umc.edu.vn/thu-vien-suc-khoe/kham-suc-khoe-tong-quat-chuan-bi-gi-de-ket-qua-chinh-xac-nhat-p-3354), [Vinmec](https://www.vinmec.com/vie/chuyen-khoa/suc-khoe-tong-quat).

## Kiểm tra lại

Kết quả gói kiểm thử nghiệp vụ **27/27**, các ca WebSocket, tiếp nhận, badge và chỉ định trên Web Staff **7/7**, kiểm thử dịch vụ lộ trình **3/3**. Build thành công ở cả ba giao diện và lint Web Staff đạt.

Trong `backend`:

```powershell
python -m pytest -q tests/test_visit_progress.py tests/test_doctor_service.py tests/test_patient_arrival.py tests/test_reception_checkin.py tests/test_queue.py tests/test_patient_service.py
```

Chạy `npm run build` lần lượt trong `frontend/web-staff`, `frontend/patient-app` và `frontend/web-patient`. Trong `frontend/web-staff`, chạy thêm `npm run lint` và `npm exec -- vitest run src/hooks/useWebSocket.test.ts src/pages/Reception.test.tsx src/pages/MyServicePoint.test.tsx src/pages/DoctorConsultation.test.tsx`.

Triển khai backend và Web Staff cùng phiên bản. Khi mở `/ws`, Web Staff gửi bản tin JSON có trường `token` và đợi sự kiện `staff.connected` trước khi báo đã kết nối. Backend yêu cầu quyền `queue:view` và dùng mã đóng `1008` nếu xác thực thất bại.

Migration `20261214_exam_stages` và `20261214_service_eligibility` đã chạy trên SQLite mẫu, cả khi nâng từ revision trước và khi tạo CSDL mới rồi nạp seed. Hai file SQLite cũ trong workspace có lịch sử Alembic khác nhau và cần được đối chiếu trước khi nâng cấp. Nghiệm thu dùng CSDL riêng.

## Mã nguồn liên quan

- [Tiếp nhận và đọc suất khám](../../backend/app/services/patient_service.py), [tiến độ khám](../../backend/app/services/visit_service.py), [mã QR/PIN](../../backend/app/core/arrival_codes.py), [lộ trình](../../backend/app/services/route_service.py).
- [Chỉ định và kiểm tra điều kiện](../../backend/app/services/order_service.py), [xem trước và lưu phiếu](../../backend/app/services/consultation_service.py), [migration bảng điều kiện](../../backend/alembic/versions/20261214_service_eligibility.py).
- [Điểm dịch vụ](../../frontend/web-staff/src/pages/MyServicePoint.tsx), [quầy tiếp nhận](../../frontend/web-staff/src/pages/Reception.tsx), [khám và chỉ định](../../frontend/web-staff/src/pages/DoctorConsultation.tsx), [cấu hình ràng buộc](../../frontend/web-staff/src/components/AdminEditor.tsx).
- Lộ trình và check-in tại phòng trên [App bệnh nhân](../../frontend/patient-app/src/pages/JourneyPage.tsx) và [Web bệnh nhân](../../frontend/web-patient/src/pages/JourneyPage.tsx).

## Phần còn thiếu để xác nhận 100%

- Dịch vụ lộ trình hiện dùng greedy theo chi phí hàng đợi, trả nguồn `HEURISTIC_FALLBACK` và báo `is_model_loaded: false` trên endpoint sức khỏe. Đã xác minh kết nối từ backend tới dịch vụ lộ trình. Kiểm tra cây làm việc và lịch sử của các nhánh hiện có chưa tìm thấy checkpoint. Để nghiệm thu suy luận RL, cần checkpoint đã huấn luyện, cấu hình đầu vào, ánh xạ hành động và đầu ra kiểm chứng do nhóm bàn giao. [Hồ sơ tích hợp AI](../../AI_INTEGRATION_REVIEW.md).
- Các test ngoài checklist còn lỗi quản trị tài khoản, phân quyền, dữ liệu đợt khám doanh nghiệp cũ và nhân sự. Lần chạy toàn bộ backend gần nhất có 163 test đạt và 74 lỗi, cùng số lỗi với bản `main` nguyên gốc. Bộ Web Staff hiện đạt 89/91 test, với hai test chuyển cổng gặp giới hạn điều hướng JSDOM tái hiện được trên `main`.
