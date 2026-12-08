"""Create internal invoices for company package registrations."""
from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa

revision: str = "20261202_company_invoices"
down_revision: str | None = "20261202_approval_cleanup"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    if not sa.inspect(bind).has_table("company_package_invoices"):
        op.create_table(
            "company_package_invoices",
            sa.Column("id", sa.String(length=36), nullable=False),
            sa.Column("invoice_code", sa.String(length=50), nullable=False),
            sa.Column("company_id", sa.String(length=36), nullable=False),
            sa.Column("company_package_registration_id", sa.String(length=36), nullable=False),
            sa.Column("company_name_snapshot", sa.String(length=200), nullable=False),
            sa.Column("company_tax_code_snapshot", sa.String(length=50), nullable=False),
            sa.Column("package_name_snapshot", sa.String(length=150), nullable=False),
            sa.Column("target_group", sa.String(length=100), nullable=False),
            sa.Column("quantity", sa.Integer(), nullable=False),
            sa.Column("unit_price", sa.Numeric(precision=12, scale=2), nullable=False),
            sa.Column("total_amount", sa.Numeric(precision=14, scale=2), nullable=False),
            sa.Column("registered_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("valid_from", sa.DateTime(timezone=True), nullable=False),
            sa.Column("valid_to", sa.DateTime(timezone=True), nullable=False),
            sa.Column("price_is_estimated", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.ForeignKeyConstraint(
                ["company_id"],
                ["companies.id"],
            ),
            sa.ForeignKeyConstraint(
                ["company_package_registration_id"],
                ["company_package_registrations.id"],
            ),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("invoice_code"),
            sa.UniqueConstraint("company_package_registration_id"),
        )
        op.create_index(
            "ix_company_package_invoices_company_id",
            "company_package_invoices",
            ["company_id"],
        )
    op.execute(
        """
        INSERT INTO company_package_invoices (
            id,
            invoice_code,
            company_id,
            company_package_registration_id,
            company_name_snapshot,
            company_tax_code_snapshot,
            package_name_snapshot,
            target_group,
            quantity,
            unit_price,
            total_amount,
            registered_at,
            valid_from,
            valid_to,
            price_is_estimated
        )
        SELECT
            registration.id,
            'HD-DN-' || UPPER(REPLACE(registration.id, '-', '')),
            registration.company_id,
            registration.id,
            company.name,
            company.tax_code,
            package.name,
            registration.target_group,
            registration.quantity_registered,
            package.base_price,
            package.base_price * registration.quantity_registered,
            registration.registered_at,
            registration.valid_from,
            registration.valid_to,
            TRUE
        FROM company_package_registrations AS registration
        JOIN companies AS company ON company.id = registration.company_id
        JOIN packages AS package ON package.id = registration.package_id
        WHERE NOT EXISTS (
            SELECT 1
            FROM company_package_invoices AS invoice
            WHERE invoice.company_package_registration_id = registration.id
        )
        """
    )


def downgrade() -> None:
    op.drop_table("company_package_invoices")
