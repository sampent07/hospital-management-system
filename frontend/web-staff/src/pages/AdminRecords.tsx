import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ListFilter, Plus, Search, ShieldCheck, RefreshCw, X, Rows3 } from 'lucide-react';
import type { RecordPage, ValidationResponse } from '../types/admin-api';
import { adminRevisionText } from '../utils/adminResources';
import { api, loadOptions, downloadReport } from '../utils/adminApi';
import { CompanyAccountRegistration } from '../components/CompanyAccountRegistration';
import { companyAccountText, companyAuditText, auditText } from '../utils/adminResources';
import { RoomAssignment } from '../components/RoomAssignment';
import { DoctorStaffingPanel } from '../components/DoctorStaffingPanel';
import { enterprisePhaseText, resources, values, vi, interactionText as cross } from '../utils/adminResources';
import { displayValue, fieldLabel, auditSummary } from '../utils/adminFormat';
import { Empty, ErrorPanel, Loading, Modal } from '../components/AdminUI';
import { AdminJourneyDetail } from '../components/AdminJourneyDetail';
import { RequestCapacity } from './ManagementDashboard';
import { AdminPackageDetail } from '../components/AdminPackageDetail';
import { AdminEditor } from '../components/AdminEditor';
import { AdminRecordTable } from '../components/AdminRecordTable';

