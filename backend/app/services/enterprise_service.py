"""Vòng đời đợt khám, phân bổ suất, tự đặt lịch và tiếp nhận có xác nhận."""

import base64
import csv
import io
import re
import secrets
from datetime import UTC, date
from uuid import uuid4

import qrcode  # type: ignore[import-untyped]
from qrcode.image.svg import SvgPathImage  # type: ignore[import-untyped]
from sqlalchemy.exc import IntegrityError, OperationalError

from app.core.database import get_utc_now
from app.core.exceptions import AppException, ConstraintViolation, PermissionDenied
from app.models import (
    Appointment,
    Company,
    CompanyBatchPatient,
    CompanyExamBatch,
    CompanyMember,
    CompanyPackageRegistration,
    EnterpriseBookingSlot,
    Patient,
    SystemLog,
    Visit,
)
from app.repositories.admin_repository import record_dict
from app.repositories.enterprise_repository import EnterpriseRepository


def utc(value):
    return value.replace(tzinfo=value.tzinfo or UTC).astimezone(UTC)


class EnterpriseService:
    def __init__(self, db):
        self.db = db
        self.repo = EnterpriseRepository(db)

    def owner(self, actor_id, company_id):
        """Kiểm tra chủ sở hữu và trạng thái công ty trước mọi thao tác doanh nghiệp."""
        if not self.repo.company_for(actor_id, company_id):
            raise PermissionDenied("Không có quyền truy cập doanh nghiệp này.")
        company = self.repo.get(Company, company_id)
        if company.status != "ACTIVE":
            raise ConstraintViolation("Doanh nghiệp không hoạt động.")
        return company

    def log(self, actor_id, action, target, details):
        self.db.add(
            SystemLog(
                actor_id=actor_id,
                action_type=action,
                target_type="enterprise",
                target_id=target,
                details=details,
            )
        )

    def page(self, query, page, size):
        return {
            "items": [
                record_dict(row) for row in query.offset((page - 1) * size).limit(size)
            ],
            "total": query.count(),
            "page": page,
            "page_size": size,
        }

    def list_slots(self, page, size):
        """Liệt kê lịch tiếp nhận bệnh viện theo trang."""
        return self.page(self.repo.slots(), page, size)

    def create_slot(self, actor_id, request):
        """Tạo khung giờ tiếp nhận tương lai không trùng khung đang dùng; ghi audit."""
        if request.starts_at <= get_utc_now() or self.repo.slot_overlap(
            request.starts_at, request.ends_at
        ):
            raise ConstraintViolation(
                "Khung giờ phải ở tương lai và không chồng lấn khung đang mở."
            )
        try:
            row = EnterpriseBookingSlot(**request.model_dump())
            self.db.add(row)
            self.db.flush()
            self.log(
                actor_id, "BOOKING_SLOT_CREATE", row.id, {"capacity": row.capacity}
            )
            self.db.commit()
            return record_dict(row)
        except IntegrityError as exc:
            self.db.rollback()
            raise AppException("SLOT_CONFLICT", "Khung giờ đã tồn tại.", 409) from exc

    def create_batch(self, actor_id, company_id, request):
        """Mở đợt trong khoảng được phê duyệt; không mở bằng yêu cầu còn chờ."""
        self.owner(actor_id, company_id)
        reg = self.repo.get(CompanyPackageRegistration, request.registration_id)
        if (
            reg.company_id != company_id
            or reg.status != "ACTIVE"
            or utc(reg.valid_to) <= get_utc_now()
        ):
            raise ConstraintViolation(
                "Chỉ mở đợt từ gói đã duyệt, còn hiệu lực của doanh nghiệp."
            )
        if utc(request.valid_from) < utc(reg.valid_from) or utc(request.valid_to) > utc(
            reg.valid_to
        ):
            raise ConstraintViolation(
                "Thời gian đợt phải nằm trong thời gian bệnh viện đã duyệt."
            )
        row = CompanyExamBatch(**request.model_dump())
        self.db.add(row)
        self.db.flush()
        self.log(actor_id, "BATCH_CREATE", row.id, {"registration_id": reg.id})
        self.db.commit()
        return record_dict(row)

    def assign(self, actor_id, company_id, batch_id, patient_ids=None, commit=True):
        """Gán thủ công/toàn bộ nguyên tử, không vượt suất hay gán người ngoài doanh nghiệp."""
        try:
            self.owner(actor_id, company_id)
            batch = self.repo.get(CompanyExamBatch, batch_id)
            reg = self.repo.lock_registration(batch.registration_id)
            if (
                reg.company_id != company_id
                or reg.status != "ACTIVE"
                or batch.status != "ACTIVE"
                or utc(batch.valid_to) <= get_utc_now()
            ):
                raise ConstraintViolation(
                    "Đợt không thuộc doanh nghiệp hoặc không còn hiệu lực."
                )
            members = {member.patient_id for member, _ in self.repo.members(company_id)}
            selected = members if patient_ids is None else set(patient_ids)
            if not selected <= members:
                raise ConstraintViolation(
                    "Danh sách có bệnh nhân không thuộc doanh nghiệp."
                )
            existing = self.repo.assigned_ids(reg.id)
            additions = selected - existing
            if (
                len(existing)
                + len(additions)
                + self.repo.used_without_assignment(reg.id)
                > reg.quantity_registered
            ):
                raise ConstraintViolation(
                    "Số nhân viên vượt số suất đã được bệnh viện duyệt."
                )
            self.db.add_all(
                [
                    CompanyBatchPatient(
                        batch_id=batch.id, registration_id=reg.id, patient_id=patient_id
                    )
                    for patient_id in sorted(additions)
                ]
            )
            self.log(
                actor_id,
                "BATCH_ASSIGN",
                batch.id,
                {
                    "assigned_count": len(additions),
                    "existing_count": len(selected & existing),
                },
            )
            self.db.flush()
            if commit:
                self.db.commit()
            return {
                "assigned": len(additions),
                "already_assigned": len(selected & existing),
            }
        except Exception:
            self.db.rollback()
            raise

    def import_csv(self, actor_id, company_id, request):
        """Kiểm tra CSV UTF-8 và xem trước lỗi; chỉ ghi toàn bộ khi hợp lệ, không sửa hồ sơ có sẵn."""
        self.owner(actor_id, company_id)
        reader = csv.DictReader(io.StringIO(request.content.lstrip("\ufeff")))
        required = {
            "full_name",
            "phone_number",
            "id_card_number",
            "date_of_birth",
            "gender",
            "employee_code",
            "department",
        }
        if not reader.fieldnames or set(reader.fieldnames) != required:
            raise ConstraintViolation(
                "CSV phải có đủ các cột full_name, phone_number, id_card_number, date_of_birth, gender, employee_code, department."
            )
        rows, errors, identities, codes = [], [], set(), set()
        members = {m.employee_code: (m, p) for m, p in self.repo.members(company_id)}
        for index, original in enumerate(reader, 2):
            if index > 1001:
                raise ConstraintViolation("Mỗi lần nhập tối đa 1000 nhân viên.")
            try:
                if None in original or any(v is None for v in original.values()):
                    raise ValueError("Số cột không đúng.")
                row = {key: value.strip() for key, value in original.items()}
                if (
                    not row["full_name"]
                    or len(row["full_name"]) > 100
                    or not re.fullmatch(r"\+?\d{9,15}", row["phone_number"])
                ):
                    raise ValueError("Họ tên hoặc số điện thoại không hợp lệ.")
                if (
                    not re.fullmatch(r"\d{9,12}", row["id_card_number"])
                    or not row["employee_code"]
                    or len(row["employee_code"]) > 50
                    or len(row["department"]) > 150
                ):
                    raise ValueError("CCCD, mã nhân viên hoặc phòng ban không hợp lệ.")
                dob = date.fromisoformat(row["date_of_birth"])
                if dob > get_utc_now().date() or row["gender"] not in {
                    "MALE",
                    "FEMALE",
                    "OTHER",
                }:
                    raise ValueError("Ngày sinh hoặc giới tính không hợp lệ.")
                if row["id_card_number"] in identities or row["employee_code"] in codes:
                    raise ValueError("Trùng CCCD hoặc mã nhân viên trong file.")
                identities.add(row["id_card_number"])
                codes.add(row["employee_code"])
                matches = self.repo.matching_patient(row["id_card_number"])
                if len(matches) > 1:
                    raise ValueError(
                        "Có nhiều hồ sơ cùng CCCD, cần bệnh viện đối chiếu."
                    )
                patient = matches[0] if matches else None
                if patient and (
                    patient.full_name.casefold() != row["full_name"].casefold()
                    or patient.date_of_birth != dob
                    or patient.phone_number != row["phone_number"]
                    or patient.gender != row["gender"]
                ):
                    raise ValueError("Thông tin không khớp hồ sơ cũ; không ghi đè.")
                old_member = members.get(row["employee_code"])
                if old_member and (not patient or old_member[1].id != patient.id):
                    raise ValueError("Mã nhân viên đã được dùng cho người khác.")
                rows.append((row, dob, patient, old_member))
            except ValueError as exc:
                errors.append({"line": index, "message": str(exc)})
        if request.preview or errors:
            return {"valid_count": len(rows), "errors": errors, "imported": 0}
        try:
            patient_ids = []
            for row, dob, patient, member in rows:
                if patient is None:
                    patient = Patient(
                        **{
                            key: row[key]
                            for key in (
                                "full_name",
                                "phone_number",
                                "id_card_number",
                                "gender",
                            )
                        },
                        date_of_birth=dob,
                    )
                    self.db.add(patient)
                    self.db.flush()
                if not member:
                    self.db.add(
                        CompanyMember(
                            company_id=company_id,
                            patient_id=patient.id,
                            employee_code=row["employee_code"],
                            department=row["department"],
                        )
                    )
                patient_ids.append(patient.id)
            self.db.flush()
            if request.batch_id:
                self.assign(
                    actor_id, company_id, request.batch_id, patient_ids, commit=False
                )
            self.log(
                actor_id, "COMPANY_MEMBERS_IMPORT", company_id, {"count": len(rows)}
            )
            self.db.commit()
            return {"valid_count": len(rows), "errors": [], "imported": len(rows)}
        except Exception:
            self.db.rollback()
            raise

    def patient_packages(self, actor_id, status, page, size):
        """Trả bốn trạng thái từ dữ liệu thật, kèm lịch của chính bệnh nhân."""
        query = self.repo.assignments(actor_id)
        now = get_utc_now()
        if status == "EXPIRED":
            query = query.filter(
                CompanyBatchPatient.status != "USED", CompanyExamBatch.valid_to < now
            )
        elif status:
            query = query.filter(CompanyBatchPatient.status == status)
            if status != "USED":
                query = query.filter(CompanyExamBatch.valid_to >= now)
        total = query.count()
        items = []
        for assignment, batch, reg, package, company, patient in (
            query.order_by(CompanyExamBatch.valid_from)
            .offset((page - 1) * size)
            .limit(size)
        ):
            row = record_dict(assignment)
            row.update(
                package_name=package.name,
                company_name=company.name,
                patient_name=patient.full_name,
                valid_from=utc(batch.valid_from).isoformat(),
                valid_to=utc(batch.valid_to).isoformat(),
                status="USED"
                if assignment.status == "USED"
                else "EXPIRED"
                if utc(batch.valid_to) < now
                else assignment.status,
                appointment=self.repo.appointment(assignment.appointment_id),
            )
            items.append(row)
        return {"items": items, "total": total, "page": page, "page_size": size}

    def owned_assignment(self, actor_id, assignment_id):
        result = (
            self.repo.assignments(actor_id)
            .filter(CompanyBatchPatient.id == assignment_id)
            .first()
        )
        if not result:
            raise PermissionDenied("Không có quyền sử dụng suất khám này.")
        assignment, batch, reg, _, company, _ = result
        if (
            reg.status != "ACTIVE"
            or batch.status != "ACTIVE"
            or company.status != "ACTIVE"
            or utc(batch.valid_to) < get_utc_now()
        ):
            raise ConstraintViolation("Gói hoặc đợt khám không còn hiệu lực.")
        return assignment, batch, reg

    def schedules(self, actor_id, assignment_id, page, size):
        """Chỉ trả khung giờ do bệnh viện mở trong khoảng đợt đã được duyệt."""
        _, batch, _ = self.owned_assignment(actor_id, assignment_id)
        return self.page(
            self.repo.available_slots(
                batch.valid_from, batch.valid_to, get_utc_now()
            ).order_by(EnterpriseBookingSlot.starts_at),
            page,
            size,
        )

    def checkin_qr(self, actor_id, assignment_id):
        """Sinh mã QR cho lịch đã đặt của chính bệnh nhân, không nhúng thông tin cá nhân."""
        assignment, _, _ = self.owned_assignment(actor_id, assignment_id)
        if assignment.status != "BOOKED" or not assignment.checkin_token:
            raise ConstraintViolation("Chỉ lịch đã đặt và chưa tiếp nhận mới có mã QR.")
        image = qrcode.make(assignment.checkin_token, image_factory=SvgPathImage)
        output = io.BytesIO()
        image.save(output)
        return {"svg_base64": base64.b64encode(output.getvalue()).decode("ascii")}

    def book(self, actor_id, assignment_id, request, reschedule=False):
        """Giữ chỗ nguyên tử, đổi lịch giải phóng chỗ cũ; xung đột trả 409."""
        try:
            assignment, batch, reg = self.owned_assignment(actor_id, assignment_id)
            expected = "BOOKED" if reschedule else "AVAILABLE"
            if assignment.status != expected or not self.repo.claim_assignment(
                assignment.id, request.expected_version
            ):
                raise AppException(
                    "BOOKING_CONFLICT", "Suất khám đã thay đổi. Vui lòng tải lại.", 409
                )
            slot = self.repo.get(EnterpriseBookingSlot, request.slot_id)
            if (
                utc(slot.starts_at) <= get_utc_now()
                or utc(slot.starts_at) < utc(batch.valid_from)
                or utc(slot.ends_at) > utc(batch.valid_to)
            ):
                raise ConstraintViolation(
                    "Khung giờ ngoài thời gian được phép hoặc đã qua."
                )
            if reschedule and assignment.slot_id == slot.id:
                raise ConstraintViolation("Hãy chọn khung giờ khác lịch hiện tại.")
            if not self.repo.reserve_slot(slot.id):
                raise AppException(
                    "SLOT_FULL", "Khung giờ vừa hết chỗ. Hãy chọn giờ khác.", 409
                )
            if assignment.appointment_id:
                self.repo.get(
                    Appointment, assignment.appointment_id
                ).status = "CANCELLED"
                self.repo.release_slot(assignment.slot_id)
            appointment = Appointment(
                patient_id=assignment.patient_id,
                package_id=reg.package_id,
                appointment_time=slot.starts_at,
                appointment_type="ENTERPRISE",
                status="SCHEDULED",
            )
            self.db.add(appointment)
            self.db.flush()
            assignment.appointment_id = appointment.id
            assignment.slot_id = slot.id
            assignment.checkin_token = secrets.token_urlsafe(24)
            assignment.status = "BOOKED"
            self.log(
                actor_id,
                "ENTERPRISE_RESCHEDULE" if reschedule else "ENTERPRISE_BOOK",
                assignment.id,
                {"appointment_id": appointment.id, "slot_id": slot.id},
            )
            self.db.commit()
            self.db.refresh(assignment)
            return record_dict(assignment)
        except (IntegrityError, OperationalError) as exc:
            self.db.rollback()
            raise AppException(
                "BOOKING_CONFLICT", "Lịch vừa thay đổi, vui lòng thử lại.", 409
            ) from exc
        except Exception:
            self.db.rollback()
            raise

    def cancel(self, actor_id, assignment_id, request):
        """Hủy trước tiếp nhận và trước hết đợt, trả suất về khả dụng và giữ lịch cũ."""
        try:
            assignment, _, _ = self.owned_assignment(actor_id, assignment_id)
            if assignment.status != "BOOKED" or not self.repo.claim_assignment(
                assignment.id, request.expected_version
            ):
                raise AppException(
                    "BOOKING_CONFLICT",
                    "Không thể hủy lịch đã thay đổi hoặc đã tiếp nhận.",
                    409,
                )
            self.repo.get(Appointment, assignment.appointment_id).status = "CANCELLED"
            self.repo.release_slot(assignment.slot_id)
            assignment.appointment_id = assignment.slot_id = (
                assignment.checkin_token
            ) = None
            assignment.status = "AVAILABLE"
            self.log(actor_id, "ENTERPRISE_CANCEL_BOOKING", assignment.id, {})
            self.db.commit()
            return {"status": "AVAILABLE"}
        except Exception:
            self.db.rollback()
            raise

    def checkin(self, actor_id, token):
        """Nhân viên xác nhận mã đặt lịch trong thời gian đợt, tạo lượt khám đúng một lần."""
        try:
            row = self.repo.assignment_by_token(token)
            if not row or row.status != "BOOKED":
                raise ConstraintViolation("Mã tiếp nhận không hợp lệ hoặc đã sử dụng.")
            batch = self.repo.get(CompanyExamBatch, row.batch_id)
            reg = self.repo.lock_registration(row.registration_id)
            now = get_utc_now()
            company = self.repo.get(Company, reg.company_id)
            if (
                company.status != "ACTIVE"
                or reg.status != "ACTIVE"
                or batch.status != "ACTIVE"
                or not utc(batch.valid_from) <= now <= utc(batch.valid_to)
            ):
                raise ConstraintViolation(
                    "Chưa tới hoặc đã hết thời gian khám được duyệt."
                )
            if not self.repo.claim_assignment(row.id, row.version):
                raise AppException("CHECKIN_CONFLICT", "Suất khám vừa được xử lý.", 409)
            visit = Visit(
                visit_code="DN-" + uuid4().hex,
                patient_id=row.patient_id,
                package_id=reg.package_id,
                package_price=reg.agreed_unit_price,
                company_registration_id=reg.id,
                visit_type="PACKAGE",
                reception_channel="COUNTER",
                queue_number=self.repo.next_queue(),
                status="REGISTERED",
                check_in_at=now,
                created_by_id=actor_id,
            )
            self.db.add(visit)
            self.db.flush()
            self.repo.progress_for_package(visit.id, reg.package_id, now)
            row.status = "USED"
            row.visit_id = visit.id
            row.checkin_token = None
            self.repo.get(Appointment, row.appointment_id).status = "CHECKED_IN"
            self.log(
                actor_id,
                "ENTERPRISE_CHECKIN",
                row.id,
                {"visit_id": visit.id, "patient_id": row.patient_id},
            )
            self.db.commit()
            return {"visit_id": visit.id, "status": "USED"}
        except Exception:
            self.db.rollback()
            raise
