import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Receipt } from 'lucide-react';
import { EmptyState, ErrorState, LoadingState } from '../components/PageState';
import { vi } from '../i18n/vi';
import { patientApi } from '../services/api';
import type { CompanyPackageInvoice } from '../types/api';
import { formatFacilityDate, formatFacilityDateTime } from '../utils/facilityTime';

interface EnterpriseInvoicesPageProps {
  token: string;
  companyId: string;
  facilityTimezone: string;
  onBack: () => void;
  onOrderPackage: () => void;
}

function formatVnd(value: string | number): string {
  return `${Number(value).toLocaleString('vi-VN')} đ`;
}

export function EnterpriseInvoicesPage({
  token,
  companyId,
  facilityTimezone,
  onBack,
  onOrderPackage,
}: EnterpriseInvoicesPageProps) {
  const [invoices, setInvoices] = useState<CompanyPackageInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadInvoices = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setInvoices(await patientApi.companyPackageInvoices(token, companyId));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : vi.companyInvoicesLoadError);
    } finally {
      setLoading(false);
    }
  }, [companyId, token]);

  useEffect(() => {
    void loadInvoices();
  }, [loadInvoices]);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          aria-label={vi.backStep}
          className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"
        >
          <ArrowLeft size={18} />
        </button>
        <div>
          <h2 className="text-base font-bold text-slate-900">{vi.companyInvoicesTitle}</h2>
          <p className="text-[11px] text-slate-500">{vi.companyInvoicesDescription}</p>
        </div>
      </div>

      <p className="rounded-xl border border-blue-100 bg-blue-50 p-3 text-xs leading-relaxed text-blue-800">
        {vi.companyInvoicesDisclaimer}
      </p>

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error || vi.companyInvoicesLoadError} onRetry={() => void loadInvoices()} />
      ) : invoices.length === 0 ? (
        <div className="space-y-3">
          <EmptyState message={vi.companyInvoicesEmpty} />
          <button
            type="button"
            onClick={onOrderPackage}
            className="w-full rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-700"
          >
            {vi.companyInvoicesOrder}
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {invoices.map((invoice) => (
            <article
              key={invoice.id}
              className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs"
            >
              <div className="flex items-start gap-3">
                <span className="rounded-xl bg-blue-50 p-2 text-blue-700">
                  <Receipt size={18} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="break-all text-sm font-bold text-slate-900">{invoice.invoice_code}</div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    {vi.companyInvoicesRegisteredAt}: {formatFacilityDateTime(invoice.registered_at, facilityTimezone)}
                  </div>
                </div>
              </div>

              {invoice.price_is_estimated && (
                <p className="rounded-lg bg-amber-50 p-2.5 text-[11px] leading-relaxed text-amber-800">
                  {vi.companyInvoicesEstimate}
                </p>
              )}

              <dl className="grid grid-cols-2 gap-x-3 gap-y-2 border-t border-slate-100 pt-3 text-xs">
                <dt className="text-slate-500">{vi.companyInvoicesCompany}</dt>
                <dd className="text-right font-semibold text-slate-800">{invoice.company_name_snapshot}</dd>
                <dt className="text-slate-500">{vi.companyInvoicesTaxCode}</dt>
                <dd className="text-right font-semibold text-slate-800">{invoice.company_tax_code_snapshot}</dd>
                <dt className="text-slate-500">{vi.companyInvoicesPackage}</dt>
                <dd className="text-right font-semibold text-slate-800">{invoice.package_name_snapshot}</dd>
                <dt className="text-slate-500">{vi.companyInvoicesTargetGroup}</dt>
                <dd className="text-right font-semibold text-slate-800">{invoice.target_group}</dd>
                <dt className="text-slate-500">{vi.companyInvoicesQuantity}</dt>
                <dd className="text-right font-semibold text-slate-800">{invoice.quantity}</dd>
                <dt className="text-slate-500">{vi.companyInvoicesUnitPrice}</dt>
                <dd className="text-right font-semibold text-slate-800">{formatVnd(invoice.unit_price)}</dd>
                <dt className="text-slate-500">{vi.companyInvoicesValidity}</dt>
                <dd className="text-right font-semibold text-slate-800">
                  {formatFacilityDate(invoice.valid_from, facilityTimezone)} – {formatFacilityDate(invoice.valid_to, facilityTimezone)}
                </dd>
              </dl>

              <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-sm">
                <span className="font-semibold text-slate-600">{vi.companyInvoicesTotal}</span>
                <strong className="text-base font-black text-blue-700">{formatVnd(invoice.total_amount)}</strong>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
