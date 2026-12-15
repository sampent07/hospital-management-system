import {EnterprisePackages} from './EnterprisePackages';
import {PatientVisits} from './PatientVisits';
import {AccountVerifiedChange} from '../components/AccountVerifiedChange';
import { useCallback, useEffect, useState } from 'react';
import { LogOut, UserRound } from 'lucide-react';
import type { AccountResponse, TokenResponse } from '../types/admin-api';
import { api } from '../utils/adminApi';
import { vi, values, labels, profilePageText as p } from '../utils/adminResources';
import { ErrorPanel, Loading, StatusBadge } from '../components/AdminUI';

export function AccountAccessTest({ session, onLogout }: { session: TokenResponse; onLogout: () => Promise<void> }) {
  const [account, setAccount] = useState<AccountResponse | null>(null);
  const [error, setError] = useState(''); const [loading, setLoading] = useState(true);
  const check = useCallback(async () => {
    setError('');
    try { setAccount(await api<AccountResponse>('/auth/me')); }
    catch (err) { setError(err instanceof Error ? err.message : vi.error); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void check(); window.addEventListener('focus', check); return () => window.removeEventListener('focus', check); }, [check]);
  return <div className="admin-root staff-profile-page"><header className="admin-header"><strong>{vi.brand} · {values[session.role]}</strong><button className="icon-button logout-button" aria-label={vi.logout} onClick={() => void onLogout()}><LogOut size={20}/></button></header><main className="panel staff-profile-panel"><UserRound size={28}/><h1>{p.information}</h1>{error && <ErrorPanel message={error} retry={check}/>} {loading ? <Loading/> : account && <><dl className="detail-list"><div><dt>{labels.full_name}</dt><dd>{account.full_name}</dd></div><div><dt>{vi.username}</dt><dd>{account.username}</dd></div><div><dt>{vi.accountId}</dt><dd>{account.public_code}</dd></div><div><dt>{labels.status}</dt><dd><StatusBadge value={account.status}/></dd></div></dl><button className="secondary-button" onClick={() => void check()}>{vi.refresh}</button></>}<AccountVerifiedChange onVerified={()=>void onLogout()}/><PatientVisits/><EnterprisePackages/></main></div>;
}