type Row = RecordPage['items'][number];
function RecordList({ resource, accountId, enterprise = false, readOnly = false, initialStatus = '', initialPoint = '', initialScope = '', allowedConstraintScopes, revision = 0, onNavigate }: { resource: string; accountId: string; initialStatus?: string; initialPoint?: string; initialScope?: string; allowedConstraintScopes?: string[]; revision?: number; enterprise?: boolean; readOnly?: boolean; onNavigate?: (tab: string, point: string) => void }) {
  const spec = { ...resources[resource], ...(enterprise ? { title: enterprisePhaseText.title } : {}), readonly: readOnly || resources[resource].readonly };
  const [offline, setOffline] = useState(false);
  const [data, setData] = useState<RecordPage | null>(null);
  const [exporting, setExporting] = useState(false);
  const [assignment, setAssignment] = useState<Row | null>(null);
  const [auditTarget, setAuditTarget] = useState<Row | null>(null);
  const [auditReason, setAuditReason] = useState('');
  const [auditBusy, setAuditBusy] = useState(false);
  async function exportCompany() { setExporting(true); try { await downloadReport(new URLSearchParams({ ...filters, search, status }).toString(), 'company-visits.csv'); } catch (err) { setError(err instanceof Error ? err.message : vi.error); } finally { setExporting(false); } }
  const [page, setPage] = useState(1); const [pageSize, setPageSize] = useState(12);
  const [search, setSearch] = useState(''); const [draftSearch, setDraftSearch] = useState(''); const [status, setStatus] = useState(initialStatus || (resource === 'company-account-requests' ? 'PENDING' : resource === 'accounts' && initialPoint ? 'ACTIVE' : ''));
  const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [notice, setNotice] = useState('');
  const [editor, setEditor] = useState<Row | 'new' | null>(null); const [detail, setDetail] = useState<Row | null>(null);
  const [detailLoading, setDetailLoading] = useState(false); const [detailError, setDetailError] = useState('');
  const [filters, setFilters] = useState<Record<string, string>>({ service_point_id: initialPoint, scope: initialScope });
  const { current: requests } = useRef({ list: 0, detail: 0 });
  const listController = useRef<AbortController | null>(null);
  const hasFilters = Boolean(search || status || Object.entries(filters).some(([key, value]) => key !== 'scope' && Boolean(value)));
  const refresh = useCallback(async () => {
    const sequence = ++requests.list;
    listController.current?.abort(); const controller = new AbortController(); listController.current = controller;
    setLoading(true); setError('');
    try {
      const result = await api<RecordPage>(`/admin/${resource === 'accounts' ? 'staff-accounts' : resource}?${new URLSearchParams({ page: String(page), page_size: String(pageSize), search, status, ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)) })}`, { signal: controller.signal });
      if (sequence === requests.list) setData(result);
    } catch (err) { if (!controller.signal.aborted && sequence === requests.list) { setData(null); setError(err instanceof Error ? err.message : vi.error); } }
    finally { if (sequence === requests.list) setLoading(false); }
  }, [resource, page, pageSize, search, status, filters, requests]);
  useEffect(() => { void refresh(); return () => { requests.list++; requests.detail++; listController.current?.abort(); }; }, [refresh, requests, revision]);
  function clearFilters() { setSearch(''); setDraftSearch(''); setStatus(''); setFilters({ scope: initialScope }); setPage(1); }
  async function validate() { try { const result = await api<ValidationResponse>('/admin/constraints/validate', { method: 'POST' }); setNotice(result.valid ? vi.valid : result.issues.join('\n')); } catch (err) { setError(err instanceof Error ? err.message : vi.error); } }
  async function showDetail(row: Row) {
    const sequence = ++requests.detail;
    setDetail(row); setDetailError('');
    if (!['visits', 'decisions'].includes(resource)) return;
    setDetailLoading(true);
    try { const result = await api<Row>(`/admin/${resource}/${row.id}`); if (sequence === requests.detail) setDetail(result); }
    catch (err) { if (sequence === requests.detail) setDetailError(err instanceof Error ? err.message : vi.error); }
    finally { if (sequence === requests.detail) setDetailLoading(false); }
  }
  function closeDetail() { requests.detail++; setDetail(null); setDetailLoading(false); }
  async function submitAudit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!auditTarget || auditBusy) return;
    const next = auditTarget.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
    setAuditBusy(true); setError('');
    try {
      await api(`/admin/accounts/${auditTarget.id}`, { method: 'PUT', body: JSON.stringify({ role: 'COMPANY', status: next, ...(next === 'DISABLED' ? { disable_note: auditReason.trim() } : {}) }) });
      setAuditTarget(null); setAuditReason(''); setNotice(companyAuditText.saved); void refresh();
    } catch (err) { setError(err instanceof Error ? err.message : vi.error); }
    finally { setAuditBusy(false); }
  }
  return <div className="records-page">
    <div className="page-heading"><div><span className="eyebrow">{vi.groups[spec.group]}</span><h1>{spec.title}</h1><p>{spec.description}</p></div><div className="heading-actions">{resource === "company-account-requests" && <button className="primary-button" onClick={() => setOffline(true)}><Plus size={18}/>{companyAccountText.offline}</button>}{['companies', 'company-accounts'].includes(resource) && onNavigate && !readOnly && <button className="secondary-button" onClick={() => onNavigate('company-account-requests', '')}><ShieldCheck size={17}/>{resources['company-account-requests'].title}</button>}{resource === 'constraints' && <button className="secondary-button" onClick={validate}><ShieldCheck size={17}/>{vi.validate}</button>}{!spec.readonly && !spec.noCreate && <button className="primary-button" onClick={() => setEditor('new')}><Plus size={18}/>{vi.add}</button>}</div></div>
    {notice && <div className="notice" role="status"><ShieldCheck size={18}/>{notice}</div>}
    {error && <ErrorPanel message={error} retry={refresh}/>}
    <section className="panel records-panel">
      <div className="records-summary"><span className="records-summary-icon"><Rows3 size={19}/></span><div><h2>{hasFilters ? vi.filteredResults : vi.recordsList}<span className="record-count">{loading ? '\u2014' : data?.total ?? 0}</span></h2>{resource !== 'profile-requests' && <p>{spec.readonly ? vi.readonlyHint : spec.title}</p>}</div>{spec.readonly && resource !== 'profile-requests' && <span className="scope-tag"><ShieldCheck size={13}/>{vi.readonly}</span>}</div>
      <div className="records-toolbar"><form className="search-field" onSubmit={event => { event.preventDefault(); setPage(1); setSearch(draftSearch.trim()); }}><Search size={18}/><input aria-label={vi.search} placeholder={resource === 'decisions' ? adminRevisionText.decisionSearch : vi.search} value={draftSearch} onChange={event => setDraftSearch(event.target.value)}/><button className="text-button">{vi.apply}</button></form>{!enterprise && spec.columns.includes('status') && <select aria-label={fieldLabel('status')} value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}><option value="">{vi.allStatuses}</option>{(['accounts', 'patient-accounts', 'company-accounts'].includes(resource) ? (resource === 'company-accounts' ? ['PENDING','ACTIVE','DISABLED','REJECTED','DELETED'] : ['ACTIVE', 'DISABLED', 'DELETED']) : ['profile-requests', 'company-requests', 'company-account-requests'].includes(resource) ? ['PENDING', 'APPROVED', 'REJECTED'] : resource === 'visits' ? ['REGISTERED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'] : ['ACTIVE', 'DISABLED']).map(value => <option key={value} value={value}>{values[value]}</option>)}</select>}<button className="icon-button" title={vi.refresh} aria-label={vi.refresh} onClick={() => void refresh()} disabled={loading}><RefreshCw size={18} className={loading ? 'spin' : ''}/></button></div>
      <div className="filter-section"><span className="filter-section-label"><ListFilter size={15}/>{vi.filterLabel}</span><RecordFilters resource={resource} filters={filters} onChange={next => { setPage(1); setFilters(next); }}/><button type="button" className="text-button clear-filters" disabled={!hasFilters && !draftSearch} onClick={clearFilters}><X size={14}/>{vi.clear}</button></div>
      {resource === 'visits' && <div className="company-report-action"><p className="form-hint">{cross.companyReportNote}</p><button className="secondary-button" disabled={!filters.company_id || filters.visit_kind === 'INDIVIDUAL' || exporting || loading} onClick={() => void exportCompany()}>{cross.companyReport}</button></div>}
      {loading ? <Loading/> : data && (!data.items.length ? <Empty filtered={hasFilters}/> : <AdminRecordTable resource={resource} rows={data.items} accountId={accountId} readOnly={readOnly} onDetail={showDetail} onEdit={setEditor} onNavigate={onNavigate} onAssign={setAssignment} onAuditCompanyAccount={readOnly && resource === 'companies' ? setAuditTarget : undefined}/>)}
      <div className="pagination"><span>{vi.showing} <strong>{data?.total ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, data?.total || 0)}</strong> {vi.of} {data?.total ?? 0} {vi.records}</span><div><label className="page-size"><span className="sr-only">{vi.pageSize}</span><select value={pageSize} onChange={event => { setPageSize(Number(event.target.value)); setPage(1); }}>{[12, 24, 48].map(size => <option key={size} value={size}>{size}</option>)}</select></label><button className="icon-button" aria-label={vi.previous} disabled={page === 1 || loading} onClick={() => setPage(value => value - 1)}><ChevronLeft size={18}/></button><span>{vi.page} <strong>{page}</strong> / {Math.max(1, Math.ceil((data?.total || 0) / pageSize))}</span><button className="icon-button" aria-label={vi.next} disabled={loading || page * pageSize >= (data?.total || 0)} onClick={() => setPage(value => value + 1)}><ChevronRight size={18}/></button></div></div>
    </section>
    {offline && <CompanyAccountRegistration offline onClose={() => { setOffline(false); void refresh(); }}/>}
    {auditTarget && <Modal title={companyAuditText.review} onClose={() => { if (!auditBusy) setAuditTarget(null); }} busy={auditBusy}><form onSubmit={submitAudit}><div className="dialog-body"><p>{companyAuditText.confirm}: <strong>{String(auditTarget.username)}</strong></p>{auditTarget.status === 'ACTIVE' && <label className="form-field">{companyAuditText.reason}<textarea minLength={3} required maxLength={1000} value={auditReason} onChange={event => setAuditReason(event.target.value)} /></label>}</div><div className="dialog-footer"><button type="button" className="secondary-button" onClick={() => setAuditTarget(null)}>{vi.cancel}</button><button className="primary-button" disabled={auditBusy}>{auditTarget.status === 'ACTIVE' ? companyAuditText.lock : companyAuditText.unlock}</button></div></form></Modal>}
    {assignment && <Modal title={`${adminRevisionText.assign} · ${String(assignment.name)}`} onClose={() => setAssignment(null)}><div className="dialog-body"><RoomAssignment pointId={String(assignment.id)} onChanged={() => void refresh()}/></div><div className="dialog-footer"><button className="secondary-button" onClick={() => setAssignment(null)}>{vi.close}</button></div></Modal>}
    {editor && <AdminEditor allowedConstraintScopes={allowedConstraintScopes} resource={resource === "companies" && editor !== "new" && editor.role === "COMPANY" ? "company-accounts" : resource} row={editor === 'new' ? undefined : editor} onClose={() => setEditor(null)} onSaved={(warnings = []) => { setEditor(null); setNotice([vi.saved, ...warnings].join("\n")); void refresh(); }}/>} {detail && <Modal title={`${vi.detail} · ${spec.title}`} onClose={closeDetail}><div className="dialog-body">{detailLoading ? <Loading/> : detailError ? <ErrorPanel message={detailError}/> : <>{['visits', 'decisions'].includes(resource) ? <AdminJourneyDetail row={detail} decision={resource === 'decisions'}/> : resource === 'packages' ? <AdminPackageDetail row={detail}/> : <><DetailRecord row={detail} hideReviewer={resource === 'profile-requests'}/>{resource === 'company-requests' && <RequestCapacity id={String(detail.id)}/>}</>}{resource === 'service-points' && !readOnly && <><RoomAssignment pointId={String(detail.id)} onChanged={() => void refresh()}/></>}{resource === 'accounts' && detail.role === 'DOCTOR' && <DoctorStaffingPanel doctorId={String(detail.id)}/>} {['profile-requests', 'company-requests', 'company-account-requests'].includes(resource) && detail.status === 'PENDING' && <ProfileReviewForm resource={resource} row={detail} onSaved={() => { closeDetail(); void refresh(); }}/>}</>}</div><div className="dialog-footer"><button className="secondary-button" onClick={closeDetail}>{vi.close}</button></div></Modal>}
  </div>;
}
function DetailRecord({ row, hideReviewer = false }: { row: Row; hideReviewer?: boolean }) {
  return <>{row.action_type && <section className="notice"><div><strong>{auditText.summary}</strong><p>{auditSummary(row)}</p><p>{auditText.record}: {String(row.log_code || auditText.missing)}<br/>{auditText.targetId}: {String(row.target_code || auditText.missing)}</p></div></section>}<dl className="detail-list">{Object.entries(row).filter(([key]) => !(row.lifecycle_status && key === 'status') && !(row.action_type && ['target_id', 'log_code', 'target_code'].includes(key)) && !(row.display_code && ['code', 'visit_code'].includes(key)) && !(hideReviewer && ['reviewed_by_id', 'reviewed_by_id_code'].includes(key)) && !key.endsWith('_label') && !['id', 'constraint_id', 'employee_code', 'avg_service_duration_seconds', 'pending_account_id', 'service_ids', 'qualified_service_point_ids'].includes(key) && !(row.role === 'PATIENT' && ['employee_code', 'assigned_service_point_id'].includes(key))).map(([key, value]) => <div key={key}><dt>{fieldLabel(key)}</dt><dd>{Array.isArray(value) ? value.length ? <div className="detail-children">{value.map((item, index) => typeof item === 'object' && item !== null && !Array.isArray(item) ? <DetailRecord key={index} row={item as Row}/> : <span key={index} className="detail-tag">{key === 'fields' ? fieldLabel(String(item)) : displayValue(key, item)}</span>)}</div> : vi.emptyValue : typeof value === 'object' && value !== null ? Object.keys(value).length ? <DetailRecord row={value as Row}/> : <p>{row.action_type ? <><strong>{displayValue("action_type", row.action_type)}</strong> · {displayValue("actor_id", row.actor_id_label)} · {displayValue("target_record", row.target_record)}<br/></> : null}{vi.auditNoChanges}</p> : displayValue(key, row[`${key}_label`] || value)}</dd></div>)}</dl></>;
}

