"""Email delivery helpers for one-time verification codes."""

import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formataddr

from app.core.config import settings
from app.core.exceptions import AppException


def send_otp_email(to_email: str, code: str, purpose: str) -> None:
    """Send an OTP using configured Gmail SMTP credentials."""
    sender = settings.SMTP_FROM_EMAIL.strip() or settings.SMTP_USERNAME.strip()
    if not all((settings.SMTP_HOST.strip(), settings.SMTP_USERNAME.strip(), settings.SMTP_APP_PASSWORD.strip(), sender)):
        raise AppException(
            "OTP_EMAIL_NOT_CONFIGURED",
            "Chức năng gửi OTP qua email chưa được cấu hình đầy đủ.",
            503,
        )
    if not to_email or "@" not in to_email:
        raise AppException("OTP_EMAIL_REQUIRED", "Cần địa chỉ email hợp lệ để nhận mã OTP.", 422)

    message = EmailMessage()
    message["Subject"] = f"Mã OTP Smart OPD – {purpose}"
    message["From"] = formataddr((settings.SMTP_FROM_NAME, sender))
    message["To"] = to_email.strip()
    message.set_content(
        f"Mã xác nhận Smart OPD của bạn là: {code}\n\n"
        f"Mã có hiệu lực trong {settings.PATIENT_DEMO_VERIFICATION_TTL_MINUTES} phút. "
        "Không chia sẻ mã này với người khác. Nếu bạn không thực hiện yêu cầu, hãy bỏ qua email này."
    )

    try:
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as smtp:
            smtp.ehlo()
            smtp.starttls(context=ssl.create_default_context())
            smtp.ehlo()
            smtp.login(settings.SMTP_USERNAME.strip(), settings.SMTP_APP_PASSWORD.replace(" ", ""))
            smtp.send_message(message)
    except (OSError, smtplib.SMTPException) as exc:
        raise AppException(
            "OTP_EMAIL_DELIVERY_FAILED",
            "Không gửi được email OTP. Hãy kiểm tra cấu hình Gmail SMTP rồi thử lại.",
            502,
        ) from exc
