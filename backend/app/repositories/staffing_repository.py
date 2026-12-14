"""Truy vấn hồ sơ chuyên môn, phòng, công việc và lịch chưa hoàn thành."""

from sqlalchemy import and_, func, or_

from app.models import Account, Doctor, ServicePoint, VisitProgress
from app.models.staffing import (
    DegreeType,
    DoctorDegree,
    DoctorPracticeScope,
    DoctorProfessionalProfile,
    DoctorTransferHistory,
    DoctorWorkSchedule,
    RoomStaffRequirement,
    Specialty,
    SpecialtyDegreeType,
    SpecialtyRoom,
)
from app.repositories.admin_repository import record_dict


class StaffingRepository:
    def __init__(self, db):
        self.db = db

    def catalog(self):
        """Trả danh mục hữu hạn và mapping đã cấu hình, không tự suy diễn chuyên môn."""
        return {
            "degree_types": [
                record_dict(r)
                for r in self.db.query(DegreeType).order_by(DegreeType.code)
            ],
            "specialties": [
                record_dict(r)
                for r in self.db.query(Specialty).order_by(Specialty.name)
            ],
            "degree_specialties": [
                record_dict(r) for r in self.db.query(SpecialtyDegreeType)
            ],
            "specialty_rooms": [record_dict(r) for r in self.db.query(SpecialtyRoom)],
            "room_requirements": [
                record_dict(r) for r in self.db.query(RoomStaffRequirement)
            ],
            "rooms": [
                record_dict(r)
                for r in self.db.query(ServicePoint).order_by(ServicePoint.name)
            ],
        }

    def degrees(self, doctor_id, active_only=False):
        """Trả văn bằng của đúng bác sĩ; tùy chọn gồm cả bản đã gỡ để đối chiếu."""
        query = self.db.query(DoctorDegree).filter_by(doctor_id=doctor_id)
        if active_only:
            query = query.filter_by(is_active=True)
        return query.order_by(DoctorDegree.id).all()

    def scopes(self, doctor_id):
        """Trả phạm vi hành nghề được lưu theo phòng."""
        return self.db.query(DoctorPracticeScope).filter_by(doctor_id=doctor_id).all()

    def profile(self, doctor_id):
        """Trả dữ liệu biên tập; bằng cấp cũ chỉ dùng đối chiếu."""
        row = self.db.get(DoctorProfessionalProfile, doctor_id)
        return {
            "professional_title": row.professional_title if row else "DOCTOR",
            "license_status": row.license_status if row else "PENDING",
            "verification_note": row.verification_note if row else "",
            "version": row.version if row else 0,
            "degrees": [
                {
                    k: record_dict(d)[k]
                    for k in (
                        "id",
                        "degree_type_id",
                        "specialty_id",
                        "diploma_number",
                        "institution",
                        "graduation_year",
                        "verification_status",
                        "verification_note",
                    )
                }
                for d in self.degrees(doctor_id, True)
            ],
            "practice_scopes": [
                {
                    k: record_dict(s)[k]
                    for k in (
                        "service_point_id",
                        "verification_status",
                        "technical_verified",
                        "verification_note",
                    )
                }
                for s in self.scopes(doctor_id)
            ],
        }

    def active_doctors(self, search=""):
        """Trả bác sĩ hoạt động phục vụ danh sách ứng viên; không lấy tài khoản bị khóa."""
        query = self.db.query(Account).filter_by(role="DOCTOR", status="ACTIVE")
        if search:
            query = query.filter(
                or_(
                    Account.full_name.ilike(f"%{search}%"),
                    Account.public_code.ilike(f"%{search}%"),
                )
            )
        return query.order_by(Account.public_code).all()

    def room_staff(self, point_id):
        """Trả nhân sự đang hoạt động và thực sự được phân công tại phòng."""
        return [
            record_dict(r)
            for r in self.db.query(Account)
            .filter(
                Account.assigned_service_point_id == point_id,
                Account.status == "ACTIVE",
                Account.role.in_(["DOCTOR", "COORDINATOR"]),
            )
            .order_by(Account.role, Account.full_name)
        ]

    def has_patients(self, doctor_id):
        """Kiểm tra bệnh nhân đang chờ/thực hiện do bác sĩ phụ trách."""
        return (
            self.db.query(VisitProgress.id)
            .filter(
                or_(
                    VisitProgress.status == "IN_PROGRESS",
                    and_(VisitProgress.status == "WAITING", VisitProgress.patient_arrived_at.is_not(None)),
                ),
                or_(
                    VisitProgress.responsible_doctor_id == doctor_id,
                    VisitProgress.performed_by_id == doctor_id,
                ),
            )
            .first()
            is not None
        )

    def conflicting_schedule(self, doctor_id, point_id):
        """Chặn điều chuyển khi còn lịch chưa xử lý ở phòng khác, kể cả lịch quá hạn."""
        return (
            self.db.query(DoctorWorkSchedule.id)
            .filter(
                DoctorWorkSchedule.doctor_id == doctor_id,
                DoctorWorkSchedule.status == "SCHEDULED",
                DoctorWorkSchedule.service_point_id != point_id,
            )
            .first()
            is not None
        )

    def overlapping_schedule(self, doctor_id, starts_at, ends_at):
        """Kiểm tra hai khoảng lịch chưa hủy có giao nhau hay không."""
        return (
            self.db.query(DoctorWorkSchedule.id)
            .filter(
                DoctorWorkSchedule.doctor_id == doctor_id,
                DoctorWorkSchedule.status == "SCHEDULED",
                DoctorWorkSchedule.starts_at < ends_at,
                DoctorWorkSchedule.ends_at > starts_at,
            )
            .first()
            is not None
        )

    def history(self, doctor_id, page, size):
        """Trả lịch sử điều chuyển phân trang cùng tên phòng và người thực hiện."""
        query = self.db.query(DoctorTransferHistory).filter_by(doctor_id=doctor_id)
        rows = (
            query.order_by(
                DoctorTransferHistory.occurred_at.desc(), DoctorTransferHistory.id
            )
            .offset((page - 1) * size)
            .limit(size)
            .all()
        )
        points = {r.id: r.name for r in self.db.query(ServicePoint)}
        actors = {
            r.id: r.full_name
            for r in self.db.query(Account).filter(
                Account.id.in_([r.actor_id for r in rows])
            )
        }
        return {
            "items": [
                {
                    **record_dict(r),
                    "previous_point_name": points.get(r.previous_point_id),
                    "new_point_name": points.get(r.new_point_id),
                    "actor_name": actors.get(r.actor_id),
                }
                for r in rows
            ],
            "total": query.count(),
            "page": page,
            "page_size": size,
        }

    def schedules(self, doctor_id, page, size):
        """Trả lịch làm việc phân trang, ưu tiên lịch gần nhất."""
        query = self.db.query(DoctorWorkSchedule).filter_by(doctor_id=doctor_id)
        rows = (
            query.order_by(DoctorWorkSchedule.starts_at.desc())
            .offset((page - 1) * size)
            .limit(size)
            .all()
        )
        points = {r.id: r.name for r in self.db.query(ServicePoint)}
        return {
            "items": [
                {**record_dict(r), "service_point_name": points.get(r.service_point_id)}
                for r in rows
            ],
            "total": query.count(),
            "page": page,
            "page_size": size,
        }

    def room_coverage_rows(self, point_ids):
        """Đọc số chỗ, cấu hình và số bác sĩ hoạt động/đủ điều kiện bằng truy vấn nhóm."""
        rooms = (
            self.db.query(ServicePoint, RoomStaffRequirement)
            .outerjoin(
                RoomStaffRequirement,
                RoomStaffRequirement.service_point_id == ServicePoint.id,
            )
            .filter(ServicePoint.id.in_(point_ids))
            .all()
        )
        active = (
            self.db.query(Account.assigned_service_point_id, func.count(Account.id))
            .filter(
                Account.role == "DOCTOR",
                Account.status == "ACTIVE",
                Account.assigned_service_point_id.in_(point_ids),
            )
            .group_by(Account.assigned_service_point_id)
        )
        active_counts = dict(active.all())
        degree = (
            self.db.query(DoctorDegree.id)
            .join(
                SpecialtyRoom, SpecialtyRoom.specialty_id == DoctorDegree.specialty_id
            )
            .filter(
                DoctorDegree.doctor_id == Account.id,
                DoctorDegree.is_active.is_(True),
                DoctorDegree.verification_status == "VERIFIED",
                SpecialtyRoom.service_point_id == Account.assigned_service_point_id,
            )
            .correlate(Account)
            .exists()
        )
        qualified = (
            active.join(Doctor, Doctor.id == Account.id)
            .join(
                DoctorProfessionalProfile,
                DoctorProfessionalProfile.doctor_id == Account.id,
            )
            .join(
                RoomStaffRequirement,
                RoomStaffRequirement.service_point_id
                == Account.assigned_service_point_id,
            )
            .join(
                DoctorPracticeScope,
                and_(
                    DoctorPracticeScope.doctor_id == Account.id,
                    DoctorPracticeScope.service_point_id
                    == Account.assigned_service_point_id,
                ),
            )
            .filter(
                Doctor.license_number.isnot(None),
                Doctor.license_number != "",
                DoctorProfessionalProfile.license_status == "VERIFIED",
                DoctorProfessionalProfile.professional_title
                == RoomStaffRequirement.required_title,
                DoctorPracticeScope.verification_status == "VERIFIED",
                degree,
                or_(
                    RoomStaffRequirement.requires_technical_verification.is_(False),
                    DoctorPracticeScope.technical_verified.is_(True),
                ),
            )
        )
        return rooms, active_counts, dict(qualified.all())
