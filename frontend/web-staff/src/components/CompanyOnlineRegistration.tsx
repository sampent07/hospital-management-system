import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { CompanyOnlineWrite, CompanyOnlineReceipt, RecordPage } from '../types/admin-api';
import { api, ApiError } from '../utils/adminApi';
import { companyOnlineText as t, vi } from '../utils/adminResources';
import { displayValue, fieldLabel } from '../utils/adminFormat';
import { ErrorPanel, Loading, Modal } from './AdminUI';

export function CompanyOnlineRegistration({ onClose, company }: { onClose: () => void; company?: RecordPage['items'][number] }) {
  const [packages, setPackages] = useState<RecordPage['items']>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const [receipt, setReceipt] = useState<CompanyOnlineReceipt>();
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const rows: RecordPage['items'] = []; let page = 1; let total = 0;
        do { const result = await api<RecordPage>(`/company-online/packages?page=${page}&page_size=100`, { signal: controller.signal }); rows.push(...result.items); total = result.total; page++; if (!result.items.length) break; } while (rows.length < total);
        if (!controller.signal.aborted) setPackages(rows);
      } catch (err) { if (!controller.signal.aborted) setError(err instanceof Error ? err.message : vi.error); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }
    void load(); return () => controller.abort();
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (submitting.current) return;
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) || '').trim();
    const payload: CompanyOnlineWrite = { name: value('name'), tax_code: value('tax_code'), contact_person: value('contact_person'), phone_number: value('phone_number'), email: value('email'), address: value('address') || null, package_id: value('package_id'), target_group: value('target_group'), quantity_registered: Number(value('quantity_registered')), valid_from: new Date(value('valid_from')).toISOString(), valid_to: new Date(value('valid_to')).toISOString() };
    submitting.current = true; setBusy(true); setError(''); setErrors({});
    try { setReceipt(await api<CompanyOnlineReceipt>(company ? '/company-account/package-requests' : '/company-online/requests', { method: 'POST', body: JSON.stringify(payload) })); }
    catch (err) { setError(err instanceof Error ? err.message : vi.error); if (err instanceof ApiError) setErrors(err.fields); }
    finally { submitting.current = false; setBusy(false); }
  }
  return <Modal context={t.open} title={t.title} onClose={onClose} busy={busy}>{receipt ? <><div className="dialog-body"><p role="status">{t.success}</p><p>{t.receipt}: <strong>{receipt.id}</strong></p></div><div className="dialog-footer"><button className="primary-button" onClick={onClose}>{vi.close}</button></div></> : <form onSubmit={submit}><div className="dialog-body"><p>{t.intro}</p>{loading ? <Loading/> : !packages.length ? <p>{t.noPackages}</p> : <div className="form-grid">{(['name', 'tax_code', 'contact_person', 'phone_number', 'email', 'address', 'target_group', 'quantity_registered', 'valid_from', 'valid_to'] as const).map(key => <label className="form-field" key={key}>{fieldLabel(key)}<input defaultValue={company?.[key] == null ? undefined : String(company[key])} readOnly={Boolean(company && ['name','tax_code','contact_person','phone_number','email','address'].includes(key))} aria-label={fieldLabel(key)} name={key} required={key !== 'address'} disabled={busy} type={key === 'quantity_registered' ? 'number' : key.startsWith('valid_') ? 'datetime-local' : key === 'email' ? 'email' : 'text'} min={key === 'quantity_registered' ? 1 : undefined} max={key === 'quantity_registered' ? 1000000 : undefined} maxLength={key === 'name' ? 200 : key === 'address' ? 2000 : key === 'phone_number' ? 20 : 100} aria-invalid={Boolean(errors[key])}/>{errors[key] && <small role="alert">{errors[key]}</small>}</label>)}<label className="form-field wide">{fieldLabel('package_id')}<select aria-label={fieldLabel('package_id')} name="package_id" required disabled={busy}><option value="">{vi.choose}</option>{packages.map(row => <option key={String(row.id)} value={String(row.id)}>{String(row.name)} · {displayValue('base_price', row.base_price)}</option>)}</select>{errors.package_id && <small role="alert">{errors.package_id}</small>}</label></div>}{error && <ErrorPanel message={error}/>}</div><div className="dialog-footer"><button type="button" className="secondary-button" disabled={busy} onClick={onClose}>{t.back}</button><button className="primary-button" disabled={busy || loading || !packages.length}>{busy ? vi.saving : t.submit}</button></div></form>}</Modal>;
}
