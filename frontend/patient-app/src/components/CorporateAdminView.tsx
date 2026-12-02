import React, { useState, useMemo, useEffect } from 'react';
import {
  ShieldCheck,
  UserCheck,
  UserX,
  Trash2,
  Users,
  Clock,
  Search,
  CheckCircle2,
  Phone,
  Building2,
  KeyRound,
  Copy,
  Check,
  PlusCircle,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { CompanyInviteCode, CompanyMembershipRecord, PatientUser } from '../types';
import {
  approveMembershipById,
  createCompanyInviteCode,
  deleteCompanyInviteCode,
  getCompanyInviteCodes,
  getCompanyMemberships,
  removeMembershipById
} from '../utils/corporateStore';

interface CorporateAdminViewProps {
  currentUser: PatientUser;
  onMembershipChange?: () => void;
  onNotify?: (message: string, title?: string) => void;
}

export const CorporateAdminView: React.FC<CorporateAdminViewProps> = ({
  currentUser,
  onMembershipChange,
  onNotify
}) => {
  const companyId = currentUser.companyId || 'comp-smartopd';
  const [memberships, setMemberships] = useState<CompanyMembershipRecord[]>(() =>
    getCompanyMemberships()
  );
  const [activeSubTab, setActiveSubTab] = useState<'PENDING' | 'APPROVED'>('PENDING');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [inviteCodes, setInviteCodes] = useState<CompanyInviteCode[]>(() =>
    getCompanyInviteCodes(companyId)
  );
  const [showInvitePanel, setShowInvitePanel] = useState<boolean>(false);
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);
  const [nowTs, setNowTs] = useState<number>(() => Date.now());

  // Đếm ngược thời gian còn lại (MM:SS) theo từng giây khi bảng mã mời đang mở
  useEffect(() => {
    if (!showInvitePanel) return;
    setNowTs(Date.now());
    const timer = setInterval(() => setNowTs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [showInvitePanel]);

  // Đồng bộ danh sách xin tham gia & trạng thái mã mời khi tài khoản cá nhân thao tác ở tab khác
  useEffect(() => {
    const syncData = () => {
      setMemberships(getCompanyMemberships());
      setInviteCodes(getCompanyInviteCodes(companyId));
    };
    window.addEventListener('storage', syncData);
    window.addEventListener('smart-opd-notifications-updated', syncData);
    return () => {
      window.removeEventListener('storage', syncData);
      window.removeEventListener('smart-opd-notifications-updated', syncData);
    };
  }, [companyId]);

  const handleGenerateInviteCode = () => {
    const { invite, codes } = createCompanyInviteCode(
      companyId,
      currentUser.companyName || 'Doanh nghiệp Smart OPD',
      currentUser.fullName
    );
    setInviteCodes(codes);
    setShowInvitePanel(true);
    setNowTs(Date.now());
    onNotify?.(
      `Đã tạo mã mời "${invite.code}" (sử dụng 1 lần, hiệu lực 1 tiếng). Bạn có thể bấm tạo tiếp liên tục nếu cần mời nhiều người.`,
      'Đã Tạo Mã Mời Thành Viên'
    );
  };

  const handleCopyInviteCode = (inv: CompanyInviteCode) => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(inv.code).catch(() => {});
    }
    setCopiedCodeId(inv.id);
    setTimeout(() => {
      setCopiedCodeId((prev) => (prev === inv.id ? null : prev));
    }, 2000);
  };

  const handleDeleteInviteCode = (codeId: string) => {
    setInviteCodes(deleteCompanyInviteCode(codeId, companyId));
  };

  const companyMembers = useMemo(
    () => memberships.filter((m) => m.companyId === companyId),
    [memberships, companyId]
  );

  const pendingMembers = useMemo(
    () => companyMembers.filter((m) => m.status === 'PENDING'),
    [companyMembers]
  );

  const approvedMembers = useMemo(
    () => companyMembers.filter((m) => m.status === 'APPROVED'),
    [companyMembers]
  );

  const filteredList = useMemo(() => {
    const base = activeSubTab === 'PENDING' ? pendingMembers : approvedMembers;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (m) =>
        m.fullName.toLowerCase().includes(q) ||
        m.patientCode.toLowerCase().includes(q) ||
        m.phone.toLowerCase().includes(q) ||
        (m.department || '').toLowerCase().includes(q)
    );
  }, [activeSubTab, pendingMembers, approvedMembers, searchQuery]);

  const handleApprove = (member: CompanyMembershipRecord) => {
    const updated = approveMembershipById(member.id);
    setMemberships(updated);
    onMembershipChange?.();
    onNotify?.(
      `Đã phê duyệt tài khoản cá nhân "${member.fullName}" (${member.patientCode}) gia nhập doanh nghiệp.`,
      'Phê Duyệt Thành Công'
    );
  };

  const handleRejectPending = (member: CompanyMembershipRecord) => {
    if (!window.confirm(`Từ chối yêu cầu xin tham gia của "${member.fullName}"?`)) return;
    const updated = removeMembershipById(member.id, { reason: 'REJECTED' });
    setMemberships(updated);
    onMembershipChange?.();
    onNotify?.(
      `Đã từ chối yêu cầu tham gia của "${member.fullName}" và gửi thông báo tới tài khoản cá nhân.`,
      'Đã Từ Chối'
    );
  };

  const handleRemoveApproved = (member: CompanyMembershipRecord) => {
    if (
      !window.confirm(
        `Bạn có chắc muốn xóa tài khoản cá nhân "${member.fullName}" (${member.patientCode}) khỏi doanh nghiệp?`
      )
    ) {
      return;
    }
    const updated = removeMembershipById(member.id, { reason: 'REMOVED_BY_CORP' });
    setMemberships(updated);
    onMembershipChange?.();
    onNotify?.(
      `Đã xóa "${member.fullName}" khỏi danh sách thành viên doanh nghiệp và gửi thông báo tới tài khoản cá nhân.`,
      'Đã Xóa Thành Viên'
    );
  };

  return (
    <div className="space-y-6 font-sans animate-in fade-in duration-200">
      {/* Header Quản Trị */}
      <div className="bg-white p-5 md:p-6 rounded-3xl border-2 border-indigo-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-indigo-50 text-indigo-700 text-xs font-bold rounded-xl border border-indigo-200 mb-2">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Quản Trị Thành Viên Doanh Nghiệp</span>
          </div>
          <h1 className="text-xl md:text-2xl font-black text-slate-900 tracking-tight">
            Quản Trị Nhân Sự &amp; Phê Duyệt
          </h1>
          <p className="text-xs md:text-sm text-slate-500 mt-1 flex items-center gap-1.5">
            <Building2 className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
            <span>{currentUser.companyName || 'Doanh nghiệp Smart OPD'}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {inviteCodes.length > 0 && (
            <button
              type="button"
              onClick={() => setShowInvitePanel((prev) => !prev)}
              className="px-3.5 py-2.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-bold rounded-2xl transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <KeyRound className="w-4 h-4 text-indigo-600" />
              <span>Mã Mời ({inviteCodes.length})</span>
              {showInvitePanel ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          )}
          <button
            type="button"
            onClick={handleGenerateInviteCode}
            className="px-4 py-2.5 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white text-xs font-bold rounded-2xl shadow-md shadow-indigo-500/20 transition-all flex items-center gap-1.5 cursor-pointer active:scale-95"
          >
            <PlusCircle className="w-4 h-4" />
            <span>+ Tạo Mã Mời Thành Viên</span>
          </button>
        </div>
      </div>

      {/* Bảng quản lý danh sách mã mời thành viên (dùng 1 lần, hạn 1 tiếng, tạo liên tục) */}
      {showInvitePanel && (
        <div className="bg-white p-4 sm:p-5 rounded-3xl border-2 border-indigo-200 shadow-sm space-y-3.5 animate-in fade-in duration-150">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-indigo-600" />
              <span>Danh Sách Mã Mời Thành Viên ({inviteCodes.length})</span>
            </h3>

            <button
              type="button"
              onClick={handleGenerateInviteCode}
              className="px-3.5 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-300 text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 cursor-pointer self-start sm:self-center shrink-0"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>Tạo Thêm Mã Mới</span>
            </button>
          </div>

          {inviteCodes.length === 0 ? (
            <div className="p-6 text-center bg-slate-50 rounded-2xl border border-slate-100 text-xs text-slate-500">
              Chưa có mã mời nào. Bấm <strong>"+ Tạo Mã Mời Thành Viên"</strong> để phát hành mã mới.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-72 overflow-y-auto pr-1">
              {inviteCodes.map((inv) => {
                const isUsed = Boolean(inv.usedAt);
                const expiresMs = new Date(inv.expiresAt).getTime();
                const isExpired = !isUsed && expiresMs <= nowTs;
                const remainingSec = Math.max(0, Math.ceil((expiresMs - nowTs) / 1000));
                const mins = Math.floor(remainingSec / 60);
                const secs = remainingSec % 60;
                const countdownStr = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

                return (
                  <div
                    key={inv.id}
                    className={`p-3.5 rounded-2xl border flex items-center justify-between gap-2 text-xs ${
                      isUsed
                        ? 'bg-slate-50 border-slate-200 opacity-80'
                        : isExpired
                          ? 'bg-rose-50/40 border-rose-200 opacity-80'
                          : 'bg-indigo-50/40 border-indigo-200'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-sm font-black text-indigo-800 bg-white px-2.5 py-0.5 rounded-lg border border-indigo-200 tracking-wider">
                          {inv.code}
                        </span>
                        {isUsed ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">
                            Đã Dùng ({inv.usedByName || 'NV'})
                          </span>
                        ) : isExpired ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">
                            Hết Hạn
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 inline-flex items-center gap-1 tabular-nums">
                            <Clock className="w-3 h-3" />
                            <span>Còn {countdownStr}</span>
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Tạo bởi: <strong className="text-slate-700">{inv.createdBy}</strong> • Dùng 1 lần
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {!isUsed && !isExpired && (
                        <button
                          type="button"
                          onClick={() => handleCopyInviteCode(inv)}
                          title="Sao chép mã mời"
                          className="px-2.5 py-1.5 bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-300 rounded-xl text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          {copiedCodeId === inv.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span className="text-emerald-700">Đã Chép</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDeleteInviteCode(inv.id)}
                        title="Xóa mã mời"
                        className="p-1.5 text-rose-600 bg-rose-50/70 border border-rose-200 hover:bg-rose-100 rounded-xl cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Bộ chuyển Tab: Chờ Phê Duyệt / Thành Viên Đã Tham Gia */}
      <div className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2 bg-slate-100 p-1 rounded-2xl w-fit">
            <button
              type="button"
              onClick={() => setActiveSubTab('PENDING')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                activeSubTab === 'PENDING'
                  ? 'bg-amber-500 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Yêu Cầu Chờ Phê Duyệt ({pendingMembers.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSubTab('APPROVED')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                activeSubTab === 'APPROVED'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Thành Viên Doanh Nghiệp ({approvedMembers.length})</span>
            </button>
          </div>

          <div className="relative flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm tên, mã BN, SĐT, bộ phận..."
              className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
            />
          </div>
        </div>

        {/* Danh sách kết quả */}
        {filteredList.length === 0 ? (
          <div className="p-10 text-center bg-slate-50 rounded-2xl border border-slate-100 space-y-2">
            <Users className="w-8 h-8 text-slate-400 mx-auto" />
            <div className="text-sm font-bold text-slate-700">
              {activeSubTab === 'PENDING'
                ? 'Không có yêu cầu xin tham gia nào đang chờ duyệt'
                : 'Chưa có thành viên nào trong doanh nghiệp'}
            </div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {activeSubTab === 'PENDING'
                ? 'Khi nhân viên dùng tài khoản Cá nhân bấm "Xin Tham Gia" vào doanh nghiệp của bạn, yêu cầu sẽ hiển thị ngay tại đây để bạn phê duyệt.'
                : 'Hãy phê duyệt yêu cầu tham gia ở tab bên cạnh để thêm nhân viên vào doanh nghiệp.'}
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredList.map((member) => (
              <div
                key={member.id}
                className={`p-4 rounded-2xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  member.status === 'PENDING'
                    ? 'bg-amber-50/50 border-amber-200'
                    : 'bg-white border-slate-200 hover:border-indigo-300'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center font-black text-sm shrink-0 ${
                      member.status === 'PENDING'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-indigo-100 text-indigo-700'
                    }`}
                  >
                    {member.fullName.charAt(0)}
                  </div>

                  <div className="space-y-1 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold text-slate-900">{member.fullName}</span>
                      <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                        {member.patientCode}
                      </span>
                      {member.status === 'APPROVED' ? (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          Đã tham gia
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-200 text-amber-900">
                          Chờ phê duyệt
                        </span>
                      )}
                    </div>

                    <div className="text-slate-500 flex flex-wrap items-center gap-3">
                      <span>
                        {member.gender}, {member.age} tuổi
                      </span>
                      <span className="flex items-center gap-1 text-slate-700 font-medium">
                        <Phone className="w-3 h-3 text-slate-400" />
                        {member.phone}
                      </span>
                      {member.department && (
                        <span className="text-indigo-700 font-semibold bg-indigo-50 px-2 py-0.5 rounded-md">
                          {member.department}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Nút Hành Động Phê Duyệt / Từ Chối / Xóa */}
                <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                  {member.status === 'PENDING' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleRejectPending(member)}
                        className="px-3.5 py-2 bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 text-xs font-bold rounded-xl transition-all flex items-center gap-1 cursor-pointer"
                      >
                        <UserX className="w-3.5 h-3.5" />
                        <span>Từ Chối</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleApprove(member)}
                        className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-sm transition-all flex items-center gap-1.5 cursor-pointer"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>Phê Duyệt</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleRemoveApproved(member)}
                      className="px-3.5 py-2 bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 cursor-pointer"
                      title="Xóa tài khoản cá nhân này khỏi doanh nghiệp"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Xóa Khỏi Doanh Nghiệp</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
