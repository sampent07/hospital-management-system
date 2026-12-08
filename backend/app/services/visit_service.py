from datetime import UTC

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_utc_now
from app.core.exceptions import (
    ConcurrentUpdateError,
    ConstraintViolation,
    InvalidStatusTransition,
    QueueFull,
    ResourceNotFound,
    UndoWindowExpired,
    VisitAlreadyCompleted,
)
from app.core.websocket import ws_manager
from app.integrations.notifier import notifier
from app.models.account import SystemLog
from app.models.customer import Patient
from app.models.package import Package, PackageServiceItem
from app.models.service import ExamService, ServicePoint
from app.models.visit import Visit, VisitProgress
from app.repositories.visit_repository import ProgressRepository, VisitRepository
from app.schemas.visit import StatusTransitionRequest, VisitCreateRequest
from app.services.notifications_service import NotificationsService

VALID_TRANSITIONS = {
    "NOT_STARTED": ["WAITING"],
    "WAITING": ["IN_PROGRESS", "NOT_STARTED"],  # Hỗ trợ trả lại
    "IN_PROGRESS": ["COMPLETED", "WAITING"],
    "COMPLETED": [],  # Không chuyển tiếp sau khi đã hoàn thành
}


class VisitService:
    def _check_assigned_point(self, progress, actor_id):
        actor = self.progress_repo.actor_account(actor_id)
        if (
            actor
            and actor.role in {"DOCTOR", "COORDINATOR"}
            and actor.assigned_service_point_id != progress.service_point_id
        ):
            from app.core.exceptions import PermissionDenied

            raise PermissionDenied(
                "Nhân viên chỉ được thao tác tại điểm dịch vụ do Admin phân công."
            )

    def __init__(self, db: Session):
        self.db = db
        self.visit_repo = VisitRepository(db)
        self.progress_repo = ProgressRepository(db)

    def create_visit(
        self,
        req: VisitCreateRequest,
        creator_id: str | None = None,
        commit: bool = True,
    ) -> Visit:
        """Tiếp nhận bệnh nhân, tạo lượt khám và sinh các dịch vụ khởi tạo."""
        patient = self.db.query(Patient).filter(Patient.id == req.patient_id).first()
        if not patient:
            raise ResourceNotFound("Patient", req.patient_id)
        if req.visit_type not in {"PACKAGE", "SYMPTOM_ORDER"}:
            raise ConstraintViolation("Loại lượt khám không hợp lệ.")
        if req.visit_type == "PACKAGE" and not req.package_id:
            raise ConstraintViolation("Lượt khám theo gói phải có package_id.")
        if req.visit_type == "SYMPTOM_ORDER" and req.package_id:
            raise ConstraintViolation(
                "Lượt khám theo chỉ định bác sĩ không được gắn package_id."
            )

        if req.package_id:
            package = (
                self.db.query(Package).filter(Package.id == req.package_id).first()
            )
            if not package:
                raise ResourceNotFound("Package", req.package_id)
            if package.status != "ACTIVE":
                raise ConstraintViolation("Gói khám không còn hoạt động.")

        queue_number = self.visit_repo.get_next_queue_number_for_today()
        now = get_utc_now()
        visit_code = f"VK-{now.strftime('%Y%m%d')}-{queue_number:03d}"

        new_visit = Visit(
            visit_code=visit_code,
            patient_id=req.patient_id,
            package_id=req.package_id,
            visit_type=req.visit_type,
            reception_channel=req.reception_channel,
            is_priority=req.is_priority,
            queue_number=queue_number,
            status="REGISTERED",
            check_in_at=now,
            created_by_id=creator_id,
        )
        self.db.add(new_visit)
        self.db.flush()

        # Nếu khám theo gói, tự động thêm các dịch vụ của gói
        if req.package_id:
            pkg_items = (
                self.db.query(PackageServiceItem)
                .filter(PackageServiceItem.package_id == req.package_id)
                .all()
            )
            for item in pkg_items:
                exam_serv = (
                    self.db.query(ExamService)
                    .filter(ExamService.id == item.exam_service_id)
                    .first()
                )
                if exam_serv:
                    progress = VisitProgress(
                        visit_id=new_visit.id,
                        exam_service_id=exam_serv.id,
                        service_point_id=exam_serv.default_service_point_id,
                        service_source="PACKAGE",
                        status="NOT_STARTED",
                        assigned_at=now,
                        version=1,
                    )
                    self.db.add(progress)

        if commit:
            self.db.commit()
        else:
            self.db.flush()
        detailed_visit = self.visit_repo.get_visit_with_details(new_visit.id)
        if detailed_visit is None:
            raise ResourceNotFound("Visit", new_visit.id)
        if commit:
            self._notify_visit_created(detailed_visit, patient, creator_id)
        return detailed_visit

    def _notify_visit_created(
        self, visit: Visit, patient: Patient, creator_id: str | None
    ) -> None:
        """Gửi thông báo tiếp nhận lượt khám mới tới bệnh nhân và điều phối viên."""
        notif = NotificationsService(self.db)
        pkg_name = visit.package.name if visit.package else "Khám theo chỉ định"
        meta = {
            "visit_id": visit.id,
            "visit_code": visit.visit_code,
            "queue_number": visit.queue_number,
            "patient_name": patient.full_name,
            "package_name": pkg_name,
            "reception_channel": visit.reception_channel,
            "is_priority": visit.is_priority,
        }
        if patient.account_id:
            notif.dispatch_notifications(
                recipient_account_ids=[patient.account_id],
                notification_type="VISIT_CHECKED_IN",
                title=f"Tiếp nhận lượt khám {visit.visit_code} (#{visit.queue_number:03d})",
                content=f"Bạn đã tiếp nhận thành công ({pkg_name}). Số thứ tự của bạn là #{visit.queue_number:03d}.",
                severity="SUCCESS",
                related_entity_type="VISIT",
                related_entity_id=visit.id,
                metadata={**meta, "recommended_tab": "journey"},
            )
        if visit.is_priority or visit.reception_channel in {"KIOSK", "APP"}:
            staff_ids = notif.role_recipients(
                ["COORDINATOR"], exclude_ids=[creator_id] if creator_id else None
            )
            title = (
                f"Bệnh nhân ưu tiên vừa tiếp nhận: {patient.full_name}"
                if visit.is_priority
                else f"Bệnh nhân tự tiếp nhận ({visit.reception_channel}): {patient.full_name}"
            )
            notif.dispatch_notifications(
                recipient_account_ids=staff_ids,
                notification_type="VISIT_CHECKED_IN",
                title=title,
                content=f"Lượt khám {visit.visit_code} (STT #{visit.queue_number:03d}, {pkg_name}) vừa được khởi tạo.",
                severity="URGENT" if visit.is_priority else "INFO",
                related_entity_type="VISIT",
                related_entity_id=visit.id,
                metadata={**meta, "recommended_tab": "reception"},
            )

    async def update_progress_status(
        self,
        progress_id: str,
        req: StatusTransitionRequest,
        actor_id: str | None = None,
        commit: bool = True,
    ) -> VisitProgress:
        """Cập nhật trạng thái dịch vụ (Vòng đời: NOT_STARTED -> WAITING -> IN_PROGRESS -> COMPLETED).

        Kiểm tra khóa lạc quan (Optimistic Locking) và phát sự kiện realtime.
        """
        progress = self.progress_repo.get_by_id(progress_id)
        if not progress:
            raise ResourceNotFound("VisitProgress", progress_id)

        self._check_assigned_point(progress, actor_id)

        if req.new_status == "IN_PROGRESS":
            actor = self.progress_repo.actor_account(actor_id)
            if actor and actor.role == "DOCTOR":
                self.progress_repo.lock_doctor(actor_id)
                self.progress_repo.refresh_progress(progress)
                if self.progress_repo.current_for_doctor(actor_id):
                    from app.core.exceptions import AppException

                    raise AppException(
                        code="DOCTOR_BUSY",
                        message="Bác sĩ đang khám một bệnh nhân. Hãy kết thúc ca hiện tại trước.",
                        status_code=409,
                    )

        # 1. Kiểm tra khóa lạc quan (Optimistic Lock)
        if progress.version != req.expected_version:
            raise ConcurrentUpdateError(
                f"Dữ liệu đã thay đổi (Phiên bản hiện tại: {progress.version}, Bạn gửi: {req.expected_version})."
            )

        # 2. Kiểm tra tính hợp lệ của bước chuyển trạng thái
        allowed_next = VALID_TRANSITIONS.get(progress.status, [])
        if req.new_status not in allowed_next:
            raise InvalidStatusTransition(
                f"Không thể chuyển trạng thái từ '{progress.status}' sang '{req.new_status}'."
            )

        now = get_utc_now()
        previous_status = progress.status

        # 3. Áp dụng chuyển trạng thái
        if req.new_status == "WAITING":
            # Kiểm tra sức chứa hàng đợi
            sp = (
                self.db.query(ServicePoint)
                .filter(ServicePoint.id == progress.service_point_id)
                .first()
            )
            if sp:
                waiting_count = (
                    self.db.query(VisitProgress)
                    .filter(
                        VisitProgress.service_point_id == sp.id,
                        VisitProgress.status == "WAITING",
                    )
                    .count()
                )
                if waiting_count >= sp.queue_capacity:
                    notif = NotificationsService(self.db)
                    alert_recipients = notif.service_point_staff_recipients(
                        sp.id
                    ) + notif.role_recipients(["ADMIN"])
                    visit_ref = self.visit_repo.get_by_id(progress.visit_id)
                    if commit:
                        notif.dispatch_notifications(
                            recipient_account_ids=alert_recipients,
                            notification_type="QUEUE_FULL_ALERT",
                            title=f"Hàng đợi quá tải tại {sp.name}",
                            content=f"Điểm dịch vụ {sp.name} ({sp.room_number or sp.code}) đã đạt sức chứa tối đa {sp.queue_capacity} người chờ.",
                            severity="WARNING",
                            related_entity_type="SERVICE_POINT",
                            related_entity_id=sp.id,
                            metadata={
                                "service_point_id": sp.id,
                                "service_point_name": sp.name,
                                "room_number": sp.room_number,
                                "queue_capacity": sp.queue_capacity,
                                "visit_code": visit_ref.visit_code
                                if visit_ref
                                else None,
                                "recommended_tab": "my-service-point",
                            },
                        )
                    raise QueueFull(
                        f"Hàng đợi tại điểm '{sp.name}' đã đầy ({sp.queue_capacity} người)."
                    )
            progress.queued_at = now

        elif req.new_status == "IN_PROGRESS":
            sp = (
                self.db.query(ServicePoint)
                .filter(ServicePoint.id == progress.service_point_id)
                .first()
            )
            if sp:
                in_progress_count = (
                    self.db.query(VisitProgress)
                    .filter(
                        VisitProgress.service_point_id == sp.id,
                        VisitProgress.status == "IN_PROGRESS",
                    )
                    .count()
                )
                if in_progress_count >= sp.resource_count:
                    raise QueueFull(
                        f"Điểm dịch vụ '{sp.name}' đã đủ số nguồn lực đang phục vụ."
                    )
            progress.started_at = now

        elif req.new_status == "COMPLETED":
            progress.completed_at = now

        progress.status = req.new_status
        progress.performed_by_id = actor_id or req.performed_by_id
        progress.is_proxy_action = req.is_proxy_action
        progress.version += 1  # Tăng phiên bản

        # Ghi nhật ký hệ thống bất biến
        log_entry = SystemLog(
            actor_id=self.db.info.get("delegation", {}).get(
                "actor_id", actor_id or req.performed_by_id
            ),
            action_type="UPDATE_STATUS",
            target_type="VISIT_PROGRESS",
            target_id=progress.id,
            details={
                "from_status": previous_status,
                "to_status": req.new_status,
                "version": progress.version,
                **self.db.info.get("delegation", {}),
            },
        )
        self.db.add(log_entry)
        if not commit:
            self.db.flush()
            return progress
        self.db.commit()

        # Phát sự kiện Realtime qua WebSocket sau khi commit thành công
        await ws_manager.broadcast_event(
            "visit_progress.status_changed",
            {
                "progress_id": progress.id,
                "visit_id": progress.visit_id,
                "service_point_id": progress.service_point_id,
                "status": progress.status,
                "version": progress.version,
                **self.db.info.get("delegation", {}),
            },
        )
        await ws_manager.broadcast_event(
            "queue.updated", {"service_point_id": progress.service_point_id}
        )

        self._notify_progress_transition(progress, previous_status, actor_id)
        return progress

    def _notify_progress_transition(
        self, progress: VisitProgress, previous_status: str, actor_id: str | None
    ) -> None:
        """Phát thông báo nghiệp vụ tương ứng với bước chuyển trạng thái dịch vụ."""
        visit = self.visit_repo.get_visit_with_details(progress.visit_id)
        if not visit:
            return
        patient = visit.patient
        sp = progress.service_point
        es = progress.exam_service
        service_name = es.name if es else "Dịch vụ khám"
        sp_name = sp.name if sp else "Điểm dịch vụ"
        room = sp.room_number if sp else ""
        meta = {
            "visit_id": visit.id,
            "visit_code": visit.visit_code,
            "progress_id": progress.id,
            "queue_number": visit.queue_number,
            "patient_name": patient.full_name if patient else None,
            "service_name": service_name,
            "service_point_id": progress.service_point_id,
            "service_point_name": sp_name,
            "room_number": room,
            "from_status": previous_status,
            "to_status": progress.status,
            "is_priority": visit.is_priority,
        }
        notif = NotificationsService(self.db)
        patient_acc_id = patient.account_id if patient else None

        if progress.status == "WAITING":
            if patient_acc_id:
                notif.dispatch_notifications(
                    recipient_account_ids=[patient_acc_id],
                    notification_type="QUEUE_ENTERED",
                    title=f"Đã vào hàng đợi: {service_name}",
                    content=f"Lượt khám {visit.visit_code} (#{visit.queue_number:03d}) đã được xếp vào hàng đợi tại {sp_name} ({room or 'Phòng khám'}).",
                    severity="INFO",
                    related_entity_type="VISIT_PROGRESS",
                    related_entity_id=progress.id,
                    metadata={**meta, "recommended_tab": "journey"},
                )
            staff_ids = notif.service_point_staff_recipients(
                progress.service_point_id, exclude_ids=[actor_id] if actor_id else None
            )
            notif.dispatch_notifications(
                recipient_account_ids=staff_ids,
                notification_type="QUEUE_ENTERED",
                title=f"Bệnh nhân mới vào hàng đợi ({sp_name})",
                content=f"{patient.full_name if patient else 'Bệnh nhân'} (#{visit.queue_number:03d}) chờ {service_name}.",
                severity="URGENT" if visit.is_priority else "INFO",
                related_entity_type="VISIT_PROGRESS",
                related_entity_id=progress.id,
                metadata={**meta, "recommended_tab": "my-service-point"},
            )
        elif progress.status == "IN_PROGRESS":
            if patient and patient.phone_number:
                notifier.notify_patient_turn(
                    patient.phone_number,
                    patient.full_name,
                    f"{sp_name} ({room})" if room else sp_name,
                    visit.queue_number,
                )
            if patient_acc_id:
                notif.dispatch_notifications(
                    recipient_account_ids=[patient_acc_id],
                    notification_type="QUEUE_TURN",
                    title=f"Đến lượt khám tại {room or sp_name}!",
                    content=f"Mời {patient.full_name if patient else 'bạn'} (#{visit.queue_number:03d}) vào {sp_name} ({room or 'phòng khám'}) để thực hiện {service_name}.",
                    severity="URGENT",
                    channel="WEBSOCKET",
                    related_entity_type="VISIT_PROGRESS",
                    related_entity_id=progress.id,
                    metadata={**meta, "recommended_tab": "journey"},
                )
        elif progress.status == "COMPLETED" and patient_acc_id:
            notif.dispatch_notifications(
                recipient_account_ids=[patient_acc_id],
                notification_type="SERVICE_COMPLETED",
                title=f"Hoàn thành dịch vụ: {service_name}",
                content=f"Bạn đã hoàn thành {service_name} tại {sp_name}. Vui lòng kiểm tra bước tiếp theo trên lộ trình.",
                severity="SUCCESS",
                related_entity_type="VISIT_PROGRESS",
                related_entity_id=progress.id,
                metadata={**meta, "recommended_tab": "journey"},
            )

    async def undo_status_transition(
        self, progress_id: str, actor_id: str | None = None
    ) -> VisitProgress:
        """Hoàn tác trạng thái trong cửa sổ STATUS_UNDO_WINDOW_SECONDS (60 giây)."""
        progress = self.progress_repo.get_by_id(progress_id)
        if not progress:
            raise ResourceNotFound("VisitProgress", progress_id)

        self._check_assigned_point(progress, actor_id)

        visit = self.visit_repo.get_by_id(progress.visit_id)
        if visit and visit.status == "COMPLETED":
            raise VisitAlreadyCompleted()

        if progress.status == "COMPLETED":
            actor = self.progress_repo.actor_account(actor_id)
            if actor and actor.role == "DOCTOR":
                self.progress_repo.lock_doctor(actor_id)
                if self.progress_repo.current_for_doctor(actor_id):
                    from app.core.exceptions import AppException

                    raise AppException(
                        code="DOCTOR_BUSY",
                        message="Không thể hoàn tác khi bác sĩ đang khám bệnh nhân khác.",
                        status_code=409,
                    )

        now = get_utc_now()
        # Kiểm tra mốc thời gian hoàn tác
        last_change_time = (
            progress.completed_at or progress.started_at or progress.queued_at
        )
        # SQLite trả datetime không có tz; dữ liệu được lưu theo UTC.
        if last_change_time and last_change_time.tzinfo is None:
            last_change_time = last_change_time.replace(tzinfo=UTC)
        if (
            not last_change_time
            or (now - last_change_time).total_seconds()
            > settings.STATUS_UNDO_WINDOW_SECONDS
        ):
            raise UndoWindowExpired()

        previous_status = progress.status
        # Lùi lại một bước
        if progress.status == "COMPLETED":
            progress.status = "IN_PROGRESS"
            progress.completed_at = None
        elif progress.status == "IN_PROGRESS":
            progress.status = "WAITING"
            progress.started_at = None
        elif progress.status == "WAITING":
            progress.status = "NOT_STARTED"
            progress.queued_at = None

        progress.version += 1
        progress.performed_by_id = actor_id
        self.db.add(
            SystemLog(
                actor_id=self.db.info.get("delegation", {}).get("actor_id", actor_id),
                action_type="UNDO_STATUS",
                target_type="VISIT_PROGRESS",
                target_id=progress.id,
                details={
                    "from_status": previous_status,
                    "to_status": progress.status,
                    "version": progress.version,
                    **self.db.info.get("delegation", {}),
                },
            )
        )
        self.db.commit()

        await ws_manager.broadcast_event(
            "visit_progress.status_changed",
            {"progress_id": progress.id, "status": progress.status},
        )
        await ws_manager.broadcast_event(
            "queue.updated", {"service_point_id": progress.service_point_id}
        )
        self._notify_progress_undone(progress, previous_status, actor_id)
        return progress

    def _notify_progress_undone(
        self, progress: VisitProgress, previous_status: str, actor_id: str | None
    ) -> None:
        """Thông báo khi thao tác trạng thái được hoàn tác trong cửa sổ 60 giây."""
        visit = self.visit_repo.get_visit_with_details(progress.visit_id)
        if not visit:
            return
        sp = progress.service_point
        es = progress.exam_service
        service_name = es.name if es else "Dịch vụ khám"
        sp_name = sp.name if sp else "Điểm dịch vụ"
        notif = NotificationsService(self.db)
        actor = self.progress_repo.actor_account(actor_id) if actor_id else None
        meta = {
            "visit_id": visit.id,
            "visit_code": visit.visit_code,
            "progress_id": progress.id,
            "patient_name": visit.patient.full_name if visit.patient else None,
            "service_name": service_name,
            "service_point_id": progress.service_point_id,
            "service_point_name": sp_name,
            "from_status": previous_status,
            "to_status": progress.status,
            "actor_name": actor.full_name if actor else "Nhân viên",
        }
        if visit.patient and visit.patient.account_id:
            notif.dispatch_notifications(
                recipient_account_ids=[visit.patient.account_id],
                notification_type="PROGRESS_UNDONE",
                title=f"Điều chỉnh trạng thái: {service_name}",
                content=f"Trạng thái dịch vụ {service_name} đã được hoàn tác từ {previous_status} về {progress.status}.",
                severity="WARNING",
                related_entity_type="VISIT_PROGRESS",
                related_entity_id=progress.id,
                metadata={**meta, "recommended_tab": "journey"},
            )
        staff_ids = notif.service_point_staff_recipients(
            progress.service_point_id, exclude_ids=[actor_id] if actor_id else None
        )
        notif.dispatch_notifications(
            recipient_account_ids=staff_ids,
            notification_type="PROGRESS_UNDONE",
            title=f"Hoàn tác trạng thái tại {sp_name}",
            content=f"{meta['actor_name']} đã hoàn tác {service_name} ({visit.visit_code}) từ {previous_status} về {progress.status}.",
            severity="WARNING",
            related_entity_type="VISIT_PROGRESS",
            related_entity_id=progress.id,
            metadata={**meta, "recommended_tab": "my-service-point"},
        )

    def current_consultation(self, actor_id: str):
        """Trả ca đang khám của bác sĩ; lỗi 409 nếu dữ liệu cũ có nhiều ca cùng lúc."""
        from app.core.exceptions import AppException, PermissionDenied

        actor = self.progress_repo.actor_account(actor_id)
        if not actor or actor.role != "DOCTOR":
            raise PermissionDenied("Chỉ bác sĩ được sử dụng ca khám hiện tại.")
        items = self.progress_repo.current_for_doctor(actor_id)
        if len(items) > 1:
            raise AppException(
                code="MULTIPLE_ACTIVE_CONSULTATIONS",
                message="Có nhiều ca đang khám từ dữ liệu cũ. Hãy hoàn thành các ca tại điểm dịch vụ trước.",
                status_code=409,
            )
        return items[0] if items else None

    def require_current_visit(self, actor_id: str, visit_id: str):
        """Chặn ghi hồ sơ/chỉ định ngoài bệnh nhân đang khám."""
        from app.core.exceptions import PermissionDenied

        current = self.current_consultation(actor_id)
        visit = self.visit_repo.get_visit_with_details(visit_id)
        if not current or not visit or current.visit_id != visit.id:
            raise PermissionDenied("Chỉ được thao tác với bệnh nhân đang khám.")
        self._check_assigned_point(current, actor_id)
        return visit
