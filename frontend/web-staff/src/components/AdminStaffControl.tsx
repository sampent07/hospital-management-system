import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../session';
import { ServicePointQueueSummary } from '../types';

interface ProfileRequest { id: string; account_id: string; changes: Record<string, string>; status: string; created_at: string }
interface Staff { id: string; full_name: string; role: string; assigned_service_point_id?: string }
export function AdminStaffControl({ queues }: { queues: ServicePointQueueSummary[] }) {
  const [requests, setRequests] = useState<ProfileRequest[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setError(''); setLoading(true);
    try {
      const responses = await Promise.all([apiFetch('/api/v1/admin/profile-requests'), apiFetch('/api/v1/admin/accounts')]);
      if (responses.some(r => !r.ok)) throw new Error('Không thể tải yêu cầu hoặc danh sách nhân viên.');
      setRequests(await responses[0].json()); setStaff(await responses[1].json());
    } catch (e) { setError(e instanceof Error ? e.message : 'Lỗi tải dữ liệu.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(load, 0);
    return () => window.clearTimeout(timer);
  }, [load]);
  const mutate = async (url: string, method: string, body: object) => {
    setBusy(true); setError('');
    try {
      const response = await apiFetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (!response.ok) { const data = await response.json(); throw new Error(data.message || 'Không thể cập nhật.'); }
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Lỗi cập nhật.'); }
    finally { setBusy(false); }
  };
  return <section className="bg-white border rounded-xl p-5 space-y-5">
    <h2 className="font-bold">Duyệt hồ sơ và phân công bác sĩ</h2>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    <button onClick={load} disabled={busy || loading}>Tải lại</button>
    {loading ? <p>Đang tải…</p> : <>
      <h3 className="font-semibold">Yêu cầu thay đổi thông tin</h3>
      {requests.length === 0 && <p>Chưa có yêu cầu.</p>}
      {requests.map(r => <article key={r.id} className="border rounded p-3 space-y-2">
        <p>Tài khoản: {staff.find(s => s.id === r.account_id)?.full_name || r.account_id} — {r.status}</p>
        {Object.entries(r.changes).map(([key, value]) => <p key={key}>{key}: {value}</p>)}
        {r.status === 'PENDING' && <div className="flex gap-4">
          <button disabled={busy} onClick={() => mutate(`/api/v1/admin/profile-requests/${r.id}/decision`, 'POST', { approve: true })}>Duyệt</button>
          <button disabled={busy} onClick={() => mutate(`/api/v1/admin/profile-requests/${r.id}/decision`, 'POST', { approve: false })}>Từ chối</button>
        </div>}
      </article>)}
      <h3 className="font-semibold">Điểm dịch vụ của bác sĩ và thư ký</h3>
      {staff.filter(s => s.role === 'DOCTOR' || s.role === 'COORDINATOR').map(s => <label key={s.id} className="flex gap-4 items-center">
        {s.full_name}
        <select aria-label={`Phân công ${s.full_name}`} disabled={busy} value={s.assigned_service_point_id || ''}
          onChange={e => mutate(`/api/v1/admin/accounts/${s.id}/service-point`, 'PUT', { service_point_id: e.target.value })}>
          <option value="" disabled>Chưa phân công</option>
          {queues.map(q => <option key={q.servicePointId} value={q.servicePointId}>{q.servicePointName}</option>)}
        </select>
      </label>)}
    </>}
  </section>;
}
