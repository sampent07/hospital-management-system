import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { LogOut, Pencil, UserRound } from 'lucide-react';
import type { RecordPage, TokenResponse } from '../types/admin-api';
import { api } from '../utils/adminApi';
import { vi, labels, values, portalText as t, profilePageText as p, patientSignalText as signalText } from '../utils/adminResources';
import { ErrorPanel, Loading, StatusBadge } from '../components/AdminUI';
import { profileChanges } from '../utils/profileChanges';
import { displayValue, formatAdminTime } from '../utils/adminFormat';
import {StaffRoomQueue} from './StaffRoomQueue';

type Row = RecordPage['items'][number];
export function StaffProfile({ session, onLogout }: { session: TokenResponse; onLogout: () => Promise<void> }) {
  const [profile, setProfile] = useState<Row | null>(null);
  const [requests, setRequests] = useState<Row[]>([]);
  const [error, setError] = useState(''); const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false); const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false); const [page, setPage] = useState<'home' | 'profile'>('home');
  const [roomProof,setRoomProof]=useState<{pin:string;svg_base64:string}>();
  const pending = requests.some(row => row.status === 'PENDING');
  const fields = ['full_name', 'phone_number', 'email', ...(session.role === 'DOCTOR' ? ['specialty', 'license_number', 'degree_name'] : [])];
  const load = useCallback(async () => {
    setError('');
    try {
      const [info, history] = await Promise.all([api<Row>('/auth/profile'), api<Row[]>('/auth/profile-requests')]);
      setProfile(info); setRequests(history);
    } catch (err) { setError(err instanceof Error ? err.message : vi.error); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(()=>{const point=profile?.assigned_service_point_id;if(!point)return;let active=true;const refresh=()=>{void api<{pin:string;svg_base64:string}>(`/service-points/${point}/room-proof`).then(value=>{if(active)setRoomProof(value);}).catch(()=>{if(active)setRoomProof(undefined);});};refresh();window.addEventListener('focus',refresh);return()=>{active=false;window.removeEventListener('focus',refresh);};},[profile?.assigned_service_point_id]);
  useEffect(() => {
    const refresh = () => { void load(); };
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [load]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy || pending || !profile) return;
    const changes = profileChanges(new FormData(event.currentTarget), fields, profile);
    setBusy(true); setError(''); setNotice('');
    try {
      const request = await api<Row>('/auth/profile-requests', { method: 'POST', body: JSON.stringify(changes) });
      setRequests(current => [request, ...current]); setEditing(false); setNotice(p.submitted);
    } catch (err) { setError(err instanceof Error ? err.message : vi.error); }
    finally { setBusy(false); }
  }
  return <div className="admin-root staff-profile-page">
    <header className="admin-header"><strong>{vi.brand} · {values[session.role]}</strong><button className="icon-button logout-button" disabled={busy} aria-label={vi.logout} onClick={() => void onLogout()}><LogOut size={20}/></button></header>
    <main className="panel staff-profile-panel"><nav className="heading-actions" aria-label={p.information}><button className="secondary-button" onClick={() => setPage('home')} disabled={editing}>{p.home}</button><button className="secondary-button" onClick={() => setPage('profile')}>{p.information}</button></nav>
      <UserRound size={28}/><h1>{page === 'home' ? `${p.welcome}, ${session.full_name}` : p.information}</h1>
      {error && <ErrorPanel message={error} retry={load}/>} {notice && <p role="status" className="notice">{notice}</p>}
      {loading ? <Loading/> : profile && (page === 'home' ? <><p>{p.introduction}</p><p><strong>{String(profile.public_code || '')}</strong> · {values[session.role]}</p>{roomProof&&<section className="panel"><h2>{signalText.roomProofTitle}</h2><p>{signalText.roomPin}: <strong>{roomProof.pin}</strong></p><img src={`data:image/svg+xml;base64,${roomProof.svg_base64}`} alt={signalText.roomQr}/></section>}{typeof profile.assigned_service_point_id==='string'&&<StaffRoomQueue pointId={profile.assigned_service_point_id}/>}<button className="primary-button" onClick={() => setPage('profile')}>{p.information}</button></> : <>
        <dl className="detail-list">{['username', 'public_code', ...fields, 'assigned_service_point_id'].map(key => <div key={key}><dt>{labels[key] || key}</dt><dd>{displayValue(key, profile[`${key}_label`] || profile[key])}</dd></div>)}</dl>
        <div className="heading-actions"><button className="secondary-button" disabled={busy} onClick={() => void load()}>{vi.refresh}</button>{!editing && <button className="primary-button" disabled={pending || busy} onClick={() => { setEditing(true); setNotice(''); }}><Pencil size={16}/>{p.edit}</button>}</div>
        {pending && <p className="notice" role="status">{t.pending}</p>}
        {editing && <section><h2>{t.proposed}</h2><form onSubmit={submit}><div className="form-grid">{fields.map(key => <label className="form-field" key={key}>{labels[key]}<input name={key} type={key === 'email' ? 'email' : 'text'} defaultValue={String(profile[key] || '')} disabled={busy || pending} required={key === 'full_name'} maxLength={key === 'phone_number' ? 20 : key === 'license_number' ? 50 : key === 'degree_name' ? 150 : 100}/></label>)}</div><div className="heading-actions"><button className="secondary-button" type="button" disabled={busy} onClick={() => setEditing(false)}>{p.cancel}</button><button className="primary-button" disabled={busy || pending}>{busy ? vi.saving : vi.submitProfile}</button></div></form></section>}
        <h2>{t.history}</h2>{!requests.length && <p>{vi.noProfileRequests}</p>}{requests.map(row => <article key={String(row.id)} className="notice"><StatusBadge value={String(row.status)}/><p>{t.submitted}: {row.created_at ? formatAdminTime(String(row.created_at)) : vi.emptyValue}</p><dl className="detail-list">{Object.entries((row.changes || {}) as Row).map(([key, value]) => <div key={key}><dt>{labels[key] || key}</dt><dd>{displayValue(key, value)}</dd></div>)}</dl><p>{row.status === 'APPROVED' ? p.approved : row.status === 'REJECTED' ? p.rejected : vi.pendingHint}</p>{Boolean(row.review_note) && <p>{String(row.review_note)}</p>}{Boolean(row.reviewed_at) && <p>{t.reviewed}: {formatAdminTime(String(row.reviewed_at))}</p>}</article>)}
      </>)}
    </main>
  </div>;
}
