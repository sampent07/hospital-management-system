import {PatientRegistration} from '../components/PatientRegistration';
import {verificationText} from '../utils/adminResources';
import { useState, type FormEvent } from 'react';
import { Activity, ArrowRight, ShieldCheck, HeartPulse, Building2, Eye, EyeOff, LockKeyhole, UserRound, Stethoscope, Users, CalendarCheck2 } from 'lucide-react';
import type { TokenResponse } from '../types/admin-api';
import { login } from '../utils/adminApi';
import { CompanyAccountRegistration } from '../components/CompanyAccountRegistration';
import { vi, companyAccountText } from '../utils/adminResources';

export function AdminLogin({ onLogin, notice = '' }: { onLogin: (session: TokenResponse) => void; notice?: string }) {
  const [patientOpen,setPatientOpen]=useState(false);
  const [companyOpen, setCompanyOpen] = useState(false);
  const [error, setError] = useState(notice);
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    setBusy(true); setError('');
    try { onLogin(await login(String(data.get('username')).trim(), String(data.get('password')))); }
    catch (err) { setError(err instanceof Error ? err.message : vi.error); }
    finally { setBusy(false); }
  }
  return <div className="admin-root login-page">{patientOpen&&<PatientRegistration onClose={()=>setPatientOpen(false)}/ >}{companyOpen && <CompanyAccountRegistration onClose={() => setCompanyOpen(false)}/>}
    <section className="login-story">
      <div className="brand"><span className="brand-icon"><Activity /></span><span>{vi.brand}<small>{vi.subtitle}</small></span></div>
      <div className="login-story-content">
        <span className="login-pill"><span/>{vi.loginEyebrow}</span>
        <h1>{vi.loginHeading}</h1><p>{vi.loginDescription}</p>
        <div className="hospital-scene" aria-hidden="true">
          <div className="scene-grid"/>
          <div className="hospital-building"><div className="hospital-cross">+</div><Building2 size={152} strokeWidth={1.1}/><span>{vi.loginHospital}</span></div>
          <div className="scene-card scene-card-team"><span className="scene-icon"><Users size={21}/></span><div><strong>{vi.loginTeam}</strong><small>{vi.loginTeamNote}</small></div><span className="scene-check">✓</span></div>
          <div className="scene-card scene-card-care"><span className="scene-icon"><HeartPulse size={22}/></span><div><strong>{vi.loginCare}</strong><small>{vi.loginCareNote}</small></div></div>
          <span className="scene-float"><Stethoscope size={28}/></span>
        </div>
        <div className="login-benefits"><span><ShieldCheck size={17}/>{vi.loginAccess}</span><span><CalendarCheck2 size={17}/>{vi.loginOrganize}</span></div>
      </div>
      <small className="login-story-foot">{vi.allData}</small>
    </section>
    <main className="login-main">
      <span className="login-portal"><ShieldCheck size={16}/>{vi.loginPortal}</span>
      <form onSubmit={submit} className="login-form" aria-busy={busy}>
        <span className="login-mark"><HeartPulse size={28}/></span>
        <span className="eyebrow">{vi.loginWelcome}</span>
        <h2>{vi.loginTitle}</h2><p>{vi.loginSubtitle}</p>
        <label htmlFor="admin-username">{vi.username}</label>
        <div className="login-input"><UserRound size={19} aria-hidden="true"/><input id="admin-username" name="username" placeholder={vi.usernamePlaceholder} autoComplete="username" required autoFocus maxLength={50} disabled={busy}/></div>
        <label htmlFor="admin-password">{vi.password}</label>
        <div className="login-input"><LockKeyhole size={18} aria-hidden="true"/><input id="admin-password" name="password" placeholder={vi.passwordPlaceholder} type={showPassword ? 'text' : 'password'} autoComplete="current-password" required disabled={busy} onKeyUp={event => setCapsLock(event.getModifierState('CapsLock'))} onBlur={() => setCapsLock(false)} aria-describedby={capsLock ? 'caps-warning' : undefined}/><button type="button" className="password-toggle" aria-label={showPassword ? vi.hidePassword : vi.showPassword} aria-pressed={showPassword} onClick={() => setShowPassword(current => !current)}>{showPassword ? <EyeOff size={19}/> : <Eye size={19}/>}</button></div>
        {capsLock && <p id="caps-warning" className="caps-warning" role="status">{vi.capsLock}</p>}
        {error && <div role="alert" className="form-error">{error}</div>}
        <button className="primary-button login-submit" disabled={busy}><span>{busy ? vi.loginBusy : vi.login}</span><ArrowRight size={19}/></button>
        <div className="login-hint"><ShieldCheck size={19}/><span>{vi.loginHint}</span></div>
        <button type="button" className="secondary-button" onClick={()=>setPatientOpen(true)}>{verificationText.patientRegister}</button><p className="login-support">{vi.loginSupport}</p><button type="button" className="secondary-button" onClick={() => setCompanyOpen(true)}>{companyAccountText.open}</button>
      </form>
      <footer className="login-footer">{vi.brand}<span>·</span>{vi.loginFooter}</footer>
    </main>
  </div>;
}
