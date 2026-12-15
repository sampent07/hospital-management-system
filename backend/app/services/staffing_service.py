"""Xác định điều kiện phân công từ bằng cấp, mapping và phạm vi đã xác minh."""

from app.core.database import get_utc_now
from app.core.exceptions import (
    ConcurrentUpdateError,
    ConstraintViolation,
    PermissionDenied,
)
from app.models import Account, ServicePoint, SystemLog
from app.models.staffing import (
    DoctorDegree,
    DoctorPracticeScope,
    DoctorProfessionalProfile,
    DoctorTransferHistory,
    DoctorWorkSchedule,
)
from app.repositories.admin_repository import AdminRepository, record_dict
from app.repositories.staffing_repository import StaffingRepository
from app.schemas.staffing import ProfessionalProfileWrite


class StaffingService:
    def __init__(self, db):
        self.db = db
        self.repo = StaffingRepository(db)
        self.admin = AdminRepository(db)

    def validate_profile(self, profile, catalog=None):
        """Kiểm tra danh mục và quan hệ loại bằng/chuyên ngành; lỗi khi không cấu hình."""
        catalog = catalog or self.repo.catalog()
        pairs = {
            (r["degree_type_id"], r["specialty_id"])
            for r in catalog["degree_specialties"]
        }
        room_ids = {r["id"] for r in catalog["rooms"]}
        for degree in profile.degrees:
            if (degree.degree_type_id, degree.specialty_id) not in pairs:
                raise ConstraintViolation(
                    "Loại bằng và chuyên ngành chưa có trong danh mục được cấu hình."
                )
        if any(s.service_point_id not in room_ids for s in profile.practice_scopes):
            raise ConstraintViolation(
                "Phạm vi hành nghề tham chiếu phòng không tồn tại."
            )

    def eligibility(
        self, doctor_id=None, profile=None, license_number=None, catalog=None
    ):
        """Tính mọi phòng và lý do khóa; chỉ đọc, không tin danh sách phòng từ client."""
        account = self.admin.get(Account, doctor_id) if doctor_id else None
        doctor = self.admin.doctor_profile(doctor_id) if doctor_id else None
        profile = profile or ProfessionalProfileWrite(**self.repo.profile(doctor_id))
        catalog = catalog or self.repo.catalog()
        self.validate_profile(profile, catalog)
        license_number = (
            license_number
            if license_number is not None
            else (doctor.license_number if doctor else "")
        )
        requirements = {r["service_point_id"]: r for r in catalog["room_requirements"]}
        scopes = {s.service_point_id: s for s in profile.practice_scopes}
        mappings = {
            (r["specialty_id"], r["service_point_id"])
            for r in catalog["specialty_rooms"]
        }
        result = []
        for room in catalog["rooms"]:
            requirement = requirements.get(room["id"])
            degrees = [
                d for d in profile.degrees if (d.specialty_id, room["id"]) in mappings
            ]
            scope = scopes.get(room["id"])
            state, reason = self._room_state(
                account, profile, license_number, room, requirement, degrees, scope
            )
            result.append(
                {
                    "id": room["id"],
                    "name": room["name"],
                    "room_kind": requirement["room_kind"]
                    if requirement
                    else "UNCONFIGURED",
                    "state": state,
                    "reason": reason,
                }
            )
        return result

    def _room_state(
        self, account, profile, license_number, room, requirement, degrees, scope
    ):
        if account and (account.role != "DOCTOR" or account.status != "ACTIVE"):
            return "LOCKED", "Tài khoản bác sĩ không hoạt động."
        if room["status"] != "ACTIVE":
            return "LOCKED", "Phòng đang ngừng hoạt động."
        if not requirement:
            return "LOCKED", "Phòng chưa được cấu hình điều kiện chuyên môn."
        if requirement["required_title"] != profile.professional_title:
            return "LOCKED", "Chức danh nhân sự không phù hợp với phòng."
        if not degrees:
            return "LOCKED", "Bác sĩ chưa có bằng cấp chuyên môn phù hợp."
        if not any(d.verification_status == "VERIFIED" for d in degrees):
            return "PENDING", "Bằng cấp phù hợp chưa được xác minh."
        if not license_number or profile.license_status != "VERIFIED":
            return "PENDING", "Giấy phép hành nghề chưa được xác minh."
        if not scope or scope.verification_status != "VERIFIED":
            return (
                "PENDING"
                if scope and scope.verification_status == "PENDING"
                else "LOCKED",
                "Phạm vi hành nghề chưa được xác minh hoặc không phù hợp.",
            )
        if (
            requirement["requires_technical_verification"]
            and not scope.technical_verified
        ):
            return "PENDING", "Năng lực kỹ thuật tại phòng chưa được xác minh."
        return "ELIGIBLE", "Đủ điều kiện chuyên môn, giấy phép và phạm vi hành nghề."

    def save_profile(self, doctor_id, profile, actor_id):
        """Lưu hồ sơ trong transaction của tài khoản; văn bằng gỡ được lưu trữ đối chiếu."""
        self.validate_profile(profile)
        before = self._verification_state(doctor_id)
        row = self.db.get(DoctorProfessionalProfile, doctor_id)
        if (row.version if row else 0) != profile.version:
            raise ConcurrentUpdateError(
                "Hồ sơ chuyên môn đã thay đổi. Hãy tải lại trước khi lưu."
            )
        if row is None:
            row = DoctorProfessionalProfile(doctor_id=doctor_id)
            self.db.add(row)
        for key in ("professional_title", "license_status", "verification_note"):
            setattr(row, key, getattr(profile, key))
        row.verified_by_id = actor_id if profile.license_status == "VERIFIED" else None
        row.verified_at = get_utc_now() if row.verified_by_id else None
        row.version = profile.version + 1
        existing = {d.id: d for d in self.repo.degrees(doctor_id)}
        for d in existing.values():
            d.is_active = False
        for degree in profile.degrees:
            if degree.id and degree.id not in existing:
                raise ConstraintViolation("Văn bằng không thuộc bác sĩ này.")
            record = existing.get(degree.id) or next(
                (
                    d
                    for d in existing.values()
                    if d.diploma_number == degree.diploma_number
                ),
                None,
            )
            if record is None:
                record = DoctorDegree(doctor_id=doctor_id)
                self.db.add(record)
            for key, value in degree.model_dump(exclude={"id"}).items():
                setattr(record, key, value)
            record.is_active = True
            record.verified_by_id = (
                actor_id if degree.verification_status == "VERIFIED" else None
            )
            record.verified_at = get_utc_now() if record.verified_by_id else None
        scopes = {s.service_point_id: s for s in self.repo.scopes(doctor_id)}
        for s in scopes.values():
            s.verification_status = "REJECTED"
            s.technical_verified = False
        for scope in profile.practice_scopes:
            record = scopes.get(scope.service_point_id)
            if record is None:
                record = DoctorPracticeScope(
                    doctor_id=doctor_id, service_point_id=scope.service_point_id
                )
                self.db.add(record)
            for key, value in scope.model_dump().items():
                setattr(record, key, value)
            record.verified_by_id = (
                actor_id if scope.verification_status == "VERIFIED" else None
            )
            record.verified_at = get_utc_now() if record.verified_by_id else None
        self.db.flush()
        self.db.add(
            SystemLog(
                actor_id=actor_id,
                action_type="PROFESSIONAL_PROFILE_UPDATE",
                target_type="doctor-professional-profiles",
                target_id=doctor_id,
                details={
                    "before": before,
                    "after": self._verification_state(doctor_id),
                },
            )
        )

    def _verification_state(self, doctor_id):
        profile = self.repo.profile(doctor_id)
        return {
            "license_status": profile["license_status"],
            "version": profile["version"],
            "degrees": [
                {
                    k: d[k]
                    for k in (
                        "id",
                        "degree_type_id",
                        "specialty_id",
                        "verification_status",
                    )
                }
                for d in profile["degrees"]
            ],
            "scopes": [
                {
                    k: s[k]
                    for k in (
                        "service_point_id",
                        "verification_status",
                        "technical_verified",
                    )
                }
                for s in profile["practice_scopes"]
            ],
        }

    def validate_transfer(self, account, new_point_id, reason, actor_id):
        """Kiểm tra điều chuyển và thêm nhật ký cùng transaction; lỗi không đổi phân công."""
        if account.assigned_service_point_id == new_point_id:
            return
        if account.status != "ACTIVE":
            raise ConstraintViolation("Chỉ điều chuyển bác sĩ đang hoạt động.")
        if not reason:
            raise ConstraintViolation("Cần ghi lý do phân công/điều chuyển.")
        if new_point_id:
            room = next(
                (r for r in self.eligibility(account.id) if r["id"] == new_point_id),
                None,
            )
            if not room or room["state"] != "ELIGIBLE":
                raise ConstraintViolation(
                    room["reason"] if room else "Phòng không tồn tại."
                )
        if self.repo.has_patients(account.id):
            raise ConstraintViolation(
                "Bác sĩ còn bệnh nhân được phân công chưa hoàn thành."
            )
        if self.repo.conflicting_schedule(account.id, new_point_id):
            raise ConstraintViolation(
                "Cần xử lý xong lịch làm việc/lịch khám ở phòng cũ trước khi điều chuyển."
            )
        self.db.add(
            DoctorTransferHistory(
                doctor_id=account.id,
                previous_point_id=account.assigned_service_point_id,
                new_point_id=new_point_id,
                reason=reason,
                actor_id=actor_id,
            )
        )

    def eligible_doctors(self, point_id, page, size, search=""):
        """Trả ứng viên hoạt động qua cùng quy tắc phân công; phân trang kết quả."""
        self.admin.get(ServicePoint, point_id)
        catalog = self.repo.catalog()
        eligible = [
            a
            for a in self.repo.active_doctors(search)
            if any(
                r["id"] == point_id and r["state"] == "ELIGIBLE"
                for r in self.eligibility(a.id, catalog=catalog)
            )
        ]
        return {
            "items": [
                record_dict(a) for a in eligible[(page - 1) * size : page * size]
            ],
            "total": len(eligible),
            "page": page,
            "page_size": size,
        }

    def invalidate_license(self, doctor_id, actor_id):
        """Đổi thông tin nghề nghiệp cần xác minh lại; giữ nguyên phòng đang công tác."""
        row = self.db.get(DoctorProfessionalProfile, doctor_id)
        if row:
            before = row.license_status
            row.license_status = "PENDING"
            row.verified_by_id = None
            row.verified_at = None
            row.version += 1
            self.db.add(
                SystemLog(
                    actor_id=actor_id,
                    action_type="CREDENTIAL_REVERIFY",
                    target_type="doctor-professional-profiles",
                    target_id=doctor_id,
                    details={"before": before, "after": "PENDING"},
                )
            )

    def save_schedule(self, doctor_id, request, actor_id, schedule_id=None):
        """Tạo/đóng lịch có kiểm tra xung đột và audit; trả lịch đã commit hoặc lỗi."""
        try:
            actor = self.admin.get(Account, actor_id, lock=True)
            if actor.role not in {"ADMIN", "HOSPITAL_MANAGER"} or actor.status != "ACTIVE":
                raise PermissionDenied("Chỉ Admin được quản lý lịch phân công.")
            account = self.admin.get(Account, doctor_id, lock=True)
            if account.role != "DOCTOR":
                raise ConstraintViolation("Lịch này chỉ dành cho bác sĩ.")
            if schedule_id:
                row = self.admin.get(DoctorWorkSchedule, schedule_id, lock=True)
                if row.doctor_id != doctor_id or row.status != "SCHEDULED":
                    raise ConstraintViolation(
                        "Lịch không thuộc bác sĩ hoặc đã được xử lý."
                    )
                row.status = request.status
            else:
                room = next(
                    (
                        r
                        for r in self.eligibility(doctor_id)
                        if r["id"] == request.service_point_id
                    ),
                    None,
                )
                if not room or room["state"] != "ELIGIBLE":
                    raise ConstraintViolation(
                        room["reason"] if room else "Phòng không tồn tại."
                    )
                if self.repo.overlapping_schedule(
                    doctor_id, request.starts_at, request.ends_at
                ):
                    raise ConstraintViolation(
                        "Lịch làm việc của bác sĩ bị trùng thời gian."
                    )
                row = DoctorWorkSchedule(
                    doctor_id=doctor_id, created_by_id=actor_id, **request.model_dump()
                )
                self.db.add(row)
            self.db.flush()
            self.db.add(
                SystemLog(
                    actor_id=actor_id,
                    action_type="SCHEDULE_UPDATE",
                    target_type="doctor-work-schedules",
                    target_id=row.id,
                    details={"status": row.status},
                )
            )
            self.db.commit()
            return record_dict(row)
        except Exception:
            self.db.rollback()
            raise

    def room_coverage(self, point_ids):
        """Trả định biên theo chỗ khám, thiếu người và cảnh báo; không chặn khóa tài khoản."""
        rooms, active, qualified = self.repo.room_coverage_rows(point_ids)
        result = []
        for room, requirement in rooms:
            required = (
                room.resource_count
                if requirement and requirement.required_title == "DOCTOR"
                else 0
            )
            available = qualified.get(room.id, 0)
            missing = max(required - available, 0)
            warning = (
                (
                    f"{room.name} ({room.code}): có {room.resource_count} chỗ khám, cần {required} bác sĩ; "
                    f"hiện có {available} bác sĩ hoạt động đủ điều kiện, thiếu {missing}. Yêu cầu bổ sung bác sĩ."
                )
                if missing and room.status == "ACTIVE"
                else None
            )
            result.append(
                {
                    "service_point_id": room.id,
                    "required_doctors": required,
                    "active_doctors": active.get(room.id, 0),
                    "qualified_doctors": available,
                    "missing_doctors": missing,
                    "staffing_warning": warning,
                    "staffing_configured": requirement is not None,
                    "resource_count": room.resource_count,
                }
            )
        return result
