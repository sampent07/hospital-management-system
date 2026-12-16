from app.core.database import get_facility_tz, get_utc_now
from app.core.exceptions import ConstraintViolation, PermissionDenied, ResourceNotFound
from app.models.account import Account
from app.models.visit import VisitProgress
from app.repositories.order_repository import OrderRepository
from app.schemas.package import ExamServiceItemResponse, ServiceEligibilityCondition
from app.services.notifications_service import NotificationsService
from app.services.visit_service import VisitService


class OrderService:
    def __init__(self, db):
        self.db = db
        self.repo = OrderRepository(db)
        self.visits = VisitService(db)

    def list_available_services(
        self, actor_id: str, offset: int, limit: int
    ) -> list[ExamServiceItemResponse]:
        """Trả một trang dịch vụ đang hoạt động để bác sĩ chỉ định bổ sung."""
        self.require_doctor(actor_id)
        return [
            ExamServiceItemResponse.model_validate(service)
            for service in self.repo.available_services(offset, limit)
        ]

    def order_services(self, visit_id, service_ids, package_id, actor_id, commit=True):
        """Thêm dịch vụ/gói cho ca hiện tại, bỏ dịch vụ trùng, ghi nguồn và nhật ký.

        Args: visit_id, service_ids, package_id: chỉ định; actor_id: bác sĩ thực hiện.
        Returns: Tiến độ mới; rỗng nếu toàn bộ dịch vụ đã có.
        Raises: ConstraintViolation, ResourceNotFound, PermissionDenied khi chỉ định không hợp lệ.
        """
        self.require_doctor(actor_id)
        self.visits.progress_repo.lock_doctor(actor_id)
        visit = self.visits.require_current_visit(actor_id, visit_id)
        services, package_services = self.validate_order(visit, service_ids, package_id)
        existing = {p.exam_service_id for p in visit.progress_items}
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
                actor_id,
                visit.id,
                package_id or visit.package_id,
                [p.exam_service_id for p in created],
            )
        if commit:
            self.db.commit()
        else:
            self.db.flush()
        if created and commit:
            self._notify_service_order(visit, created, actor_id)
        return created

    def require_doctor(self, actor_id):
        """Kiểm tra người thực hiện chỉ định là bác sĩ, kể cả trong ca được ủy quyền."""
        delegation = self.db.info.get("delegation", {})
        actor = self.visits.progress_repo.actor_account(
            delegation.get("actor_id", actor_id)
        )
        if not actor or actor.role != "DOCTOR":
            raise PermissionDenied("Chỉ bác sĩ được chỉ định dịch vụ bổ sung.")

    def validate_order(self, visit, service_ids, package_id):
        """Kiểm tra chỉ định và trả danh sách dịch vụ, thành phần gói được chọn.

        Args: visit: lượt đang khám; service_ids, package_id: nội dung chỉ định.
        Returns: Dịch vụ được chọn và tập mã ID dịch vụ trong gói chọn thêm.
        Raises: ConstraintViolation hoặc ResourceNotFound nếu chỉ định không hợp lệ.
        """
        if visit.status in {"COMPLETED", "CANCELLED"}:
            raise ConstraintViolation("Không thể chỉ định cho lượt khám đã đóng.")
        package_members = {}
        for included_id in dict.fromkeys(filter(None, (visit.package_id, package_id))):
            package = self.repo.package(included_id)
            if not package or (
                included_id == package_id and package.status != "ACTIVE"
            ):
                raise ResourceNotFound("ActivePackage", included_id)
            package_members[included_id] = {
                item.exam_service_id for item in package.service_items
            }
        package_services = package_members.get(package_id, set())
        if package_id and not package_services:
            raise ConstraintViolation("Gói khám chưa có dịch vụ.")
        requested = set(service_ids) | package_services
        if not requested:
            raise ConstraintViolation("Vui lòng chọn dịch vụ hoặc gói khám.")
        services = self.repo.services(requested)
        if {service.id for service in services} != requested:
            raise ConstraintViolation("Danh sách có dịch vụ không tồn tại.")
        if any(
            service.status != "ACTIVE"
            or service.default_service_point.status != "ACTIVE"
            for service in services
        ):
            raise ConstraintViolation("Dịch vụ hoặc điểm dịch vụ không hoạt động.")
        existing = {
            item.exam_service_id
            for item in visit.progress_items
            if item.status != "CANCELLED"
        }
        added = requested - existing
        self._validate_step_rules(visit, existing, added)
        self.validate_service_eligibility(visit, added)
        service_codes = {service.id: service.code for service in services}
        for included_id, included_services in package_members.items():
            self._validate_package_rules(
                included_id,
                included_services,
                added,
                existing | requested,
                service_codes,
                visit.patient,
            )
        return services, package_services

    def validate_service_eligibility(self, visit, service_ids):
        """Đối chiếu hồ sơ với điều kiện đối tượng theo dịch vụ, kể cả lượt không có gói."""
        if not service_ids:
            return
        patient = visit.patient
        age = self._age(patient.date_of_birth)
        for rule, header in self.repo.service_eligibility_constraints(service_ids):
            condition = ServiceEligibilityCondition.model_validate(rule.condition_json)
            if condition.visit_types and visit.visit_type not in condition.visit_types:
                continue
            if (
                (
                    condition.allowed_genders
                    and patient.gender not in condition.allowed_genders
                )
                or (
                    condition.allowed_marital_statuses
                    and patient.marital_status not in condition.allowed_marital_statuses
                )
                or (condition.min_age is not None and age < condition.min_age)
                or (condition.max_age is not None and age > condition.max_age)
            ):
                raise ConstraintViolation(header.description or header.name)

    @staticmethod
    def _age(birth_date):
        today = get_utc_now().astimezone(get_facility_tz()).date()
        return (
            today.year
            - birth_date.year
            - ((today.month, today.day) < (birth_date.month, birth_date.day))
        )

    def _validate_step_rules(self, visit, existing, requested):
        """Đối chiếu loại trừ và thứ tự với các ràng buộc đang bật trong CSDL."""
        completed = {
            item.exam_service_id
            for item in visit.progress_items
            if item.status == "COMPLETED"
        }
        statuses = {item.exam_service_id: item.status for item in visit.progress_items}
        for rule, header in self.repo.step_constraints():
            related = {rule.prior_service_id, rule.later_service_id}
            if rule.relation_type in {"MUTEX", "EXCLUSION"} and (
                related & requested and related <= existing | requested
            ):
                raise ConstraintViolation(header.description or header.name)
            if rule.relation_type in {"PRECEDES", "PRECEDENCE"}:
                # Research rules are conditional on both services being part of
                # this visit; do not require a predecessor that was never ordered.
                if not related <= existing | requested:
                    continue
                later_already_started = statuses.get(rule.later_service_id) in {
                    "IN_PROGRESS",
                    "COMPLETED",
                }
                missing_prerequisite = rule.prior_service_id not in completed
                if (rule.later_service_id in requested and missing_prerequisite) or (
                    rule.prior_service_id in requested and later_already_started
                ):
                    raise ConstraintViolation(header.description or header.name)

    def _validate_package_rules(
        self,
        package_id,
        package_services,
        requested,
        all_services,
        service_codes,
        patient,
    ):
        """Áp dụng dịch vụ bắt buộc, loại trừ và giới hạn lưu trong ràng buộc gói."""
        for rule, header in self.repo.step_package_constraints(package_id):
            if rule.relation_type == "EXCLUDED" and rule.exam_service_id in requested:
                raise ConstraintViolation(header.description or header.name)
            if (
                rule.relation_type == "REQUIRED"
                and rule.exam_service_id not in package_services
            ):
                raise ConstraintViolation(header.description or header.name)

        tier_rules = self.repo.package_tier_constraints(package_id)
        if not tier_rules:
            return
        package_refs = package_services | {
            service.code for service in self.repo.services(package_services)
        }
        requested_refs = requested | {service_codes.get(item) for item in requested}
        for rule, header in tier_rules:
            data = rule.condition_json if isinstance(rule.condition_json, dict) else {}
            required = set(data.get("required_service_ids") or []) | set(
                data.get("required_services") or []
            )
            forbidden = (
                set(data.get("excluded_service_ids") or [])
                | set(data.get("excluded_service_codes") or [])
                | set(data.get("excluded_services") or [])
            )
            if rule.relation_type == "EXCLUDED" or (
                required and not required <= package_refs
            ):
                raise ConstraintViolation(header.description or header.name)
            if forbidden & requested_refs:
                raise ConstraintViolation(header.description or header.name)
            maximum = data.get("max_services")
            if (
                requested
                and isinstance(maximum, int)
                and maximum > 0
                and len(package_services | all_services) > maximum
            ):
                raise ConstraintViolation(header.description or header.name)
            allowed_genders = set(data.get("allowed_genders", []))
            excluded_genders = set(data.get("excluded_genders", []))
            if (
                allowed_genders and patient.gender not in allowed_genders
            ) or patient.gender in excluded_genders:
                raise ConstraintViolation(header.description or header.name)
            age = self._age(patient.date_of_birth)
            min_age, max_age = data.get("min_age"), data.get("max_age")
            if (isinstance(min_age, int) and age < min_age) or (
                isinstance(max_age, int) and age > max_age
            ):
                raise ConstraintViolation(header.description or header.name)
            service_conditions = data.get("service_conditions")
            if not isinstance(service_conditions, dict):
                continue
            for service_id in requested:
                condition = service_conditions.get(
                    service_id
                ) or service_conditions.get(service_codes.get(service_id))
                if not isinstance(condition, dict):
                    continue
                gender = condition.get("gender")
                service_min_age, service_max_age = (
                    condition.get("min_age"),
                    condition.get("max_age"),
                )
                if (
                    (gender and patient.gender != gender)
                    or (isinstance(service_min_age, int) and age < service_min_age)
                    or (isinstance(service_max_age, int) and age > service_max_age)
                ):
                    raise ConstraintViolation(header.description or header.name)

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
