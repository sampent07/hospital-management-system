from app.core.database import get_utc_now
from app.core.exceptions import ConstraintViolation, ResourceNotFound
from app.models.account import Account
from app.models.visit import VisitProgress
from app.repositories.order_repository import OrderRepository
from app.services.notifications_service import NotificationsService
from app.services.visit_service import VisitService


class OrderService:
    def __init__(self, db):
        self.db = db
        self.repo = OrderRepository(db)
        self.visits = VisitService(db)

    def order_services(self, visit_id, service_ids, package_id, actor_id, commit=True):
        """Thêm dịch vụ/gói cho ca hiện tại, bỏ dịch vụ trùng, ghi nguồn và nhật ký.

        Args: visit_id, service_ids, package_id: chỉ định; actor_id: bác sĩ thực hiện.
        Returns: Tiến độ mới; rỗng nếu toàn bộ dịch vụ đã có.
        Raises: ConstraintViolation, ResourceNotFound, PermissionDenied khi chỉ định không hợp lệ.
        """
        self.visits.progress_repo.lock_doctor(actor_id)
        visit = self.visits.require_current_visit(actor_id, visit_id)
        if visit.status in {"COMPLETED", "CANCELLED"}:
            raise ConstraintViolation("Không thể chỉ định cho lượt khám đã đóng.")
        package_services = set()
        if package_id:
            package = self.repo.package(package_id)
            if not package or package.status != "ACTIVE":
                raise ResourceNotFound("ActivePackage", package_id)
            package_services = {item.exam_service_id for item in package.service_items}
            if not package_services:
                raise ConstraintViolation("Gói khám chưa có dịch vụ.")
        requested = set(service_ids) | package_services
        if not requested:
            raise ConstraintViolation("Vui lòng chọn dịch vụ hoặc gói khám.")
        services = self.repo.services(requested)
        if {s.id for s in services} != requested:
            raise ConstraintViolation("Danh sách có dịch vụ không tồn tại.")
        if any(
            s.status != "ACTIVE" or s.default_service_point.status != "ACTIVE"
            for s in services
        ):
            raise ConstraintViolation("Dịch vụ hoặc điểm dịch vụ không hoạt động.")
        existing = {p.exam_service_id for p in visit.progress_items}
        for exclusion in self.repo.exclusions():
            if {
                exclusion.prior_service_id,
                exclusion.later_service_id,
            } <= existing | requested:
                raise ConstraintViolation(
                    "Các dịch vụ chỉ định vi phạm ràng buộc loại trừ."
                )
        created = []
        for service in services:
            if service.id in existing:
                continue
            progress = VisitProgress(
                visit_id=visit.id,
                exam_service_id=service.id,
                service_point_id=service.default_service_point_id,
                service_source="PACKAGE"
                if service.id in package_services
                else "DOCTOR_ORDER",
                status="NOT_STARTED",
                assigned_at=get_utc_now(),
                version=1,
            )
            self.repo.add(progress)
            created.append(progress)
        if created:
            self.repo.audit(
                actor_id, visit.id, package_id, [p.exam_service_id for p in created]
            )
        if commit:
            self.db.commit()
        else:
            self.db.flush()
        if created and commit:
            self._notify_service_order(visit, created, actor_id)
        return created

    def _notify_service_order(self, visit, created, actor_id):
        """Thông báo chỉ định dịch vụ bổ sung tới bệnh nhân và điều phối viên."""
        doctor = self.db.query(Account).filter(Account.id == actor_id).first()
        service_map = {
            s.id: s.name
            for s in self.repo.services({p.exam_service_id for p in created})
        }
        service_names = [
            service_map.get(p.exam_service_id, p.exam_service_id) for p in created
        ]
        names_preview = ", ".join(service_names)
        notif = NotificationsService(self.db)
        meta = {
            "visit_id": visit.id,
            "visit_code": visit.visit_code,
            "patient_name": visit.patient.full_name if visit.patient else None,
            "doctor_name": doctor.full_name if doctor else "Bác sĩ",
            "service_names": service_names,
            "service_count": len(created),
        }
        if visit.patient and visit.patient.account_id:
            notif.dispatch_notifications(
                recipient_account_ids=[visit.patient.account_id],
                notification_type="SERVICE_ORDERED",
                title=f"Bác sĩ chỉ định thêm {len(created)} dịch vụ",
                content=f"{meta['doctor_name']} đã chỉ định bổ sung: {names_preview}. Vui lòng theo dõi lộ trình cập nhật.",
                severity="INFO",
                related_entity_type="VISIT",
                related_entity_id=visit.id,
                metadata={**meta, "recommended_tab": "journey"},
            )
        coords = notif.role_recipients(["COORDINATOR"], exclude_ids=[actor_id])
        notif.dispatch_notifications(
            recipient_account_ids=coords,
            notification_type="SERVICE_ORDERED",
            title=f"Chỉ định mới cho lượt khám {visit.visit_code}",
            content=f"{meta['doctor_name']} chỉ định {len(created)} dịch vụ ({names_preview}) cho {meta['patient_name'] or visit.visit_code}.",
            severity="INFO",
            related_entity_type="VISIT",
            related_entity_id=visit.id,
            metadata={**meta, "recommended_tab": "reception"},
        )
