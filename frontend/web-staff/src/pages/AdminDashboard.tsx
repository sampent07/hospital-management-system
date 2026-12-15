import { dashboardChartText } from '../utils/adminResources';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowRight, Building2, CalendarDays, CheckCheck, Clock3, HeartPulse, RefreshCw, UserRoundCheck, Users } from 'lucide-react';
import type { DashboardResponse, RecordPage } from '../types/admin-api';
import { api, downloadReport, loadOptions, canOpenPage } from '../utils/adminApi';
import { vi, values, interactionText as t } from '../utils/adminResources';
import { formatAdminTime } from '../utils/adminFormat';
import { Empty, ErrorPanel, Loading, Modal } from '../components/AdminUI';
import { dashboardDate, dashboardNumber, VisitDistribution, VisitTrend } from '../components/AdminDashboardCharts';
import { AdminRecordTable } from '../components/AdminRecordTable';
import { AdminJourneyDetail } from '../components/AdminJourneyDetail';

export function AdminDashboard({ navigate, revision = 0, isConnected = false }: { navigate: (tab: string, filter?: string, point?: string) => void; token?: string; revision?: number; isConnected?: boolean }) {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [error, setError] = useState(''); const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({ query: 'days=7', selectedDate: '', point: '', status: '', page: 1 });
  const { query, point, selectedDate, status, page } = filters;
  const updateFilters = (next: Partial<typeof filters>) => setFilters(current => ({ ...current, ...next, page: next.page ?? 1 }));
  const [exporting, setExporting] = useState(false);
  const [points, setPoints] = useState<RecordPage['items']>([]);
  const [detail, setDetail] = useState<RecordPage['items'][number] | null>(null);
  const [detailError, setDetailError] = useState('');
  const detailRequest = useRef(0);
  async function showDetail(row: RecordPage['items'][number]) { const seq = ++detailRequest.current; setDetail({}); setDetailError(''); try { const result = await api<RecordPage['items'][number]>(`/admin/visits/${row.id}`); if (seq === detailRequest.current) setDetail(result); } catch (err) { if (seq === detailRequest.current) setDetailError(err instanceof Error ? err.message : vi.error); } }
  const [dates, setDates] = useState({ start: '', end: '' });
  const { current: request } = useRef({ sequence: 0 });
  const reportQuery = `${query}&${new URLSearchParams({ service_point_id: point, selected_date: selectedDate, status, page: String(page), page_size: '12' }).toString().replace(/(?:^|&)selected_date=(?=&|$)/, '')}`;
  const controller = useRef<AbortController | null>(null);
  const refresh = useCallback(async () => {
    const current = ++request.sequence;
    controller.current?.abort(); controller.current = new AbortController();
    setLoading(true); setError('');
    try { const result = await api<DashboardResponse>(`/admin/dashboard-stats?${reportQuery}`, { signal: controller.current.signal }); if (current === request.sequence) setData(result); }
    catch (err) { if (current === request.sequence) { setData(null); setError(err instanceof Error ? err.message : vi.error); } }
    finally { if (current === request.sequence) setLoading(false); }
  }, [reportQuery, request]);
  useEffect(() => {
    let active = true;
    loadOptions('service-points').then(rows => { if (active) setPoints(rows); }).catch(err => { if (active) setError(err instanceof Error ? err.message : vi.error); });
    return () => { active = false; };
  }, []);
  useEffect(() => { void refresh(); return () => { request.sequence++; controller.current?.abort(); }; }, [refresh, request, revision]);
  async function exportCsv() {
    setExporting(true);
    try { await downloadReport(reportQuery); } catch (err) { setError(err instanceof Error ? err.message : vi.error); }
    finally { setExporting(false); }
  }
  function preset(value: string) { updateFilters({ query: value, selectedDate: '' }); setDates({ start: '', end: '' }); }
  const pointName = point ? String(points.find(row => row.id === point)?.name || vi.servicePoint) : vi.allPoints;
  return <div className="overview-dashboard">
    <div className="page-heading"><div><span className="eyebrow">{vi.activityOverview}</span><h1>{vi.overview}</h1><p>{vi.overviewDesc}</p></div><div className="heading-actions"><button className="secondary-button" onClick={() => void refresh()} disabled={loading}><RefreshCw size={16} className={loading ? 'spin' : ''}/>{vi.refresh}</button><button className="primary-button" onClick={exportCsv} disabled={exporting || loading || !data?.total_visits}><ArrowDownToLine size={17}/>{vi.report}</button></div></div>
    <section className="dashboard-intro"><div className="intro-copy"><h2>{vi.dashboardGreeting}</h2><p>{vi.dashboardGreetingNote}</p><div className="intro-actions"><button onClick={() => navigate('visits')}>{vi.browseVisits}<ArrowRight size={14}/></button>{canOpenPage('exam-services') && <button onClick={() => navigate('exam-services')}>{vi.browseServices}<ArrowRight size={14}/></button>}</div></div><div className="intro-art" aria-hidden="true"><Building2 size={92} strokeWidth={1}/><span><HeartPulse size={24}/></span></div></section>
    <section className="report-controls" aria-label={vi.reportScope}>
      <div className="report-control-top"><div className="period-switch" role="group" aria-label={vi.period}>{[{ label: vi.today, value: 'days=1' }, { label: vi.lastWeek, value: 'days=7' }, { label: vi.lastMonth, value: 'days=30' }].map(item => <button key={item.value} type="button" aria-pressed={query === item.value} onClick={() => preset(item.value)}>{item.label}</button>)}</div><label className="point-select"><Building2 size={17}/><span className="sr-only">{vi.servicePoint}</span><select value={point} onChange={event => updateFilters({ point: event.target.value })}><option value="">{vi.allPoints}</option>{points.map(row => <option key={String(row.id)} value={String(row.id)}>{String(row.name)}</option>)}</select></label><label className="point-select"><span className="sr-only">{t.visitStatus}</span><select aria-label={t.visitStatus} value={status} onChange={e => updateFilters({ status: e.target.value })}><option value="">{t.allStatuses}</option>{['REGISTERED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'].map(value => <option key={value} value={value}>{values[value]}</option>)}</select></label><details className="custom-period"><summary><CalendarDays size={16}/>{vi.customPeriod}</summary><form onSubmit={event => { event.preventDefault(); if (dates.end < dates.start) { setError(vi.invalidDate); return; } updateFilters({ query: new URLSearchParams({ start_date: dates.start, end_date: dates.end }).toString(), selectedDate: '' }); }}><label>{vi.startDate}<input type="date" required value={dates.start} onChange={event => setDates({ ...dates, start: event.target.value })}/></label><label>{vi.endDate}<input type="date" required min={dates.start || undefined} value={dates.end} onChange={event => setDates({ ...dates, end: event.target.value })}/></label><button className="primary-button">{vi.apply}</button></form></details></div>
      <div className="report-context"><span><CalendarDays size={14}/>{data && !loading ? `${dashboardDate(data.start_date)} – ${dashboardDate(data.end_date)} · ${data.end_date.slice(0, 4)} / ${pointName}` : vi.loading}</span><span className={`live-indicator ${isConnected ? '' : 'disconnected'}`}><i/>{isConnected ? vi.live : vi.offline}</span></div>
    </section>
    {selectedDate && <div className="notice dashboard-selection" role="status"><strong>{t.selectedDay} {selectedDate.split('-').reverse().join('/')}</strong><button className="text-button" onClick={() => updateFilters({ selectedDate: '' })}>{t.clearDay}</button></div>}
    {error && <ErrorPanel message={error} retry={refresh}/>}
    {loading && <Loading/>}{data && <>
      <div className="overview-metrics" hidden={loading}>
        {[{ label: vi.totalVisits, value: data.total_visits, icon: Users, tone: 'teal', note: vi.selectedPeriod, unit: vi.visitUnit }, { label: vi.completedVisits, value: data.completed_visits, icon: CheckCheck, tone: 'blue', note: `${dashboardNumber(data.completion_rate)}% · ${vi.completionRate.toLowerCase()}`, unit: vi.visitUnit }, { label: vi.averageWait, value: data.avg_wait_minutes, icon: Clock3, tone: 'amber', note: vi.selectedPeriod, unit: vi.minute }, { label: vi.queueSummary, value: data.waiting_patients, icon: HeartPulse, tone: 'purple', note: `${vi.servingNow}: ${dashboardNumber(data.serving_patients)}`, unit: vi.personUnit }].map(metric => <article className={`overview-metric ${metric.tone}`} key={metric.label}><div className="overview-metric-top"><span>{metric.label}</span><span className="overview-metric-icon"><metric.icon size={19}/></span></div><div className="overview-metric-value"><strong>{metric.value === null ? '—' : dashboardNumber(metric.value)}</strong><span>{metric.value !== null && metric.unit}</span></div><p>{metric.value === null ? vi.noMetric : metric.note}</p></article>)}
      </div>
      <div className="dashboard-status-strip" hidden={loading}>{data.visit_statuses.map(row => <article key={row.status}><span>{values[row.status]}</span><strong>{dashboardNumber(row.count)}</strong></article>)}</div>
      <div className="overview-chart-grid">
        <section className="panel overview-trend"><div className="panel-heading"><div><h2>{vi.trend}</h2><p>{vi.trendDesc}</p></div><div className="overview-legend"><span><i/>{dashboardChartText.individual}</span><span><i style={{ background: "#9263b5" }}/>{dashboardChartText.enterprise}</span></div></div><VisitTrend data={data} selectedDate={selectedDate} onSelectDay={date => updateFilters({ query: new URLSearchParams({ start_date: data.start_date, end_date: data.end_date }).toString(), selectedDate: selectedDate === date ? '' : date })}/></section>
        <section className="panel overview-distribution"><div className="panel-heading"><div><h2>{vi.visitDistribution}</h2><p>{vi.distributionDesc}</p></div></div>{loading ? <Loading/> : <VisitDistribution data={data}/>}</section>
      </div>
      <div className="overview-operations-grid" hidden={loading}>
        <section className="panel overview-rooms"><div className="panel-heading"><div><h2>{vi.queueLoad}</h2><p>{vi.queueLoadDesc} {vi.busiestFirst}</p></div><span className="scope-tag">{vi.currentQueues}</span></div>{!data.queues.length ? <Empty/> : <div className="room-list">{[...data.queues].sort((a, b) => Number(b.is_full) - Number(a.is_full) || Number(b.waiting_count) - Number(a.waiting_count) || Number(b.in_progress_count) - Number(a.in_progress_count)).map(room => <article key={String(room.id)} className={`room-load ${room.is_full ? 'room-full' : ''}`}><div className="room-label"><span className="room-icon"><Building2 size={19}/></span><div><h3>{String(room.name)}</h3><small>{String(room.room_number || room.code)}</small></div><button className="icon-button" title={`${vi.inspectProgress} · ${room.name}`} aria-label={`${vi.inspectProgress} · ${room.name}`} onClick={() => navigate('visits', '', String(room.id))}><ArrowRight size={17}/></button></div><div className="room-capacity"><span>{vi.waiting}</span><strong>{String(room.waiting_count)}<small> / {String(room.queue_capacity)}</small></strong></div><div className="room-meter" role="meter" aria-label={`${vi.queueLoad} · ${room.name}`} aria-valuenow={Math.min(Number(room.waiting_count), Number(room.queue_capacity))} aria-valuemin={0} aria-valuemax={Number(room.queue_capacity)} aria-valuetext={`${room.waiting_count} / ${room.queue_capacity}`}><span style={{ width: `${Math.min(100, Number(room.occupancy_percent))}%` }}/></div><div className="room-detail"><span>{vi.inProgress}: <b>{String(room.in_progress_count)}</b></span><span>{vi.estimatedWait}: <b>{dashboardNumber(Math.ceil(Number(room.estimated_wait_seconds) / 60))} {vi.minute}</b></span></div><div className="room-period"><CheckCheck size={13}/><span>{vi.completedInPeriod}</span><strong>{String(room.completed_count ?? 0)}</strong></div>{Boolean(room.is_full) && <span className="room-full-note">{vi.full}</span>}</article>)}</div>}<div className="panel-footnote">{vi.sync} {formatAdminTime(data.generated_at)} · {vi.currentSnapshot}</div></section>
        <aside className="overview-side">
          {canOpenPage('profile-requests') && <section className="staff-review"><div className="staff-review-top"><span className="staff-review-icon"><UserRoundCheck size={24}/></span><span>{vi.attention}</span></div><strong>{dashboardNumber(data.pending_profile_changes)}</strong><h2>{data.pending_profile_changes ? vi.pendingHint : vi.noPending}</h2><button className="primary-button" onClick={() => navigate('profile-requests', data.pending_profile_changes ? 'PENDING' : '')}>{data.pending_profile_changes ? vi.review : vi.manageStaff}<ArrowRight size={16}/></button></section>}
          <section className="panel overview-summary"><h2>{vi.hospitalResources}</h2><dl><div><dt>{vi.staffActive}</dt><dd>{dashboardNumber(data.active_staff)}</dd></div><div><dt>{vi.fullPoints}</dt><dd>{dashboardNumber(data.full_points)} <small>/ {data.queues.length}</small></dd></div><div><dt>{vi.timeInFacility}</dt><dd>{data.avg_stay_minutes === null ? '—' : dashboardNumber(data.avg_stay_minutes)} <small>{vi.minute}</small></dd></div><div><dt>{vi.packageRegistrations}</dt><dd>{dashboardNumber(data.package_registrations)}</dd></div></dl><p>{vi.staffActive}: {vi.currentSnapshot.toLowerCase()}. {vi.timeInFacility}, {vi.packageRegistrations.toLowerCase()}: {vi.selectedPeriod.toLowerCase()}.</p></section>
        </aside>
      </div>
      {!loading && data.visits && <section className="panel dashboard-visits"><div className="panel-heading"><h2>{t.dashboardVisits}</h2><span>{data.visits.total} {vi.visitUnit}</span></div>{data.visits.items.length ? <AdminRecordTable resource="visits" rows={data.visits.items} accountId="" onDetail={row => void showDetail(row)} onEdit={() => undefined}/> : <p className="dashboard-empty">{selectedDate ? t.emptyDay : vi.empty}</p>}<div className="pagination"><button className="secondary-button" disabled={page <= 1} onClick={() => updateFilters({ page: page - 1 })}>{vi.previous}</button><span>{vi.page} {page} / {Math.max(1, Math.ceil(data.visits.total / data.visits.page_size))}</span><button className="secondary-button" disabled={page * data.visits.page_size >= data.visits.total} onClick={() => updateFilters({ page: page + 1 })}>{vi.next}</button></div></section>}
    </>}
    {detail && <Modal title={vi.inspectProgress} onClose={() => { detailRequest.current++; setDetail(null); }}><div className="dialog-body">{detailError ? <ErrorPanel message={detailError}/> : detail.visit ? <AdminJourneyDetail row={detail} decision={false}/> : <Loading/>}</div></Modal>}
  </div>;
}
