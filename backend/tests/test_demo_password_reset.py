"""Reset mật khẩu demo không mở khóa và không sửa Admin; thu hồi mọi phiên cũ."""

from secrets import token_urlsafe

from seed.reset_demo_passwords import reset_demo_passwords

from app.core.security import verify_password
from app.models import Account, SystemLog


def test_reset_preserves_admin_and_disabled_status_and_records_audit(db_session):
    admin = db_session.get(Account, "acc-admin-01")
    old_admin = (admin.hashed_password, admin.session_version)
    doctor = db_session.get(Account, "acc-doctor-01")
    doctor.status = "DISABLED"
    version = doctor.session_version
    db_session.commit()
    password = token_urlsafe(12)
    count = reset_demo_passwords(db_session, password, admin.id)
    db_session.commit()
    assert count > 0
    assert verify_password(password, doctor.hashed_password)
    assert doctor.status == "DISABLED" and doctor.session_version == version + 1
    assert (admin.hashed_password, admin.session_version) == old_admin
    logs = (
        db_session.query(SystemLog).filter_by(action_type="DEMO_PASSWORD_RESET").all()
    )
    assert len(logs) == count
    assert password not in str([log.details for log in logs])
