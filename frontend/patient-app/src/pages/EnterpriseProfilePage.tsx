import { useEffect, useState } from 'react';
import {
  Building2,
  Save,
  CheckCircle2,
  AlertTriangle,
  FileCheck,
  Shield,
  Clock3,
} from 'lucide-react';
import { patientApi } from '../services/api';
import type {
  CompanySummary,
  CompanyPackageOption,
  CompanyProfileChangeRequest,
} from '../types/api';

interface EnterpriseProfilePageProps {
  token: string;
  company: CompanySummary;
  packages: CompanyPackageOption[];
  onCompanyUpdated: (updated: CompanySummary) => void;
}

export function EnterpriseProfilePage({
  token,
  company,
  packages,
  onCompanyUpdated,
}: EnterpriseProfilePageProps) {
  const [contactPerson, setContactPerson] = useState(company.contact_person ?? '');
  const [phoneNumber, setPhoneNumber] = useState(company.phone_number ?? '');
  const [email, setEmail] = useState(company.email ?? '');
  const [address, setAddress] = useState(company.address ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [profileChangeRequest, setProfileChangeRequest] =
    useState<CompanyProfileChangeRequest | null>(null);
  const [loadingRequest, setLoadingRequest] = useState(true);

  useEffect(() => {
    let active = true;
    patientApi
      .companyProfileChangeRequest(token, company.id)
      .then((request) => {
        if (!active) return;
        setProfileChangeRequest(request);
        if (request) {
          setContactPerson(request.contact_person ?? '');
          setPhoneNumber(request.phone_number ?? '');
          setEmail(request.email ?? '');
          setAddress(request.address ?? '');
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Không thể tải trạng thái yêu cầu duyệt.');
        }
      })
      .finally(() => {
        if (active) setLoadingRequest(false);
      });
    return () => {
      active = false;
    };
  }, [company.id, token]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const request = await patientApi.updateCompanyProfile(token, company.id, {
        contact_person: contactPerson,
        phone_number: phoneNumber,
        email,
        address,
      });
      setProfileChangeRequest(request);
      setNotice('Đã gửi yêu cầu thay đổi hồ sơ. Thông tin chỉ được cập nhật sau khi bệnh viện duyệt.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi khi cập nhật hồ sơ');
    } finally {
      setSaving(false);
    }
  }

  async function handleDemoApproval() {
    if (!profileChangeRequest || profileChangeRequest.status !== 'PENDING_APPROVAL') return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const updatedCompany = await patientApi.demoApproveCompanyProfileChangeRequest(
        profileChangeRequest.id,
      );
      const updatedRequest = await patientApi.companyProfileChangeRequest(token, company.id);
      setProfileChangeRequest(updatedRequest);
      onCompanyUpdated(updatedCompany);
      setNotice('Yêu cầu đã được duyệt giả lập cho buổi demo.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể mô phỏng duyệt yêu cầu.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-4">
      {/* Tiêu đề trang */}
      <div>
        <h2 className="text-base font-black text-slate-900">Hồ sơ doanh nghiệp</h2>
        <p className="text-[11px] text-slate-500">
          Thông tin pháp nhân, người đại diện liên hệ và hợp đồng gói (D02)
        </p>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl bg-rose-50 p-3 text-xs text-rose-700">
          <AlertTriangle size={15} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800">
          <CheckCircle2 size={15} className="shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {profileChangeRequest?.status === 'PENDING_APPROVAL' && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          <Clock3 size={15} className="mt-0.5 shrink-0" />
          <span>
            Yêu cầu thay đổi thông tin đang chờ bệnh viện duyệt. Thông tin hiện tại của doanh nghiệp sẽ được giữ nguyên cho đến khi được duyệt.
          </span>
        </div>
      )}
      {import.meta.env.DEV && profileChangeRequest?.status === 'PENDING_APPROVAL' && (
        <div className="rounded-xl border border-violet-200 bg-violet-50 p-3">
          <p className="text-[11px] text-violet-800">
            Công cụ demo: thao tác này sẽ duyệt yêu cầu trên backend bằng tài khoản admin giả lập.
          </p>
          <button
            type="button"
            onClick={handleDemoApproval}
            disabled={saving}
            className="mt-2 rounded-lg bg-violet-700 px-3 py-2 text-xs font-bold text-white hover:bg-violet-800 disabled:opacity-50"
          >
            {saving ? 'Đang duyệt demo...' : 'Duyệt giả lập'}
          </button>
        </div>
      )}
      {profileChangeRequest?.status === 'REJECTED' && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
          <AlertTriangle size={15} className="mt-0.5 shrink-0" />
          <span>
            Yêu cầu thay đổi gần nhất đã bị từ chối
            {profileChangeRequest.rejection_reason
              ? `: ${profileChangeRequest.rejection_reason}`
              : '.'}
            {' '}Bạn có thể chỉnh sửa thông tin và gửi yêu cầu mới.
          </span>
        </div>
      )}

      {/* Thông tin Pháp nhân (Bất biến / Chỉ đọc) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 shadow-2xs">
        <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
          <Building2 size={18} className="text-blue-600" />
          <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
            Thông tin pháp nhân
          </h3>
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs">
          <div>
            <span className="text-[10px] text-slate-400 block font-medium">Tên doanh nghiệp</span>
            <strong className="text-slate-900 text-sm mt-0.5 block">{company.name}</strong>
          </div>
          <div>
            <span className="text-[10px] text-slate-400 block font-medium">Mã số thuế (MST)</span>
            <strong className="text-slate-900 font-mono text-sm mt-0.5 block">{company.tax_code}</strong>
          </div>
          <div>
            <span className="text-[10px] text-slate-400 block font-medium">Mã doanh nghiệp</span>
            <span className="font-mono text-slate-700 font-bold">{company.code}</span>
          </div>
          <div>
            <span className="text-[10px] text-slate-400 block font-medium">Trạng thái</span>
            <span className="inline-block rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 mt-0.5">
              {company.status === 'ACTIVE' ? 'Đang hoạt động' : company.status}
            </span>
          </div>
        </div>
      </div>

      {/* Form Cập nhật Người đại diện & Thông tin liên hệ (D02) */}
      <form onSubmit={handleSave} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 shadow-2xs text-xs">
        <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
          <Shield size={18} className="text-blue-600" />
          <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
            Người đại diện & Liên hệ
          </h3>
        </div>

        <div>
          <label className="block font-semibold text-slate-700 mb-1">Người đại diện liên hệ *</label>
          <input
            type="text"
            required
            value={contactPerson}
            onChange={(e) => setContactPerson(e.target.value)}
            disabled={loadingRequest || saving || profileChangeRequest?.status === 'PENDING_APPROVAL'}
            className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-blue-500 font-medium"
            placeholder="Họ và tên người đại diện"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Số điện thoại liên hệ *</label>
            <input
              type="tel"
              required
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              disabled={loadingRequest || saving || profileChangeRequest?.status === 'PENDING_APPROVAL'}
              className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-blue-500"
              placeholder="0912xxxxxx"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Email doanh nghiệp</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={loadingRequest || saving || profileChangeRequest?.status === 'PENDING_APPROVAL'}
              className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-blue-500"
              placeholder="contact@company.com"
            />
          </div>
        </div>

        <div>
          <label className="block font-semibold text-slate-700 mb-1">Địa chỉ trụ sở</label>
          <input
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            disabled={loadingRequest || saving || profileChangeRequest?.status === 'PENDING_APPROVAL'}
            className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-blue-500"
            placeholder="Địa chỉ trụ sở doanh nghiệp"
          />
        </div>

        <div className="flex justify-end pt-2 border-t border-slate-100">
          <button
            type="submit"
            disabled={
              loadingRequest ||
              saving ||
              profileChangeRequest?.status === 'PENDING_APPROVAL'
            }
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
          >
            <Save size={15} />
            {loadingRequest
              ? 'Đang tải...'
              : saving
                ? 'Đang gửi yêu cầu...'
                : profileChangeRequest?.status === 'PENDING_APPROVAL'
                  ? 'Đang chờ bệnh viện duyệt'
                  : 'Gửi yêu cầu duyệt'}
          </button>
        </div>
      </form>

      {/* Danh sách Hợp đồng gói khám sức khỏe đoàn */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 shadow-2xs">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <FileCheck size={18} className="text-blue-600" />
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
              Hợp đồng gói khám đoàn
            </h3>
          </div>
          <span className="text-[10px] text-slate-400 font-medium">{packages.length} gói</span>
        </div>

        {packages.length === 0 ? (
          <p className="text-xs text-slate-500 py-3 text-center">Chưa có hợp đồng gói khám nào.</p>
        ) : (
          <div className="space-y-2">
            {packages.map((pkg) => (
              <div
                key={pkg.registration_id}
                className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <strong className="text-slate-900">{pkg.package_name}</strong>
                  <span className="rounded bg-blue-100 px-2 py-0.5 text-[10px] font-black text-blue-800">
                    {pkg.status === 'APPROVED' ? 'Đã kích hoạt' : pkg.status}
                  </span>
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-600">
                  <span>Đối tượng: <strong>{pkg.target_group}</strong></span>
                  <span>
                    Khả dụng: <strong className="text-blue-700">{pkg.quantity_available}</strong> / {pkg.quantity_registered} suất
                  </span>
                </div>

                <div className="text-[10px] text-slate-400">
                  Thời hạn: {pkg.valid_from?.split('T')[0]} → {pkg.valid_to?.split('T')[0]}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
