import { useEffect, useState, type FormEvent } from 'react';
import type { AccountResponse, RecordPage, ProfessionalProfileWrite, EligibilityRoom } from '../types/admin-api';
import { api, loadOptions } from '../utils/adminApi';
import { resources, accountCreateFields, vi, values, type FieldSpec } from '../utils/adminResources';
import { fieldLabel } from '../utils/adminFormat';
import { DoctorCredentialsEditor } from './DoctorCredentialsEditor';
import { staffingText as t } from '../utils/adminResources';
import { AdminCompanyEditor } from './AdminCompanyEditor';
import { ErrorPanel, Loading, Modal } from './AdminUI';

type Row = RecordPage['items'][number];
function initialValue(field: FieldSpec, row?: Row): unknown {
  const value = row?.[field.key];
  if (field.key === 'condition_json' && value && typeof value === 'object') return JSON.stringify(value, null, 2);
  if (field.type === 'datetime-local' && value) {
    const date = new Date(String(value));
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}T${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  }
  return value ?? (field.type === 'checkbox' ? false : field.type === 'multi' ? [] : field.options?.[0] || '');
}

function GenericAdminEditor({ resource, row, onClose, onSaved }: { resource: string; row?: Row; onClose: () => void; onSaved: (warnings?: string[]) => void }) {
  const spec = resources[resource];
  const isAccount = ['accounts', 'patient-accounts', 'company-accounts'].includes(resource);
  const fields = isAccount && !row ? accountCreateFields : spec.fields;
  const [initialForm] = useState<Record<string, unknown>>(() => Object.fromEntries(fields.map(field => [field.key, initialValue(field, row)])));
  const [form, setForm] = useState(initialForm);
  const serviceEligibility = form.scope === 'SERVICE_ELIGIBILITY';
  const visibleFields = fields
    .filter(field => !(isAccount && form.role === 'PATIENT' && ['employee_code', 'assigned_service_point_id'].includes(field.key)))
    .filter(field => field.key !== 'condition_json' || form.scope === 'TIER' || serviceEligibility)
    .filter(field => !serviceEligibility || !['target_id', 'package_tier_id'].includes(field.key))
    .filter(field => ['specialty', 'license_number', 'degree_name', 'qualified_service_point_ids'].includes(field.key) ? form.role === 'DOCTOR' : !['date_of_birth', 'gender', 'phone_number'].includes(field.key) || form.role === 'PATIENT');
  const [professionalProfile, setProfessionalProfile] = useState<ProfessionalProfileWrite>();
  const [professionalDirty, setProfessionalDirty] = useState(false);
  const [professionalLoading, setProfessionalLoading] = useState(false);
  const [eligibleRooms, setEligibleRooms] = useState<EligibilityRoom[]>([]);
  const [transferReason, setTransferReason] = useState('');
  const [disableNote, setDisableNote] = useState('');
  const dirty = JSON.stringify(form) !== JSON.stringify(initialForm) || professionalDirty || Boolean(transferReason) || Boolean(disableNote);

  const [discard, setDiscard] = useState(false);
  function close() { if (dirty) setDiscard(true); else onClose(); }
  const [options, setOptions] = useState<Record<string, Row[]>>({}); const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    let active = true;
    const references = new Set(fields.flatMap(field => field.reference ? [field.reference] : []));
    if (resource === 'constraints') { references.add('exam-services'); references.add('package-tiers'); }
    Promise.all([...references].map(async reference => [reference, await loadOptions(reference)] as const)).then(entries => { if (active) setOptions(Object.fromEntries(entries)); }).catch(err => { if (active) setError(err instanceof Error ? err.message : vi.error); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [resource, fields]);
  function update(key: string, value: unknown) {
    if (key === 'role') { setProfessionalLoading(false); setProfessionalProfile(undefined); setProfessionalDirty(false); setEligibleRooms([]); setTransferReason(''); }
    setDiscard(false);
    const firstRelation: Record<string, string> = {
      PACKAGE: 'MUTEX', STEP: 'PRECEDES', TIER: 'ALLOWED', STEP_PACKAGE: 'REQUIRED', SERVICE_ELIGIBILITY: 'ALLOWED',
    };
    setForm(current => ({ ...current, [key]: value, ...(key === 'role' ? { assigned_service_point_id: '' } : {}), ...(key === 'qualified_service_point_ids' && Array.isArray(value) && !value.includes(current.assigned_service_point_id) ? { assigned_service_point_id: '' } : {}), ...(key === 'scope' ? { source_id: '', target_id: '', relation_type: firstRelation[String(value)] ?? '', package_tier_id: '', condition_json: '' } : {}) }));
    setConfirm(false);
  }
  function resolvedField(field: FieldSpec): FieldSpec {
    if (isAccount && row && field.key === 'role') {
      return { ...field, readOnly: true };
    }
    if (isAccount && row && ['specialty', 'license_number', 'degree_name'].includes(field.key)) return { ...field, required: false };
    if (resource !== 'constraints') return field;
    const scope = String(form.scope);
    if (field.key === 'source_id') return { ...field, reference: ['STEP', 'STEP_PACKAGE', 'SERVICE_ELIGIBILITY'].includes(scope) ? 'exam-services' : 'packages' };
    if (field.key === 'target_id') return { ...field, reference: scope === 'STEP' ? 'exam-services' : scope === 'TIER' ? 'package-tiers' : 'packages' };
    if (field.key === 'relation_type') {
      const relations: Record<string, string[]> = {
        PACKAGE: ['MUTEX', 'REQUIRED', 'INCLUDES'], TIER: ['ALLOWED', 'EXCLUDED'],
        STEP: ['PRECEDES', 'REQUIRED', 'MUTEX'], STEP_PACKAGE: ['REQUIRED', 'EXCLUDED'],
        SERVICE_ELIGIBILITY: ['ALLOWED'],
      };
      return { ...field, options: relations[scope] ?? [] };
    }
    if (serviceEligibility && ['condition_json', 'description'].includes(field.key)) return { ...field, required: true };
    return field;
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError('');
    if (['accounts', 'patient-accounts', 'company-accounts', 'registrations'].includes(resource) && !confirm) { setConfirm(true); return; }
    const payload: Record<string, unknown> = {};
    for (const field of visibleFields) {
      if (isAccount && row && !['role', 'status'].includes(field.key) && JSON.stringify(form[field.key]) === JSON.stringify(initialForm[field.key])) continue;
      const value = form[field.key];
      if (field.type === 'multi' && field.required && (!Array.isArray(value) || value.length === 0)) { setError(`${fieldLabel(field.key)}: ${vi.invalid}`); return; }
      if (field.key === 'condition_json' && value) {
        try {
          const parsed = JSON.parse(String(value)) as unknown;
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Điều kiện phải là một đối tượng JSON.');
          payload[field.key] = parsed;
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : 'JSON điều kiện không hợp lệ.');
          return;
        }
      } else {
        payload[field.key] = field.type === 'number' ? Number(value) : field.type === 'datetime-local' ? new Date(String(value)).toISOString() : value === '' ? null : value;
      }
    }
    if (isAccount && form.role === 'DOCTOR') {
      if (professionalProfile && (!row || professionalDirty)) payload.professional_profile = professionalProfile;
      if (transferReason.trim()) payload.transfer_reason = transferReason.trim();
    }
    if (['DISABLED', 'DELETED'].includes(String(form.status)) && disableNote.trim()) payload[isAccount ? 'disable_note' : 'change_reason'] = disableNote.trim();
    if (!isAccount) payload.kind = resource;
    setBusy(true);
    try { const result = await api<AccountResponse>(`/admin/${isAccount ? 'accounts' : resource}${row ? `/${row.id}` : ''}`, { method: row ? 'PUT' : 'POST', body: JSON.stringify(payload) }); onSaved(result.staffing_warnings || []); }
    catch (err) { setError(err instanceof Error ? err.message : vi.error); setConfirm(false); }
    finally { setBusy(false); }
  }
  function renderField(raw: FieldSpec) {
    const field = resolvedField(raw); const id = `field-${field.key}`;
    if (resource === 'constraints' && field.key === 'package_tier_id' && form.scope !== 'STEP_PACKAGE') return null;
    if (serviceEligibility && field.key === 'condition_json') {
      return <div className="form-field wide" key={field.key}>
        <label htmlFor={id}>{fieldLabel(field.key)}</label>
        <textarea id={id} required maxLength={2000} disabled={busy} value={String(form[field.key] || '')}
          placeholder={'{"allowed_genders":["FEMALE"],"min_age":18}'}
          aria-describedby={`${id}-hint`} onChange={event => update(field.key, event.target.value)} />
        <small id={`${id}-hint`}>{vi.serviceEligibilityHint}</small>
      </div>;
    }
    const refs = (options[field.reference || ''] || []).filter(option => (!option.status || option.status === 'ACTIVE' || option.id === form[field.key]) && !(field.key === 'assigned_service_point_id' && form.role === 'DOCTOR' && !eligibleRooms.some(room => room.id === option.id && room.state === 'ELIGIBLE')) && !(resource === 'registrations' && field.key === 'package_id' && option.package_type !== 'ENTERPRISE'));
    return <div key={field.key} className={`form-field ${['textarea', 'multi'].includes(field.type || '') ? 'wide' : ''}`}><label htmlFor={id}>{fieldLabel(field.key)}{field.required && <span aria-hidden="true"> *</span>}</label>{field.readOnly ? <><input id={id} value={values[String(form[field.key])] || String(form[field.key] ?? '')} readOnly aria-describedby={`${id}-fixed-note`}/><small id={`${id}-fixed-note`}>{vi.patientRoleFixed}</small></> : field.type === 'select' ? <select id={id} required={field.required} value={String(form[field.key] || '')} disabled={busy} onChange={event => update(field.key, event.target.value)}><option value="">{field.key === 'assigned_service_point_id' ? t.unassigned : vi.choose}</option>{field.key === 'assigned_service_point_id' && row?.assigned_service_point_id === form[field.key] && Boolean(form[field.key]) && !refs.some(r => r.id === form[field.key]) && <option value={String(form[field.key])} disabled>{String(row?.assigned_service_point_id_label || vi.emptyValue)}</option>}{field.options?.map(value => <option key={value} value={value}>{values[value] || value}</option>)}{refs.map(option => <option key={String(option.id)} value={String(option.id)}>{String(option.name || option.code || option.id)}</option>)}</select> : field.type === 'multi' ? <div className="checkbox-options" role="group" aria-labelledby={`${id}-label`}><span id={`${id}-label`} className="sr-only">{fieldLabel(field.key)}</span>{refs.map(option => { const selected = Array.isArray(form[field.key]) ? form[field.key] as string[] : []; return <label key={String(option.id)}><input type="checkbox" checked={selected.includes(String(option.id))} disabled={busy} onChange={event => update(field.key, event.target.checked ? [...selected, String(option.id)] : selected.filter(value => value !== option.id))}/>{String(option.name)}</label>; })}{!refs.length && <p>{vi.empty}</p>}</div> : field.type === 'checkbox' ? <input id={id} type="checkbox" checked={Boolean(form[field.key])} disabled={busy} onChange={event => update(field.key, event.target.checked)}/> : field.type === 'textarea' ? <textarea id={id} maxLength={2000} value={String(form[field.key] || '')} disabled={busy} onChange={event => update(field.key, event.target.value)}/> : <input id={id} type={field.type || (field.key === 'email' ? 'email' : 'text')} required={field.required} min={field.min} max={field.max} step={field.step || (field.type === 'number' ? '1' : undefined)} autoComplete={field.type === 'password' ? 'new-password' : undefined} minLength={field.type === 'password' ? 12 : undefined} maxLength={field.type === 'password' ? 72 : field.key === 'code' || field.key === 'username' || field.key === 'employee_code' ? 50 : field.key === 'full_name' ? 100 : 150} value={String(form[field.key] ?? '')} disabled={busy} onChange={event => update(field.key, event.target.value)}/ >}{field.key === 'assigned_service_point_id' && form.role === 'DOCTOR' && !refs.length && <small role="status">{t.assignmentNeedsCredentials}</small>}</div>;

  }
  return <Modal title={discard ? vi.unsavedTitle : `${row ? vi.edit : vi.add} · ${spec.title}`} onClose={discard ? () => setDiscard(false) : close} busy={busy}><form hidden={discard} onSubmit={submit}><div className="dialog-body"><p className="form-hint">{vi.formHint}</p>{isAccount && !row && <p className="form-hint">{vi.passwordHint}</p>}{loading ? <Loading/> : <div className="form-grid">{isAccount && row && <div className="form-field wide"><label htmlFor="account-id-fixed">{vi.accountId}</label><input id="account-id-fixed" value={String(row.public_code || row.id)} readOnly aria-describedby="account-id-note"/><small id="account-id-note">{vi.accountIdFixed}</small></div>}{visibleFields.filter(field => form.role !== 'DOCTOR' || field.key !== 'assigned_service_point_id').map(renderField)}{isAccount && form.role === 'DOCTOR' && <><DoctorCredentialsEditor doctorId={row ? String(row.id) : undefined} licenseNumber={String(form.license_number || '')} currentPoint={String(row?.assigned_service_point_id || '')} legacyDegree={String(row?.degree_name || '')} onChange={(profile, changed) => { setProfessionalProfile(profile); if (changed) setProfessionalDirty(true); }} onRooms={setEligibleRooms} onLoading={setProfessionalLoading}/>{visibleFields.filter(field => field.key === 'assigned_service_point_id').map(renderField)}<label className="form-field wide">{t.reason}<textarea minLength={3} maxLength={1000} required={String(form.assigned_service_point_id || '') !== String(row?.assigned_service_point_id || '')} value={transferReason} onChange={e => setTransferReason(e.target.value)}/></label></>}</div>}{['DISABLED', 'DELETED'].includes(String(form.status)) && <label className="form-field">{fieldLabel('disable_note')}<textarea required={form.status !== row?.status} value={disableNote} onChange={event => { setDisableNote(event.target.value); setConfirm(false); }} minLength={3} maxLength={1000} disabled={busy}/></label>}{error && <ErrorPanel message={error}/>} {confirm && <div className="confirm-box" role="alert"><strong>{vi.confirm}</strong><p>{resource === 'registrations' ? vi.confirmRegistration : row ? vi.confirmText : vi.confirmCreate}</p>{form.status === 'DELETED' && <p>{vi.deleteNote}</p>}</div>}</div><div className="dialog-footer"><button type="button" className="secondary-button" disabled={busy} onClick={close}>{vi.cancel}</button><button className="primary-button" disabled={busy || loading || professionalLoading}>{busy ? vi.saving : confirm ? vi.confirm : vi.save}</button></div></form>{discard && <><div className="dialog-body"><p>{vi.unsavedText}</p></div><div className="dialog-footer unsaved-actions"><button type="button" className="secondary-button" onClick={() => setDiscard(false)}>{vi.keepEditing}</button><button type="button" className="danger-button" onClick={onClose}>{vi.discardChanges}</button></div></>}</Modal>;
}

export function AdminEditor(props: { resource: string; row?: Row; onClose: () => void; onSaved: (warnings?: string[]) => void }) {
  return props.resource === 'companies' ? <AdminCompanyEditor {...props}/> : <GenericAdminEditor {...props}/>;
}
