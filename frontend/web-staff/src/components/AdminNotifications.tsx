import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, X } from 'lucide-react';
import type { NotificationPage } from '../types/admin-api';
import { api } from '../utils/adminApi';
import { formatAdminTime } from '../utils/adminFormat';
import { interactionText as t, vi } from '../utils/adminResources';
import { ErrorPanel, Loading } from './AdminUI';

export function AdminNotifications({ revision, onReview, onCompanyReview, onCompanyAccountReview, onStaffingReview }: { revision: number; onReview: () => void; onCompanyReview?: () => void; onCompanyAccountReview?: () => void; onStaffingReview?: () => void }) {
  const [open, setOpen] = useState(false); const [data, setData] = useState<NotificationPage | null>(null);
  const [page, setPage] = useState(1); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const { current: request } = useRef({ sequence: 0 }); const root = useRef<HTMLDivElement>(null);
  const refresh = useCallback(async () => {
    const seq = ++request.sequence;
    try { const result = await api<NotificationPage>(`/admin/notifications?page=${page}&page_size=10`); if (seq === request.sequence) { setData(result); setError(''); } }
    catch (err) { if (seq === request.sequence) setError(err instanceof Error ? err.message : vi.error); }
  }, [page, request]);
  useEffect(() => { void refresh(); return () => { request.sequence++; }; }, [refresh, revision, request]);
  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); root.current?.querySelector('button')?.focus(); } };
    const outside = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('keydown', close); document.addEventListener('mousedown', outside);
    return () => { document.removeEventListener('keydown', close); document.removeEventListener('mousedown', outside); };
  }, [open]);
  async function read(id: string) {
    setBusy(true);
    try { await api(`/admin/notifications/${id}/read`, { method: 'PUT' }); await refresh(); }
    catch (err) { setError(err instanceof Error ? err.message : vi.error); }
    finally { setBusy(false); }
  }
  return <div className="admin-notifications" ref={root}><button className="icon-button notification-trigger" aria-label={`${t.notifications}${data?.unread_count ? `: ${data.unread_count} ${t.unread}` : ''}`} aria-expanded={open} aria-controls="admin-notifications-panel" onClick={() => setOpen(v => !v)}><Bell size={20}/>{Boolean(data?.unread_count) && <span className="notification-count">{data!.unread_count > 99 ? '99+' : data!.unread_count}</span>}</button>
    {open && <section className="notification-popover" id="admin-notifications-panel" aria-label={t.notifications}><header><strong>{t.notifications}</strong><button className="icon-button" aria-label={vi.close} onClick={() => setOpen(false)}><X size={18}/></button></header>{error ? <ErrorPanel message={error} retry={refresh}/> : !data ? <Loading/> : !data.items.length ? <p className="dashboard-empty">{t.noNotifications}</p> : <><div className="notification-list">{data.items.map(row => <article key={String(row.id)} className={row.is_read ? '' : 'unread'}><button type="button" className="notification-item" aria-label={String(row.content)} disabled={busy} onClick={() => { if (!row.is_read) void read(String(row.id)); setOpen(false); if (row.notification_type === 'STAFFING_SHORTAGE') onStaffingReview?.(); if (row.notification_type === 'PROFILE_REQUEST') onReview(); if (row.notification_type === 'COMPANY_REQUEST') onCompanyReview?.(); if (row.notification_type === 'COMPANY_ACCOUNT_REQUEST') onCompanyAccountReview?.(); }}><span>{String(row.content)}</span><time>{formatAdminTime(String(row.created_at))}</time></button></article>)}</div>{data.total > data.page_size && <div className="pagination"><button className="text-button" disabled={page <= 1} onClick={() => setPage(v => v - 1)}>{vi.previous}</button><span>{page}</span><button className="text-button" disabled={page * data.page_size >= data.total} onClick={() => setPage(v => v + 1)}>{vi.next}</button></div>}</>}</section>}
  </div>;
}
