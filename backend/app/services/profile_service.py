"""Nhân viên đề nghị sửa hồ sơ; Admin duyệt trước khi áp dụng."""

from sqlalchemy.exc import IntegrityError

from app.core.database import get_utc_now
from app.core.exceptions import ConstraintViolation, PermissionDenied
from app.models import Account, ProfileChangeRequest, StaffMember, SystemLog
from app.repositories.admin_repository import AdminRepository, record_dict
from app.repositories.notification_repository import NotificationRepository
from app.schemas.admin import ProfileChangeWrite, ProfileReview
from app.services.staffing_service import StaffingService


class ProfileService:
    def __init__(self, db):
        self.db = db
        self.repo = AdminRepository(db)

    def submit(self, account_id: str, request: ProfileChangeWrite):
        """Nhận chủ tài khoản và thay đổi; trả yêu cầu chờ duyệt, lỗi nếu trùng/sai quyền."""
        try:
            account = self.repo.get(Account, account_id, lock=True)
            if (
                account.role not in {"DOCTOR", "COORDINATOR"}
                or account.status != "ACTIVE"
            ):
                raise PermissionDenied(
                    "Chỉ nhân viên đang hoạt động được đề nghị sửa hồ sơ."
                )
            changes = request.model_dump(exclude_unset=True)
            clinical = {"specialty", "license_number", "degree_name"}
            if account.role != "DOCTOR" and clinical.intersection(changes):
                raise ConstraintViolation(
                    "Điều phối viên không có hồ sơ chuyên môn bác sĩ."
                )
            if any(key in clinical and not value for key, value in changes.items()):
                raise ConstraintViolation(
                    "Thông tin bằng cấp/chuyên môn không được để trống."
                )
            current = self.repo.staff_details(account_id)
            changes = {
                key: value
                for key, value in changes.items()
                if value != current.get(key)
            }
            if not changes:
                raise ConstraintViolation("Chưa có thông tin thay đổi.")
            row = ProfileChangeRequest(
                account_id=account_id,
                pending_account_id=account_id,
                changes=changes,
                original={key: current.get(key) for key in changes},
            )
            self.db.add(row)
            self.db.flush()
            self.db.add(
                SystemLog(
                    actor_id=account_id,
                    action_type="PROFILE_SUBMIT",
                    target_type="profile-requests",
                    target_id=row.id,
                    details={"fields": sorted(changes)},
                )
            )
            NotificationRepository(self.db).add_for_admins(
                f"{account.public_code or account.full_name} đã gửi yêu cầu thay đổi hồ sơ cần duyệt."
            )
            self.db.commit()
            return record_dict(row)
        except IntegrityError as exc:
            self.db.rollback()
            raise ConstraintViolation("Bạn đã có một yêu cầu đang chờ duyệt.") from exc
        except Exception:
            self.db.rollback()
            raise

    def review(self, request_id: str, request: ProfileReview, actor_id: str):
        """Duyệt/từ chối một lần; áp dụng và ghi audit cùng transaction, lỗi nếu xung đột."""
        try:
            actor = self.repo.get(Account, actor_id, lock=True)
            if actor.role not in {"ADMIN", "HOSPITAL_MANAGER"} or actor.status != "ACTIVE":
                raise PermissionDenied("Chỉ Admin đang hoạt động được duyệt hồ sơ.")
            row = self.repo.get(ProfileChangeRequest, request_id, lock=True)
            account = self.repo.get(Account, row.account_id, lock=True)
            if row.status != "PENDING":
                raise ConstraintViolation("Yêu cầu đã được xử lý.")
            if request.decision == "APPROVED":
                if account.status != "ACTIVE":
                    raise ConstraintViolation(
                        "Tài khoản không còn hoạt động; không thể duyệt thay đổi."
                    )
                current = self.repo.staff_details(account.id)
                if any(
                    current.get(key) != value for key, value in row.original.items()
                ):
                    raise ConstraintViolation(
                        "Hồ sơ đã thay đổi; hãy từ chối và yêu cầu nhân viên gửi lại."
                    )
                staff = self.repo.staff_profile(account.id)
                if staff is None:
                    staff = StaffMember(id=account.id, staff_type=account.role)
                    self.db.add(staff)
                doctor = self.repo.doctor_profile(account.id)
                for key, value in row.changes.items():
                    target = (
                        account
                        if key == "full_name"
                        else staff
                        if key in {"phone_number", "email"}
                        else doctor
                    )
                    if target is None:
                        raise ConstraintViolation("Chưa có hồ sơ chuyên môn bác sĩ.")
                    setattr(target, key, value)
                # Thay bằng cấp/chuyên môn cần Admin xác nhận lại phạm vi trước khi phân công.
                if {"specialty", "license_number", "degree_name"}.intersection(
                    row.changes
                ):
                    if self.repo.unfinished_work(account.id):
                        raise ConstraintViolation(
                            "Hãy hoàn tất công việc trước khi thay đổi chuyên môn."
                        )
                    StaffingService(self.db).invalidate_license(account.id, actor_id)
                account.session_version += 1
            row.status = request.decision
            row.pending_account_id = None
            row.reviewed_at = get_utc_now()
            row.reviewed_by_id = actor_id
            row.review_note = request.review_note
            self.db.add(
                SystemLog(
                    actor_id=actor_id,
                    action_type="PROFILE_REVIEW",
                    target_type="profile-requests",
                    target_id=row.id,
                    details={
                        "decision": request.decision,
                        "fields": sorted(row.changes),
                    },
                )
            )
            self.db.commit()
            return record_dict(row)
        except Exception:
            self.db.rollback()
            raise
