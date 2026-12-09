"""Complete current ORM columns and tables missing from the original ERD baseline.

Revision ID: 20261208_current_orm_schema
Revises: 20261202_company_invoices
Create Date: 2026-12-08
"""

from collections.abc import Sequence
from uuid import uuid5, NAMESPACE_URL

import sqlalchemy as sa
from alembic import op

revision: str = "20261208_current_orm_schema"
down_revision: str | None = "20261202_company_invoices"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _has_table(bind, table_name: str) -> bool:
    return table_name in sa.inspect(bind).get_table_names()


def _has_column(bind, table_name: str, column_name: str) -> bool:
    if not _has_table(bind, table_name):
        return False
    return column_name in {
        column["name"] for column in sa.inspect(bind).get_columns(table_name)
    }


def upgrade() -> None:
    bind = op.get_bind()
    if not _has_table(bind, "patient_profile_link_verifications"):
        op.create_table(
        "patient_profile_link_verifications",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("account_id", sa.String(36), sa.ForeignKey("accounts.id"), nullable=False),
        sa.Column("patient_id", sa.String(36), sa.ForeignKey("patients.id"), nullable=False),
        sa.Column("code_hash", sa.String(255), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        )
    verification_indexes = {
        index["name"]
        for index in sa.inspect(bind).get_indexes("patient_profile_link_verifications")
    }
    if "ix_patient_profile_link_verifications_account_id" not in verification_indexes:
        op.create_index(
            "ix_patient_profile_link_verifications_account_id",
            "patient_profile_link_verifications",
            ["account_id"],
        )

    if not _has_table(bind, "doctor_schedules"):
        op.create_table(
        "doctor_schedules",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("doctor_id", sa.String(36), sa.ForeignKey("doctors.id"), nullable=False),
        sa.Column("service_point_id", sa.String(36), sa.ForeignKey("service_points.id"), nullable=False),
        sa.Column("package_id", sa.String(36), sa.ForeignKey("packages.id"), nullable=True),
        sa.Column("work_date", sa.Date(), nullable=False),
        sa.Column("start_time", sa.String(10), nullable=False),
        sa.Column("end_time", sa.String(10), nullable=False),
        sa.Column("max_slots", sa.Integer(), nullable=False, server_default="10"),
        sa.Column("current_booked", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("status", sa.String(20), nullable=False, server_default="AVAILABLE"),
        )
    schedule_indexes = {
        index["name"] for index in sa.inspect(bind).get_indexes("doctor_schedules")
    }
    if "ix_doctor_schedules_work_date" not in schedule_indexes:
        op.create_index("ix_doctor_schedules_work_date", "doctor_schedules", ["work_date"])

    if not _has_table(bind, "invoices"):
        op.create_table(
        "invoices",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("invoice_code", sa.String(50), nullable=False, unique=True),
        sa.Column("visit_id", sa.String(36), sa.ForeignKey("visits.id"), nullable=True),
        sa.Column("patient_id", sa.String(36), sa.ForeignKey("patients.id"), nullable=False),
        sa.Column("payer_name", sa.String(100), nullable=False),
        sa.Column("payer_phone", sa.String(20), nullable=True),
        sa.Column("total_amount", sa.Numeric(12, 2), nullable=False, server_default="0"),
        sa.Column("payment_status", sa.String(20), nullable=False, server_default="PAID"),
        sa.Column("payment_method", sa.String(30), nullable=True),
        sa.Column("issued_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("description", sa.Text(), nullable=True),
        )

    for column_name in ("doctor_schedule_id", "doctor_id"):
        if not _has_column(bind, "appointments", column_name):
            op.add_column("appointments", sa.Column(column_name, sa.String(36), nullable=True))
    appointment_foreign_keys = {
        fk.get("name") for fk in sa.inspect(bind).get_foreign_keys("appointments")
    }
    missing_appointment_fks = []
    if "fk_appointments_doctor_schedule_id_doctor_schedules" not in appointment_foreign_keys:
        missing_appointment_fks.append(
            (
                "fk_appointments_doctor_schedule_id_doctor_schedules",
                "doctor_schedules",
                "doctor_schedule_id",
            )
        )
    if "fk_appointments_doctor_id_doctors" not in appointment_foreign_keys:
        missing_appointment_fks.append(
            ("fk_appointments_doctor_id_doctors", "doctors", "doctor_id")
        )
    if missing_appointment_fks:
        with op.batch_alter_table("appointments") as batch:
            for name, target_table, local_column in missing_appointment_fks:
                batch.create_foreign_key(name, target_table, [local_column], ["id"])

    if not _has_column(bind, "company_batch_patients", "appointment_id"):
        op.add_column(
            "company_batch_patients",
            sa.Column("appointment_id", sa.String(36), nullable=True),
        )
    batch_foreign_keys = {
        (fk.get("referred_table"), tuple(fk.get("constrained_columns") or ()))
        for fk in sa.inspect(bind).get_foreign_keys("company_batch_patients")
    }
    if ("appointments", ("appointment_id",)) not in batch_foreign_keys:
        with op.batch_alter_table("company_batch_patients") as batch:
            batch.create_foreign_key(
                "fk_company_batch_patients_appointment_id_appointments",
                "appointments",
                ["appointment_id"],
                ["id"],
            )

    for table_name, column in (
        ("service_points", sa.Column("room_verify_code", sa.String(4), nullable=True)),
        ("visit_progress", sa.Column("patient_arrived_at", sa.DateTime(timezone=True), nullable=True)),
        ("visit_progress", sa.Column("completion_source", sa.String(20), nullable=True)),
        ("visit_progress", sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True)),
        ("visit_progress", sa.Column("cancellation_reason", sa.String(1000), nullable=True)),
        ("conclusions", sa.Column("health_rating", sa.String(20), nullable=True)),
        ("conclusions", sa.Column("certificate_type", sa.String(50), nullable=True)),
        ("doctors", sa.Column("academic_title", sa.String(50), nullable=True)),
        ("doctors", sa.Column("avatar_url", sa.String(255), nullable=True)),
        ("doctors", sa.Column("education", sa.Text(), nullable=True)),
        ("doctors", sa.Column("experience", sa.Text(), nullable=True)),
        ("doctors", sa.Column("memberships", sa.Text(), nullable=True)),
        ("doctors", sa.Column("schedule_summary", sa.String(200), nullable=True)),
        ("exam_results", sa.Column("test_value", sa.String(50), nullable=True)),
        ("exam_results", sa.Column("reference_range", sa.String(50), nullable=True)),
        ("exam_results", sa.Column("unit", sa.String(20), nullable=True)),
        (
            "exam_results",
            sa.Column("is_abnormal", sa.Boolean(), nullable=False, server_default=sa.false()),
        ),
        ("exam_results", sa.Column("modality", sa.String(20), nullable=True)),
        ("exam_results", sa.Column("body_part", sa.String(100), nullable=True)),
        ("exam_results", sa.Column("image_urls", sa.Text(), nullable=True)),
        ("patients", sa.Column("patient_code", sa.String(40), nullable=True)),
        ("patients", sa.Column("country", sa.String(100), nullable=True)),
        ("visits", sa.Column("department_name", sa.String(100), nullable=True)),
        ("visits", sa.Column("admission_days", sa.Integer(), nullable=True)),
    ):
        if not _has_column(bind, table_name, column.name):
            op.add_column(table_name, column)

    patients = sa.Table(
        "patients",
        sa.MetaData(),
        sa.Column("id", sa.String(36)),
        sa.Column("patient_code", sa.String(40)),
    )
    for (patient_id,) in bind.execute(
        sa.select(patients.c.id).where(patients.c.patient_code.is_(None))
    ):
        stable_code = "BN-" + uuid5(NAMESPACE_URL, patient_id).hex.upper()
        bind.execute(
            patients.update()
            .where(patients.c.id == patient_id)
            .values(patient_code=stable_code)
        )
    patient_indexes = {
        index["name"] for index in sa.inspect(bind).get_indexes("patients")
    }
    patient_code_is_unique = any(
        index.get("unique") and index.get("column_names") == ["patient_code"]
        for index in sa.inspect(bind).get_indexes("patients")
    )
    if "ix_patients_patient_code" not in patient_indexes and not patient_code_is_unique:
        op.create_index("ix_patients_patient_code", "patients", ["patient_code"], unique=True)


def downgrade() -> None:
    with op.batch_alter_table("company_batch_patients") as batch:
        batch.drop_constraint(
            "fk_company_batch_patients_appointment_id_appointments", type_="foreignkey"
        )
    op.drop_index("ix_patients_patient_code", table_name="patients")
    for table_name, column_name in (
        ("visit_progress", "cancellation_reason"),
        ("visit_progress", "cancelled_at"),
        ("visit_progress", "completion_source"),
        ("visit_progress", "patient_arrived_at"),
        ("company_batch_patients", "appointment_id"),
        ("service_points", "room_verify_code"),
        ("visits", "admission_days"),
        ("visits", "department_name"),
        ("patients", "country"),
        ("patients", "patient_code"),
        ("exam_results", "image_urls"),
        ("exam_results", "body_part"),
        ("exam_results", "modality"),
        ("exam_results", "is_abnormal"),
        ("exam_results", "unit"),
        ("exam_results", "reference_range"),
        ("exam_results", "test_value"),
        ("doctors", "schedule_summary"),
        ("doctors", "memberships"),
        ("doctors", "experience"),
        ("doctors", "education"),
        ("doctors", "avatar_url"),
        ("doctors", "academic_title"),
        ("conclusions", "certificate_type"),
        ("conclusions", "health_rating"),
    ):
        op.drop_column(table_name, column_name)

    with op.batch_alter_table("appointments") as batch:
        batch.drop_constraint("fk_appointments_doctor_schedule_id_doctor_schedules", type_="foreignkey")
        batch.drop_constraint("fk_appointments_doctor_id_doctors", type_="foreignkey")
    op.drop_column("appointments", "doctor_id")
    op.drop_column("appointments", "doctor_schedule_id")
    op.drop_index("ix_doctor_schedules_work_date", table_name="doctor_schedules")
    op.drop_table("doctor_schedules")
    op.drop_table("invoices")
    op.drop_index(
        "ix_patient_profile_link_verifications_account_id",
        table_name="patient_profile_link_verifications",
    )
    op.drop_table("patient_profile_link_verifications")
