import { useEffect, useRef, useState } from 'react';
import { Activity, ArrowUpRight, Building2, ChevronRight, ClipboardList, FileClock, LayoutDashboard, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Search, Network, Package, Settings2, ShieldCheck, Stethoscope, Users, Waypoints, X } from 'lucide-react';
import type { TokenResponse } from './types/admin-api';
import { api, setAdminSession, clearOptionCache } from './utils/adminApi';
import { resources, vi, values, profilePageText } from './utils/adminResources';
import { CompanyHome } from './pages/CompanyHome';
import { StaffProfile } from './pages/StaffProfile';
import { AccountAccessTest } from './pages/AccountAccessTest';
import { setAccessToken } from './session';
import { AdminLogin } from './pages/AdminLogin';
import { AdminDashboard } from './pages/AdminDashboard';
import { ManagementOverview, SystemWorkspace } from './pages/ManagementDashboard';
import { AdminRecords } from './pages/AdminRecords';
import { ConstraintsWorkspace } from './pages/ConstraintsWorkspace';
import { AdminSettings } from './pages/AdminSettings';
import { AdminNavigationSearch } from './components/AdminNavigationSearch';
import { AdminNotifications } from './components/AdminNotifications';
import { useWebSocket } from './hooks/useWebSocket';
import './admin.css';
import './admin-polish.css';

