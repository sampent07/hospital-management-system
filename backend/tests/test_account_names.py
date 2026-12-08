"""Tên đăng nhập theo người, không đổi định danh, mật khẩu hay trạng thái khóa."""

from secrets import token_urlsafe

import pytest
from conftest import TestingSessionLocal
from seed.account_names import (
    find_seed_account,
    rename_account_usernames,
    username_base,
)

from app.models import Account, SystemLog


@pytest.mark.parametrize(
    "name,expected",
    [
        ("BS. Minh An · Mẫu", "minh.an"),
        ("Điều phối viên Đặng Ánh · Mẫu", "dang.anh"),
        ("Nguyễn Văn An · Mẫu 001", "nguyen.van.an"),
        ("  Trần  Thị Bích  ", "tran.thi.bich"),
    ],
)
def test_username_uses_person_name_without_titles_and_diacritics(name, expected):
    assert username_base(name) == expected


def test_rename_handles_duplicates_length_and_preserves_records(db_session):
    admin = db_session.get(Account, "acc-admin-01")
    original_admin = admin.username
    sample_hash = db_session.get(Account, "acc-doctor-01").hashed_password
    for index, name in enumerate(
        ["Đặng Ánh", "Đặng Ánh", "Nguyễn " * 12, "Nguyễn " * 12]
    ):
        db_session.add(
            Account(
                id=f"name-{index}",
                username=f"old-{index}",
                full_name=name,
                role="PATIENT",
                status="DISABLED",
                hashed_password=sample_hash,
                public_code=f"ID{index + 2000}",
                session_version=7,
            )
        )
    db_session.commit()
    changes = rename_account_usernames(db_session, admin.id)
    db_session.commit()
    assert admin.username == original_admin
    assert changes
    assert (
        len({r.username for r in db_session.query(Account)})
        == db_session.query(Account).count()
    )
    for index in range(4):
        account = find_seed_account(db_session, f"old-{index}")
        assert account.id == f"name-{index}"
        assert len(account.username) <= 50
        assert (
            account.status,
            account.hashed_password,
            account.session_version,
            account.public_code,
        ) == ("DISABLED", sample_hash, 7, f"ID{index + 2000}")
    logs = db_session.query(SystemLog).count()
    assert rename_account_usernames(db_session, admin.id) == []
    db_session.commit()
    assert db_session.query(SystemLog).count() == logs
    assert "Đặng" not in str([row.details for row in db_session.query(SystemLog)])


def test_access_seed_finds_renamed_locked_accounts_without_creating_duplicates(
    db_session, monkeypatch
):
    from seed import access_test_accounts

    monkeypatch.setattr(access_test_accounts, "SessionLocal", TestingSessionLocal)
    password = token_urlsafe(24)
    assert len(access_test_accounts.create_access_test_accounts(password)) == 3
    rename_account_usernames(db_session, "acc-admin-01")
    doctor = find_seed_account(db_session, "doctor-lock-test")
    doctor.status = "DISABLED"
    db_session.commit()
    count = db_session.query(Account).count()
    assert access_test_accounts.create_access_test_accounts(password) == []
    db_session.expire_all()
    assert db_session.query(Account).count() == count
    assert find_seed_account(db_session, "doctor-lock-test").status == "DISABLED"