function RecordFilters({ resource, filters, onChange }: { resource: string; filters: Record<string, string>; onChange: (value: Record<string, string>) => void }) {
  const [options, setOptions] = useState<Row[]>([]);
  const [companies, setCompanies] = useState<Row[]>([]);
  const [error, setError] = useState('');
  const reference = ['accounts', 'visits'].includes(resource) ? 'service-points' : resource === 'logs' ? 'log-actors' : resource === 'registrations' ? 'packages' : '';
  useEffect(() => {
    if (!reference) return;
    let active = true;
    loadOptions(reference).then(rows => { if (active) setOptions(rows); }).catch(err => { if (active) setError(err instanceof Error ? err.message : vi.error); });
    return () => { active = false; };
  }, [reference]);
  useEffect(() => { if (resource !== 'visits') return; let active = true; loadOptions('companies').then(rows => { if (active) setCompanies(rows); }).catch(err => { if (active) setError(err instanceof Error ? err.message : vi.error); }); return () => { active = false; }; }, [resource]);
  if (!reference && resource !== 'company-account-requests') return null;
  const key = reference === 'service-points' ? 'service_point_id' : reference === 'log-actors' ? 'actor_id' : 'package_id';
  const update = (name: string, value: string) => onChange({ ...filters, [name]: value });
  return <div className="record-filters">
    {resource === 'accounts' && <label>{fieldLabel('role')}<select value={filters.role || ''} onChange={event => update('role', event.target.value)}><option value="">{vi.allRoles}</option>{['DOCTOR', 'COORDINATOR'].map(role => <option key={role} value={role}>{values[role]}</option>)}</select></label>}
    {reference && <label>{fieldLabel(key)}<select value={filters[key] || ''} onChange={event => update(key, event.target.value)}><option value="">{key === 'actor_id' ? vi.allActors : key === 'package_id' ? vi.allPackages : vi.allPoints}</option>{options.map(row => <option key={String(row.id)} value={String(row.id)}>{String(row.name || row.full_name || row.username)}</option>)}</select></label>}
    {resource === 'visits' && <><label>{cross.kind}<select value={filters.visit_kind || ''} onChange={e => onChange({ ...filters, visit_kind: e.target.value, company_id: e.target.value === 'INDIVIDUAL' ? '' : filters.company_id })}><option value="">{cross.allKinds}</option><option value="ENTERPRISE">{cross.enterprise}</option><option value="INDIVIDUAL">{cross.individual}</option></select></label><label>{cross.company}<select disabled={filters.visit_kind === 'INDIVIDUAL'} value={filters.company_id || ''} onChange={e => onChange({ ...filters, company_id: e.target.value, visit_kind: e.target.value ? 'ENTERPRISE' : filters.visit_kind })}><option value="">{cross.allCompanies}</option>{companies.map(c => <option key={String(c.id)} value={String(c.id)}>{String(c.name)}</option>)}</select></label><label>{vi.startDate}<input type="date" value={filters.start_date || ''} onChange={e => update('start_date', e.target.value)}/></label><label>{vi.endDate}<input type="date" value={filters.end_date || ''} onChange={e => update('end_date', e.target.value)}/></label></>}
    {resource === 'company-account-requests' && <label>{fieldLabel('source')}<select value={filters.source || ''} onChange={event => update('source', event.target.value)}><option value="">{vi.allData}</option>{['ONLINE', 'OFFLINE'].map(source => <option key={source} value={source}>{values[source]}</option>)}</select></label>}
    {resource === 'logs' && <><label>{fieldLabel('action_type')}<select value={filters.action_type || ''} onChange={event => update('action_type', event.target.value)}><option value="">{vi.allActions}</option>{['COMPANY_ACCOUNT_REGISTER', 'COMPANY_ACCOUNT_REVIEW', 'COMPANY_REQUEST_SUBMIT', 'COMPANY_REQUEST_REVIEW', 'ACCOUNT_CREATE', 'ACCOUNT_UPDATE', 'ACCOUNT_USERNAME_RENAME', 'COMPANY_STATUS_CHANGE', 'COMPANY_TAX_CORRECTION', 'PROFILE_SUBMIT', 'PROFILE_REVIEW', 'PROFESSIONAL_PROFILE_UPDATE', 'CREDENTIAL_REVERIFY', 'SCHEDULE_UPDATE', 'STAFFING_CATALOG_SEED', 'CREATE', 'UPDATE', 'LOGIN', 'LOGOUT', 'CONFIG_UPDATE', 'DEMO_SEED'].map(action => <option key={action} value={action}>{values[action]}</option>)}</select></label><label>{vi.startDate}<input type="date" value={filters.start_date || ''} onChange={event => update('start_date', event.target.value)}/></label><label>{vi.endDate}<input type="date" value={filters.end_date || ''} onChange={event => update('end_date', event.target.value)}/></label></>}
    {error && <ErrorPanel message={error}/>}
  </div>;
}

