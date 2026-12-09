import { useCallback, useEffect, useState } from 'react';
import { StaffWorkspace } from './App';
import { Account } from './types';
import { apiFetch, getAccessToken, setAccessToken } from './session';

async function loadAccount(): Promise<Account> {
  const response = await apiFetch('/api/v1/auth/me');
  if (!response.ok) throw new Error('Không thể tải hồ sơ nhân viên.');
  const profile = await response.json();
  if (!['DOCTOR', 'COORDINATOR', 'ADMIN'].includes(profile.role)) {
    throw new Error('Tài khoản không thuộc nhân viên.');
  }
  return {
    id: profile.id,
    username: profile.username,
    fullName: profile.full_name,
    actingDoctorId: profile.acting_doctor_id,
    actingDoctorName: profile.acting_doctor_name,
    authorizationId: profile.authorization_id,
    effectiveServicePointId: profile.effective_service_point_id,
    delegationExpiresAt: profile.delegation_expires_at,
    role: profile.role,
    assignedServicePointId: profile.assigned_service_point_id,
    employeeCode: profile.employee_code,
    phoneNumber: profile.phone_number,
    email: profile.email,
    specialty: profile.specialty,
    licenseNumber: profile.license_number,
  };
}

export function LoginApp() {
  const [account, setAccount] = useState<Account | null>(null);
  const [restoring, setRestoring] = useState(Boolean(getAccessToken()));
  const [restoreError, setRestoreError] = useState('');
  const [retry, setRetry] = useState(0);

  const returnToSharedLogin = useCallback(() => {
    setAccessToken(null);
    window.location.replace('/');
  }, []);

  useEffect(() => {
    window.addEventListener('session-expired', returnToSharedLogin);
    return () => window.removeEventListener('session-expired', returnToSharedLogin);
  }, [returnToSharedLogin]);

  useEffect(() => {
    if (!getAccessToken()) {
      window.location.replace('/');
      return;
    }
    let cancelled = false;
    void loadAccount()
      .then(profile => {
        if (!cancelled && getAccessToken()) {
          setAccount(profile);
          setRestoring(false);
          setRestoreError('');
        }
      })
      .catch(error => {
        if (cancelled) return;
        if (!getAccessToken()) {
          window.location.replace('/');
          return;
        }
        setRestoreError(error instanceof Error
          ? error.message
          : 'Chưa kết nối được máy chủ.');
        setRestoring(false);
      });
    return () => { cancelled = true; };
  }, [retry]);

  if (account) return <StaffWorkspace account={account} onLogout={returnToSharedLogin} />;
  if (restoring) return <main className="min-h-screen flex items-center justify-center p-6">
    <p role="status">Đang khôi phục phiên đăng nhập…</p>
  </main>;
  if (restoreError) return <main className="min-h-screen flex items-center justify-center p-6">
    <div className="space-y-4" role="alert">
      <p>{restoreError}</p>
      <button onClick={() => { setRestoreError(''); setRestoring(true); setRetry(value => value + 1); }}>
        Thử kết nối lại
      </button>
      <button onClick={returnToSharedLogin}>Về màn hình đăng nhập chung</button>
    </div>
  </main>;

  return null;
}
