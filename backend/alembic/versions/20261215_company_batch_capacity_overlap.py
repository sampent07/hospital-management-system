"""Store company batch capacity and overlap confirmation reason."""

from alembic import op
import sqlalchemy as sa


revision = "20261215_batch_capacity_overlap"
down_revision = "20261214_company_profile_otp"
branch_labels = None
depends_on = None


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    columns = {column["name"] for column in inspector.get_columns("company_exam_batches")}
    if "max_quantity" not in columns:
        op.add_column(
            "company_exam_batches",
            sa.Column("max_quantity", sa.Integer(), nullable=False, server_default="1"),
        )
        op.execute(sa.text(
            "UPDATE company_exam_batches SET max_quantity = "
            "CASE WHEN (SELECT COUNT(DISTINCT company_batch_patients.patient_id) "
            "FROM company_batch_patients WHERE company_batch_patients.batch_id = "
            "company_exam_batches.id) > 0 THEN (SELECT COUNT(DISTINCT company_batch_patients.patient_id) "
            "FROM company_batch_patients WHERE company_batch_patients.batch_id = "
            "company_exam_batches.id) ELSE 1 END"
        ))
    if "overlap_reason" not in columns:
        op.add_column("company_exam_batches", sa.Column("overlap_reason", sa.Text(), nullable=True))


def downgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    columns = {column["name"] for column in inspector.get_columns("company_exam_batches")}
    if "overlap_reason" in columns:
        op.drop_column("company_exam_batches", "overlap_reason")
    if "max_quantity" in columns:
        op.drop_column("company_exam_batches", "max_quantity")