const companyPages = ['companies', 'company-account-requests', 'registrations', 'company-requests'];
const roleResources: Record<string, string[]> = {
  ADMIN: Object.keys(resources),
  SYSTEM_ADMIN: ['patient-accounts', 'service-points', 'constraints', 'companies', 'logs', 'settings'],
  HOSPITAL_MANAGER: ['accounts', 'profile-requests', 'service-points', 'exam-services', 'package-tiers', 'packages', 'constraints', 'companies', 'company-account-requests', 'registrations', 'company-requests', 'visits'],
};
const icons: Record<string, typeof Users> = { accounts: Users, 'service-points': Building2, 'exam-services': Stethoscope, packages: Package, 'package-tiers': Package, 'patient-accounts': Users, 'profile-requests': ShieldCheck, 'company-requests': Building2, 'company-account-requests': ShieldCheck, 'company-accounts': Building2, companies: Building2, registrations: ClipboardList, constraints: Network, visits: Waypoints, logs: FileClock, decisions: ShieldCheck };
export function AdminApp() {
  const [session, setSession] = useState<TokenResponse | null>(null); const [tab, setTab] = useState('dashboard'); const [menu, setMenu] = useState(false);
  const [revision, setRevision] = useState(0);
  const connectedOnce = useRef(false);
  const { isConnected } = useWebSocket(() => { clearOptionCache(); setRevision(v => v + 1); }, session?.access_token, () => { clearOptionCache(); if (connectedOnce.current) setRevision(v => v + 1); connectedOnce.current = true; }, ['ADMIN', 'SYSTEM_ADMIN', 'HOSPITAL_MANAGER'].includes(session?.role || ''));
  useEffect(() => { window.addEventListener('focus', clearOptionCache); return () => window.removeEventListener('focus', clearOptionCache); }, []);
  const [collapsed, setCollapsed] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (['ADMIN', 'SYSTEM_ADMIN', 'HOSPITAL_MANAGER'].includes(session?.role || '') && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && !document.querySelector('dialog[open]')) { event.preventDefault(); setSearchOpen(true); }
    }
    document.addEventListener('keydown', shortcut);
    return () => document.removeEventListener('keydown', shortcut);
  }, [session]);
  const [loginNotice, setLoginNotice] = useState('');
  const [recordFilter, setRecordFilter] = useState('');
  useEffect(() => {
    if (!menu) return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setMenu(false); };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [menu]);
  function clearSession() { connectedOnce.current = false; setAccessToken(''); setAdminSession(''); setSession(null); setSearchOpen(false); }
  async function logout() { try { await api('/auth/logout', { method: 'POST' }); } catch { setLoginNotice(vi.logoutLocalOnly); } finally { clearSession(); } }
  const [recordPoint, setRecordPoint] = useState('');
  function navigate(next: string, filter = '', point = '') { setRecordPoint(point); setRecordFilter(filter); setTab(next === "company-accounts" ? "companies" : next); setMenu(false); document.getElementById('admin-main')?.focus(); }
  if (!session) return <AdminLogin notice={loginNotice} onLogin={value => {
    setLoginNotice('');
    if (value.role === 'DOCTOR' || value.role === 'COORDINATOR') setAccessToken(value.access_token);
    setTab('dashboard');
    setAdminSession(value.access_token, () => { setLoginNotice(value.role === 'ADMIN' ? vi.expired : profilePageText.expired); clearSession(); });
    setSession(value);
  }}/ >;
  if (session.role === 'DOCTOR' || session.role === 'COORDINATOR') return <StaffProfile session={session} onLogout={logout}/>;
  if (session.role === 'COMPANY') return <CompanyHome onLogout={logout}/>;
  if (session.role === 'PATIENT') return <AccountAccessTest session={session} onLogout={logout}/>;
  const allowedResources = roleResources[session.role] || [];
  const allowedCompanyPages = companyPages.filter(key => allowedResources.includes(key));
  const title = tab === 'dashboard' ? vi.dashboard : tab === 'settings' ? vi.settings : resources[tab].title;
  const roleTitle = session.role === 'SYSTEM_ADMIN' ? 'Quản trị hệ thống' : session.role === 'HOSPITAL_MANAGER' ? 'Ban Điều Hành' : vi.admin;
  return <div className={`admin-root admin-layout ${collapsed ? 'sidebar-collapsed' : ''}`}><a className="skip-link" href="#admin-main">{vi.skip}</a>{menu && <button className="nav-backdrop" aria-label={vi.close} onClick={() => setMenu(false)}/>}<aside id="admin-sidebar" className={`admin-sidebar ${menu ? 'open' : ''}`}><a className="brand" href="#" onClick={event => { event.preventDefault(); navigate('dashboard'); }}><span className="brand-icon"><Activity size={25}/></span><span>{vi.brand}<small>{roleTitle}</small></span></a><button className="mobile-close icon-button" aria-label={vi.close} onClick={() => setMenu(false)}><X size={20}/></button><nav aria-label={vi.mainNav}>{(['overview', 'management', 'control'] as const).map(group => <div className="nav-group" key={group}><p>{vi.groups[group]}</p>{group === 'overview' && <button className={tab === 'dashboard' ? 'nav-link selected' : 'nav-link'} aria-current={tab === 'dashboard' ? 'page' : undefined} title={vi.dashboard} onClick={() => navigate('dashboard')}><LayoutDashboard size={19}/><span>{vi.dashboard}</span></button>}{Object.entries(resources).filter(([key, spec]) => spec.group === group && allowedResources.includes(key) && !companyPages.includes(key) && key !== 'company-accounts').map(([key, spec]) => { const Icon = icons[key]; return <button key={key} className={tab === key ? 'nav-link selected' : 'nav-link'} aria-current={tab === key ? 'page' : undefined} title={spec.title} onClick={() => navigate(key)}><Icon size={18}/><span>{spec.title}</span>{tab === key && <ChevronRight size={14}/>}</button>; })}{group === 'management' && allowedCompanyPages.length > 0 && <details className="company-nav" open={allowedCompanyPages.includes(tab) || undefined}><summary className="nav-link"><Building2 size={18}/><span>{values.COMPANY}</span><ChevronRight size={14}/></summary><div>{allowedCompanyPages.map(key => <button key={key} className={tab === key ? 'nav-link selected' : 'nav-link'} aria-current={tab === key ? 'page' : undefined} title={resources[key].title} onClick={() => navigate(key)}><span>{resources[key].title}</span></button>)}</div></details>}{group === 'control' && allowedResources.includes('settings') && <button className={tab === 'settings' ? 'nav-link selected' : 'nav-link'} title={vi.settings} onClick={() => navigate('settings')}><Settings2 size={18}/><span>{vi.settings}</span></button>}</div>)}</nav><button className="sidebar-collapse" aria-label={collapsed ? vi.expandNav : vi.collapseNav} title={collapsed ? vi.expandNav : vi.collapseNav} onClick={() => setCollapsed(value => !value)}>{collapsed ? <PanelLeftOpen size={19}/> : <PanelLeftClose size={19}/>}<span>{vi.collapseNav}</span></button><div className="sidebar-foot"><span className="sidebar-foot-icon"><HeartIcon/></span><div><strong>{vi.brand}</strong><small>{vi.allData}</small></div><ArrowUpRight size={16}/></div></aside><div className="admin-workspace"><header className="admin-header"><div className="breadcrumb"><button className="icon-button mobile-menu" aria-label={vi.menu} aria-expanded={menu} aria-controls="admin-sidebar" onClick={() => setMenu(true)}><Menu size={22}/></button><span>{roleTitle}</span><ChevronRight size={14}/><strong>{title}</strong></div><div className="header-right"><button className="workspace-search" onClick={() => setSearchOpen(true)} aria-label={vi.quickNavigation}><Search size={17}/><span>{vi.quickNavigation}</span><kbd>Ctrl K</kbd></button><AdminNotifications key={session.account_id} revision={revision} onReview={() => navigate('profile-requests', 'PENDING')} onCompanyReview={() => navigate('company-requests', 'PENDING')} onCompanyAccountReview={() => navigate('company-account-requests', 'PENDING')} onStaffingReview={() => navigate('service-points')}/><span className="header-status"><span/>{vi.connection}</span><div className="header-divider"/><div className="user-avatar">{session.full_name.slice(0, 1).toUpperCase()}</div><div className="user-name"><strong>{session.full_name}</strong><small>{roleTitle}</small></div><button className="icon-button logout-button" aria-label={vi.logout} title={vi.logout} onClick={logout}><LogOut size={18}/></button></div></header><main id="admin-main" className="admin-content" tabIndex={-1}>{tab === 'dashboard' ? session.role === 'SYSTEM_ADMIN' ? <SystemWorkspace onNavigate={navigate} isConnected={isConnected}/> : session.role === 'HOSPITAL_MANAGER' ? <ManagementOverview navigate={navigate} revision={revision} isConnected={isConnected}/> : <AdminDashboard navigate={navigate} revision={revision} isConnected={isConnected}/> : tab === 'settings' ? <AdminSettings/> : tab === 'constraints' ? <ConstraintsWorkspace role={session.role} accountId={session.account_id} revision={revision}/> : <AdminRecords key={`${tab}-${recordFilter}-${recordPoint}`} readOnly={session.role === 'SYSTEM_ADMIN' && ['service-points', 'companies'].includes(tab)} resource={tab} revision={revision} accountId={session.account_id} initialStatus={recordFilter} initialPoint={recordPoint} onNavigate={(next, point) => navigate(next, next === 'accounts' ? 'ACTIVE' : '', point)}/>}{searchOpen && <AdminNavigationSearch allowedResourceKeys={allowedResources} includeSettings={allowedResources.includes('settings')} onClose={() => setSearchOpen(false)} onNavigate={navigate}/>}<footer className="admin-footer"><span>{vi.brand} · {vi.subtitle}</span><span><ShieldCheck size={14}/>{vi.admin}</span></footer></main></div></div>;
}
function HeartIcon() { return <Activity size={18}/>; }


