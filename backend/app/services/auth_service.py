from datetime import UTC

from sqlalchemy.orm import Session

from app.core.database import get_utc_now
from app.core.exceptions import AppException, ResourceNotFound
from app.core.security import create_access_token, get_password_hash, verify_password
from app.models.account import Account, Doctor, StaffMember
from app.repositories.account_repository import AccountRepository
from app.schemas.auth import LoginRequest, RegisterStaffRequest, TokenResponse
from app.services.notifications_service import NotificationsService


class AuthService:
    def __init__(self, db: Session):
        self.db = db
        self.repo = AccountRepository(db)

    def authenticate_user(self, req: LoginRequest) -> TokenResponse:
        account = self.repo.get_by_username(req.username)
        if not account or not verify_password(req.password, account.hashed_password):
            raise AppException(
                code="INVALID_CREDENTIALS",
                message="Tên đăng nhập hoặc mật khẩu không chính xác.",
                status_code=401,
            )

        if account.status != "ACTIVE":
            raise AppException(
                code="ACCOUNT_INACTIVE",
                message=f"Tài khoản đang ở trạng thái '{account.status}'.",
                status_code=403,
            )

        # Cập nhật lần đăng nhập cuối
        account.last_login_at = get_utc_now()
        self.db.commit()

        token = create_access_token(subject=account.id, role=account.role)
        return TokenResponse(
            access_token=token,
            role=account.role,
            username=account.username,
            full_name=account.full_name,
            account_id=account.id,
        )

    def register_staff(self, req: RegisterStaffRequest) -> Account:
        if self.repo.get_by_username(req.username):
            raise AppException(
                code="USERNAME_EXISTS",
                message="Tên đăng nhập đã tồn tại.",
                status_code=400,
            )

        if req.staff_type not in ["DOCTOR", "COORDINATOR"]:
            raise AppException(
                code="INVALID_ROLE",
                message="Nhân viên chỉ có thể đăng ký vai trò DOCTOR hoặc COORDINATOR.",
                status_code=400,
            )

        new_acc = Account(
            username=req.username,
            hashed_password=get_password_hash(req.password),
            full_name=req.full_name,
            employee_code=req.employee_code,
            role=req.staff_type,
            status="ACTIVE",  # Để tiện test/demo, kích hoạt luôn
        )
        self.db.add(new_acc)
        self.db.flush()

        staff_profile = StaffMember(
            id=new_acc.id,
            staff_type=req.staff_type,
            phone_number=req.phone_number,
            email=req.email,
        )
        self.db.add(staff_profile)
        self.db.flush()

        if req.staff_type == "DOCTOR":
            doc = Doctor(
                id=new_acc.id,
                specialty=req.specialty or "Đa khoa",
                license_number=req.license_number or "CCHN-DEFAULT",
            )
            self.db.add(doc)

        self.db.commit()
        notif = NotificationsService(self.db)
        admins = notif.role_recipients(["ADMIN"])
        notif.dispatch_notifications(
            recipient_account_ids=admins,
            notification_type="STAFF_REGISTERED",
            title=f"Nhân viên mới đăng ký: {new_acc.full_name}",
            content=f"Tài khoản {new_acc.username} ({new_acc.role}) vừa được tạo trong hệ thống.",
            severity="INFO",
            related_entity_type="ACCOUNT",
            related_entity_id=new_acc.id,
            metadata={
                "account_id": new_acc.id,
                "username": new_acc.username,
                "full_name": new_acc.full_name,
                "role": new_acc.role,
                "employee_code": new_acc.employee_code,
                "recommended_tab": "admin-overview",
            },
        )
        return new_acc

    def get_account_profile(self, account_id: str) -> dict:
        account = self.repo.get_by_id(account_id)
        if not account:
            raise ResourceNotFound("Account", account_id)
        res = {
            "id": account.id,
            "username": account.username,
            "full_name": account.full_name,
            "role": account.role,
            "status": account.status,
            "employee_code": account.employee_code,
            "created_at": account.created_at,
            "last_login_at": account.last_login_at,
            "assigned_service_point_id": account.assigned_service_point_id,
            "phone_number": None,
            "email": None,
            "specialty": None,
            "license_number": None,
        }
        if account.role == "COORDINATOR":
            from app.repositories.delegation_repository import DelegationRepository

            repo = DelegationRepository(self.db)
            authorization = repo.active_for_coordinator(account.id)
            if authorization:
                doctor = repo.account(authorization.doctor_id)
                res.update(
                    acting_doctor_id=doctor.id,
                    acting_doctor_name=doctor.full_name,
                    authorization_id=authorization.id,
                    effective_service_point_id=doctor.assigned_service_point_id,
                )
                if authorization.ended_at:
                    res["delegation_expires_at"] = (
                        authorization.ended_at.replace(tzinfo=UTC)
                        if authorization.ended_at.tzinfo is None
                        else authorization.ended_at
                    )
        if account.staff_profile:
            res["phone_number"] = account.staff_profile.phone_number
            res["email"] = account.staff_profile.email
            if account.staff_profile.doctor_profile:
                res["specialty"] = account.staff_profile.doctor_profile.specialty
                res["license_number"] = (
                    account.staff_profile.doctor_profile.license_number
                )
        elif account.patient_profile:
            res["phone_number"] = account.patient_profile.phone_number
            res["email"] = account.patient_profile.email
        return res

    def update_profile(
        self,
        account_id: str,
        full_name: str | None = None,
        phone_number: str | None = None,
        email: str | None = None,
    ) -> dict:
        account = self.repo.get_by_id(account_id)
        if not account:
            raise ResourceNotFound("Account", account_id)
        changes = {
            key: value
            for key, value in {
                "full_name": full_name,
                "phone_number": phone_number,
                "email": email,
            }.items()
            if value is not None
        }
        if not changes or (full_name is not None and not full_name.strip()):
            raise AppException(
                code="INVALID_PROFILE", message="Thông tin thay đổi không hợp lệ."
            )
        self.repo.log(account_id, "PROFILE_REQUEST", account_id, {"changes": changes})
        self.db.commit()
        notif = NotificationsService(self.db)
        admins = notif.role_recipients(["ADMIN"], exclude_ids=[account_id])
        notif.dispatch_notifications(
            recipient_account_ids=admins,
            notification_type="PROFILE_CHANGE_REQUESTED",
            title=f"Yêu cầu đổi hồ sơ từ {account.full_name}",
            content=f"{account.full_name} ({account.role}) đề nghị cập nhật thông tin cá nhân, đang chờ Admin phê duyệt.",
            severity="INFO",
            related_entity_type="PROFILE_REQUEST",
            related_entity_id=account_id,
            metadata={
                "account_id": account_id,
                "staff_name": account.full_name,
                "role": account.role,
                "changes": changes,
                "recommended_tab": "admin-overview",
            },
        )
        return self.get_account_profile(account_id)

    def list_profile_requests(self):
        """Trả yêu cầu và quyết định duyệt; không sửa nhật ký gốc."""
        return [
            {
                "id": item.id,
                "account_id": item.target_id,
                "changes": item.details["changes"],
                "created_at": item.created_at,
                "status": (
                    decision.action_type
                    if (decision := self.repo.profile_decision(item.id))
                    else "PENDING"
                ),
            }
            for item in self.repo.profile_requests()
        ]

    def decide_profile_request(self, request_id: str, approve: bool, actor_id: str):
        """Duyệt một lần và áp dụng hồ sơ trong cùng transaction; lỗi 409 nếu đã duyệt."""
        request = self.repo.profile_request(request_id)
        if not request:
            raise ResourceNotFound("ProfileRequest", request_id)
        if self.repo.profile_decision(request_id):
            raise AppException(
                code="REQUEST_ALREADY_REVIEWED",
                message="Yêu cầu đã được xử lý.",
                status_code=409,
            )
        account = self.repo.get_by_id(request.target_id)
        if not account or account.status != "ACTIVE":
            raise AppException(
                code="ACCOUNT_INACTIVE",
                message="Tài khoản không hoạt động.",
                status_code=409,
            )
        if account.id == actor_id:
            raise AppException(
                code="SELF_APPROVAL",
                message="Không thể tự duyệt thay đổi của mình.",
                status_code=403,
            )
        if approve:
            changes = request.details["changes"]
            if "full_name" in changes:
                account.full_name = changes["full_name"]
            profile = account.staff_profile or account.patient_profile
            if not profile:
                profile = StaffMember(id=account.id, staff_type=account.role)
                self.db.add(profile)
            for field in ("phone_number", "email"):
                if field in changes:
                    setattr(profile, field, changes[field])
        self.repo.log(
            actor_id,
            "PROFILE_APPROVED" if approve else "PROFILE_REJECTED",
            request_id,
            {},
        )
        self.db.commit()
        reviewer = self.repo.get_by_id(actor_id)
        NotificationsService(self.db).dispatch_notifications(
            recipient_account_ids=[account.id],
            notification_type="PROFILE_CHANGE_DECIDED",
            title="Hồ sơ cá nhân đã được phê duyệt"
            if approve
            else "Yêu cầu đổi hồ sơ bị từ chối",
            content=(
                "Admin đã phê duyệt và áp dụng thay đổi hồ sơ cá nhân của bạn."
                if approve
                else "Admin đã từ chối yêu cầu thay đổi thông tin hồ sơ của bạn."
            ),
            severity="SUCCESS" if approve else "WARNING",
            related_entity_type="PROFILE_REQUEST",
            related_entity_id=request_id,
            metadata={
                "request_id": request_id,
                "approved": approve,
                "changes": request.details.get("changes", {}),
                "reviewer_name": reviewer.full_name if reviewer else "Quản trị viên",
            },
        )
        return {"success": True}

    def assign_service_point(self, account_id: str, point_id: str, actor_id: str):
        """Admin phân công điểm dịch vụ; lưu nhật ký người đổi và thời gian."""
        account = self.repo.get_by_id(account_id)
        if not account or account.role not in {"DOCTOR", "COORDINATOR"}:
            raise ResourceNotFound("StaffMember", account_id)
        sp = self.repo.active_service_point(point_id)
        if not sp:
            raise ResourceNotFound("ServicePoint", point_id)
        previous = account.assigned_service_point_id
        account.assigned_service_point_id = point_id
        self.repo.log(
            actor_id,
            "ASSIGN_SERVICE_POINT",
            account_id,
            {"previous": previous, "current": point_id},
        )
        self.db.commit()
        actor = self.repo.get_by_id(actor_id)
        NotificationsService(self.db).dispatch_notifications(
            recipient_account_ids=[account_id],
            notification_type="SERVICE_POINT_ASSIGNED",
            title=f"Phân công điểm dịch vụ: {sp.name}",
            content=f"Admin đã phân công bạn phụ trách {sp.name} ({sp.room_number or sp.code}).",
            severity="INFO",
            channel="WEBSOCKET",
            related_entity_type="SERVICE_POINT",
            related_entity_id=sp.id,
            metadata={
                "service_point_id": sp.id,
                "service_point_name": sp.name,
                "room_number": sp.room_number,
                "assigned_by_name": actor.full_name if actor else "Quản trị viên",
                "recommended_tab": "my-service-point",
            },
        )
        return self.get_account_profile(account_id)
