from collections.abc import Callable
from typing import Annotated

from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.exceptions import PermissionDenied
from app.core.security import decode_access_token
from app.models.account import Account
from app.repositories.account_repository import AccountRepository

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login", auto_error=False)

# BẢNG GÁN QUYỀN CHO VAI TRÒ ĐẶT TẠI MỘT NƠI DUY NHẤT (DOMAIN_RULES Mục 11)
ROLE_PERMISSIONS = {
    # Company accounts use the authenticated account-scoped read endpoints
    # for their own company profile, members, batches and notifications. The
    # company endpoints still enforce ownership through _check_company_access.
    "COMPANY": {"company:self_manage", "account:view_profile", "account:self_view"},
    "ADMIN": {
        "account:manage",
        "account:view",
        "package:manage",
        "service:manage",
        "service:view",
        "constraint:manage",
        "constraint:system_manage",
        "constraint:business_manage",
        "dashboard:view",
        "logs:view",
    },
    "SYSTEM_ADMIN": {
        "dashboard:view",
        "account:manage",
        "account:view",
        "constraint:system_manage",
        "system:config",
        "company:system_manage",
        "service:reference",
        "logs:view",
    },
    "HOSPITAL_MANAGER": {
        "staff:manage",
        "package:manage",
        "service:manage",
        "service:view",
        "company:manage",
        "constraint:business_manage",
        "dashboard:view",
        "dashboard:business_view",
        "visit:view",
        "queue:view",
    },
    "COORDINATOR": {
        "profile:request",
        "visit:create",
        "visit:receive",
        "visit:view",
        "progress:update_status",
        "progress:undo",
        "queue:view",
        "route:support_recalc",
        "route:proxy_decision",
        "package_registration:approve",
        "account:view_profile",
        "patient:manage",
        "appointment:manage",
        "authorization:view",
        "authorization:accept",
        "clinical:record_result",
        "clinical:view",
        "notification:view",
    },
    "DOCTOR": {
        "profile:request",
        "visit:create",
        "visit:receive",
        "visit:view",
        "progress:update_status",
        "progress:undo",
        "progress:cancel",
        "queue:view",
        "route:support_recalc",
        "route:proxy_decision",
        "service_order:create",  # ĐẶC QUYỀN: Chỉ Doctor mới được chỉ định dịch vụ!
        "clinical:record_result",
        "clinical:diagnose",
        "clinical:prescribe",
        "clinical:conclude",
        "account:view_profile",
        "patient:manage",
        "appointment:manage",
        "authorization:create",
        "authorization:view",
        "clinical:view",
        "notification:view",
    },
    "PATIENT": {
        "visit:self_view",
        "progress:confirm_arrival",
        "route:self_recalc",
        "route:self_decide",
        "package:self_view",
        "queue:self_view",
        "account:view_profile",
        "account:self_view",
        "account:self_update",
        "package_registration:self_create",
        "package_registration:self_pay",
        "appointment:self_manage",
    }
}


def get_current_user_payload(
    token: Annotated[str | None, Depends(oauth2_scheme)],
    db: Annotated[Session, Depends(get_db)],
) -> dict:
    """Dependency lấy thông tin JWT payload của người dùng hiện tại."""
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Yêu cầu xác thực tài khoản.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    # Hỗ trợ token giả lập từ web-staff trong môi trường phát triển / demo
    if token == "mock-token" or token.startswith("mock-"):
        role = "ADMIN"
        if "doctor" in token:
            role = "DOCTOR"
        elif "coord" in token:
            role = "COORDINATOR"
        return {"sub": f"acc-01-{role.lower()}", "role": role}

    payload = decode_access_token(token)
    if not payload:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token không hợp lệ hoặc đã hết hạn.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    account = AccountRepository(db).get_by_id(payload.get("sub"))
    if (
        not account
        or account.status != "ACTIVE"
        or payload.get("session_version", 0) != account.session_version
    ):
        raise HTTPException(
            status_code=401, detail="Phiên đã kết thúc. Vui lòng đăng nhập lại."
        )
    if payload.get("role") != account.role:
        raise HTTPException(
            status_code=401,
            detail="Quyền truy cập đã thay đổi. Vui lòng đăng nhập lại.",
        )
    if account.role == "COORDINATOR":
        from app.repositories.delegation_repository import DelegationRepository

        authorization = DelegationRepository(db).active_for_coordinator(account.id)
        if authorization:
            payload = {
                **payload,
                "acting_doctor_id": authorization.doctor_id,
                "authorization_id": authorization.id,
                "delegation_expires_at": authorization.ended_at,
            }
            db.info["delegation"] = {
                "actor_id": account.id,
                "doctor_id": authorization.doctor_id,
                "authorization_id": authorization.id,
            }
    return payload


def validate_account_token(token: str, db: Session) -> tuple[dict, Account]:
    """Xác thực JWT và trả tài khoản hoạt động, từ chối phiên đã bị thu hồi."""
    payload = decode_access_token(token)
    if not payload:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token không hợp lệ hoặc đã hết hạn.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    account = AccountRepository(db).get_by_id(payload.get("sub"))
    if (
        not account
        or account.status != "ACTIVE"
        or payload.get("session_version", 0) != account.session_version
    ):
        raise HTTPException(
            status_code=401, detail="Phiên đã kết thúc. Vui lòng đăng nhập lại."
        )
    if payload.get("role") != account.role:
        raise HTTPException(
            status_code=401,
            detail="Quyền truy cập đã thay đổi. Vui lòng đăng nhập lại.",
        )
    return payload, account


def require_permission(permission_name: str) -> Callable:
    """Dependency kiểm tra người dùng có quyền cụ thể hay không."""

    def permission_checker(
        payload: Annotated[dict, Depends(get_current_user_payload)],
    ) -> dict:
        role = payload.get("role", "")
        allowed_permissions = ROLE_PERMISSIONS.get(role, set())
        if role == "COORDINATOR" and payload.get("acting_doctor_id"):
            allowed_permissions = allowed_permissions | (
                ROLE_PERMISSIONS["DOCTOR"] - {"authorization:create"}
            )

        if permission_name in allowed_permissions:
            return payload

        raise PermissionDenied(f"Vai trò '{role}' không có quyền '{permission_name}'.")

    return permission_checker


def require_any_permission(*permission_names: str) -> Callable:
    def permission_checker(payload: Annotated[dict, Depends(get_current_user_payload)]) -> dict:
        role = payload.get("role", "")
        permissions = ROLE_PERMISSIONS.get(role, set())
        if role == "COORDINATOR" and payload.get("acting_doctor_id"):
            permissions = permissions | (ROLE_PERMISSIONS["DOCTOR"] - {"authorization:create"})
        if any(name in permissions for name in permission_names):
            return payload
        raise PermissionDenied("Tài khoản không có quyền phù hợp với thao tác này.")

    return permission_checker


def effective_doctor(payload: dict) -> str:
    return payload.get("acting_doctor_id") or payload["sub"]


def require_patient_flow(
    payload: Annotated[dict, Depends(get_current_user_payload)],
) -> dict:
    """Chặn Admin vận hành luồng bệnh nhân; trả danh tính hoặc PermissionDenied."""
    permissions = ROLE_PERMISSIONS.get(payload.get("role", ""), set())
    if not permissions.intersection({"visit:create", "route:self_recalc"}):
        raise PermissionDenied("Vai trò này không được vận hành luồng bệnh nhân.")
    return payload
