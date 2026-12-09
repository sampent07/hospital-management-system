from datetime import UTC, datetime, timedelta

from app.models import (
    Company,
    CompanyPackageInvoice,
    CompanyPackageRegistration,
    Package,
)
from seed.load import _ensure_company_package_invoice


def test_company_invoice_seed_is_idempotent_with_autoflush_disabled(db_session):
    now = datetime.now(UTC)
    company = Company(
        id="seed-invoice-company",
        code="SEED-INVOICE-COMPANY",
        name="Seed invoice test company",
        tax_code="SEED-INVOICE-TAX",
    )
    package = Package(
        id="seed-invoice-package",
        code="SEED-INVOICE-PACKAGE",
        name="Seed invoice test package",
        package_type="ENTERPRISE",
        base_price=100,
    )
    registration = CompanyPackageRegistration(
        id="seed-invoice-registration",
        company_id=company.id,
        package_id=package.id,
        target_group="Seed test employees",
        quantity_registered=2,
        registered_at=now,
        valid_from=now,
        valid_to=now + timedelta(days=30),
    )
    db_session.add_all([company, package, registration])
    db_session.flush()

    _ensure_company_package_invoice(db_session, registration, company, package)
    _ensure_company_package_invoice(
        db_session, registration, company, package, price_is_estimated=True
    )

    invoices = (
        db_session.query(CompanyPackageInvoice)
        .filter_by(company_package_registration_id=registration.id)
        .all()
    )
    assert len(invoices) == 1
    assert invoices[0].total_amount == 200
