import { useState, type FormEvent } from 'react';
import { Activity, ArrowLeft, Building2, CheckCircle2, LoaderCircle, ShieldAlert, User } from 'lucide-react';
import type { AuthSession, DemoRegistration } from '../types/api';
import { ApiError, patientApi } from '../services/api';
import { vi } from '../i18n/vi';
import { formatFacilityTime } from '../utils/facilityTime';

interface AuthPageProps {
  onAuthenticated: (session: AuthSession) => void;
  facilityTimezone: string;
}

type Mode = 'login' | 'register' | 'verify';
type RegisterType = 'patient' | 'enterprise';

export function AuthPage({ onAuthenticated, facilityTimezone }: AuthPageProps) {
  const [mode, setMode] = useState<Mode>('login');
  const [registerType, setRegisterType] = useState<RegisterType>('patient');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [registration, setRegistration] = useState<DemoRegistration | null>(null);
  const [companySuccess, setCompanySuccess] = useState<{
    company_name: string;
    username: string;
    message: string;
  } | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const session = await patientApi.login(username, password);
      onAuthenticated(session);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : vi.networkIssue);
    } finally {
      setBusy(false);
    }
  }

  async function handleRegister(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email') ?? '').trim();
    if (!email) {
      setError('Vui lòng nhập email để nhận mã OTP.');
      return;
    }
    if (registerType === 'enterprise') {
      const taxCode = String(form.get('tax_code') ?? '').trim();
      if (!/^[0-9]{10}(?:-[0-9]{3})?$/.test(taxCode)) {
        setError('Mã số thuế phải gồm 10 chữ số hoặc 10 chữ số-3 chữ số chi nhánh.');
        return;
      }
    }
    setBusy(true);
    setError(null);
    try {
      if (registerType === 'enterprise') {
        const compValues: Record<string, string> = {
          username: String(form.get('username') ?? '').trim(),
          password: String(form.get('password') ?? '').trim(),
          full_name: String(form.get('full_name') ?? '').trim(),
          phone_number: String(form.get('phone_number') ?? '').trim(),
          company_name: String(form.get('company_name') ?? '').trim(),
          tax_code: String(form.get('tax_code') ?? '').trim(),
          company_address: String(form.get('company_address') ?? '').trim(),
        };
        compValues.email = email;

        const res = await patientApi.registerCompany(compValues);
        setCompanySuccess({
          company_name: res.company_name,
          username: res.username,
          message: res.message,
        });
        setRegistration({
          account_id: res.account_id,
          username: res.username,
          verification_required: res.verification_required,
          demo_verification_code: res.demo_verification_code,
          email: res.email,
          expires_at: res.expires_at,
        });
        setUsername(res.username);
        setPassword('');
        setCode(res.demo_verification_code ?? '');
        setMode('verify');
      } else {
        const values: Record<string, string> = {
          username: String(form.get('username') ?? ''),
          password: String(form.get('password') ?? ''),
          full_name: String(form.get('full_name') ?? ''),
          date_of_birth: String(form.get('date_of_birth') ?? ''),
          gender: String(form.get('gender') ?? 'OTHER'),
          marital_status: String(form.get('marital_status') ?? 'SINGLE'),
          phone_number: String(form.get('phone_number') ?? ''),
          address: String(form.get('address') ?? ''),
        };
        values.email = email;
        const response = await patientApi.register(values);
        setRegistration(response);
        setUsername(response.username);
        setPassword('');
        setCode(response.demo_verification_code ?? '');
        setMode('verify');
      }
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : reason instanceof Error ? reason.message : vi.networkIssue);
    } finally {
      setBusy(false);
    }
  }

  async function handleVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const session = await patientApi.verify(username, code);
      onAuthenticated(session);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : vi.networkIssue);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 px-4 py-8">
      <section className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl shadow-slate-200/70">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-600 text-white">
            <Activity aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-slate-900">{vi.appName}</h1>
            <p className="text-sm text-slate-500">{vi.patientPortal}</p>
          </div>
        </div>

        {mode === 'verify' ? (
          <form className="space-y-4" onSubmit={handleVerify}>
            <button type="button" onClick={() => { setCompanySuccess(null); setMode('register'); }} className="flex items-center gap-1 text-sm font-semibold text-blue-700">
              <ArrowLeft size={16} /> {vi.backToRegistration}
            </button>
            <div>
              <h2 className="text-lg font-bold text-slate-900">{vi.verify}</h2>
              <p className="mt-1 text-sm text-slate-600">
                {registration?.demo_verification_code
                  ? vi.demoCodeNote
                  : `Mã OTP đã được gửi đến ${registration?.email || 'email đã đăng ký'}. Nếu chưa thấy, hãy kiểm tra thư mục thư rác.`}
              </p>
              {companySuccess && (
                <p className="mt-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
                  Doanh nghiệp <strong>{companySuccess.company_name}</strong> đã đăng ký. Xác nhận mã này để kích hoạt tài khoản <strong>{companySuccess.username}</strong>.
                </p>
              )}
              {registration?.demo_verification_code && <p className="mt-2 rounded-xl bg-blue-50 p-3 text-sm text-blue-900">{vi.demoCode}: <strong>{registration.demo_verification_code}</strong></p>}
              <p className="mt-2 text-xs text-slate-500">{vi.demoCodeExpires} {registration ? formatFacilityTime(registration.expires_at, facilityTimezone) : ''}</p>
            </div>
            <label className="block text-sm font-medium text-slate-700">
              {vi.demoCode}
              <input value={code} onChange={(event) => setCode(event.target.value)} inputMode="numeric" maxLength={6} required className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3" />
            </label>
            {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
            <SubmitButton busy={busy} label={vi.verify} />
          </form>
        ) : mode === 'login' ? (
          <form className="space-y-4" onSubmit={handleLogin}>
            <h2 className="text-lg font-bold text-slate-900">{vi.login}</h2>
            <div className="rounded-2xl border border-blue-100 bg-blue-50/70 p-3 text-xs text-blue-900">
              <div className="flex items-center justify-between">
                <div>
                  <span className="block font-semibold">{vi.demoPatientAccount}</span>
                  <span className="text-[11px] text-blue-700">{vi.demoPasswordHint}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setUsername('patient');
                    setPassword('');
                    setError(null);
                  }}
                  className="rounded-lg bg-blue-600 px-2.5 py-1.5 font-bold text-white hover:bg-blue-700 shadow-sm transition"
                >
                  {vi.fillDemoUsername}
                </button>
              </div>
            </div>
            <Field label={vi.username} value={username} onChange={setUsername} autoComplete="username" />
            <Field label={vi.password} value={password} onChange={setPassword} type="password" autoComplete="current-password" />
            {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
            <SubmitButton busy={busy} label={vi.login} />
            <button type="button" onClick={() => { setMode('register'); setError(null); }} className="w-full py-2 text-sm font-semibold text-blue-700">{vi.register}</button>
          </form>
        ) : companySuccess ? (
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-blue-700">
              <ArrowLeft size={16} />
              <button type="button" onClick={() => { setCompanySuccess(null); setMode('login'); }}>
                {vi.backToLogin}
              </button>
            </div>
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 shrink-0 text-emerald-600" size={22} />
                <div className="space-y-2">
                  <h2 className="font-bold text-emerald-900">Đã gửi yêu cầu đăng ký doanh nghiệp</h2>
                  <p className="text-sm text-emerald-800">
                    Doanh nghiệp <strong>{companySuccess.company_name}</strong> đã được ghi nhận.
                    {` ${companySuccess.message}`}
                  </p>
                  <p className="text-xs text-emerald-800">
                    Tên đăng nhập: <strong>{companySuccess.username}</strong>. Tài khoản chỉ sử dụng được sau khi bệnh viện duyệt doanh nghiệp.
                  </p>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => { setCompanySuccess(null); setMode('login'); }}
              className="w-full rounded-xl bg-blue-600 px-4 py-3 font-bold text-white hover:bg-blue-700"
            >
              Về đăng nhập
            </button>
          </div>
        ) : (
          <form className="space-y-3" onSubmit={handleRegister}>
            <button type="button" onClick={() => { setMode('login'); setError(null); }} className="flex items-center gap-1 text-sm font-semibold text-blue-700">
              <ArrowLeft size={16} /> {vi.backToLogin}
            </button>
            <h2 className="text-lg font-bold text-slate-900">{vi.register}</h2>
            <div role="tablist" aria-label="Loại tài khoản đăng ký" className="grid grid-cols-2 rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                role="tab"
                aria-selected={registerType === 'patient'}
                onClick={() => { setRegisterType('patient'); setError(null); }}
                className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-semibold transition ${
                  registerType === 'patient' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'
                }`}
              >
                <User size={16} />
                Tài khoản cá nhân
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={registerType === 'enterprise'}
                onClick={() => { setRegisterType('enterprise'); setError(null); }}
                className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-semibold transition ${
                  registerType === 'enterprise' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'
                }`}
              >
                <Building2 size={16} />
                Doanh nghiệp
              </button>
            </div>

            {registerType === 'patient' ? (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <FormField name="username" label={vi.username} autoComplete="username" minLength={3} />
                  <FormField name="password" label={vi.password} type="password" autoComplete="new-password" minLength={8} />
                  <FormField name="full_name" label={vi.fullName} className="col-span-2" />
                  <FormField name="date_of_birth" label={vi.dateOfBirth} type="date" />
                  <FormField name="phone_number" label={vi.phone} type="tel" />
                  <SelectField name="gender" label={vi.gender} values={[["MALE", vi.male], ["FEMALE", vi.female], ["OTHER", vi.other]]} />
                  <SelectField name="marital_status" label={vi.maritalStatus} values={[["SINGLE", vi.single], ["MARRIED", vi.married], ["DIVORCED", vi.divorced]]} />
                  <FormField name="email" label="Email nhận mã OTP" type="email" className="col-span-2" required />
                  <FormField name="address" label={vi.address} className="col-span-2" />
                </div>
                <p className="text-xs text-slate-500">{vi.otpDeliveryNote}</p>
              </>
            ) : (
              <div className="space-y-4">
                <fieldset className="space-y-3 rounded-xl border border-slate-200 p-3">
                  <legend className="px-1 text-xs font-bold uppercase tracking-wide text-slate-700">
                    Thông tin doanh nghiệp
                  </legend>
                  <FormField name="company_name" label="Tên doanh nghiệp" />
                  <div className="grid grid-cols-2 gap-3">
                    <FormField name="tax_code" label="Mã số thuế (10 số)" minLength={10} maxLength={14} pattern="[0-9]{10}(-[0-9]{3})?" placeholder="0312345678" />
                    <FormField name="email" label="Email nhận mã OTP" type="email" required />
                  </div>
                  <FormField name="company_address" label="Địa chỉ trụ sở" />
                </fieldset>

                <fieldset className="space-y-3 rounded-xl border border-slate-200 p-3">
                  <legend className="px-1 text-xs font-bold uppercase tracking-wide text-slate-700">
                    Người đại diện
                  </legend>
                  <FormField name="full_name" label="Họ và tên người đại diện" />
                  <FormField name="phone_number" label="Số điện thoại liên hệ" type="tel" minLength={7} />
                </fieldset>

                <fieldset className="space-y-3 rounded-xl border border-slate-200 p-3">
                  <legend className="px-1 text-xs font-bold uppercase tracking-wide text-slate-700">
                    Tài khoản đăng nhập
                  </legend>
                  <FormField name="username" label={vi.username} autoComplete="username" minLength={3} />
                  <FormField name="password" label={vi.password} type="password" autoComplete="new-password" minLength={8} />
                </fieldset>
                <div className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
                  <ShieldAlert size={16} className="mt-0.5 shrink-0" />
                  <p>
                    Bệnh viện sẽ xem xét thông tin doanh nghiệp và điều kiện hợp tác. Tài khoản doanh nghiệp chỉ được kích hoạt sau khi yêu cầu được duyệt.
                  </p>
                </div>
              </div>
            )}
            {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
            <SubmitButton
              busy={busy}
              label={registerType === 'enterprise' ? 'Gửi yêu cầu đăng ký doanh nghiệp' : vi.register}
            />
          </form>
        )}
      </section>
    </main>
  );
}

