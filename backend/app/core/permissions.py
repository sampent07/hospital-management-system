from collections.abc import Callable
from typing import Annotated

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.exceptions import PermissionDenied
from app.core.security import decode_access_token
from app.repositories.account_repository import AccountRepository

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login", auto_error=False)

# BẢNG GÁN QUYỀN CHO VAI TRÒ ĐẶT TẠI MỘT NƠI DUY NHẤT (DOMAIN_RULES Mục 11)
ROLE_PERMISSIONS = {
    "COMPANY": {"company:self_manage", "account:view_profile"},
    "SYSTEM_ADMIN": {
        "admin:access",
        "account:manage",
        "account:view",
        "system:config",
        "constraint:tech_manage",
        "logs:view",
        "company:audit",
        "service:manage",
    },
    "HOSPITAL_MANAGER": {
        "admin:access",
        "package:manage",
        "constraint:package_manage",
        "company_package:approve",
        "dashboard:business_view",
        "capacity:view",
        "company:view",
        "visit:view",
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
        "account:view_profile",
    },
    "DOCTOR": {
        "profile:request",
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
        "account:view_profile",
    },
    "PATIENT": {
        "visit:self_view",
        "route:self_recalc",
        "route:self_decide",
        "package:self_view",
        "queue:self_view",
        "account:view_profile",
    },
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
    return payload


def require_permission(permission_name: str) -> Callable:
    """Dependency kiểm tra người dùng có quyền cụ thể hay không."""

    def permission_checker(
        payload: Annotated[dict, Depends(get_current_user_payload)],
    ) -> dict:
        role = payload.get("role", "")
        allowed_permissions = ROLE_PERMISSIONS.get(role, set())

        if permission_name in allowed_permissions:
            return payload

        raise PermissionDenied(f"Vai trò '{role}' không có quyền '{permission_name}'.")

    return permission_checker


def require_patient_flow(
    payload: Annotated[dict, Depends(get_current_user_payload)],
) -> dict:
    """Chặn Admin vận hành luồng bệnh nhân; trả danh tính hoặc PermissionDenied."""
    permissions = ROLE_PERMISSIONS.get(payload.get("role", ""), set())
    if not permissions.intersection({"visit:create", "route:self_recalc"}):
        raise PermissionDenied("Vai trò này không được vận hành luồng bệnh nhân.")
    return payload


RESOURCE_PERMISSIONS = {
    "accounts": "account:manage",
    "staff-accounts": "account:manage",
    "patient-accounts": "account:manage",
    "company-accounts": "company:audit",
    "profile-requests": "account:manage",
    "eligible-doctors": "account:manage",
    "companies": "company:audit",
    "company-account-requests": "company:audit",
    "packages": "package:manage",
    "package-tiers": "package:manage",
    "registrations": "company_package:approve",
    "company-requests": "company_package:approve",
    "service-points": "service:manage",
    "exam-services": "service:manage",
    "logs": "logs:view",
    "log-actors": "logs:view",
    "settings": "system:config",
    "visits": "visit:view",
    "decisions": "visit:view",
    "dashboard-stats": "dashboard:business_view",
    "reports.csv": "dashboard:business_view",
    "company-visits.csv": "dashboard:business_view",
    "staffing-catalog": "account:manage",
    "doctors": "account:manage",
    "doctor-eligibility": "account:manage",
}


def assert_permission(role: str, permission: str):
    """Kiểm tra quyền dùng chung cho service; ném PermissionDenied nếu không được cấp."""
    if permission not in ROLE_PERMISSIONS.get(role, set()):
        raise PermissionDenied(f"Vai trò '{role}' không có quyền '{permission}'.")


async def require_admin_resource(
    request: Request, payload: Annotated[dict, Depends(get_current_user_payload)]
):
    """Kiểm tra từng tài nguyên quản trị, không coi quyền vào dashboard là quyền ghi."""
    role = payload.get("role", "")
    assert_permission(role, "admin:access")
    resource = request.url.path.split("/admin/", 1)[-1].split("/", 1)[0]
    if resource == "notifications":
        return payload
    permission = RESOURCE_PERMISSIONS.get(resource)
    if resource == "constraints":
        if request.method in {"POST", "PUT"} and not request.url.path.endswith(
            "/validate"
        ):
            body = await request.json()
            scope = body.get("scope", "") if isinstance(body, dict) else ""
            permission = (
                "constraint:tech_manage"
                if scope == "STEP"
                else "constraint:package_manage"
            )
        else:
            permission = (
                "constraint:tech_manage"
                if role == "SYSTEM_ADMIN"
                else "constraint:package_manage"
            )
    if request.method == "GET" and role == "HOSPITAL_MANAGER":
        if resource in {"service-points", "exam-services"} and request.url.path.rstrip(
            "/"
        ).endswith(resource):
            permission = "capacity:view"
        elif resource == "companies":
            permission = "company:view"
    assert_permission(role, permission or "unavailable")
    return payload
