"""Tín hiệu có mặt/đã thực hiện của bệnh nhân, tách khỏi trạng thái chuyên môn."""

import base64
import hashlib
import hmac
import io
from zoneinfo import ZoneInfo

import qrcode  # type: ignore[import-untyped]
from qrcode.image.svg import SvgPathImage  # type: ignore[import-untyped]

from app.core.config import settings
from app.core.database import get_utc_now
from app.core.exceptions import ConstraintViolation, PermissionDenied, ResourceNotFound
from app.models import SystemLog, Visit
from app.repositories.patient_signal_repository import PatientSignalRepository


class PatientSignalService:
    def __init__(self, db):
        self.db = db
        self.repo = PatientSignalRepository(db)

    def room_codes(self, room, now):
        """Sinh PIN và QR theo ngày/ca của cơ sở, dựa trên khóa riêng của điểm dịch vụ."""
        if not room or room.status != "ACTIVE" or not room.room_verify_code:
            raise ConstraintViolation(
                "Điểm dịch vụ chưa có mã xác nhận đang hoạt động."
            )
        local = now.astimezone(ZoneInfo(settings.FACILITY_TIMEZONE))
        shift = local.hour // max(1, settings.ROOM_VERIFY_SHIFT_HOURS)
        seed = f"{room.id}:{local.date().isoformat()}:{shift}"
        mac = hmac.new(
            settings.SECRET_KEY.encode(),
            f"{room.room_verify_code}:{seed}".encode(),
            hashlib.sha256,
        ).digest()
        pin = f"{int.from_bytes(mac[:4], 'big') % 10000:04d}"
        return pin, f"ROOM:{room.id}:{mac.hex()[:24]}"

    def room_proof(self, actor_id, service_point_id):
        """Trả mã PIN và QR hiện tại cho nhân viên tại điểm dịch vụ."""
        if not self.repo.staff_room(actor_id, service_point_id):
            raise PermissionDenied(
                "Nhân viên không được phân công tại điểm dịch vụ này."
            )
        room = self.repo.room(service_point_id)
        if not room:
            raise ResourceNotFound("ServicePoint", service_point_id)
        pin, qr_payload = self.room_codes(room, get_utc_now())
        image = qrcode.make(qr_payload, image_factory=SvgPathImage)
        output = io.BytesIO()
        image.save(output)
        return {
            "service_point_id": room.id,
            "pin": pin,
            "svg_base64": base64.b64encode(output.getvalue()).decode("ascii"),
        }

    def patient_visits(self, account_id, page, size):
        """Chỉ liệt kê lượt và bước khám của hồ sơ bệnh nhân thuộc tài khoản."""
        query = self.repo.owned_visits(account_id)
        total = query.count()
        visits = (
            query.order_by(Visit.check_in_at.desc())
            .offset((page - 1) * size)
            .limit(size)
            .all()
        )
        items = []
        for visit in visits:
            items.append(
                {
                    "id": visit.id,
                    "display_code": visit.display_code,
                    "status": visit.status,
                    "check_in_at": visit.check_in_at,
                    "progress_items": [
                        {
                            "id": row.id,
                            "service_name": row.exam_service.name,
                            "service_point_name": row.service_point.name,
                            "status": row.status,
                            "patient_arrived_at": row.patient_arrived_at,
                            "patient_reported_done_at": row.patient_reported_done_at,
                            "completed_at": row.completed_at,
                        }
                        for row in visit.progress_items
                    ],
                }
            )
        return {"items": items, "total": total, "page": page, "page_size": size}

    def signal(self, account_id, visit_id, progress_id, proof, kind):
        """Lưu tín hiệu đúng một lần, không đổi status hoặc người thực hiện chuyên môn."""
        progress = self.repo.owned_progress(account_id, visit_id, progress_id)
        if not progress:
            raise ResourceNotFound("VisitProgress", progress_id)
        pin, qr_payload = self.room_codes(progress.service_point, get_utc_now())
        if not (
            hmac.compare_digest(proof, pin) or hmac.compare_digest(proof, qr_payload)
        ):
            raise ConstraintViolation(
                "Mã phòng không đúng hoặc đã hết ca; kiểm tra lại tại điểm dịch vụ."
            )
        field = (
            "patient_arrived_at" if kind == "ARRIVED" else "patient_reported_done_at"
        )
        if not self.repo.mark(progress, field, get_utc_now()):
            raise ConstraintViolation(
                "Bước khám chưa ở trạng thái phù hợp hoặc tín hiệu đã được gửi."
            )
        self.db.add(
            SystemLog(
                actor_id=account_id,
                action_type="PATIENT_" + kind,
                target_type="VISIT_PROGRESS",
                target_id=progress.id,
                details={
                    "visit_id": visit_id,
                    "service_point_id": progress.service_point_id,
                },
            )
        )
        self.db.commit()
        return {
            "progress_id": progress.id,
            "visit_id": visit_id,
            "service_point_id": progress.service_point_id,
            "signal": kind,
            "status": progress.status,
        }