function ProfileReviewForm({ row, onSaved, resource = 'profile-requests' }: { row: Row; onSaved: () => void; resource?: string }) {
  const [note, setNote] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  async function review(decision: string) {
    if (!note.trim()) { setError(vi.reviewReason); return; }
    setBusy(true); setError('');
    try { await api(`/admin/${resource}/${row.id}`, { method: 'PUT', body: JSON.stringify({ decision, review_note: note }) }); onSaved(); }
    catch (err) { setError(err instanceof Error ? err.message : vi.error); }
    finally { setBusy(false); }
  }
  return <div className="profile-review-form"><label>{vi.reviewReason}<textarea value={note} maxLength={1000} onChange={event => setNote(event.target.value)}/></label>{error && <ErrorPanel message={error}/>}<div className="dialog-footer"><button className="danger-button" disabled={busy} onClick={() => void review('REJECTED')}>{vi.reject}</button><button className="primary-button" disabled={busy} onClick={() => void review('APPROVED')}>{vi.approve}</button></div></div>;
}


type RecordsProps = Parameters<typeof RecordList>[0];
export function AdminRecords(props: RecordsProps) {
  return ['registrations', 'company-requests'].includes(props.resource) ? <EnterpriseRegistrations {...props}/> : <RecordList {...props}/>;
}
function EnterpriseRegistrations(props: RecordsProps) {
  const [phase, setPhase] = useState(props.resource === 'company-requests' ? 'PENDING' : props.initialStatus || 'APPROVED');
  const resource = ['PENDING', 'REJECTED'].includes(phase) ? 'company-requests' : 'registrations';
  return <><div className="period-switch enterprise-phases" role="group" aria-label={enterprisePhaseText.filter}>{Object.entries(enterprisePhaseText.phases).map(([value, label]) => <button key={value} type="button" aria-pressed={phase === value} onClick={() => setPhase(value)}>{label}</button>)}</div><RecordList {...props} key={phase} resource={resource} initialStatus={phase} enterprise/></>;
}

