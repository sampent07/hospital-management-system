"""Cấp mã hiển thị tăng dần trong cùng transaction; UUID vẫn giữ liên kết CSDL."""

from typing import cast

from sqlalchemy import Table, event, insert, update
from sqlalchemy.dialects.postgresql import insert as postgres_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert

from app.models.account import Account, SystemLog
from app.models.admin import PublicCodeSequence, SystemLogCode
from app.models.customer import Patient
from app.models.package import Constraint
from app.models.visit import Visit


def next_code(connection, prefix, width=0):
    """Nhận connection/prefix; trả mã duy nhất, lỗi CSDL được truyền lên."""
    table = cast(Table, PublicCodeSequence.__table__)
    insert = sqlite_insert if connection.dialect.name == "sqlite" else postgres_insert
    connection.execute(
        insert(table)
        .values(prefix=prefix, value=0)
        .on_conflict_do_nothing(index_elements=["prefix"])
    )
    number = connection.execute(
        update(table)
        .where(table.c.prefix == prefix)
        .values(value=table.c.value + 1)
        .returning(table.c.value)
    ).scalar_one()
    return f"{prefix}{number:0{width}d}"


@event.listens_for(Visit, "before_insert")
def assign_visit_code(mapper, connection, visit):
    """Cấp mã lượt khám ngắn trong transaction; giữ nguyên mã tích hợp cũ."""
    if not visit.display_code:
        visit.display_code = next_code(connection, "LK", 6)


@event.listens_for(Constraint, "before_insert")
def assign_constraint_code(mapper, connection, constraint):
    """Cấp mã ràng buộc ngắn, không thay đổi ID hoặc mã cấu hình."""
    if not constraint.display_code:
        constraint.display_code = next_code(connection, "RB", 3)


@event.listens_for(Account, "before_insert")
def assign_account_code(mapper, connection, account):
    """Cấp mã nhân sự trước INSERT; mã bệnh nhân dùng chung với hồ sơ bệnh nhân."""
    if not account.public_code and account.role in {
        "ADMIN",
        "SYSTEM_ADMIN",
        "HOSPITAL_MANAGER",
        "DOCTOR",
        "COORDINATOR",
        "COMPANY",
    }:
        account.public_code = next_code(
            connection,
            {
                "ADMIN": "AD",
                "SYSTEM_ADMIN": "AD",
                "HOSPITAL_MANAGER": "QL",
                "DOCTOR": "BS",
                "COORDINATOR": "DPS",
                "COMPANY": "DN",
            }[account.role],
        )


@event.listens_for(Patient, "before_insert")
def assign_patient_code(mapper, connection, patient):
    """Cấp mã bệnh nhân và đồng bộ tài khoản liên kết trong cùng transaction."""
    if not patient.public_code:
        patient.public_code = next_code(connection, "ID")
    if patient.account_id:
        connection.execute(
            update(Account)
            .where(Account.id == patient.account_id)
            .values(public_code=patient.public_code)
        )


@event.listens_for(SystemLog, "after_insert")
def assign_log_code(mapper, connection, log):
    """Cấp mã nhật ký cùng transaction, không sửa nội dung nhật ký."""
    connection.execute(
        insert(SystemLogCode).values(log_id=log.id, code=next_code(connection, "NK", 6))
    )
