import React, { useState, useMemo, useEffect } from 'react';
import {
  Building2,
  Search,
  CheckCircle2,
  Clock,
  MapPin,
  Phone,
  Mail,
  Users,
  Briefcase,
  X,
  UserPlus,
  LogOut,
  ShieldCheck,
  CalendarClock,
  KeyRound,
  AlertCircle,
  Lock,
  QrCode,
  CalendarPlus,
  RotateCcw
} from 'lucide-react';
import {
  BookingAppointment,
  CompanyMembershipRecord,
  CorporateExamBatch,
  CorporateExamParticipant,
  PartnerCompany,
  PatientUser
} from '../types';
import {
  cancelParticipantBatchSchedule,
  getCorporateBatches,
  getCorporateBookings,
  getCorporateParticipants,
  getMembershipForUser,
  getParticipantProgressStatus,
  getPartnerCompanies,
  getTodayLocalDateStr,
  getUserExamResultSharePreference,
  removeMembershipById,
  requestJoinCompany,
  scheduleParticipantBatchSlot,
  setUserExamResultSharePreference
} from '../utils/corporateStore';

interface PersonalCompanyViewProps {
  currentUser: PatientUser;
  onNotify?: (message: string, title?: string) => void;
}

export const PersonalCompanyView: React.FC<PersonalCompanyViewProps> = ({
  currentUser,
  onNotify
}) => {
  const [membership, setMembership] = useState<CompanyMembershipRecord | null>(() =>
    getMembershipForUser(currentUser)
  );
  const [isBrowsingCompanies, setIsBrowsingCompanies] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCompany, setSelectedCompany] = useState<PartnerCompany | null>(null);
  const [inviteCodeInput, setInviteCodeInput] = useState<string>('');
  const [departmentInput, setDepartmentInput] = useState<string>('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [shareExamDetails, setShareExamDetails] = useState<boolean>(() =>
    getUserExamResultSharePreference({ id: currentUser.id, patientCode: currentUser.patientCode })
  );
  const [corpPkgTab, setCorpPkgTab] = useState<'AVAILABLE' | 'SCHEDULED' | 'USED' | 'EXPIRED'>('AVAILABLE');
  const [batchRefreshTick, setBatchRefreshTick] = useState<number>(0);
  const [schedulingItem, setSchedulingItem] = useState<{
    participant: CorporateExamParticipant;
    splitBatch?: CorporateExamBatch;
    booking?: BookingAppointment;
  } | null>(null);
  const [scheduleDateInput, setScheduleDateInput] = useState<string>('');
  const [scheduleSlotInput, setScheduleSlotInput] = useState<string>('07:30 - 09:00');
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [qrCheckinCode, setQrCheckinCode] = useState<{
    bookingCode: string;
    title: string;
    dateStr: string;
  } | null>(null);
  const todayStr = getTodayLocalDateStr();

  // Đồng bộ trạng thái tham gia doanh nghiệp & tùy chọn bảo mật kết quả khám khi đổi dữ liệu
  useEffect(() => {
    const syncStatus = () => {
      setMembership(getMembershipForUser(currentUser));
      setBatchRefreshTick((t) => t + 1);
      setShareExamDetails(
        getUserExamResultSharePreference({ id: currentUser.id, patientCode: currentUser.patientCode })
      );
    };
    window.addEventListener('storage', syncStatus);
    window.addEventListener('smart-opd-notifications-updated', syncStatus);
    return () => {
      window.removeEventListener('storage', syncStatus);
      window.removeEventListener('smart-opd-notifications-updated', syncStatus);
    };
  }, [currentUser]);

  const handleToggleShareExamDetails = () => {
    const nextValue = !shareExamDetails;
    setUserExamResultSharePreference(currentUser, nextValue);
    setShareExamDetails(nextValue);
    onNotify?.(
      nextValue
        ? 'Đã bật chia sẻ tóm tắt kết quả khám với doanh nghiệp liên kết.'
        : 'Đã tắt chia sẻ chi tiết kết quả khám. Doanh nghiệp chỉ xem được trạng thái Đã/Chưa khám để đảm bảo bảo mật cá nhân.',
      nextValue ? 'Đã Bật Chia Sẻ Kết Quả' : 'Đã Bật Bảo Mật Kết Quả'
    );
  };

  const companies = useMemo(() => getPartnerCompanies(), []);

  const filteredCompanies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return companies;
    return companies.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.taxCode.toLowerCase().includes(q) ||
        c.industry.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q)
    );
  }, [companies, searchQuery]);

  const joinedCompany = useMemo(() => {
    if (!membership) return null;
    return companies.find((c) => c.id === membership.companyId) || null;
  }, [membership, companies]);

  // Danh sách các đợt khám doanh nghiệp mà nhân viên cá nhân này đã được HR add vào (kèm trạng thái 4 tab)
  const assignedBatches = useMemo(() => {
    if (!membership || membership.status !== 'APPROVED') return [];
    const allParticipants = getCorporateParticipants().filter(
      (p) => p.userId === currentUser.id || p.patientCode === currentUser.patientCode
    );
    const allBatches = getCorporateBatches();
    const allBookings = getCorporateBookings();
    return allParticipants.map((part) => {
      const splitBatch = allBatches.find((b) => b.batchCode === part.bookingCode);
      const booking = allBookings.find((b) => b.bookingCode === part.bookingCode);
      const validFrom = splitBatch?.startDate || booking?.validFrom || booking?.appointmentDate || todayStr;
      const validTo = splitBatch?.endDate || booking?.validTo || booking?.appointmentDate || todayStr;
      const progress = getParticipantProgressStatus(part, validTo, todayStr);
      return {
        participant: part,
        splitBatch,
        booking,
        validFrom,
        validTo,
        progress
      };
    });
  }, [membership, currentUser, batchRefreshTick, todayStr]);

  const availableCorpItems = assignedBatches.filter((x) => x.progress === 'NOT_SCHEDULED');
  const scheduledCorpItems = assignedBatches.filter((x) => x.progress === 'SCHEDULED');
  const usedCorpItems = assignedBatches.filter((x) => x.progress === 'EXAMINED');
  const expiredCorpItems = assignedBatches.filter((x) => x.progress === 'EXPIRED');

  const activeTabItems =
    corpPkgTab === 'AVAILABLE'
      ? availableCorpItems
      : corpPkgTab === 'SCHEDULED'
        ? scheduledCorpItems
        : corpPkgTab === 'USED'
          ? usedCorpItems
          : expiredCorpItems;

  const handleRequestJoin = () => {
    if (!selectedCompany) return;
    setJoinError(null);
    const res = requestJoinCompany(
      currentUser,
      selectedCompany,
      inviteCodeInput,
      departmentInput
    );
    if (res.error) {
      setJoinError(res.error);
      return;
    }

    const refreshed = getMembershipForUser(currentUser);
    setMembership(refreshed);
    setSelectedCompany(null);
    setIsBrowsingCompanies(false);
    setInviteCodeInput('');
    setDepartmentInput('');
    setJoinError(null);
    onNotify?.(
      `Đã xác thực mã mời và gửi yêu cầu xin tham gia "${selectedCompany.name}". Vui lòng chờ Quản trị viên doanh nghiệp phê duyệt.`,
      'Đã Gửi Yêu Cầu'
    );
  };

  const handleCancelOrLeave = (actionLabel: string) => {
    if (!membership) return;
    removeMembershipById(membership.id, {
      reason: membership.status === 'PENDING' ? 'CANCELLED_BY_USER' : 'LEFT_BY_USER'
    });
    setMembership(null);
    onNotify?.(actionLabel, 'Cập Nhật Doanh Nghiệp');
  };

  return (
    <div className="space-y-6 font-sans animate-in fade-in duration-200">
      {/* Header Trang */}
      <div className="bg-white p-5 md:p-6 rounded-3xl border-2 border-blue-200 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-blue-50 text-blue-700 text-xs font-bold rounded-xl border border-blue-200 mb-2">
            <Building2 className="w-3.5 h-3.5" />
            <span>Liên Kết Khám Sức Khỏe Doanh Nghiệp</span>
          </div>
          <h1 className="text-xl md:text-2xl font-black text-slate-900 tracking-tight">
            Doanh Nghiệp Liên Kết
          </h1>
          <p className="text-xs md:text-sm text-slate-500 mt-1">
            Kiểm tra trạng thái tham gia doanh nghiệp hoặc gửi yêu cầu tham gia công ty đối tác của bệnh viện
          </p>
        </div>

        {/* Nút gạt bật/tắt chia sẻ chi tiết kết quả khám (mặc định tắt để bảo mật cá nhân) */}
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border transition-all shrink-0 lg:max-w-xs w-full lg:w-auto ${
            shareExamDetails
              ? 'bg-emerald-50/70 border-emerald-200'
              : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="space-y-0.5 min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
              {shareExamDetails ? (
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              )}
              <span>Chia sẻ chi tiết kết quả khám</span>
            </div>
            <p className="text-[11px] text-slate-500 leading-snug">
              {shareExamDetails
                ? 'Đang bật — DN xem được tóm tắt kết quả'
                : 'Đang tắt — Bảo mật kết quả cá nhân'}
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={shareExamDetails}
            aria-label="Chia sẻ chi tiết kết quả khám với doanh nghiệp"
            onClick={handleToggleShareExamDetails}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-1 ${
              shareExamDetails ? 'bg-emerald-600' : 'bg-slate-300'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
                shareExamDetails ? 'translate-x-5' : 'translate-x-0.5'
              }`}
            />
          </button>
        </div>
      </div>

      {/* 1. TRẠNG THÁI HIỆN TẠI: CHƯA THAM GIA / ĐANG CHỜ DUYỆT / ĐÃ THAM GIA */}
      {!membership ? (
        <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center shrink-0 border border-slate-200">
              <Building2 className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                  Trạng Thái Hiện Tại
                </span>
              </div>
              <h2 className="text-base font-extrabold text-slate-900">
                Bạn chưa tham gia doanh nghiệp nào
              </h2>
              <p className="text-xs text-slate-500 max-w-xl leading-relaxed">
                Khi tham gia vào một doanh nghiệp đang liên kết với Bệnh viện Smart OPD và được HR phê duyệt, bạn có thể được công ty thêm vào các đợt khám sức khỏe định kỳ dành riêng cho nhân viên.
              </p>
            </div>
          </div>

          {!isBrowsingCompanies && (
            <button
              type="button"
              onClick={() => setIsBrowsingCompanies(true)}
              className="px-5 py-3 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-2xl shadow-sm transition-all flex items-center justify-center gap-2 cursor-pointer shrink-0"
            >
              <UserPlus className="w-4 h-4" />
              <span>Tham Gia Doanh Nghiệp</span>
            </button>
          )}
        </div>
      ) : membership.status === 'PENDING' ? (
        <div className="bg-amber-50/80 p-6 rounded-3xl border-2 border-amber-300 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0 border border-amber-200">
                <Clock className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-200/80 text-amber-900 inline-block">
                  ⏳ Đang Chờ Phê Duyệt
                </span>
                <h2 className="text-base font-black text-slate-900">
                  {membership.companyName}
                </h2>
                <p className="text-xs text-amber-900">
                  Yêu cầu xin tham gia của bạn (Mã BN: <strong>{membership.patientCode}</strong>) đã được gửi tới bộ phận Quản trị Doanh nghiệp. Vui lòng chờ doanh nghiệp phê duyệt.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => handleCancelOrLeave('Đã hủy yêu cầu xin tham gia doanh nghiệp.')}
              className="px-4 py-2.5 bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
              <span>Hủy Yêu Cầu</span>
            </button>
          </div>
        </div>
      ) : (
        /* ĐÃ ĐƯỢC PHÊ DUYỆT THAM GIA DOANH NGHIỆP */
        <div className="space-y-5">
          <div className="bg-white p-6 rounded-3xl border-2 border-emerald-300 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <div className="flex items-start gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0 border border-emerald-200">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 inline-block">
                    ✓ Đã Tham Gia Doanh Nghiệp
                  </span>
                  <h2 className="text-lg font-black text-slate-900">
                    {membership.companyName}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Bộ phận: <strong className="text-slate-700">{membership.department || 'Nhân viên'}</strong> • Mã nhân viên / BN: <strong className="font-mono text-blue-700">{membership.patientCode}</strong>
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (window.confirm(`Bạn có chắc muốn rời khỏi "${membership.companyName}"?`)) {
                    handleCancelOrLeave(`Bạn đã rời khỏi ${membership.companyName}.`);
                  }
                }}
                className="px-3.5 py-2 bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-600 border border-slate-200 hover:border-rose-200 text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Rời Doanh Nghiệp</span>
              </button>
            </div>

            {joinedCompany && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100">
                  <span className="text-[11px] text-slate-400 block">Mã Số Thuế & Ngành:</span>
                  <strong className="text-slate-800 block mt-0.5">{joinedCompany.taxCode}</strong>
                  <span className="text-[11px] text-slate-500">{joinedCompany.industry}</span>
                </div>
                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100">
                  <span className="text-[11px] text-slate-400 block">Phụ Trách Nhân Sự (HR):</span>
                  <strong className="text-slate-800 block mt-0.5">{joinedCompany.contactPerson}</strong>
                  <span className="text-[11px] text-blue-600">{joinedCompany.contactPhone}</span>
                </div>
                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100">
                  <span className="text-[11px] text-slate-400 block">Địa Chỉ Trụ Sở:</span>
                  <span className="text-slate-700 font-medium block mt-0.5">{joinedCompany.address}</span>
                </div>
              </div>
            )}
          </div>

          {/* Mục "Gói khám doanh nghiệp" gồm 4 tab trạng thái: Khả dụng / Đã đặt lịch / Đã sử dụng / Hết hạn */}
          <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-blue-600" />
                <span>Gói Khám Doanh Nghiệp ({assignedBatches.length})</span>
              </h3>
              <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-xl">
                {[
                  { key: 'AVAILABLE' as const, label: `Khả dụng (${availableCorpItems.length})` },
                  { key: 'SCHEDULED' as const, label: `Đã đặt lịch (${scheduledCorpItems.length})` },
                  { key: 'USED' as const, label: `Đã sử dụng (${usedCorpItems.length})` },
                  { key: 'EXPIRED' as const, label: `Hết hạn (${expiredCorpItems.length})` }
                ].map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setCorpPkgTab(tab.key)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                      corpPkgTab === tab.key
                        ? 'bg-white text-blue-700 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {activeTabItems.length === 0 ? (
              <div className="p-6 bg-slate-50 rounded-2xl border border-slate-100 text-center text-xs text-slate-500">
                {corpPkgTab === 'AVAILABLE'
                  ? 'Hiện chưa có suất gói khám khả dụng nào chưa đặt lịch.'
                  : corpPkgTab === 'SCHEDULED'
                    ? 'Bạn chưa đặt lịch khám cho suất gói doanh nghiệp nào.'
                    : corpPkgTab === 'USED'
                      ? 'Chưa có suất gói khám doanh nghiệp nào đã hoàn thành.'
                      : 'Không có suất gói khám doanh nghiệp nào hết hạn.'}
              </div>
            ) : (
              <div className="space-y-3">
                {activeTabItems.map(({ participant, splitBatch, booking, validFrom, validTo, progress }) => {
                  const itemTitle = splitBatch
                    ? `${splitBatch.batchName} — ${splitBatch.packageName}`
                    : booking?.packageName || 'Đợt Khám Sức Khỏe Doanh Nghiệp';
                  const facility = splitBatch?.facilityName || booking?.facilityName || 'Cơ sở 1 (Quận 7)';
                  return (
                    <div
                      key={participant.id}
                      className="p-4 rounded-2xl border border-blue-200 bg-blue-50/35 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-blue-700 bg-white px-2 py-0.5 rounded-md border border-blue-200">
                            #{participant.bookingCode}
                          </span>
                          <span
                            className={`font-bold px-2.5 py-0.5 rounded-full text-[10px] ${
                              progress === 'EXAMINED'
                                ? 'bg-emerald-100 text-emerald-800'
                                : progress === 'SCHEDULED'
                                  ? 'bg-blue-100 text-blue-800'
                                  : progress === 'EXPIRED'
                                    ? 'bg-rose-100 text-rose-800'
                                    : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {progress === 'EXAMINED'
                              ? '✓ Đã sử dụng'
                              : progress === 'SCHEDULED'
                                ? '📅 Đã đặt lịch'
                                : progress === 'EXPIRED'
                                  ? 'Hết hạn'
                                  : 'Khả dụng'}
                          </span>
                        </div>
                        <div className="font-bold text-slate-900 text-sm">{itemTitle}</div>
                        <div className="text-slate-600">
                          Hiệu lực: <strong>{validFrom}</strong> → <strong>{validTo}</strong> • {facility}
                        </div>
                        {progress === 'SCHEDULED' && participant.scheduledDate && (
                          <div className="text-blue-800 font-semibold">
                            Lịch hẹn đã chọn: <strong>{participant.scheduledDate}</strong>
                          </div>
                        )}
                        {progress === 'EXAMINED' && (participant.completedAt || participant.resultSummary) && (
                          <div className="text-emerald-800">
                            Hoàn tất: <strong>{participant.completedAt || 'Đã khám'}</strong>
                            {participant.resultSummary ? ` — ${participant.resultSummary}` : ''}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {progress === 'NOT_SCHEDULED' && (
                          <button
                            type="button"
                            onClick={() => {
                              setScheduleDateInput(validFrom >= todayStr ? validFrom : todayStr);
                              setScheduleSlotInput('07:30 - 09:00');
                              setScheduleError(null);
                              setSchedulingItem({ participant, splitBatch, booking });
                            }}
                            className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl flex items-center gap-1.5 cursor-pointer shadow-2xs"
                          >
                            <CalendarPlus className="w-3.5 h-3.5" />
                            <span>Đặt Lịch Khám</span>
                          </button>
                        )}
                        {progress === 'SCHEDULED' && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                setQrCheckinCode({
                                  bookingCode: participant.bookingCode,
                                  title: itemTitle,
                                  dateStr: participant.scheduledDate || validFrom
                                })
                              }
                              className="px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
                            >
                              <QrCode className="w-3.5 h-3.5" />
                              <span>Mã QR Check-in</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setScheduleDateInput(
                                  (participant.scheduledDate || '').slice(0, 10) || validFrom
                                );
                                setScheduleSlotInput('07:30 - 09:00');
                                setScheduleError(null);
                                setSchedulingItem({ participant, splitBatch, booking });
                              }}
                              className="px-3 py-2 bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 font-bold rounded-xl cursor-pointer"
                            >
                              Đổi Thời Gian
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (window.confirm('Thu hồi lịch hẹn này để đưa suất khám về trạng thái Khả dụng?')) {
                                  cancelParticipantBatchSchedule(participant.id);
                                  setBatchRefreshTick((t) => t + 1);
                                  onNotify?.('Đã thu hồi lịch hẹn thành công. Suất khám đã quay về tab Khả dụng.', 'Thu Hồi Lịch');
                                }
                              }}
                              className="px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold rounded-xl flex items-center gap-1 cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Thu Hồi Lịch</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. DANH SÁCH DOANH NGHIỆP LIÊN KẾT & THANH TÌM KIẾM (KHI BẤM "THAM GIA DOANH NGHIỆP") */}
      {!membership && isBrowsingCompanies && (
        <div className="bg-white p-5 md:p-6 rounded-3xl border-2 border-blue-200 shadow-sm space-y-4 animate-in fade-in duration-200">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-base font-black text-slate-900">
                Danh Sách Doanh Nghiệp Liên Kết Với Bệnh Viện
              </h3>
              <p className="text-xs text-slate-500">
                Tìm kiếm và nhấp vào doanh nghiệp của bạn để gửi yêu cầu tham gia
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setIsBrowsingCompanies(false);
                setSelectedCompany(null);
              }}
              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-bold rounded-xl cursor-pointer self-start sm:self-center"
            >
              Thu gọn
            </button>
          </div>

          {/* Thanh tìm kiếm doanh nghiệp */}
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3.5 top-3 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm kiếm theo tên doanh nghiệp, mã số thuế, ngành nghề, địa chỉ..."
              className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-300 rounded-2xl text-xs font-medium text-slate-900 outline-none focus:border-blue-500 focus:bg-white transition-all"
            />
          </div>

          {/* Chi tiết Doanh nghiệp đang chọn -> Nút Hủy hoặc Xin Tham Gia */}
          {selectedCompany && (
            <div className="p-5 bg-gradient-to-br from-blue-50 via-white to-indigo-50 rounded-3xl border-2 border-blue-400 shadow-md space-y-4 animate-in fade-in duration-150">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider bg-blue-600 text-white px-2.5 py-0.5 rounded-full">
                    Doanh Nghiệp Đang Chọn
                  </span>
                  <h4 className="text-base font-black text-slate-900 mt-1">{selectedCompany.name}</h4>
                  <p className="text-xs text-slate-600 leading-relaxed">{selectedCompany.description}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedCompany(null)}
                  className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                  title="Đóng chi tiết"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-slate-700 bg-white p-3.5 rounded-2xl border border-blue-100">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  <span>Mã số thuế: <strong className="font-mono">{selectedCompany.taxCode}</strong></span>
                </div>
                <div className="flex items-center gap-2">
                  <Briefcase className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  <span>Ngành: <strong>{selectedCompany.industry}</strong></span>
                </div>
                <div className="flex items-center gap-2">
                  <Phone className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>HR: <strong>{selectedCompany.contactPerson}</strong> ({selectedCompany.contactPhone})</span>
                </div>
                <div className="flex items-center gap-2">
                  <Mail className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                  <span>{selectedCompany.contactEmail}</span>
                </div>
                <div className="flex items-center gap-2 sm:col-span-2">
                  <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                  <span>{selectedCompany.address}</span>
                </div>
              </div>

              {joinError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-xs text-rose-700 font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{joinError}</span>
                </div>
              )}

              <div>
                <label className="text-xs font-bold text-slate-800 block mb-1 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-blue-600" />
                  <span>
                    Mã Mời Thành Viên Từ Doanh Nghiệp (Dùng 1 lần • Hạn 1 tiếng){' '}
                    <span className="text-rose-500">*</span>:
                  </span>
                </label>
                <input
                  type="text"
                  value={inviteCodeInput}
                  onChange={(e) => {
                    setInviteCodeInput(e.target.value.toUpperCase());
                    setJoinError(null);
                  }}
                  placeholder="Nhập mã mời HR cung cấp (Ví dụ: INV-8K2M9P)"
                  className="w-full px-3.5 py-2.5 bg-white border-2 border-blue-300 rounded-xl text-xs font-mono font-bold text-slate-900 uppercase tracking-wider outline-none focus:border-blue-600"
                  required
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Phòng Ban / Chức Vụ Công Tác (tùy chọn để HR dễ duyệt):
                </label>
                <input
                  type="text"
                  value={departmentInput}
                  onChange={(e) => setDepartmentInput(e.target.value)}
                  placeholder="Ví dụ: Phòng Kỹ thuật / Nhân viên Kế toán"
                  className="w-full px-3.5 py-2 bg-white border border-blue-200 rounded-xl text-xs text-slate-900 outline-none focus:border-blue-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCompany(null);
                    setInviteCodeInput('');
                    setDepartmentInput('');
                    setJoinError(null);
                  }}
                  className="px-5 py-2.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-bold rounded-xl transition-all cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={handleRequestJoin}
                  className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl shadow-md shadow-blue-500/20 transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>Xin Tham Gia</span>
                </button>
              </div>
            </div>
          )}

          {/* Lưới các doanh nghiệp liên kết */}
          {filteredCompanies.length === 0 ? (
            <div className="p-8 text-center bg-slate-50 rounded-2xl border border-slate-200 text-xs text-slate-500">
              Không tìm thấy doanh nghiệp phù hợp với từ khóa "{searchQuery}".
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredCompanies.map((company) => {
                const isSelected = selectedCompany?.id === company.id;
                return (
                  <div
                    key={company.id}
                    onClick={() => {
                      setSelectedCompany(company);
                      setInviteCodeInput('');
                      setJoinError(null);
                    }}
                    className={`p-4 rounded-2xl border-2 transition-all cursor-pointer space-y-2 flex flex-col justify-between ${
                      isSelected
                        ? 'border-blue-600 bg-blue-50/70 shadow-sm'
                        : 'border-slate-200 bg-white hover:border-blue-300 hover:bg-slate-50/60'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                          MST: {company.taxCode}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                          {company.contractStatus === 'ACTIVE' ? 'Đối tác chiến lược' : 'Liên kết bệnh viện'}
                        </span>
                      </div>
                      <h4 className="text-sm font-extrabold text-slate-900 leading-snug">
                        {company.name}
                      </h4>
                      <p className="text-[11px] text-slate-500 line-clamp-2">{company.description}</p>
                    </div>

                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                      <span className="flex items-center gap-1">
                        <Users className="w-3.5 h-3.5 text-blue-600" />
                        <span>{company.employeeCount} nhân sự</span>
                      </span>
                      <span className="font-bold text-blue-600">Nhấn để chọn →</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MODAL ĐẶT / ĐỔI LỊCH KHÁM TRONG KHOẢNG HIỆU LỰC GÓI DOANH NGHIỆP */}
      {schedulingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl border-2 border-blue-200 overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-start justify-between gap-3 bg-blue-50/70">
              <div>
                <h3 className="text-base font-black text-slate-900">
                  {schedulingItem.participant.scheduledDate ? 'Đổi Thời Gian Khám' : 'Đặt Lịch Khám Gói Doanh Nghiệp'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  #{schedulingItem.participant.bookingCode}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSchedulingItem(null)}
                className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const minD =
                  schedulingItem.splitBatch?.startDate ||
                  schedulingItem.booking?.validFrom ||
                  todayStr;
                const maxD =
                  schedulingItem.splitBatch?.endDate ||
                  schedulingItem.booking?.validTo ||
                  schedulingItem.booking?.appointmentDate ||
                  todayStr;
                if (!scheduleDateInput || scheduleDateInput < minD || scheduleDateInput > maxD) {
                  setScheduleError(`Ngày khám phải nằm trong khoảng hiệu lực ${minD} → ${maxD}.`);
                  return;
                }
                scheduleParticipantBatchSlot(
                  schedulingItem.participant.id,
                  `${scheduleDateInput} (${scheduleSlotInput})`
                );
                setBatchRefreshTick((t) => t + 1);
                setCorpPkgTab('SCHEDULED');
                setSchedulingItem(null);
                onNotify?.(
                  `Đã đặt lịch khám ngày ${scheduleDateInput} (${scheduleSlotInput}).`,
                  'Đặt Lịch Thành Công'
                );
              }}
              className="p-5 space-y-4 text-xs"
            >
              {scheduleError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-rose-700 font-semibold">
                  {scheduleError}
                </div>
              )}
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Chọn Ngày Khám:</label>
                <input
                  type="date"
                  value={scheduleDateInput}
                  min={schedulingItem.splitBatch?.startDate || schedulingItem.booking?.validFrom || todayStr}
                  max={
                    schedulingItem.splitBatch?.endDate ||
                    schedulingItem.booking?.validTo ||
                    schedulingItem.booking?.appointmentDate ||
                    undefined
                  }
                  onChange={(e) => setScheduleDateInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-900 outline-none focus:border-blue-500"
                  required
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Chọn Khung Giờ Còn Trống:</label>
                <select
                  value={scheduleSlotInput}
                  onChange={(e) => setScheduleSlotInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-semibold text-slate-900 outline-none focus:border-blue-500"
                >
                  <option value="07:30 - 09:00">07:30 - 09:00 (Sáng - Khuyến nghị XN máu)</option>
                  <option value="09:00 - 10:30">09:00 - 10:30 (Sáng)</option>
                  <option value="10:30 - 12:00">10:30 - 12:00 (Sáng)</option>
                  <option value="13:30 - 15:00">13:30 - 15:00 (Chiều)</option>
                  <option value="15:00 - 16:30">15:00 - 16:30 (Chiều)</option>
                </select>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setSchedulingItem(null)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl cursor-pointer"
                >
                  Xác Nhận Lịch Khám
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL MÃ QR CHECK-IN SUẤT KHÁM DOANH NGHIỆP */}
      {qrCheckinCode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white w-full max-w-sm rounded-3xl shadow-2xl border border-slate-200 p-6 space-y-4 text-center relative">
            <button
              type="button"
              onClick={() => setQrCheckinCode(null)}
              className="absolute right-4 top-4 p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <span className="text-[11px] font-bold text-indigo-700 bg-indigo-50 px-2.5 py-0.5 rounded-full border border-indigo-200 inline-block">
              QR Check-in Gói Doanh Nghiệp
            </span>
            <h3 className="text-base font-black text-slate-900">{qrCheckinCode.title}</h3>
            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 inline-block">
              <QrCode className="w-32 h-32 text-slate-900 mx-auto" />
              <div className="mt-2 font-mono text-xs font-bold text-indigo-700">
                #{qrCheckinCode.bookingCode} • {currentUser.patientCode}
              </div>
            </div>
            <p className="text-xs text-slate-600">
              Lịch hẹn: <strong>{qrCheckinCode.dateStr}</strong>
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
