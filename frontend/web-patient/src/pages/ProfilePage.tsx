import { useEffect, useState, type FormEvent } from 'react';
import { Save, User, ShieldCheck, Phone, Calendar, CreditCard } from 'lucide-react';
import { patientApi } from '../services/api';
import type { PatientProfile, CompanySummary } from '../types/api';
import { vi } from '../i18n/vi';
import { ErrorState, LoadingState } from '../components/PageState';
import { FeedbackModal } from '../components/FeedbackModal';
import { CompanyMembershipCard } from '../components/CompanyMembershipCard';
import { CompanyManagementPortal } from '../components/CompanyManagementPortal';

export function ProfilePage({ token }: { token: string }) {
  const [profile, setProfile] = useState<PatientProfile | null>(null);
  const [managedCompany, setManagedCompany] = useState<CompanySummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const [singleProfile, company] = await Promise.all([
        patientApi.profile(token),
        patientApi.managedCompany(token).catch(() => null),
      ]);
      setProfile(singleProfile);
      setManagedCompany(company);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : vi.networkIssue);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [token]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile) return;
    const form = new FormData(event.currentTarget);
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await patientApi.updateProfile(token, {
        full_name: String(form.get('full_name') ?? ''),
        date_of_birth: String(form.get('date_of_birth') ?? ''),
        gender: String(form.get('gender') ?? 'OTHER') as PatientProfile['gender'],
        marital_status: String(form.get('marital_status') ?? 'SINGLE') as NonNullable<PatientProfile['marital_status']>,
        phone_number: String(form.get('phone_number') ?? ''),
        email: String(form.get('email') ?? '') || null,
        address: String(form.get('address') ?? '') || null,
        id_card_number: String(form.get('id_card_number') ?? '') || null,
      });
      setProfile(updated);
      setNotice('Đã cập nhật thông tin hồ sơ gốc thành công!');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : vi.networkIssue);
    } finally {
      setSaving(false);
    }
  }

  function handleProfileUpdated(updated: PatientProfile) {
    setProfile(updated);
  }

  if (loading) return <LoadingState />;
  if (error && !profile) return <ErrorState message={error} onRetry={() => void load()} />;
  if (!profile) return null;

  return (
    <section className="space-y-4">
      {/* TIÊU ĐỀ TRANG HỒ SƠ CHÍNH CHỦ */}
      <PageTitle title={vi.navProfile} subtitle="Thông tin cá nhân và hồ sơ gốc của chủ tài khoản" />

      <FeedbackModal
        error={error}
        notice={notice}
        onClearError={() => setError(null)}
        onClearNotice={() => setNotice(null)}
      />

      {/* CARD TÓM TẮT ĐỊNH DANH HỒ SƠ GỐC CỦA CHỦ TÀI KHOẢN */}
      <div className="surface-card p-5 space-y-4 border border-blue-100 bg-gradient-to-br from-white to-blue-50/40 shadow-xs">
        <div className="flex items-start gap-4">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-blue-600 text-white shadow-md">
            <User size={28} />
          </span>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base font-extrabold text-slate-900 tracking-tight">
                {profile.full_name}
              </h3>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 border border-emerald-200">
                <ShieldCheck size={12} />
                Hồ sơ gốc chính chủ
              </span>
            </div>

            <p className="text-xs text-slate-500 font-mono font-bold">
              Mã người bệnh: <span className="text-blue-700">{profile.patient_code}</span>
            </p>

            <div className="flex items-center gap-4 text-xs text-slate-600 pt-1 flex-wrap">
              <span className="inline-flex items-center gap-1">
                <Phone size={13} className="text-slate-400" />
                {profile.phone_number}
              </span>
              <span className="inline-flex items-center gap-1">
                <Calendar size={13} className="text-slate-400" />
                {profile.date_of_birth}
              </span>
              {profile.id_card_number && (
                <span className="inline-flex items-center gap-1">
                  <CreditCard size={13} className="text-slate-400" />
                  CCCD: {profile.id_card_number}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* CỔNG QUẢN LÝ DOANH NGHIỆP (Nếu tài khoản đại diện cho Doanh nghiệp) */}
      {managedCompany && (
        <CompanyManagementPortal
          token={token}
          company={managedCompany}
          onRefresh={() => void load()}
        />
      )}

      {/* THÔNG TIN DOANH NGHIỆP LIÊN KẾT & QUYỀN CHIA SẺ SỨC KHỎE */}
      <CompanyMembershipCard
        token={token}
        profile={profile}
        onProfileUpdated={handleProfileUpdated}
      />

      {/* FORM CHỈNH SỬA THÔNG TIN CHI TIẾT HỒ SƠ GỐC */}
      <form onSubmit={save} className="surface-card grid gap-4 p-5 sm:grid-cols-2">
        <div className="sm:col-span-2 border-b border-slate-100 pb-2">
          <h3 className="text-sm font-bold text-slate-900">Chi tiết thông tin cá nhân</h3>
          <p className="text-[11px] text-slate-500">Chỉnh sửa họ tên, thông tin liên lạc và giấy tờ tùy thân của hồ sơ gốc</p>
        </div>

        <Input name="full_name" label={vi.fullName} defaultValue={profile.full_name} required />
        <Input name="date_of_birth" label={vi.dateOfBirth} type="date" defaultValue={profile.date_of_birth} required />
        <Select name="gender" label={vi.gender} defaultValue={profile.gender} options={[["MALE", vi.male], ["FEMALE", vi.female], ["OTHER", vi.other]]} />
        <Select name="marital_status" label={vi.maritalStatus} defaultValue={profile.marital_status ?? 'SINGLE'} options={[["SINGLE", vi.single], ["MARRIED", vi.married], ["DIVORCED", vi.divorced]]} />
        <Input name="phone_number" label={vi.phone} defaultValue={profile.phone_number} required />
        <Input name="email" label={vi.email} type="email" defaultValue={profile.email ?? ''} />
        <Input name="address" label={vi.address} defaultValue={profile.address ?? ''} className="sm:col-span-2" />
        <Input name="id_card_number" label={vi.idCardNumber} defaultValue={profile.id_card_number ?? ''} />

        <button
          type="submit"
          disabled={saving}
          className="flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 font-bold text-white shadow-xs hover:bg-blue-700 transition disabled:opacity-60 sm:col-span-2"
        >
          <Save size={17} />
          {saving ? 'Đang lưu...' : 'Lưu thông tin hồ sơ gốc'}
        </button>
      </form>
    </section>
  );
}

function Input({ name, label, defaultValue, type = 'text', required = false, className = '' }: { name: string; label: string; defaultValue: string; type?: string; required?: boolean; className?: string }) {
  return (
    <label className={`block text-xs font-bold text-slate-700 ${className}`}>
      {label} {required && <span className="text-rose-500">*</span>}
      <input name={name} type={type} defaultValue={defaultValue} required={required} className="form-control mt-1 text-xs" />
    </label>
  );
}

function Select({ name, label, defaultValue, options }: { name: string; label: string; defaultValue: string; options: [string, string][] }) {
  return (
    <label className="block text-xs font-bold text-slate-700">
      {label}
      <select name={name} defaultValue={defaultValue} className="form-control mt-1 text-xs font-medium">
        {options.map(([value, text]) => (
          <option key={value} value={value}>{text}</option>
        ))}
      </select>
    </label>
  );
}

export function PageTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div>
      <p className="section-eyebrow">{vi.patientPortal}</p>
      <h2 className="page-heading mt-1">{title}</h2>
      {subtitle && <p className="page-subtitle mt-1">{subtitle}</p>}
    </div>
  );
}
