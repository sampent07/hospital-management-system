import { useState, useEffect } from 'react';
import {
  Building2,
  CheckCircle2,
  Clock,
  AlertTriangle,
  ShieldCheck,
  LogOut,
  Search,
  X,
  RefreshCw,
  Info,
} from 'lucide-react';
import { patientApi } from '../services/api';
import type { CompanySummary, PatientProfile } from '../types/api';

interface CompanyMembershipCardProps {
  token: string;
  profile: PatientProfile;
  onProfileUpdated: (updated: PatientProfile) => void;
}

export function CompanyMembershipCard({ token, profile, onProfileUpdated }: CompanyMembershipCardProps) {
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [companies, setCompanies] = useState<CompanySummary[]>([]);
  const [loadingCompanies, setLoadingCompanies] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCompanyId, setSelectedCompanyId] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [consentShareHealth, setConsentShareHealth] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Trạng thái gia nhập hiện tại
  const joinStatus = profile.company_join_status;
  const isJoined = joinStatus === 'DA_THAM_GIA';
  const isPending = joinStatus === 'CHO_DUYET';
  const isRejected = joinStatus === 'TU_CHOI';
  const hasCompany = Boolean(profile.company_id && (isJoined || isPending));

  // Tải danh sách công ty khi mở modal
  useEffect(() => {
    if (!showJoinModal) return;
    let isMounted = true;
    setLoadingCompanies(true);
    setError(null);

    patientApi
      .companies(searchQuery.trim() || undefined)
      .then((res) => {
        if (isMounted) {
          setCompanies(res);
          if (res.length > 0 && !selectedCompanyId) {
            setSelectedCompanyId(res[0].id);
          }
        }
      })
      .catch((err) => {
        if (isMounted) setError(err instanceof Error ? err.message : 'Không thể tải danh sách doanh nghiệp');
      })
      .finally(() => {
        if (isMounted) setLoadingCompanies(false);
      });

    return () => {
      isMounted = false;
    };
  }, [showJoinModal, searchQuery, selectedCompanyId]);

  // Xử lý gửi yêu cầu gia nhập
  async function handleJoinSubmit() {
    if (!selectedCompanyId) {
      setError('Vui lòng chọn một doanh nghiệp');
      return;
    }
    if (!/^[0-9A-F]{16}$/.test(inviteCode.trim().toUpperCase())) {
      setError('Mã tham gia không hợp lệ. Vui lòng nhập đủ 16 ký tự từ mã doanh nghiệp cấp.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const updated = await patientApi.joinCompany(
        token,
        selectedCompanyId,
        inviteCode.trim().toUpperCase(),
        consentShareHealth,
        profile.id,
      );
      onProfileUpdated(updated);
      setShowJoinModal(false);
      setSuccess('Đã gửi yêu cầu gia nhập doanh nghiệp thành công! Đang chờ duyệt.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi gửi yêu cầu gia nhập');
    } finally {
      setSubmitting(false);
    }
  }

  // Xử lý thay đổi công tắc chia sẻ sức khỏe
  async function handleToggleConsent(nextState: boolean) {
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await patientApi.updateCompanyConsent(token, nextState, profile.id);
      onProfileUpdated(updated);
      setSuccess(
        nextState
          ? 'Đã bật chia sẻ Tóm tắt sức khỏe cho doanh nghiệp.'
          : 'Đã tắt chia sẻ. Doanh nghiệp sẽ không thể xem tóm tắt sức khỏe của bạn.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi cập nhật quyền chia sẻ');
    } finally {
      setSubmitting(false);
    }
  }

  // Xử lý rời khỏi doanh nghiệp / hủy yêu cầu
  async function handleLeaveCompany() {
    setSubmitting(true);
    setError(null);
    try {
      const updated = await patientApi.leaveCompany(token, profile.id);
      onProfileUpdated(updated);
      setShowLeaveConfirm(false);
      setSuccess('Đã rời khỏi doanh nghiệp thành công.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi khi rời khỏi doanh nghiệp');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="surface-card overflow-hidden p-5 space-y-4">
      {/* Tiêu đề & Icon */}
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <Building2 size={20} />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">Liên kết Doanh nghiệp</h3>
            <p className="text-[11px] text-slate-500">Khám sức khỏe đoàn & quyền chia sẻ kết quả</p>
          </div>
        </div>

        {/* Trạng thái Badge */}
        {isJoined && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
            <CheckCircle2 size={13} />
            Đã tham gia
          </span>
        )}
        {isPending && (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-700">
            <Clock size={13} />
            Chờ duyệt
          </span>
        )}
        {isRejected && (
          <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700">
            <AlertTriangle size={13} />
            Đã từ chối
          </span>
        )}
        {!hasCompany && !isRejected && (
          <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
            Chưa liên kết
          </span>
        )}
      </div>

      {/* Thông báo lỗi / thành công */}
      {error && (
        <div className="flex items-center gap-2 rounded-xl bg-rose-50 p-3 text-xs text-rose-700">
          <AlertTriangle size={15} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800">
          <CheckCircle2 size={15} className="shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {/* NỘI DUNG THEO TỪNG TRẠNG THÁI */}
      {!hasCompany && (
        <div className="space-y-3 pt-1">
          {isRejected && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800">
              <p className="font-bold">Doanh nghiệp đã từ chối yêu cầu gia nhập của bạn.</p>
              {profile.rejection_reason && (
                <p className="mt-1">Lý do: {profile.rejection_reason}</p>
              )}
              <p className="mt-1">Thông báo cũng đã được gửi vào mục Thông báo.</p>
            </div>
          )}
          <p className="text-xs leading-relaxed text-slate-600">
            Hồ sơ này hiện chưa thuộc doanh nghiệp nào. Bạn có thể gửi yêu cầu gia nhập doanh nghiệp để được phân bổ gói khám sức khỏe định kỳ theo hợp đồng của công ty.
          </p>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setSuccess(null);
              setShowJoinModal(true);
            }}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-blue-700 active:scale-[0.99]"
          >
            <Building2 size={16} />
            Gia nhập Doanh nghiệp
          </button>
        </div>
      )}

      {isPending && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3.5 space-y-2.5 text-xs">
          <div className="flex items-start justify-between">
            <div>
              <span className="text-[11px] font-medium text-amber-700">Doanh nghiệp đã đăng ký:</span>
              <p className="font-bold text-slate-900 text-sm mt-0.5">{profile.company_name || 'Đang xác định'}</p>
            </div>
            <span className="rounded-lg bg-amber-100/80 px-2 py-0.5 text-[10px] font-bold text-amber-800">
              Đang xét duyệt
            </span>
          </div>
          <p className="text-[11px] text-slate-600 leading-normal">
            Yêu cầu của bạn đang được người phụ trách doanh nghiệp kiểm tra và phê duyệt. Bạn có thể hủy yêu cầu nếu gửi nhầm doanh nghiệp.
          </p>
          <div className="pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={handleLeaveCompany}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 hover:text-rose-700 disabled:opacity-50"
            >
              <LogOut size={14} />
              {submitting ? 'Đang hủy...' : 'Hủy yêu cầu gia nhập'}
            </button>
          </div>
        </div>
      )}

      {isJoined && (
        <div className="space-y-4 pt-1">
          {/* Thông tin đơn vị */}
          <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-slate-500 font-medium">Doanh nghiệp:</span>
              {profile.creator_type === 'COMPANY' && (
                <span className="rounded-md bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
                  Doanh nghiệp tạo hộ
                </span>
              )}
            </div>
            <p className="text-sm font-bold text-slate-900">{profile.company_name}</p>
            {profile.company_joined_at && (
              <p className="text-[11px] text-slate-500">
                Ngày tham gia: {new Date(profile.company_joined_at).toLocaleDateString('vi-VN')}
              </p>
            )}
          </div>

          {/* Cài đặt chia sẻ Tóm tắt sức khỏe (TOMTATSUCKHOE) */}
          <div className="rounded-xl border border-slate-200/80 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <ShieldCheck size={18} className="text-blue-600 shrink-0" />
                <div>
                  <span className="text-xs font-bold text-slate-900 block">
                    Chia sẻ Tóm tắt sức khỏe
                  </span>
                  <span className="text-[11px] text-slate-500 block">
                    (TOMTATSUCKHOE khám đoàn)
                  </span>
                </div>
              </div>

              {/* Toggle switch */}
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(profile.is_health_share_consented)}
                disabled={submitting}
                onClick={() => handleToggleConsent(!profile.is_health_share_consented)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none disabled:opacity-50 ${
                  profile.is_health_share_consented ? 'bg-emerald-600' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                    profile.is_health_share_consented ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="rounded-lg bg-blue-50/60 p-2 text-[11px] text-slate-600 space-y-1">
              <div className="flex items-start gap-1.5">
                <Info size={14} className="text-blue-600 shrink-0 mt-0.5" />
                <p>
                  {profile.is_health_share_consented ? (
                    <>
                      <strong>Đang chia sẻ:</strong> Doanh nghiệp có thể xem kết quả tóm tắt chung (Phân loại sức khỏe I-V, chỉ định tái khám) của các đợt khám theo hợp đồng doanh nghiệp.
                    </>
                  ) : (
                    <>
                      <strong>Đang tắt:</strong> Doanh nghiệp hoàn toàn không thể xem tóm tắt sức khỏe của bạn. Bạn có thể bật lại bất cứ lúc nào.
                    </>
                  )}
                </p>
              </div>
              <p className="text-[10px] text-slate-400 italic">
                * Quy định bảo mật: Doanh nghiệp không bao giờ xem được các lượt khám cá nhân ngoài đoàn của bạn.
              </p>
            </div>
          </div>

          {/* Nút Rời khỏi doanh nghiệp */}
          <div className="pt-1 flex justify-end">
            <button
              type="button"
              onClick={() => setShowLeaveConfirm(true)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-rose-600 transition"
            >
              <LogOut size={14} />
              Rời khỏi doanh nghiệp
            </button>
          </div>
        </div>
      )}

      {/* MODAL GIA NHẬP DOANH NGHIỆP */}
      {showJoinModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4 max-h-[90vh] flex flex-col">
            {/* Header Modal */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Building2 className="text-blue-600" size={20} />
                <h4 className="text-base font-bold text-slate-900">Gia nhập Doanh nghiệp</h4>
              </div>
              <button
                type="button"
                onClick={() => setShowJoinModal(false)}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X size={18} />
              </button>
            </div>

            {/* Ô tìm kiếm */}
            <div className="relative">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Tìm tên hoặc mã số thuế doanh nghiệp..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50/60 py-2 pl-9 pr-3 text-xs text-slate-900 outline-none focus:border-blue-500 focus:bg-white"
              />
            </div>

            {/* Danh sách Doanh nghiệp */}
            <div className="flex-1 overflow-y-auto space-y-2 pr-1 min-h-[160px] max-h-[240px]">
              {loadingCompanies ? (
                <div className="flex flex-col items-center justify-center py-8 text-xs text-slate-500">
                  <RefreshCw size={20} className="animate-spin text-blue-600 mb-2" />
                  Đang tải danh sách doanh nghiệp...
                </div>
              ) : companies.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">
                  Không tìm thấy doanh nghiệp phù hợp.
                </div>
              ) : (
                companies.map((comp) => {
                  const isSelected = selectedCompanyId === comp.id;
                  return (
                    <div
                      key={comp.id}
                      onClick={() => {
                        setSelectedCompanyId(comp.id);
                        setInviteCode('');
                        setError(null);
                      }}
                      className={`cursor-pointer rounded-xl border p-3 text-left transition ${
                        isSelected
                          ? 'border-blue-600 bg-blue-50/40 ring-1 ring-blue-500'
                          : 'border-slate-200 hover:border-slate-300 bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <strong className="text-xs font-bold text-slate-900">{comp.name}</strong>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-mono text-slate-600">
                          MST: {comp.tax_code}
                        </span>
                      </div>
                      {comp.address && (
                        <p className="text-[11px] text-slate-500 mt-1 line-clamp-1">{comp.address}</p>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs font-bold text-slate-800">Mã tham gia doanh nghiệp</span>
              <input
                type="text"
                autoComplete="off"
                maxLength={16}
                value={inviteCode}
                onChange={(e) =>
                  setInviteCode(e.target.value.replace(/[^0-9a-f]/gi, '').slice(0, 16).toUpperCase())
                }
                placeholder="Nhập mã 16 ký tự do doanh nghiệp cấp"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-mono text-sm tracking-widest text-slate-900 outline-none focus:border-blue-500"
              />
              <span className="block text-[10px] leading-relaxed text-slate-500">
                Mã chỉ dùng một lần và có hiệu lực trong 10 phút. Hệ thống sẽ báo nếu mã không tồn tại, đã hết hạn hoặc đã được sử dụng.
              </span>
            </label>

            {/* Cài đặt chia sẻ sức khỏe */}
            <div className="rounded-xl border border-blue-100 bg-blue-50/50 p-3 space-y-2">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consentShareHealth}
                  onChange={(e) => setConsentShareHealth(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <div className="text-xs">
                  <span className="font-semibold text-slate-900 block">
                    Đồng ý chia sẻ Tóm tắt sức khỏe (TOMTATSUCKHOE)
                  </span>
                  <span className="text-[11px] text-slate-500 block leading-tight mt-0.5">
                    Cho phép doanh nghiệp xem kết quả phân loại sức khỏe chung của đợt khám đoàn.
                  </span>
                </div>
              </label>
            </div>

            {/* Footer Modal Buttons */}
            <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setShowJoinModal(false)}
                className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                disabled={submitting || !selectedCompanyId || !inviteCode.trim()}
                onClick={handleJoinSubmit}
                className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
              >
                {submitting ? 'Đang gửi...' : 'Gửi yêu cầu gia nhập'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL XÁC NHẬN RỜI KHỎI DOANH NGHIỆP */}
      {showLeaveConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl space-y-3.5">
            <div className="flex items-center gap-2.5 text-rose-600">
              <AlertTriangle size={22} />
              <h4 className="text-base font-bold text-slate-900">Xác nhận rời doanh nghiệp?</h4>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Bạn có chắc chắn muốn hủy liên kết với <strong>{profile.company_name}</strong>? Khi rời doanh nghiệp, quyền chia sẻ tóm tắt sức khỏe sẽ lập tức bị thu hồi và bạn sẽ không còn nhận các gói khám theo hợp đồng của doanh nghiệp này.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowLeaveConfirm(false)}
                className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Giữ liên kết
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleLeaveCompany}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {submitting ? 'Đang xử lý...' : 'Xác nhận rời'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
