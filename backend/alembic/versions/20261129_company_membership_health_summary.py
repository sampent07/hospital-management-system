"""Add company membership, employee consent and health summaries.

Revision ID: 20261129_company_membership_health_summary
Revises: 20261115_patient_app_flow
Create Date: 2026-11-29 16:47:00
"""
from alembic import op
import sqlalchemy as sa

revision = "20261129_comp_membership"
down_revision = "20261115_patient_app_flow"
branch_labels = None
depends_on = None


def _tables():
    return set(sa.inspect(op.get_bind()).get_table_names())


def _columns(table_name: str):
    return {column["name"] for column in sa.inspect(op.get_bind()).get_columns(table_name)}


def upgrade() -> None:
    tables = _tables()

    # 1. Cập nhật bảng companies: thêm account_id nếu chưa có
    if "companies" in tables:
        company_cols = _columns("companies")
        with op.batch_alter_table("companies") as batch_op:
            if "account_id" not in company_cols:
                batch_op.add_column(sa.Column("account_id", sa.String(length=36), nullable=True))
                batch_op.create_foreign_key("fk_companies_account_id", "accounts", ["account_id"], ["id"])
                batch_op.create_index("ix_companies_account_id", ["account_id"])

    # 2. Cập nhật bảng patients (TAIKHOANBENHNHAN)
    if "patients" in tables:
        patient_cols = _columns("patients")
        with op.batch_alter_table("patients") as batch_op:
            if "company_id" not in patient_cols:
                batch_op.add_column(sa.Column("company_id", sa.String(length=36), nullable=True))
                batch_op.create_foreign_key("fk_patients_company_id", "companies", ["company_id"], ["id"])
                batch_op.create_index("ix_patients_company_id", ["company_id"])
            if "company_join_status" not in patient_cols:
                batch_op.add_column(sa.Column("company_join_status", sa.String(length=20), nullable=True))
            if "company_joined_at" not in patient_cols:
                batch_op.add_column(sa.Column("company_joined_at", sa.DateTime(timezone=True), nullable=True))
            if "is_health_share_consented" not in patient_cols:
                batch_op.add_column(sa.Column("is_health_share_consented", sa.Boolean(), nullable=False, server_default=sa.false()))
            if "creator_type" not in patient_cols:
                batch_op.add_column(sa.Column("creator_type", sa.String(length=20), nullable=False, server_default="PATIENT"))

    # 3. Tạo bảng health_summaries (TOMTATSUCKHOE)
    if "health_summaries" not in tables:
        op.create_table(
            "health_summaries",
            sa.Column("id", sa.String(length=36), primary_key=True),
            sa.Column("patient_id", sa.String(length=36), sa.ForeignKey("patients.id"), nullable=False),
            sa.Column("company_id", sa.String(length=36), sa.ForeignKey("companies.id"), nullable=False),
            sa.Column("visit_id", sa.String(length=36), sa.ForeignKey("visits.id"), nullable=True),
            sa.Column("health_classification", sa.String(length=20), nullable=False, server_default="LOAI_1"),
            sa.Column("need_followup", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("need_specialist_exam", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("general_notes", sa.Text(), nullable=True),
            sa.Column("publish_status", sa.String(length=20), nullable=False, server_default="PUBLISHED"),
            sa.Column("published_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_health_summaries_patient_id", "health_summaries", ["patient_id"])
        op.create_index("ix_health_summaries_company_id", "health_summaries", ["company_id"])
        op.create_index("ix_health_summaries_visit_id", "health_summaries", ["visit_id"])


def downgrade() -> None:
    tables = _tables()
    if "health_summaries" in tables:
        op.drop_table("health_summaries")

    if "patients" in tables:
        patient_cols = _columns("patients")
        with op.batch_alter_table("patients") as batch_op:
            if "creator_type" in patient_cols:
                batch_op.drop_column("creator_type")
            if "is_health_share_consented" in patient_cols:
                batch_op.drop_column("is_health_share_consented")
            if "company_joined_at" in patient_cols:
                batch_op.drop_column("company_joined_at")
            if "company_join_status" in patient_cols:
                batch_op.drop_column("company_join_status")
            if "company_id" in patient_cols:
                batch_op.drop_index("ix_patients_company_id")
                batch_op.drop_constraint("fk_patients_company_id", type_="foreignkey")
                batch_op.drop_column("company_id")

    if "companies" in tables:
        company_cols = _columns("companies")
        with op.batch_alter_table("companies") as batch_op:
            if "account_id" in company_cols:
                batch_op.drop_index("ix_companies_account_id")
                batch_op.drop_constraint("fk_companies_account_id", type_="foreignkey")
                batch_op.drop_column("account_id")
