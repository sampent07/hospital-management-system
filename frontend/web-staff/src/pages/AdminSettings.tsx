import { useCallback, useEffect, useState } from 'react';
import { LockKeyhole, Save, Settings2 } from 'lucide-react';
import { api } from '../utils/adminApi';
import { vi } from '../utils/adminResources';
import { fieldLabel } from '../utils/adminFormat';
import { Empty, ErrorPanel, Loading } from '../components/AdminUI';
import type { RecordPage } from '../types/admin-api';

export function AdminSettings() {
  const [settings, setSettings] = useState<RecordPage['items']>([]);
  const [loading, setLoading] = useState(true); const [error, setError] = useState('');
  const [notice, setNotice] = useState(''); const [busy, setBusy] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setSettings(await api<RecordPage['items']>('/admin/settings')); }
    catch (err) { setError(err instanceof Error ? err.message : vi.error); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  async function save(key: string, value: number) {
    setBusy(key); setError(''); setNotice('');
    try { await api(`/admin/settings/${key}`, { method: 'PUT', body: JSON.stringify({ value }) }); setNotice(vi.saved); }
    catch (err) { setError(err instanceof Error ? err.message : vi.error); }
    finally { setBusy(''); }
  }
  return <div className="settings-page">
    <div className="page-heading"><div><span className="eyebrow">{vi.groups.control}</span><h1>{vi.settings}</h1><p>{vi.settingsDesc}</p></div></div>
    {error && <ErrorPanel message={error} retry={load}/>}{notice && <div className="notice" role="status">{notice}</div>}
    {loading ? <Loading/> : !settings.length && !error ? <Empty/> : [true].map(editable => {
      const group = settings.filter(setting => Boolean(setting.editable) === editable);
      if (!group.length) return null;
      return <section className="settings-group" key={String(editable)}><h2>{editable ? vi.settingsEditable : vi.settingsLocked}</h2>{!editable && <p>{vi.settingsLockedHint}</p>}<div className={`panel settings-panel ${editable ? '' : 'settings-locked'}`}>{group.map(setting => <form className="setting-row" key={String(setting.key)} onSubmit={event => { event.preventDefault(); if (!editable || busy) return; const data = new FormData(event.currentTarget); void save(String(setting.key), Number(data.get('value'))); }}>
        <span className="setting-icon">{editable ? <Settings2 size={20}/> : <LockKeyhole size={20}/>}</span>
        <label htmlFor={String(setting.key)}><strong>{fieldLabel(String(setting.key))}</strong><small>{setting.pending ? vi.pendingDecision : vi.currentValue}</small></label>
        <input id={String(setting.key)} name="value" type="number" min="0.01" step={setting.key === 'OVERDUE_FACTOR' ? '0.01' : '1'} defaultValue={Number(setting.value)} disabled={!editable || Boolean(busy)} required/>
        {editable ? <button className="secondary-button" disabled={Boolean(busy)}><Save size={16}/>{busy === setting.key ? vi.saving : vi.save}</button> : <span className="scope-tag">{vi.readonly}</span>}
      </form>)}</div></section>;
    })}
  </div>;
}
