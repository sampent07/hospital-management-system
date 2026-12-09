"""Synchronize only the built-in doctor/coordinator demo logins with OPD_DEMO_PASSWORD."""

import os
import sys

sys.path.insert(0, "/app")

from app.core.database import SessionLocal
from app.core.security import get_password_hash
from app.models import Account, SystemLog


EXPECTED_ROLES = {"doctor": "DOCTOR", "coordinator": "COORDINATOR"}


def main() -> None:
    password = os.environ.get("OPD_DEMO_PASSWORD", "")
    if not password or len(password) < 12 or len(password.encode("utf-8")) > 72:
        raise ValueError("OPD_DEMO_PASSWORD must be set and 12–72 UTF-8 bytes.")

    with SessionLocal.begin() as db:
        accounts = (
            db.query(Account)
            .filter(Account.username.in_(EXPECTED_ROLES))
            .order_by(Account.username)
            .with_for_update()
            .all()
        )
        if len(accounts) != len(EXPECTED_ROLES):
            raise ValueError("A built-in doctor/coordinator account is missing; no changes made.")
        if any(
            account.role != EXPECTED_ROLES[account.username]
            or account.status != "ACTIVE"
            for account in accounts
        ):
            raise ValueError("A demo account has a changed role or inactive status; no changes made.")

        password_hash = get_password_hash(password)
        for account in accounts:
            account.hashed_password = password_hash
            account.session_version += 1
            db.add(
                SystemLog(
                    actor_id=None,
                    action_type="DEMO_PASSWORD_RESET",
                    target_type="accounts",
                    target_id=account.id,
                    details={
                        "sample_data_only": True,
                        "reason": "synchronize built-in staff demo login with OPD_DEMO_PASSWORD",
                    },
                )
            )

    print("Synchronized OPD_DEMO_PASSWORD for demo accounts: doctor, coordinator.")


if __name__ == "__main__":
    main()
