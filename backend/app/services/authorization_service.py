from datetime import UTC

from sqlalchemy.orm import Session

from app.core.database import get_utc_now
from app.core.exceptions import AppException, ResourceNotFound
from app.models.account import Account, Authorization, Doctor, StaffMember
from app.schemas.authorization import AuthorizationCreate, AuthorizationResponse
from app.services.notifications_service import NotificationsService


class AuthorizationService:
    def __init__(self, db: Session):
        self.db = db

    def coordinator_options(self):
        """Trả ID và tên hiện tại của thư ký hoạt động để bác sĩ chọn ủy quyền."""
        from app.repositories.delegation_repository import DelegationRepository

        return [
            {"id": account.id, "full_name": account.full_name}
            for account in DelegationRepository(self.db).active_coordinators()
        ]

    def _audit(self, action, authorization, actor_id):
        from app.models.account import SystemLog

        self.db.flush()
        self.db.add(
            SystemLog(
                actor_id=actor_id,
                action_type=action,
                target_type="AUTHORIZATION",
                target_id=authorization.id,
                details={
                    "doctor_id": authorization.doctor_id,
                    "coordinator_id": authorization.coordinator_id,
                    "status": authorization.status,
                },
            )
        )

    def _get_or_ensure_doctor_id(self, account_id: str) -> str:
        doc = self.db.query(Doctor).filter(Doctor.id == account_id).first()
        if not doc:
            acc = self.db.query(Account).filter(Account.id == account_id).first()
            if acc:
                doc = Doctor(
                    id=account_id, specialty="Đa khoa", license_number="CCHN-DOC"
                )
                self.db.add(doc)
                self.db.flush()
        return account_id

    def _get_or_ensure_coordinator_id(self, account_id: str) -> str:
        staff = self.db.query(StaffMember).filter(StaffMember.id == account_id).first()
        if not staff:
            acc = self.db.query(Account).filter(Account.id == account_id).first()
            if acc:
                staff = StaffMember(id=account_id, staff_type="COORDINATOR")
                self.db.add(staff)
                self.db.flush()
        return account_id

    def list_authorizations(
        self, current_user_id: str, role: str
    ) -> list[AuthorizationResponse]:
        q = self.db.query(Authorization)
        if role == "DOCTOR":
            q = q.filter(Authorization.doctor_id == current_user_id)
        elif role == "COORDINATOR":
            q = q.filter(Authorization.coordinator_id == current_user_id)

        items = q.order_by(Authorization.started_at.desc()).all()
        result = []
        for item in items:
            doc_acc = (
                self.db.query(Account).filter(Account.id == item.doctor_id).first()
            )
            coord_acc = (
                self.db.query(Account).filter(Account.id == item.coordinator_id).first()
            )
            result.append(
                AuthorizationResponse(
                    id=item.id,
                    doctor_id=item.doctor_id,
                    doctor_name=doc_acc.full_name if doc_acc else "Bác sĩ",
                    coordinator_id=item.coordinator_id,
                    coordinator_name=coord_acc.full_name if coord_acc else "Thư ký",
                    scope=item.scope,
                    started_at=item.started_at,
                    ended_at=item.ended_at,
                    accepted_at=item.accepted_at,
                    status=item.status,
                )
            )
        return result

    def create_authorization(
        self, doctor_account_id: str, req: AuthorizationCreate
    ) -> AuthorizationResponse:
        doctor_acc = (
            self.db.query(Account).filter(Account.id == doctor_account_id).first()
        )
        if (
            not doctor_acc
            or doctor_acc.role != "DOCTOR"
            or doctor_acc.status != "ACTIVE"
        ):
            raise AppException(
                code="INVALID_DOCTOR",
                message="Chỉ bác sĩ đang hoạt động mới được tạo ủy quyền.",
                status_code=403,
            )
        coord_acc = (
            self.db.query(Account).filter(Account.id == req.coordinator_id).first()
        )
        if not coord_acc:
            raise ResourceNotFound("Coordinator Account", req.coordinator_id)
        if coord_acc.role != "COORDINATOR" or coord_acc.status != "ACTIVE":
            raise AppException(
                code="INVALID_COORDINATOR",
                message="Tài khoản được ủy quyền phải là Thư ký đang hoạt động.",
                status_code=400,
            )

        now = get_utc_now()
        requested_ends_at = req.ended_at
        if requested_ends_at and requested_ends_at.tzinfo is None:
            requested_ends_at = requested_ends_at.replace(tzinfo=UTC)
        if requested_ends_at and requested_ends_at <= now:
            raise AppException(
                code="INVALID_AUTHORIZATION_PERIOD",
                message="Thời điểm hết hạn phải ở tương lai.",
                status_code=400,
            )

        current_authorizations = (
            self.db.query(Authorization)
            .filter(
                Authorization.doctor_id == doctor_account_id,
                Authorization.coordinator_id == req.coordinator_id,
                Authorization.status.in_(["PENDING", "ACTIVE"]),
            )
            .with_for_update()
            .all()
        )
        for current in current_authorizations:
            current_ends_at = current.ended_at
            if current_ends_at and current_ends_at.tzinfo is None:
                current_ends_at = current_ends_at.replace(tzinfo=UTC)
            if current_ends_at is None or current_ends_at > now:
                raise AppException(
                    code="AUTHORIZATION_PERIOD_OVERLAP",
                    message=(
                        "Đã có ủy quyền đang chờ hoặc còn hiệu lực cho thư ký này. "
                        "Chỉ có thể tạo ủy quyền tiếp theo sau khi ủy quyền hiện tại hết hạn."
                    ),
                    status_code=409,
                )

        doc_id = self._get_or_ensure_doctor_id(doctor_account_id)
        coord_id = self._get_or_ensure_coordinator_id(req.coordinator_id)

        auth = Authorization(
            doctor_id=doc_id,
            coordinator_id=coord_id,
            scope="FULL_DOCTOR_REPRESENTATION",
            started_at=now,
            ended_at=requested_ends_at,
            status="PENDING",
        )
        self.db.add(auth)
        self._audit("AUTHORIZATION_CREATED", auth, doctor_account_id)
        self.db.commit()
        self.db.refresh(auth)

        doc_acc = self.db.query(Account).filter(Account.id == doctor_account_id).first()
        NotificationsService(self.db).dispatch_notifications(
            recipient_account_ids=[auth.coordinator_id],
            notification_type="AUTHORIZATION_REQUESTED",
            title=f"Yêu cầu ủy quyền mới từ {doc_acc.full_name if doc_acc else 'Bác sĩ'}",
            content=f"Phạm vi ủy quyền: {auth.scope}. Vui lòng kiểm tra và xác nhận tiếp nhận.",
            severity="WARNING",
            related_entity_type="AUTHORIZATION",
            related_entity_id=auth.id,
            metadata={
                "authorization_id": auth.id,
                "doctor_name": doc_acc.full_name if doc_acc else "Bác sĩ",
                "coordinator_name": coord_acc.full_name,
                "scope": auth.scope,
                "started_at": auth.started_at.isoformat() if auth.started_at else None,
                "ended_at": auth.ended_at.isoformat() if auth.ended_at else None,
                "recommended_tab": "authorization",
            },
        )
        return AuthorizationResponse(
            id=auth.id,
            doctor_id=auth.doctor_id,
            doctor_name=doc_acc.full_name if doc_acc else "Bác sĩ",
            coordinator_id=auth.coordinator_id,
            coordinator_name=coord_acc.full_name,
            scope=auth.scope,
            started_at=auth.started_at,
            ended_at=auth.ended_at,
            accepted_at=auth.accepted_at,
            status=auth.status,
        )

    def accept_authorization(
        self, auth_id: str, coordinator_account_id: str
    ) -> AuthorizationResponse:
        auth = self.db.query(Authorization).filter(Authorization.id == auth_id).first()
        if not auth:
            raise ResourceNotFound("Authorization", auth_id)

        if auth.coordinator_id != coordinator_account_id:
            raise AppException(
                code="FORBIDDEN_AUTH",
                message="Bạn không phải thư ký được chỉ định cho ủy quyền này.",
                status_code=403,
            )
        if auth.status != "PENDING":
            raise AppException(
                code="INVALID_AUTHORIZATION_STATUS",
                message="Ủy quyền này không còn ở trạng thái chờ tiếp nhận.",
                status_code=409,
            )

        from app.repositories.delegation_repository import DelegationRepository

        repo = DelegationRepository(self.db)
        now = get_utc_now()
        ends = auth.ended_at
        if ends and ends.tzinfo is None:
            ends = ends.replace(tzinfo=UTC)
        doctor = repo.account(auth.doctor_id)
        if (
            (ends and ends <= now)
            or not doctor
            or doctor.status != "ACTIVE"
            or doctor.role != "DOCTOR"
        ):
            raise AppException(
                code="AUTHORIZATION_EXPIRED",
                message="Ủy quyền đã hết hạn hoặc bác sĩ không hoạt động.",
                status_code=409,
            )
        for previous in repo.other_active(coordinator_account_id, auth.id):
            if previous.doctor_id != auth.doctor_id:
                raise AppException(
                    code="ALREADY_REPRESENTING_DOCTOR",
                    message="Thư ký đang đại diện bác sĩ khác.",
                    status_code=409,
                )
            previous.status = "REVOKED"
            self._audit("AUTHORIZATION_REPLACED", previous, coordinator_account_id)
        auth.scope = "FULL_DOCTOR_REPRESENTATION"

        auth.status = "ACTIVE"
        auth.accepted_at = get_utc_now()
        self._audit("AUTHORIZATION_ACCEPTED", auth, coordinator_account_id)
        self.db.commit()
        self.db.refresh(auth)

        doc_acc = self.db.query(Account).filter(Account.id == auth.doctor_id).first()
        coord_acc = (
            self.db.query(Account).filter(Account.id == auth.coordinator_id).first()
        )
        NotificationsService(self.db).dispatch_notifications(
            recipient_account_ids=[auth.doctor_id],
            notification_type="AUTHORIZATION_ACCEPTED",
            title=f"{coord_acc.full_name if coord_acc else 'Thư ký'} đã tiếp nhận ủy quyền",
            content=f"Giấy ủy quyền ({auth.scope}) đã chuyển sang trạng thái hiệu lực (ACTIVE).",
            severity="SUCCESS",
            related_entity_type="AUTHORIZATION",
            related_entity_id=auth.id,
            metadata={
                "authorization_id": auth.id,
                "doctor_name": doc_acc.full_name if doc_acc else "Bác sĩ",
                "coordinator_name": coord_acc.full_name if coord_acc else "Thư ký",
                "scope": auth.scope,
                "accepted_at": auth.accepted_at.isoformat()
                if auth.accepted_at
                else None,
                "recommended_tab": "authorization",
            },
        )
        return AuthorizationResponse(
            id=auth.id,
            doctor_id=auth.doctor_id,
            doctor_name=doc_acc.full_name if doc_acc else "Bác sĩ",
            coordinator_id=auth.coordinator_id,
            coordinator_name=coord_acc.full_name if coord_acc else "Thư ký",
            scope=auth.scope,
            started_at=auth.started_at,
            ended_at=auth.ended_at,
            accepted_at=auth.accepted_at,
            status=auth.status,
        )

    def revoke_authorization(
        self, auth_id: str, doctor_account_id: str
    ) -> AuthorizationResponse:
        auth = self.db.query(Authorization).filter(Authorization.id == auth_id).first()
        if not auth:
            raise ResourceNotFound("Authorization", auth_id)

        if auth.doctor_id != doctor_account_id:
            raise AppException(
                code="FORBIDDEN_AUTH",
                message="Bạn không phải bác sĩ tạo ủy quyền này.",
                status_code=403,
            )
        if auth.status != "ACTIVE":
            raise AppException(
                code="INVALID_AUTHORIZATION_STATUS",
                message="Chỉ ủy quyền đang hiệu lực mới có thể thu hồi.",
                status_code=409,
            )

        auth.status = "REVOKED"
        self._audit("AUTHORIZATION_REVOKED", auth, doctor_account_id)
        self.db.commit()
        self.db.refresh(auth)

        doc_acc = self.db.query(Account).filter(Account.id == auth.doctor_id).first()
        coord_acc = (
            self.db.query(Account).filter(Account.id == auth.coordinator_id).first()
        )
        NotificationsService(self.db).dispatch_notifications(
            recipient_account_ids=[auth.coordinator_id],
            notification_type="AUTHORIZATION_REVOKED",
            title=f"{doc_acc.full_name if doc_acc else 'Bác sĩ'} đã thu hồi ủy quyền",
            content=f"Ủy quyền với phạm vi '{auth.scope}' đã chấm dứt hiệu lực.",
            severity="WARNING",
            related_entity_type="AUTHORIZATION",
            related_entity_id=auth.id,
            metadata={
                "authorization_id": auth.id,
                "doctor_name": doc_acc.full_name if doc_acc else "Bác sĩ",
                "coordinator_name": coord_acc.full_name if coord_acc else "Thư ký",
                "scope": auth.scope,
                "recommended_tab": "authorization",
            },
        )
        return AuthorizationResponse(
            id=auth.id,
            doctor_id=auth.doctor_id,
            doctor_name=doc_acc.full_name if doc_acc else "Bác sĩ",
            coordinator_id=auth.coordinator_id,
            coordinator_name=coord_acc.full_name if coord_acc else "Thư ký",
            scope=auth.scope,
            started_at=auth.started_at,
            ended_at=auth.ended_at,
            accepted_at=auth.accepted_at,
            status=auth.status,
        )
