import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { RecordPage, RoomCoverage, AccountResponse } from '../types/admin-api';
import { api, loadOptions } from '../utils/adminApi';
import { coverageText, adminRevisionText as t, staffingText, vi, values } from '../utils/adminResources';
import { Empty, ErrorPanel, Loading } from './AdminUI';

type Row = RecordPage['items'][number];
export function RoomAssignment({ pointId, onChanged }: { pointId: string; onChanged: () => void }) {
  const [coverage, setCoverage] = useState<RoomCoverage | null>(null);
  const [role, setRole] = useState('DOCTOR');
  const [search, setSearch] = useState(''); const [draft, setDraft] = useState('');
  const [page, setPage] = useState(1); const [data, setData] = useState<RecordPage | null>(null);
  const [roster, setRoster] = useState<Row[]>([]); const [points, setPoints] = useState<Row[]>([]);
  const [selected, setSelected] = useState<Row | null>(null); const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(false);
  const [error, setError] = useState(''); const [notice, setNotice] = useState(''); const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(n => n + 1), []);
  useEffect(() => {
    const controller = new AbortController(); setLoading(true); setError('');
    const query = new URLSearchParams({ page: String(page), page_size: '12', search, status: 'ACTIVE', role, ...(role === 'DOCTOR' ? { service_point_id: pointId } : {}) });
    Promise.all([
      api<RecordPage>(`/admin/${role === 'DOCTOR' ? 'eligible-doctors' : 'staff-accounts'}?${query}`, { signal: controller.signal }),
      api<Row[]>(`/admin/service-points/${pointId}/staff`, { signal: controller.signal }),
      loadOptions('service-points'),
      api<RoomCoverage>(`/admin/service-points/${pointId}/coverage`, { signal: controller.signal }),
    ]).then(([candidates, staff, rooms, summary]) => { if (!controller.signal.aborted) { setData(candidates); setRoster(staff); setPoints(rooms); setCoverage(summary); } })
      .catch(err => { if (!controller.signal.aborted) { setData(null); setError(err instanceof Error ? err.message : vi.error); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [pointId, role, page, search, revision]);
  async function assign(event: FormEvent) {
    event.preventDefault(); if (!selected || busy) return; setBusy(true); setError('');
    try {
      const result = await api<AccountResponse>(`/admin/accounts/${selected.id}`, { method: 'PUT', body: JSON.stringify({ role: selected.role, status: 'ACTIVE', assigned_service_point_id: pointId, transfer_reason: reason.trim() }) });
      setSelected(null); setReason(''); setNotice([t.assignmentSaved, ...(result.staffing_warnings || [])].join("\n")); refresh(); onChanged();
    } catch (err) { setError(err instanceof Error ? err.message : vi.error); }
    finally { setBusy(false); }
  }
  const roomName = (id: unknown) => String(points.find(p => p.id === id)?.name || staffingText.unassigned);
  return <section className="room-assignment">
    {coverage && <div className="notice" role={coverage.staffing_warning ? "alert" : "status"}><div>{coverage.staffing_configured ? <><strong>{coverageText.slots}: {coverage.resource_count} · {coverageText.qualified}: {coverage.qualified_doctors}/{coverage.required_doctors}</strong>{coverage.staffing_warning && <p>{coverage.staffing_warning}</p>}</> : coverageText.unconfigured}</div></div>}
    <h3>{staffingText.roster}</h3><div className="assignment-roster">{roster.map(r => <span key={String(r.id)}><strong>{String(r.public_code)} · {String(r.full_name)}</strong><small>{values[String(r.role)]}</small></span>)}{!loading && !roster.length && <p>{vi.empty}</p>}</div>
    <h3>{t.assign}</h3><div className="period-switch" role="group" aria-label={t.assign}>{['DOCTOR', 'COORDINATOR'].map(value => <button type="button" key={value} disabled={busy} aria-pressed={role === value} onClick={() => { setRole(value); setSelected(null); setPage(1); setSearch(''); setDraft(''); }}>{value === 'DOCTOR' ? t.doctor : t.coordinator}</button>)}</div>
    <form className="search-field" onSubmit={e => { e.preventDefault(); setPage(1); setSearch(draft.trim()); }}><input aria-label={t.searchStaff} placeholder={t.searchStaff} value={draft} onChange={e => setDraft(e.target.value)}/><button className="text-button" disabled={busy}>{vi.apply}</button></form>
    {error && <ErrorPanel message={error} retry={refresh}/>} {notice && <p role="status">{notice}</p>}
    {loading ? <Loading/> : !data?.items.length ? <Empty filtered={Boolean(search)}/> : <div className="assignment-candidates">{data.items.map(row => <article key={String(row.id)}><div><strong>{String(row.public_code)} · {String(row.full_name)}</strong><small>{t.currentRoom}: {roomName(row.assigned_service_point_id)}</small></div><button type="button" className="secondary-button" disabled={busy || row.assigned_service_point_id === pointId} onClick={() => { setSelected(row); setReason(''); }}>{row.assigned_service_point_id === pointId ? vi.assignedDoctor : t.assign}</button></article>)}</div>}
    {data && data.total > data.page_size && <div className="pagination"><button type="button" disabled={busy || loading || page === 1} onClick={() => setPage(n => n - 1)}>{vi.previous}</button><span>{page} / {Math.ceil(data.total / data.page_size)}</span><button type="button" disabled={busy || loading || page * data.page_size >= data.total} onClick={() => setPage(n => n + 1)}>{vi.next}</button></div>}
    {selected && <form className="confirm-box" onSubmit={assign}><h4>{t.confirmAssignment}</h4><p>{String(selected.public_code)} · {String(selected.full_name)}</p><p>{roomName(selected.assigned_service_point_id)} → {roomName(pointId)}</p><label className="form-field">{staffingText.reason}<textarea autoFocus required minLength={3} maxLength={1000} value={reason} disabled={busy} onChange={e => setReason(e.target.value)}/></label><div className="heading-actions"><button className="primary-button" disabled={busy}>{busy ? vi.saving : vi.confirm}</button><button type="button" className="secondary-button" disabled={busy} onClick={() => setSelected(null)}>{vi.cancel}</button></div></form>}
  </section>;
}
