import hashlib
import hmac
from datetime import date

from app.core.config import settings
from app.core.database import get_facility_tz, get_utc_now


def make_arrival_code(service_point_code: str, for_date: date | None = None) -> str:
    """Sinh mã phòng 4 chữ số ổn định trong ngày theo múi giờ cơ sở."""
    local_date = for_date or get_utc_now().astimezone(get_facility_tz()).date()
    message = f"{service_point_code}:{local_date:%Y%m%d}".encode()
    digest = hmac.new(
        settings.SECRET_KEY.encode("utf-8"), message, hashlib.sha256
    ).digest()
    return f"{int.from_bytes(digest[:4], 'big') % 10000:04d}"


def make_arrival_qr_payload(
    service_point_code: str, for_date: date | None = None
) -> str:
    """Tạo mã QR theo ngày và phòng, với độ dài cố định cho mọi mã phòng."""
    local_date = for_date or get_utc_now().astimezone(get_facility_tz()).date()
    message = f"ARRIVAL-QR:{service_point_code}:{local_date:%Y%m%d}".encode()
    digest = hmac.new(
        settings.SECRET_KEY.encode("utf-8"), message, hashlib.sha256
    ).hexdigest()
    return digest[:24].upper()


def verify_arrival_code(
    service_point_code: str, room_code: str | None, qr_payload: str | None
) -> bool:
    """Xác nhận mã PIN hoặc QR còn hiệu lực tại đúng điểm dịch vụ hôm nay."""
    today = get_utc_now().astimezone(get_facility_tz()).date()
    expected = make_arrival_code(service_point_code, today)
    if room_code is not None:
        return hmac.compare_digest(room_code.strip().encode(), expected.encode())
    if qr_payload is None:
        return False
    expected_payload = make_arrival_qr_payload(service_point_code, today)
    return hmac.compare_digest(qr_payload.strip().upper().encode(), expected_payload.encode())
