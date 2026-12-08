import { useEffect, useState } from 'react';
import { StaffWorkspace } from './App';
import { Account } from './types';
import { apiFetch, getAccessToken, setAccessToken } from './session';

async function loadAccount(): Promise<Account> {
  const response = await apiFetch('/api/v1/auth/me');
  if (!response.ok) throw new Error('Không thể tải hồ sơ nhân viên.');
  const profile = await response.json();
  if (!['DOCTOR', 'COORDINATOR', 'ADMIN'].includes(profile.role)) throw new Error('Tài khoản không thuộc nhân viên.');
  return { id: profile.id, username: profile.username, fullName: profile.full_name,
    actingDoctorId: profile.acting_doctor_id, actingDoctorName: profile.acting_doctor_name,
    authorizationId: profile.authorization_id, effectiveServicePointId: profile.effective_service_point_id,
    delegationExpiresAt: profile.delegation_expires_at,
    role: profile.role, assignedServicePointId: profile.assigned_service_point_id,
    employeeCode: profile.employee_code, phoneNumber: profile.phone_number,
    email: profile.email, specialty: profile.specialty, licenseNumber: profile.license_number };
}

export function LoginApp() {
  const [account, setAccount] = useState<Account | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [restoring, setRestoring] = useState(Boolean(getAccessToken()));
  const [restoreError, setRestoreError] = useState('');
  const [retry, setRetry] = useState(0);
  const logout = () => { setAccessToken(null); setAccount(null); setPassword(''); setRestoring(false); setRestoreError(''); };
  useEffect(() => {
    window.addEventListener('session-expired', logout);
    return () => window.removeEventListener('session-expired', logout);
  }, []);
  useEffect(() => {
    if (!getAccessToken()) return;
    let cancelled = false;
    void loadAccount().then(profile => {
      if (!cancelled && getAccessToken()) { setAccount(profile); setRestoring(false); }
    }).catch(() => {
      if (!cancelled) {
        if (getAccessToken()) setRestoreError('Chưa kết nối được máy chủ. Phiên đăng nhập vẫn được giữ.');
        else setRestoring(false);
      }
    });
    return () => { cancelled = true; };
  }, [retry]);
  const login = async (loginUsername: string, loginPassword: string) => {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const response = await apiFetch('/api/v1/auth/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: loginUsername, password: loginPassword }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Đăng nhập thất bại.');
      if (!['DOCTOR', 'COORDINATOR', 'ADMIN'].includes(data.role)) throw new Error('Tài khoản không thuộc nhân viên.');
      setAccessToken(data.access_token);
      const profile = await loadAccount();
      setPassword('');
      setAccount(profile);
    } catch (err) {
      setAccessToken(null); setError(err instanceof Error ? err.message : 'Đăng nhập thất bại.');
    } finally { setBusy(false); }
  };
  if (account) return <StaffWorkspace account={account} onLogout={logout} />;
  if (restoring) return <main className="min-h-screen flex items-center justify-center p-6"><div className="space-y-4">
    <p role="status">{restoreError || 'Đang khôi phục phiên đăng nhập…'}</p>
    {restoreError && <>
      <button onClick={() => { setRestoreError(''); setRetry(value => value + 1); }}>Thử kết nối lại</button>
      <button onClick={() => { logout(); setRestoring(false); }}>Đăng xuất</button>
    </>}
  </div></main>;
  return <main className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
    <form onSubmit={event => { event.preventDefault(); void login(username, password); }} className="bg-white rounded-2xl shadow-lg p-8 w-full max-w-md space-y-5">
      <h1 className="text-2xl font-bold">Đăng nhập nhân viên</h1>
      <p>Bác sĩ và Thư ký sử dụng tài khoản cá nhân được Admin kích hoạt.</p>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <label className="block">Tên đăng nhập<input required autoComplete="username" className="block w-full border rounded p-3" value={username} onChange={e => setUsername(e.target.value)} /></label>
      <label className="block">Mật khẩu<input required type="password" autoComplete="current-password" className="block w-full border rounded p-3" value={password} onChange={e => setPassword(e.target.value)} /></label>
      <button disabled={busy} className="w-full bg-blue-700 text-white rounded p-3 disabled:opacity-50">{busy ? 'Đang đăng nhập…' : 'Đăng nhập'}</button>
      <div className="border-t pt-4 grid grid-cols-1 sm:grid-cols-3 gap-2" aria-label="Demo">
        <button type="button" disabled={busy} onClick={() => void login('doctor', 'doctor')} className="border border-emerald-300 rounded-lg p-3 text-sm text-emerald-800 hover:bg-emerald-50 disabled:opacity-50">Demo Doctor</button>
        <button type="button" disabled={busy} onClick={() => void login('coordinator', 'coord')} className="border border-blue-300 rounded-lg p-3 text-sm text-blue-800 hover:bg-blue-50 disabled:opacity-50">Demo Coordinator</button>
        <button type="button" disabled={busy} onClick={() => void login('admin', 'admin')} className="border border-violet-300 rounded-lg p-3 text-sm text-violet-800 hover:bg-violet-50 disabled:opacity-50">Demo Admin</button>
      </div>
    </form>
  </main>;
}
