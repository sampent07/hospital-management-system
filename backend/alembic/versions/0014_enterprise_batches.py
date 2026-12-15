"""Company members, batches, assignments and capacity-controlled booking slots."""

import sqlalchemy as sa

from alembic import op

revision = "0014_enterprise_batches"
down_revision = "0013_direct_verification"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "company_members",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column(
            "company_id", sa.String(36), sa.ForeignKey("companies.id"), nullable=False
        ),
        sa.Column(
            "patient_id", sa.String(36), sa.ForeignKey("patients.id"), nullable=False
        ),
        sa.Column("employee_code", sa.String(50), nullable=False),
        sa.Column("department", sa.String(150), nullable=False),
        sa.Column("status", sa.String(20), nullable=False),
        sa.UniqueConstraint("company_id", "patient_id"),
        sa.UniqueConstraint("company_id", "employee_code"),
    )
    op.create_index("ix_company_members_company_id", "company_members", ["company_id"])
    op.create_table(
        "company_exam_batches",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column(
            "registration_id",
            sa.String(36),
            sa.ForeignKey("company_package_registrations.id"),
            nullable=False,
        ),
        sa.Column("name", sa.String(150), nullable=False),
        sa.Column("valid_from", sa.DateTime(timezone=True), nullable=False),
        sa.Column("valid_to", sa.DateTime(timezone=True), nullable=False),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("valid_to > valid_from", name="ck_batch_period"),
    )
    op.create_index(
        "ix_company_exam_batches_registration_id",
        "company_exam_batches",
        ["registration_id"],
    )
    op.create_table(
        "enterprise_booking_slots",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False, unique=True),
        sa.Column("ends_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("capacity", sa.Integer(), nullable=False),
        sa.Column("booked_count", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(20), nullable=False),
        sa.CheckConstraint("ends_at > starts_at", name="ck_slot_period"),
        sa.CheckConstraint(
            "capacity > 0 AND booked_count >= 0 AND booked_count <= capacity",
            name="ck_slot_capacity",
        ),
    )
    op.create_table(
        "company_batch_patients",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column(
            "batch_id",
            sa.String(36),
            sa.ForeignKey("company_exam_batches.id"),
            nullable=False,
        ),
        sa.Column(
            "registration_id",
            sa.String(36),
            sa.ForeignKey("company_package_registrations.id"),
            nullable=False,
        ),
        sa.Column(
            "patient_id", sa.String(36), sa.ForeignKey("patients.id"), nullable=False
        ),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column(
            "appointment_id",
            sa.String(36),
            sa.ForeignKey("appointments.id"),
            unique=True,
        ),
        sa.Column(
            "slot_id", sa.String(36), sa.ForeignKey("enterprise_booking_slots.id")
        ),
        sa.Column("visit_id", sa.String(36), sa.ForeignKey("visits.id"), unique=True),
        sa.Column("checkin_token", sa.String(64), unique=True),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.UniqueConstraint("registration_id", "patient_id"),
        sa.CheckConstraint(
            "status IN ('AVAILABLE','BOOKED','USED','EXPIRED')",
            name="ck_assignment_status",
        ),
    )
    op.create_index(
        "ix_company_batch_patients_batch_id", "company_batch_patients", ["batch_id"]
    )
    op.create_index(
        "ix_company_batch_patients_patient_id", "company_batch_patients", ["patient_id"]
    )
    op.create_table(
        "patient_profile_links",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column(
            "account_id", sa.String(36), sa.ForeignKey("accounts.id"), nullable=False
        ),
        sa.Column(
            "patient_id",
            sa.String(36),
            sa.ForeignKey("patients.id"),
            nullable=False,
            unique=True,
        ),
        sa.Column("relationship_label", sa.String(100), nullable=False),
    )
    op.create_index(
        "ix_patient_profile_links_account_id", "patient_profile_links", ["account_id"]
    )


def downgrade():
    raise RuntimeError(
        "Restore a reviewed backup; assignments and appointments are retained history."
    )
