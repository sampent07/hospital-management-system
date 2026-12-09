"""Reset only the FPT demo company login to OPD_DEMO_PASSWORD."""

import os
import sys
from pathlib import Path

backend_path = Path("/app")
if not backend_path.exists():
    backend_path = Path(__file__).resolve().parents[1] / "backend"
sys.path.insert(0, str(backend_path))

from app.core.database import SessionLocal
from app.core.security import get_password_hash
from app.models import Account, Company, SystemLog


def reset_fpt_company_password() -> None:
    password = os.environ.get("OPD_DEMO_PASSWORD", "")
    if not password:
        raise ValueError("OPD_DEMO_PASSWORD is not set.")
    if len(password) < 12 or len(password.encode("utf-8")) > 72:
        raise ValueError("OPD_DEMO_PASSWORD must be 12–72 bytes in UTF-8.")

    with SessionLocal.begin() as db:
        account = db.query(Account).filter_by(username="fpt_enterprise").one_or_none()
        if account is None or account.role != "COMPANY":
            raise ValueError("fpt_enterprise is missing or does not have the COMPANY role.")
        if account.status != "ACTIVE":
            raise ValueError(
                f"fpt_enterprise status is {account.status!r}; activate the account before login."
            )

        company = db.get(Company, "comp-01-fpt")
        if company is None or company.account_id != account.id:
            raise ValueError("fpt_enterprise is not linked to the expected demo company.")

        actor = (
            db.query(Account)
            .filter(Account.role == "SYSTEM_ADMIN", Account.status == "ACTIVE")
            .first()
        )
        if actor is None:
            actor = (
                db.query(Account)
                .filter(Account.role == "ADMIN", Account.status == "ACTIVE")
                .first()
            )
        if actor is None:
            raise ValueError("No active system administrator is available to audit this reset.")

        account.hashed_password = get_password_hash(password)
        account.session_version += 1
        db.add(
            SystemLog(
                actor_id=actor.id,
                action_type="DEMO_PASSWORD_RESET",
                target_type="accounts",
                target_id=account.id,
                details={"sample_data_only": True, "sessions_revoked": True},
            )
        )

    print("Password reset for fpt_enterprise from OPD_DEMO_PASSWORD; other accounts unchanged.")


if __name__ == "__main__":
    reset_fpt_company_password()