function Field({ label, value, onChange, type = 'text', autoComplete }: {
  label: string; value: string; onChange: (value: string) => void; type?: string; autoComplete?: string;
}) {
  return <label className="block text-sm font-medium text-slate-700">{label}<input type={type} value={value} onChange={(event) => onChange(event.target.value)} autoComplete={autoComplete} required className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3" /></label>;
}

function FormField({ name, label, type = 'text', autoComplete, minLength, maxLength, pattern, placeholder, className = '', required }: {
  name: string; label: string; type?: string; autoComplete?: string; minLength?: number; maxLength?: number; pattern?: string; placeholder?: string; className?: string; required?: boolean;
}) {
  return <label className={`block text-xs font-medium text-slate-700 ${className}`}>{label}<input name={name} type={type} autoComplete={autoComplete} minLength={minLength} maxLength={maxLength} pattern={pattern} placeholder={placeholder} required={required ?? (name !== 'email' && name !== 'address')} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm" /></label>;
}

function SelectField({ name, label, values }: { name: string; label: string; values: [string, string][] }) {
  return <label className="block text-xs font-medium text-slate-700">{label}<select name={name} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm">{values.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></label>;
}

function SubmitButton({ busy, label }: { busy: boolean; label: string }) {
  return <button disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 font-bold text-white disabled:opacity-60">{busy && <LoaderCircle size={17} className="animate-spin" />}{busy ? vi.loading : label}</button>;
}
