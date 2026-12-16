import { useRef, useState, type FormEvent } from 'react';
import type { RecordPage, CompanyWrite } from '../types/admin-api';
import { api, ApiError } from '../utils/adminApi';
import { companyText as t, vi, values } from '../utils/adminResources';
import { fieldLabel } from '../utils/adminFormat';
import { ErrorPanel, Modal } from './AdminUI';

type Row = RecordPage['items'][number];
const editable = ['code', 'name', 'tax_code', 'contact_person', 'phone_number', 'email', 'address', 'status'] as const;
type Field = typeof editable[number];
const limits: Record<Field, number> = { code: 50, name: 200, tax_code: 14, contact_person: 100, phone_number: 20, email: 100, address: 2000, status: 20 };

export function AdminCompanyEditor({ row, onClose, onSaved }: { row?: Row; onClose: () => void; onSaved: () => void }) {
  const [initial] = useState(() => Object.fromEntries(editable.map(k => [k, String(row?.[k] ?? (k === 'status' ? 'ACTIVE' : ''))])) as Record<Field, string>);
  const [form, setForm] = useState(initial);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState(false); const [reason, setReason] = useState(''); const [sameEntity, setSameEntity] = useState(false);
  const [discard, setDiscard] = useState(false); const submitting = useRef(false);
  const dirty = editable.some(k => form[k].trim() !== initial[k].trim());
  const taxChanged = Boolean(row && form.tax_code.trim() !== initial.tax_code);
  const statusChanged = Boolean(row && form.status !== initial.status);
  function close() { if (busy) return; if (dirty) setDiscard(true); else onClose(); }
  function change(key: Field, value: string) { setForm(current => ({ ...current, [key]: value })); setFields(current => ({ ...current, [key]: '' })); setError(''); setSameEntity(false); }
  async function save() {
    if (submitting.current) return;
    submitting.current = true; setBusy(true); setError('');
    const payload: CompanyWrite = { kind: 'companies', code: form.code.trim(), name: form.name.trim(), tax_code: form.tax_code.trim(), contact_person: form.contact_person.trim() || null, phone_number: form.phone_number.trim() || null, email: form.email.trim() || null, address: form.address.trim() || null, status: form.status as CompanyWrite['status'], ...(taxChanged || statusChanged ? { change_reason: reason.trim() } : {}), ...(taxChanged ? { expected_tax_code: initial.tax_code, tax_correction_confirmed: sameEntity } : {}) };
    try { await api(`/admin/companies${row ? `/${row.id}` : ''}`, { method: row ? 'PUT' : 'POST', body: JSON.stringify(payload) }); onSaved(); }
    catch (err) { setError(err instanceof Error ? err.message : vi.error); if (err instanceof ApiError) setFields(err.fields); setConfirmation(false); }
    finally { submitting.current = false; setBusy(false); }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy || (row && !dirty)) return;
    const errors: Record<string, string> = {};
    for (const key of ['code', 'name', 'tax_code'] as const) if (!form[key].trim()) errors[key] = t.required;
    if (!/^[A-Za-z0-9_-]+$/.test(form.code)) errors.code = t.codeFormat;
    if (!/^\d{10}(-\d{3})?$/.test(form.tax_code.trim())) errors.tax_code = t.taxFormat;
    if (form.email && !/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(form.email.trim())) errors.email = t.emailFormat;
    if (form.phone_number && (!/^\+?[0-9 ()-]+$/.test(form.phone_number.trim()) || !/^\d{9,15}$/.test(form.phone_number.replace(/\D/g, '')))) errors.phone_number = t.phoneFormat;
    setFields(errors); if (Object.keys(errors).length) return;
    if (taxChanged || statusChanged) { setConfirmation(true); return; }
    void save();
  }
  return <><Modal title={`${row ? vi.edit : vi.add} · ${t.title}`} onClose={close} busy={busy}><form onSubmit={submit} noValidate><div className="dialog-body"><div className="form-grid">{editable.map(key => <div className={`form-field ${key === 'address' ? 'wide' : ''}`} key={key}><label htmlFor={`company-${key}`}>{fieldLabel(key)}{['code', 'name', 'tax_code'].includes(key) && ' *'}</label>{key === 'status' ? <select id={`company-${key}`} value={form[key]} onChange={e => change(key, e.target.value)} disabled={busy}><option value="ACTIVE">{values.ACTIVE}</option><option value="DISABLED">{t.inactive}</option><option value="DELETED">{values.DELETED}</option></select> : key === 'address' ? <textarea id={`company-${key}`} value={form[key]} maxLength={limits[key]} readOnly={Boolean(row)} onChange={e => change(key, e.target.value)} disabled={busy}/> : <input id={`company-${key}`} type={key === 'email' ? 'email' : key === 'phone_number' ? 'tel' : 'text'} value={form[key]} maxLength={limits[key]} readOnly={Boolean(row)} disabled={busy} onChange={e => change(key, e.target.value)} aria-invalid={Boolean(fields[key])} aria-describedby={fields[key] ? `company-${key}-error` : undefined}/>}{key === 'code' && row && <small>{t.fixedCode}</small>}{fields[key] && <small className="field-error" id={`company-${key}-error`}>{fields[key]}</small>}</div>)}</div>{error && <ErrorPanel message={error}/>}</div>{discard && <div className="unsaved-box" role="alert"><strong>{vi.unsavedTitle}</strong><p>{vi.unsavedText}</p><div className="unsaved-actions"><button type="button" className="secondary-button" onClick={() => setDiscard(false)}>{vi.keepEditing}</button><button type="button" className="danger-button" onClick={onClose}>{vi.discardChanges}</button></div></div>}<div className="dialog-footer"><button type="button" className="secondary-button" disabled={busy} onClick={close}>{vi.cancel}</button><button className="primary-button" disabled={busy || Boolean(row && !dirty)}>{busy ? vi.saving : vi.save}</button></div></form></Modal>
    {confirmation && <Modal title={t.confirmTitle} onClose={() => setConfirmation(false)} busy={busy}><form onSubmit={e => { e.preventDefault(); if (reason.trim().length >= 3 && (!taxChanged || sameEntity)) void save(); }}><div className="dialog-body">{statusChanged && <p>{form.status === 'DISABLED' ? t.disableNote : form.status === 'DELETED' ? values.DELETED : t.enableNote}</p>}{taxChanged && <><p>{t.taxNote}</p><p><b>{initial.tax_code}</b> → <b>{form.tax_code}</b></p><label className="company-confirm"><input type="checkbox" checked={sameEntity} required disabled={busy} onChange={e => setSameEntity(e.target.checked)}/>{t.sameEntity}</label></>}<label className="form-field">{t.reason}<textarea required minLength={3} maxLength={1000} value={reason} disabled={busy} onChange={e => setReason(e.target.value)}/></label>{fields.change_reason && <p className="field-error">{fields.change_reason}</p>}</div><div className="dialog-footer"><button type="button" className="secondary-button" disabled={busy} onClick={() => setConfirmation(false)}>{vi.cancel}</button><button className="primary-button" disabled={busy || reason.trim().length < 3 || (taxChanged && !sameEntity)}>{busy ? vi.saving : vi.confirm}</button></div></form></Modal>}
  </>;
}
