import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { EligibilityRoom, RecordPage, ProfessionalProfileWrite } from '../types/admin-api';
import { api } from '../utils/adminApi';
import { staffingText as t, vi } from '../utils/adminResources';
import { displayValue, formatAdminTime } from '../utils/adminFormat';
import { Empty, ErrorPanel, Loading } from './AdminUI';

export function DoctorStaffingPanel({ doctorId }: { doctorId: string }) {
  const [credentials, setCredentials] = useState<ProfessionalProfileWrite | null>(null);
  const [catalog, setCatalog] = useState<Record<string, RecordPage['items']>>({});
  const [history, setHistory] = useState<RecordPage | null>(null); const [schedules, setSchedules] = useState<RecordPage | null>(null);
  const [page, setPage] = useState(1); const [schedulePage, setSchedulePage] = useState(1);
  const [rooms, setRooms] = useState<EligibilityRoom[]>([]); const [error, setError] = useState('');
  const [busy, setBusy] = useState(false); const [loading, setLoading] = useState(true); const [notice, setNotice] = useState('');
  const refresh = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [h, s, r, profile, options] = await Promise.all([
        api<RecordPage>(`/admin/doctors/${doctorId}/transfers?page=${page}`),
        api<RecordPage>(`/admin/doctors/${doctorId}/schedules?page=${schedulePage}`),
        api<EligibilityRoom[]>('/admin/doctor-eligibility', { method: 'POST', body: JSON.stringify({ doctor_id: doctorId }) }),
        api<ProfessionalProfileWrite>(`/admin/doctors/${doctorId}/professional-profile`),
        api<Record<string, RecordPage['items']>>('/admin/staffing-catalog'),
      ]); setCredentials(profile); setCatalog(options); setHistory(h); setSchedules(s); setRooms(r.filter(room => room.state === 'ELIGIBLE'));
    } catch (err) { setError(err instanceof Error ? err.message : t.error); }
    finally { setLoading(false); }
  }, [doctorId, page, schedulePage]);
  useEffect(() => { void refresh(); }, [refresh]);
  async function createSchedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget); setBusy(true); setError('');
    try {
      await api(`/admin/doctors/${doctorId}/schedules`, { method: 'POST', body: JSON.stringify({ service_point_id: form.get('point'), starts_at: new Date(String(form.get('start'))).toISOString(), ends_at: new Date(String(form.get('end'))).toISOString() }) });
      setNotice(t.saved); await refresh();
    } catch (err) { setError(err instanceof Error ? err.message : t.error); }
    finally { setBusy(false); }
  }
  async function closeSchedule(id: string, status: string) {
    setBusy(true); setError('');
    try { await api(`/admin/doctors/${doctorId}/schedules/${id}`, { method: 'PUT', body: JSON.stringify({ status }) }); setNotice(t.saved); await refresh(); }
    catch (err) { setError(err instanceof Error ? err.message : t.error); }
    finally { setBusy(false); }
  }
  return <section className="doctor-staffing-panel">{error && <ErrorPanel message={error} retry={refresh}/>} {notice && <p role="status">{notice}</p>}
    <h3>{t.title}</h3>{credentials?.degrees?.map(d => <article className="staffing-history-row" key={d.id}><strong>{String(catalog.degree_types?.find(r => r.id === d.degree_type_id)?.name || vi.emptyValue)} · {String(catalog.specialties?.find(r => r.id === d.specialty_id)?.name || vi.emptyValue)}</strong><p>{d.institution} · {d.graduation_year}</p><p>{t.diplomaNumber}: {d.diploma_number}</p><small>{d.verification_status === 'VERIFIED' ? t.verified : d.verification_status === 'REJECTED' ? t.rejected : t.pending}</small></article>)}{!loading && !credentials?.degrees?.length && <p>{vi.empty}</p>}
    <h3>{t.history}</h3>{loading ? <Loading/> : !history?.items.length ? <Empty/> : history.items.map(row => <article className="staffing-history-row" key={String(row.id)}><strong>{String(row.previous_point_name || vi.emptyValue)} → {String(row.new_point_name || vi.emptyValue)}</strong><p>{String(row.reason)}</p><small>{String(row.actor_name)} · {formatAdminTime(String(row.occurred_at))}</small></article>)}
    {history && history.total > history.page_size && <div className="pagination"><button type="button" disabled={loading || page === 1} onClick={() => setPage(p => p - 1)}>{vi.previous}</button><span>{page}</span><button type="button" disabled={loading || page * history.page_size >= history.total} onClick={() => setPage(p => p + 1)}>{vi.next}</button></div>}
    <h3>{t.schedules}</h3><p className="form-hint">{t.scheduleHint}</p>
    {schedules?.items.map(row => <article className="staffing-history-row" key={String(row.id)}><strong>{String(row.service_point_name)}</strong><p>{formatAdminTime(String(row.starts_at))} → {formatAdminTime(String(row.ends_at))}</p><span>{displayValue('status', row.status)}</span>{row.status === 'SCHEDULED' && <div className="heading-actions"><button type="button" className="secondary-button" disabled={busy} onClick={() => void closeSchedule(String(row.id), 'COMPLETED')}>{t.completeSchedule}</button><button type="button" className="danger-button" disabled={busy} onClick={() => void closeSchedule(String(row.id), 'CANCELLED')}>{t.cancelSchedule}</button></div>}</article>)}
    {!loading && !schedules?.items.length && <p>{vi.empty}</p>}
    {schedules && schedules.total > schedules.page_size && <div className="pagination"><button type="button" disabled={loading || schedulePage === 1} onClick={() => setSchedulePage(p => p - 1)}>{vi.previous}</button><span>{schedulePage}</span><button type="button" disabled={loading || schedulePage * schedules.page_size >= schedules.total} onClick={() => setSchedulePage(p => p + 1)}>{vi.next}</button></div>}
    <form onSubmit={createSchedule} className="schedule-form"><div className="form-grid"><label className="form-field">{t.newRoom}<select name="point" required><option value="">{t.choose}</option>{rooms.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label><label className="form-field">{t.start}<input name="start" required type="datetime-local"/></label><label className="form-field">{t.end}<input name="end" required type="datetime-local"/></label></div><button className="secondary-button" disabled={busy || loading || !rooms.length}>{t.addSchedule}</button></form>
  </section>;
}
