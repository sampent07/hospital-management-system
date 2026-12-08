from collections.abc import Callable

from fastapi import Depends, HTTPException
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.exceptions import PermissionDenied
from app.core.security import decode_access_token

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login", auto_error=False)

# BẢNG GÁN QUYỀN CHO VAI TRÒ ĐẶT TẠI MỘT NƠI DUY NHẤT (DOMAIN_RULES Mục 11)
ROLE_PERMISSIONS = {
    "ADMIN": {
        "admin:all",
        "queue:view",
        "account:manage",
        "account:view",
        "package:manage",
        "service:manage",
        "constraint:manage",
        "company:manage",
        "system:config",
        "dashboard:view",
        "logs:view",
        "queue:view_all",
        "clinical:view",
        "authorization:view",
        "notification:view",
    },
    "COORDINATOR": {
        "visit:create",
        "visit:receive",
        "visit:view",
        "progress:update_status",
        "progress:undo",
        "queue:view",
        "route:support_recalc",
        "route:proxy_decision",
        "account:view_profile",
        "patient:manage",
        "appointment:manage",
        "authorization:accept",
        "authorization:view",
        "clinical:record_result",
        "clinical:view",
        "notification:view",
    },
    "DOCTOR": {
        "visit:create",
        "visit:receive",
        "visit:view",
        "progress:update_status",
        "progress:undo",
        "queue:view",
        "route:support_recalc",
        "route:proxy_decision",
        "service_order:create",  # ĐẶC QUYỀN: Chỉ Doctor mới được chỉ định dịch vụ!
        "clinical:record_result",
        "clinical:diagnose",
        "clinical:prescribe",
        "clinical:conclude",
        "clinical:view",
        "account:view_profile",
        "patient:manage",
        "appointment:manage",
        "authorization:create",
        "authorization:view",
        "notification:view",
    },
    "PATIENT": {
        "visit:self_view",
        "route:self_recalc",
        "route:self_decide",
        "package:self_view",
        "queue:self_view",
        "account:view_profile",
        "notification:self_view",
    },
}


def get_current_user_payload(
    token: str | None = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> dict:
    """X?c th?c JWT v? l?y quy?n hi?n t?i t? t?i kho?n ?ang ho?t ??ng."""
    from app.repositories.account_repository import AccountRepository

    payload = decode_access_token(token) if token else None
    account = AccountRepository(db).get_by_id(payload.get("sub")) if payload else None
    if payload is None or not account or account.status != "ACTIVE":
        raise HTTPException(
            status_code=401,
            detail="Authentication required",
            headers={"WWW-Authenticate": "Bearer"},
        )
    result = {**payload, "sub": account.id, "role": account.role}
    db.info.pop("delegation", None)
    if account.role == "COORDINATOR":
        from app.repositories.delegation_repository import DelegationRepository

        authorization = DelegationRepository(db).active_for_coordinator(account.id)
        if authorization:
            result.update(
                acting_doctor_id=authorization.doctor_id,
                authorization_id=authorization.id,
            )
            db.info["delegation"] = {
                "actor_id": account.id,
                "doctor_id": authorization.doctor_id,
                "authorization_id": authorization.id,
            }
    return result


def effective_doctor(payload: dict) -> str:
    return payload.get("acting_doctor_id") or payload["sub"]


def permissions_for(payload: dict):
    permissions = ROLE_PERMISSIONS.get(payload.get("role", ""), set())
    if payload.get("acting_doctor_id"):
        return permissions | (ROLE_PERMISSIONS["DOCTOR"] - {"authorization:create"})
    return permissions


def require_permission(permission_name: str) -> Callable:
    """Dependency kiểm tra người dùng có quyền cụ thể hay không."""

    def permission_checker(payload: dict = Depends(get_current_user_payload)) -> dict:
        role = payload.get("role", "")
        allowed_permissions = permissions_for(payload)

        # Admin có quyền tối cao admin:all
        if "admin:all" in allowed_permissions or permission_name in allowed_permissions:
            return payload

        raise PermissionDenied(f"Vai trò '{role}' không có quyền '{permission_name}'.")

    return permission_checker


def require_any_permission(*permission_names: str) -> Callable:
    """Dependency cho endpoint dùng chung giữa nhân viên và bệnh nhân."""

    def permission_checker(payload: dict = Depends(get_current_user_payload)) -> dict:
        role = payload.get("role", "")
        allowed_permissions = permissions_for(payload)
        if "admin:all" in allowed_permissions or any(
            permission in allowed_permissions for permission in permission_names
        ):
            return payload
        raise PermissionDenied(
            f"Vai trò '{role}' không có quyền phù hợp cho thao tác này."
        )

    return permission_checker
