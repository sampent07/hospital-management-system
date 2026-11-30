import { useState, useMemo } from 'react';
import {
  Users,
  UserCheck,
  UserX,
  UserPlus,
  ShieldCheck,
  Search,
  Upload,
  Trash2,
  X,
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
} from 'lucide-react';
import { patientApi } from '../services/api';
import type {
  CompanyMemberItem,
  CompanyMemberProxyCreateRequest,
} from '../types/api';

interface EnterpriseMembersPageProps {
  token: string;
  companyId: string;
  members: CompanyMemberItem[];
  onRefresh: () => Promise<void>;
  showProxyModalInit?: boolean;
  onCloseProxyModalInit?: () => void;
}

export function EnterpriseMembersPage({
  token,
  companyId,
  members,
  onRefresh,
  showProxyModalInit = false,
  onCloseProxyModalInit,
}: EnterpriseMembersPageProps) {
  const [subTab, setSubTab] = useState<'approved' | 'pending'>('approved');
  const [query, setQuery] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Modal tạo hộ nhân viên (D04.1)
  const [showProxyModal, setShowProxyModal] = useState(showProxyModalInit);
  const [proxyForm, setProxyForm] = useState<CompanyMemberProxyCreateRequest>({
    full_name: '',
    date_of_birth: '',
    gender: 'MALE',
    phone_number: '',
    id_card_number: '',
    employee_code: '',
    department: '',
    email: '',
    address: '',
  });

  // Modal từ chối kèm lý do (D03)
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [rejectingPatient, setRejectingPatient] = useState<{ id: string; name: string } | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');

  // Modal nhập từ file CSV (D04.2 [Đề xuất])
  const [showImportModal, setShowImportModal] = useState(false);
  const [importText, setImportText] = useState('');

  const pendingMembers = useMemo(
    () => members.filter((m) => m.company_join_status === 'CHO_DUYET'),
    [members],
  );
  const approvedMembers = useMemo(
    () => members.filter((m) => m.company_join_status === 'DA_THAM_GIA'),
    [members],
  );

  const filteredApproved = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return approvedMembers;
    return approvedMembers.filter(
      (m) =>
        m.full_name.toLowerCase().includes(q) ||
        m.patient_code.toLowerCase().includes(q) ||
        (m.employee_code && m.employee_code.toLowerCase().includes(q)) ||
        (m.department && m.department.toLowerCase().includes(q)) ||
        m.phone_number.includes(q),
    );
  }, [approvedMembers, query]);

  // Duyệt nhân viên vào đoàn (D03)
  async function handleApprove(patientId: string, name: string) {
    setActionBusy(true);
    setError(null);
    try {
      await patientApi.approveCompanyMember(token, companyId, patientId);
      setNotice(`Đã duyệt nhân viên ${name} vào đoàn thành công!`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi khi duyệt nhân viên');
    } finally {
      setActionBusy(false);
    }
  }

  // Mở modal từ chối (D03)
  function openRejectModal(patientId: string, name: string) {
    setRejectingPatient({ id: patientId, name });
    setRejectionReason('Thông tin nhân sự không khớp danh sách công ty');
    setShowRejectModal(true);
  }

  // Xác nhận từ chối kèm lý do (D03)
  async function handleConfirmReject() {
    if (!rejectingPatient) return;
    setActionBusy(true);
    setError(null);
    try {
      await patientApi.rejectCompanyMember(token, companyId, rejectingPatient.id, rejectionReason.trim());
      setNotice(`Đã từ chối yêu cầu của ${rejectingPatient.name}.`);
      setShowRejectModal(false);
      setRejectingPatient(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi khi từ chối yêu cầu');
    } finally {
      setActionBusy(false);
    }
  }

  // Xóa nhân viên khỏi doanh nghiệp (D04.3)
  async function handleRemoveMember(patientId: string, name: string) {
    if (!window.confirm(`Bạn có chắc muốn xóa nhân viên "${name}" khỏi doanh nghiệp?`)) return;
    setActionBusy(true);
    setError(null);
    try {
      await patientApi.removeCompanyMember(token, companyId, patientId);
      setNotice(`Đã xóa ${name} khỏi danh sách doanh nghiệp.`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi khi xóa nhân viên');
    } finally {
      setActionBusy(false);
    }
  }

  // Tạo hộ nhân viên (D04.1)
  async function handleCreateProxy(e: React.FormEvent) {
    e.preventDefault();
    if (!proxyForm.full_name || !proxyForm.date_of_birth || !proxyForm.phone_number) {
      setError('Vui lòng điền họ tên, ngày sinh và số điện thoại.');
      return;
    }
    setActionBusy(true);
    setError(null);
    try {
      await patientApi.createProxyCompanyMember(token, companyId, proxyForm);
      setShowProxyModal(false);
      onCloseProxyModalInit?.();
      setNotice(`Đã tạo hộ hồ sơ cho nhân viên ${proxyForm.full_name}!`);
      setProxyForm({
        full_name: '',
        date_of_birth: '',
        gender: 'MALE',
        phone_number: '',
        id_card_number: '',
        employee_code: '',
        department: '',
        email: '',
        address: '',
      });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi khi tạo hộ nhân viên');
    } finally {
      setActionBusy(false);
    }
  }

  // Nhập danh sách từ CSV text (D04.2 [Đề xuất])
  async function handleImportCsv(e: React.FormEvent) {
    e.preventDefault();
    const lines = importText.trim().split('\n');
    if (lines.length === 0) return;

    setActionBusy(true);
    setError(null);
    let count = 0;
    try {
      for (const line of lines) {
        const parts = line.split(',').map((s) => s.trim());
        if (parts.length < 3) continue;
        const [full_name, date_of_birth, phone_number, gender, employee_code, department] = parts;
        if (!full_name || !date_of_birth || !phone_number) continue;

        await patientApi.createProxyCompanyMember(token, companyId, {
          full_name,
          date_of_birth,
          phone_number,
          gender: gender === 'FEMALE' ? 'FEMALE' : 'MALE',
          employee_code: employee_code || undefined,
          department: department || undefined,
        });
        count++;
      }
      setShowImportModal(false);
      setImportText('');
      setNotice(`Đã nhập thành công ${count} nhân sự từ danh sách!`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi khi nhập danh sách');
    } finally {
      setActionBusy(false);
    }
  }

  return (
    <section className="space-y-4">
      {/* Tiêu đề & Nút thao tác */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-black text-slate-900">Quản lý nhân sự</h2>
          <p className="text-[11px] text-slate-500">Duyệt hồ sơ và quản lý danh sách đoàn (D03, D04)</p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowImportModal(true)}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 shadow-2xs"
            title="Nhập danh sách từ CSV/Excel (D04.2)"
          >
            <Upload size={14} />
            <span className="hidden sm:inline">Nhập file</span>
          </button>
          <button
            type="button"
            onClick={() => setShowProxyModal(true)}
            className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3 py-2 text-xs font-bold text-white shadow-sm hover:bg-blue-700"
          >
            <UserPlus size={14} />
            Tạo hộ NV
          </button>
        </div>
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

      {/* Chuyển đổi Sub-tab: Đã tham gia (D04) vs Chờ duyệt (D03) */}
      <div className="flex rounded-xl bg-slate-100 p-1 text-xs font-bold text-slate-600">
        <button
          type="button"
          onClick={() => setSubTab('approved')}
          className={`flex-1 flex items-center justify-center gap-1.5 rounded-lg py-2 transition ${
            subTab === 'approved' ? 'bg-white text-blue-600 shadow-sm' : 'hover:text-slate-900'
          }`}
        >
          <Users size={14} />
          <span>Đã tham gia ({approvedMembers.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('pending')}
          className={`flex-1 flex items-center justify-center gap-1.5 rounded-lg py-2 transition ${
            subTab === 'pending' ? 'bg-white text-amber-600 shadow-sm' : 'hover:text-slate-900'
          }`}
        >
          <UserCheck size={14} />
          <span>Chờ duyệt (D03)</span>
          {pendingMembers.length > 0 && (
            <span className="rounded-full bg-amber-500 px-1.5 py-0.2 text-[10px] text-white font-extrabold">
              {pendingMembers.length}
            </span>
          )}
        </button>
      </div>

      {/* SUB-TAB 1: DANH SÁCH NHÂN SỰ ĐÃ THAM GIA (D04) */}
      {subTab === 'approved' && (
        <div className="space-y-3">
          {/* Ô tìm kiếm nhân viên */}
          <div className="relative">
            <Search className="absolute left-3 top-2.5 text-slate-400" size={15} />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm theo họ tên, mã NV, phòng ban, SĐT..."
              className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2 text-xs outline-none focus:border-blue-500 shadow-2xs"
            />
          </div>

          {filteredApproved.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-white py-10 text-center text-xs text-slate-500">
              {query ? 'Không tìm thấy nhân viên phù hợp.' : 'Chưa có nhân viên nào trong danh sách.'}
            </div>
          ) : (
            <div className="space-y-2 max-h-[60vh] overflow-y-auto pr-1">
              {filteredApproved.map((m) => (
                <div
                  key={m.patient_id}
                  className="rounded-2xl border border-slate-200 bg-white p-3.5 text-xs space-y-2 hover:border-blue-200 transition shadow-2xs"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <strong className="text-slate-900 text-sm">{m.full_name}</strong>
                      <span className="text-[10px] text-slate-400 font-mono ml-2">({m.patient_code})</span>
                      {m.employee_code && (
                        <span className="text-[10px] text-blue-600 font-mono font-bold ml-1">
                          · {m.employee_code}
                        </span>
                      )}
                    </div>
                    {m.creator_type === 'COMPANY' ? (
                      <span className="rounded bg-purple-50 px-2 py-0.5 text-[10px] font-bold text-purple-700">
                        Tạo hộ
                      </span>
                    ) : (
                      <span className="rounded bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                        Tự đăng ký
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-1 text-[11px] text-slate-600">
                    <div>Phòng ban: <strong>{m.department || 'Chung'}</strong></div>
                    <div>SĐT: <strong>{m.phone_number}</strong></div>
                  </div>

                  <div className="flex items-center justify-between text-[11px] pt-2 border-t border-slate-100">
                    <span>
                      {m.is_health_share_consented ? (
                        <span className="inline-flex items-center gap-1 text-emerald-600 font-bold">
                          <ShieldCheck size={13} /> Đã chia sẻ sức khỏe
                        </span>
                      ) : (
                        <span className="text-slate-400">Chưa chia sẻ sức khỏe</span>
                      )}
                    </span>

                    {/* Nút Xóa nhân viên khỏi doanh nghiệp (D04.3) */}
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => handleRemoveMember(m.patient_id, m.full_name)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-500 hover:text-rose-700 hover:underline disabled:opacity-50"
                    >
                      <Trash2 size={12} />
                      Xóa khỏi đoàn
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 2: DANH SÁCH NHÂN SỰ CHỜ DUYỆT (D03) */}
      {subTab === 'pending' && (
        <div className="space-y-3">
          {pendingMembers.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-white py-10 text-center text-xs text-slate-500">
              Không có yêu cầu tham gia nào đang chờ duyệt.
            </div>
          ) : (
            pendingMembers.map((m) => (
              <div
                key={m.patient_id}
                className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 space-y-2.5 text-xs shadow-2xs"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="font-bold text-slate-900 text-sm">{m.full_name}</h4>
                    <p className="text-[11px] text-slate-500 font-mono">
                      Mã BN: {m.patient_code} {m.employee_code && `· Mã NV: ${m.employee_code}`}
                    </p>
                  </div>
                  <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                    Chờ duyệt
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-1 text-[11px] text-slate-600 bg-white/70 p-2 rounded-xl">
                  <div>Phòng ban: <strong>{m.department || 'Chưa cập nhật'}</strong></div>
                  <div>SĐT: <strong>{m.phone_number}</strong></div>
                  <div>Ngày sinh: <strong>{m.date_of_birth}</strong></div>
                  <div>Giới tính: <strong>{m.gender === 'FEMALE' ? 'Nữ' : 'Nam'}</strong></div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-1 border-t border-amber-200/60">
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => openRejectModal(m.patient_id, m.full_name)}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                  >
                    <UserX size={14} />
                    Từ chối
                  </button>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => handleApprove(m.patient_id, m.full_name)}
                    className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <UserCheck size={14} />
                    Duyệt vào đoàn
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* MODAL 1: TẠO HỘ NHÂN VIÊN CHƯA DÙNG APP (D04.1) */}
      {showProxyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <UserPlus className="text-blue-600" size={20} />
                <h4 className="text-base font-bold text-slate-900">Tạo hộ nhân viên chưa dùng App</h4>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowProxyModal(false);
                  onCloseProxyModalInit?.();
                }}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateProxy} className="space-y-3 overflow-y-auto flex-1 pr-1 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Họ và tên *</label>
                <input
                  type="text"
                  required
                  placeholder="Ví dụ: Nguyễn Văn A"
                  value={proxyForm.full_name}
                  onChange={(e) => setProxyForm({ ...proxyForm, full_name: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-blue-500 font-medium"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Ngày sinh *</label>
                  <input
                    type="date"
                    required
                    value={proxyForm.date_of_birth}
                    onChange={(e) => setProxyForm({ ...proxyForm, date_of_birth: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Giới tính</label>
                  <select
                    value={proxyForm.gender}
                    onChange={(e) =>
                      setProxyForm({ ...proxyForm, gender: e.target.value as 'MALE' | 'FEMALE' | 'OTHER' })
                    }
                    className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-blue-500"
                  >
                    <option value="MALE">Nam</option>
                    <option value="FEMALE">Nữ</option>
                    <option value="OTHER">Khác</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Số điện thoại *</label>
                  <input
                    type="tel"
                    required
                    placeholder="0912xxxxxx"
                    value={proxyForm.phone_number}
                    onChange={(e) => setProxyForm({ ...proxyForm, phone_number: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Mã NV nội bộ</label>
                  <input
                    type="text"
                    placeholder="NV-012"
                    value={proxyForm.employee_code ?? ''}
                    onChange={(e) => setProxyForm({ ...proxyForm, employee_code: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Phòng ban / Bộ phận</label>
                <input
                  type="text"
                  placeholder="Ví dụ: Khối Công nghệ, P. Kế toán"
                  value={proxyForm.department ?? ''}
                  onChange={(e) => setProxyForm({ ...proxyForm, department: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-blue-500"
                />
              </div>

              <div className="rounded-xl bg-amber-50 p-3 text-[11px] text-amber-800 leading-relaxed border border-amber-200">
                <strong>Lưu ý bảo mật y tế:</strong> Hồ sơ doanh nghiệp tạo hộ sẽ tự động có trạng thái <em>Đã tham gia</em>, nhưng cờ <em>Đồng ý chia sẻ sức khỏe</em> mặc định là <strong>KHÔNG</strong>. Doanh nghiệp không thể chia sẻ thay nhân viên cho đến khi nhân viên tự xác nhận.
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setShowProxyModal(false);
                    onCloseProxyModalInit?.();
                  }}
                  className="rounded-xl border border-slate-200 px-3.5 py-2 font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={actionBusy}
                  className="rounded-xl bg-blue-600 px-4 py-2 font-bold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {actionBusy ? 'Đang tạo...' : 'Xác nhận tạo hộ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: TỪ CHỐI NHÂN VIÊN KÈM LÝ DO (D03) */}
      {showRejectModal && rejectingPatient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h4 className="text-sm font-bold text-slate-900">Từ chối yêu cầu tham gia</h4>
              <button
                type="button"
                onClick={() => setShowRejectModal(false)}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100"
              >
                <X size={16} />
              </button>
            </div>

            <p className="text-xs text-slate-600">
              Bạn đang từ chối nhân viên: <strong>{rejectingPatient.name}</strong>.
            </p>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Lý do từ chối (hiển thị cho nhân viên):
              </label>
              <textarea
                rows={2}
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                className="w-full rounded-xl border border-slate-200 p-2 text-xs outline-none focus:border-rose-500"
                placeholder="Nhập lý do từ chối..."
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 text-xs">
              <button
                type="button"
                onClick={() => setShowRejectModal(false)}
                className="rounded-xl border border-slate-200 px-3 py-1.5 font-semibold text-slate-600 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => void handleConfirmReject()}
                className="rounded-xl bg-rose-600 px-3.5 py-1.5 font-bold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {actionBusy ? 'Đang xử lý...' : 'Xác nhận từ chối'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: NHẬP DANH SÁCH TỪ FILE CSV (D04.2 [ĐỀ XUẤT]) */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="text-emerald-600" size={20} />
                <h4 className="text-base font-bold text-slate-900">Nhập danh sách từ CSV (D04.2)</h4>
              </div>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleImportCsv} className="space-y-3 flex-1 overflow-y-auto text-xs">
              <p className="text-slate-600">
                Dán danh sách nhân sự (định dạng: <code>Họ tên, YYYY-MM-DD, SĐT, Giới tính, Mã NV, Phòng ban</code>):
              </p>

              <textarea
                rows={6}
                required
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder="Nguyễn Văn A, 1990-05-15, 0912345678, MALE, NV-001, Kế toán&#10;Trần Thị B, 1995-08-20, 0987654321, FEMALE, NV-002, Nhân sự"
                className="w-full font-mono text-[11px] rounded-xl border border-slate-200 p-2.5 outline-none focus:border-emerald-500"
              />

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowImportModal(false)}
                  className="rounded-xl border border-slate-200 px-3.5 py-2 font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={actionBusy || !importText.trim()}
                  className="rounded-xl bg-emerald-600 px-4 py-2 font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {actionBusy ? 'Đang nạp...' : 'Bắt đầu nạp dữ liệu'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
