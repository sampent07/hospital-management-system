import React, { useState, useMemo, useEffect } from 'react';
import {
  History,
  CheckCircle2,
  Clock,
  Search,
  MapPin,
  Users,
  ArrowLeft,
  CalendarPlus,
  ChevronRight,
  Trash2,
  CalendarRange,
  Lock
} from 'lucide-react';
import { CorporateExamBatch, CorporateExamParticipant } from '../types';
import {
  getCorporateParticipants,
  getParticipantProgressStatus,
  getTodayLocalDateStr,
  getUserExamResultSharePreference
} from '../utils/corporateStore';

interface CorporateHistoryViewProps {
  batches: CorporateExamBatch[];
  onDeleteBatch: (batchCode: string) => void;
}

/** Định dạng thời gian tạo UTC (ISO 8601) sang giờ địa phương để hiển thị */
function formatCreatedTime(iso?: string): string {
  if (!iso) return 'Đã lưu';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
}

export const CorporateHistoryView: React.FC<CorporateHistoryViewProps> = ({
  batches,
  onDeleteBatch
}) => {
  // Chỉ lấy danh sách các đợt khám ĐÃ HOÀN THÀNH
  const completedBatches = useMemo(
    () => batches.filter((b) => b.status === 'COMPLETED'),
    [batches]
  );

  // Mặc định chỉ hiện danh sách lịch sử các đợt; nhấn vào đợt cụ thể mới mở chi tiết tiến độ 4 trạng thái
  const [selectedBatchCode, setSelectedBatchCode] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | 'NOT_SCHEDULED' | 'SCHEDULED' | 'EXAMINED' | 'EXPIRED'
  >('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [privacyRefreshTick, setPrivacyRefreshTick] = useState<number>(0);
  const todayStr = getTodayLocalDateStr();

  // Đồng bộ quyền chia sẻ kết quả khám khi nhân viên thay đổi ở tab/tài khoản cá nhân
  useEffect(() => {
    const syncPrivacy = () => setPrivacyRefreshTick((t) => t + 1);
    window.addEventListener('storage', syncPrivacy);
    window.addEventListener('smart-opd-notifications-updated', syncPrivacy);
    return () => {
      window.removeEventListener('storage', syncPrivacy);
      window.removeEventListener('smart-opd-notifications-updated', syncPrivacy);
    };
  }, []);

  const allParticipants: CorporateExamParticipant[] = useMemo(
    () => getCorporateParticipants(),
    [completedBatches]
  );

  const selectedBatch = useMemo(() => {
    if (!selectedBatchCode) return null;
    return completedBatches.find((b) => b.batchCode === selectedBatchCode) || null;
  }, [completedBatches, selectedBatchCode]);

  const batchParticipants = useMemo(() => {
    if (!selectedBatch) return [];
    return allParticipants.filter((p) => p.bookingCode === selectedBatch.batchCode);
  }, [allParticipants, selectedBatch]);

  const batchParticipantsWithProgress = useMemo(() => {
    if (!selectedBatch) return [];
    return batchParticipants.map((p) => ({
      part: p,
      progress: getParticipantProgressStatus(p, selectedBatch.endDate, todayStr)
    }));
  }, [batchParticipants, selectedBatch, todayStr]);

  const notScheduledCount = batchParticipantsWithProgress.filter((x) => x.progress === 'NOT_SCHEDULED').length;
  const scheduledCount = batchParticipantsWithProgress.filter((x) => x.progress === 'SCHEDULED').length;
  const examinedCount = batchParticipantsWithProgress.filter((x) => x.progress === 'EXAMINED').length;
  const expiredCount = batchParticipantsWithProgress.filter((x) => x.progress === 'EXPIRED').length;

  const filteredParticipants = useMemo(() => {
    return batchParticipantsWithProgress.filter(({ part: p, progress }) => {
      const matchStatus = statusFilter === 'ALL' ? true : progress === statusFilter;
      const q = searchQuery.trim().toLowerCase();
      const matchSearch =
        !q ||
        p.fullName.toLowerCase().includes(q) ||
        p.patientCode.toLowerCase().includes(q) ||
        p.phone.toLowerCase().includes(q) ||
        (p.department || '').toLowerCase().includes(q);
      return matchStatus && matchSearch;
    });
  }, [batchParticipantsWithProgress, statusFilter, searchQuery]);

  const handleOpenBatchHistory = (batchCode: string) => {
    setSelectedBatchCode(batchCode);
    setStatusFilter('ALL');
    setSearchQuery('');
  };

  return (
    <div className="space-y-6 font-sans animate-in fade-in duration-200">
      {/* Header Trang Lịch Sử */}
      <div className="bg-white p-5 md:p-6 rounded-3xl border-2 border-emerald-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-50 text-emerald-700 text-xs font-bold rounded-xl border border-emerald-200 mb-2">
            <History className="w-3.5 h-3.5" />
            <span>Lưu Trữ Các Đợt Khám Đã Hoàn Thành</span>
          </div>
          <h1 className="text-xl md:text-2xl font-black text-slate-900 tracking-tight">
            Lịch Sử Khám Doanh Nghiệp
          </h1>
          <p className="text-xs md:text-sm text-slate-500 mt-1">
            {selectedBatch
              ? `Chi tiết tình hình khám của nhân viên trong ${selectedBatch.batchName} (#${selectedBatch.batchCode})`
              : 'Nhấn vào từng đợt khám đã hoàn thành bên dưới để xem nhân viên nào đã khám và chưa khám.'}
          </p>
        </div>
      </div>

      {completedBatches.length === 0 ? (
        <div className="bg-white p-10 rounded-3xl border border-slate-200 text-center space-y-2">
          <History className="w-10 h-10 text-slate-400 mx-auto" />
          <h3 className="text-base font-bold text-slate-800">
            Chưa có đợt khám nào hoàn thành
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Khi một đợt khám trong mục <strong>Đợt Khám</strong> được đánh dấu hoàn thành, lịch sử và danh sách nhân viên đã/chưa khám sẽ hiển thị tại đây.
          </p>
        </div>
      ) : !selectedBatch ? (
        /* MÀN HÌNH 1: DANH SÁCH ĐỢT KHÁM ĐÃ HOÀN THÀNH (DÀN NGANG TOÀN BỘ CHIỀU RỘNG) */
        <div className="space-y-3">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-500 px-1">
            Danh Sách Đợt Khám Đã Hoàn Thành ({completedBatches.length})
          </div>

          <div className="space-y-3">
            {completedBatches.map((batch) => {
              const listInBatch = allParticipants.filter((p) => p.bookingCode === batch.batchCode);
              const doneCount = listInBatch.filter((p) => p.examStatus === 'EXAMINED').length;
              const pendingCount = listInBatch.filter((p) => p.examStatus === 'NOT_EXAMINED').length;
              const createdStr = formatCreatedTime(batch.createdAt);

              return (
                <div
                  key={batch.batchCode}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleOpenBatchHistory(batch.batchCode)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleOpenBatchHistory(batch.batchCode);
                    }
                  }}
                  className="w-full text-left p-5 rounded-3xl border-2 border-slate-200 bg-white hover:border-emerald-500 hover:shadow-md transition-all cursor-pointer space-y-3 group"
                >
                  {/* Hàng trên cùng: Mã đợt & Nút thùng rác góc phải ngoài cùng */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200">
                        #{batch.batchCode}
                      </span>
                      <span className="font-mono text-[11px] font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-lg border border-slate-200">
                        Gói gốc: #{batch.parentBookingCode}
                      </span>
                      <span className="text-[11px] font-bold text-emerald-700 bg-emerald-100 px-2.5 py-0.5 rounded-full">
                        ✓ Đã Hoàn Thành
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (
                          window.confirm(
                            `Bạn có chắc muốn xóa lịch sử đợt khám #${batch.batchCode} ("${batch.batchName}") cho gọn danh sách?`
                          )
                        ) {
                          onDeleteBatch(batch.batchCode);
                        }
                      }}
                      title="Xóa lịch sử đợt khám"
                      className="p-2 rounded-xl text-rose-600 bg-rose-50/70 border border-rose-300 hover:bg-rose-100 hover:border-rose-500 shadow-2xs transition-colors cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Hàng nội dung dàn ngang */}
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="space-y-2 flex-1 min-w-0">
                      <h3 className="text-base sm:text-lg font-black text-slate-900 leading-snug group-hover:text-emerald-700 transition-colors">
                        {batch.batchName} — <span className="font-bold text-slate-700">{batch.packageName}</span>
                      </h3>

                      <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-5 gap-y-1.5">
                        <span className="flex items-center gap-1.5">
                          <CalendarPlus className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>
                            Thời gian tạo: <strong className="text-slate-800">{createdStr}</strong>
                          </span>
                        </span>
                        <span className="flex items-center gap-1.5">
                          <CalendarRange className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                          <span>
                            Thời gian đợt:{' '}
                            <strong className="text-slate-800">
                              {batch.startDate} → {batch.endDate}
                            </strong>
                          </span>
                        </span>
                        <span className="flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                          <span>{batch.facilityName}</span>
                        </span>
                      </div>
                    </div>

                    {/* Dàn ngang bên phải: Đã khám, Chưa khám & nút Chi tiết */}
                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 shrink-0 pt-3 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                      <div className="px-3.5 py-2 rounded-2xl bg-slate-50 border border-slate-200 text-center min-w-[88px]">
                        <div className="text-[10px] font-semibold text-slate-500">Tổng NV</div>
                        <div className="text-base font-black text-slate-900">{listInBatch.length}</div>
                      </div>

                      <div className="px-3.5 py-2 rounded-2xl bg-emerald-50 border border-emerald-200 text-center min-w-[88px]">
                        <div className="text-[10px] font-semibold text-emerald-700">Đã Khám</div>
                        <div className="text-base font-black text-emerald-700">{doneCount}</div>
                      </div>

                      <div className="px-3.5 py-2 rounded-2xl bg-rose-50 border border-rose-200 text-center min-w-[88px]">
                        <div className="text-[10px] font-semibold text-rose-700">Chưa Khám</div>
                        <div className="text-base font-black text-rose-600">{pendingCount}</div>
                      </div>

                      <span className="inline-flex items-center gap-1 px-3.5 py-2.5 rounded-xl bg-emerald-600 group-hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-all">
                        <span>Chi Tiết</span>
                        <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* MÀN HÌNH 2: CHI TIẾT ĐỢT KHÁM ĐÃ CHỌN (DANH SÁCH ĐÃ KHÁM / CHƯA KHÁM) */
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => setSelectedBatchCode(null)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold shadow-2xs transition-all cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Quay lại danh sách lịch sử</span>
          </button>

          <div className="bg-white p-5 sm:p-6 rounded-3xl border-2 border-emerald-200 shadow-sm space-y-4">
            <div className="pb-3 border-b border-slate-100 space-y-1.5">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono text-xs font-bold text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-lg border border-emerald-200">
                  #{selectedBatch.batchCode}
                </span>
                <span className="font-mono text-[11px] font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-lg border border-slate-200">
                  Gói gốc: #{selectedBatch.parentBookingCode}
                </span>
                <span className="text-[11px] font-bold text-emerald-700 bg-emerald-100 px-2.5 py-0.5 rounded-full">
                  ✓ Đợt Khám Đã Hoàn Thành
                </span>
              </div>
              <h2 className="text-lg font-black text-slate-900">
                {selectedBatch.batchName} — {selectedBatch.packageName}
              </h2>
              <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-0.5">
                <span className="flex items-center gap-1.5">
                  <CalendarPlus className="w-3.5 h-3.5 text-emerald-600" />
                  Thời gian tạo:{' '}
                  <strong className="text-slate-800">
                    {formatCreatedTime(selectedBatch.createdAt)}
                  </strong>
                </span>
                <span className="flex items-center gap-1.5">
                  <CalendarRange className="w-3.5 h-3.5 text-blue-600" />
                  Thời gian đợt:{' '}
                  <strong className="text-slate-800">
                    {selectedBatch.startDate} → {selectedBatch.endDate}
                  </strong>
                </span>
                <span className="flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-rose-500" />
                  {selectedBatch.facilityName}
                </span>
              </div>
            </div>

            {/* Thống kê tiến độ khám đoàn theo 4 trạng thái */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200">
                <div className="text-[11px] text-slate-500 font-semibold">Chưa Đặt Lịch</div>
                <div className="text-2xl font-black text-slate-800">{notScheduledCount}</div>
              </div>
              <div className="p-3.5 bg-blue-50 rounded-2xl border border-blue-200">
                <div className="text-[11px] text-blue-700 font-semibold">Đã Đặt Lịch</div>
                <div className="text-2xl font-black text-blue-700">{scheduledCount}</div>
              </div>
              <div className="p-3.5 bg-emerald-50 rounded-2xl border border-emerald-200">
                <div className="text-[11px] text-emerald-700 font-semibold">Đã Khám</div>
                <div className="text-2xl font-black text-emerald-700">{examinedCount}</div>
              </div>
              <div className="p-3.5 bg-rose-50 rounded-2xl border border-rose-200">
                <div className="text-[11px] text-rose-700 font-semibold">Hết Hạn</div>
                <div className="text-2xl font-black text-rose-600">{expiredCount}</div>
              </div>
            </div>
          </div>

          {/* Bộ lọc & Danh sách thành viên */}
          <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-1.5 flex-wrap">
                {[
                  { key: 'ALL' as const, label: `Tất cả (${batchParticipants.length})` },
                  { key: 'NOT_SCHEDULED' as const, label: `Chưa Đặt Lịch (${notScheduledCount})` },
                  { key: 'SCHEDULED' as const, label: `Đã Đặt Lịch (${scheduledCount})` },
                  { key: 'EXAMINED' as const, label: `Đã Khám (${examinedCount})` },
                  { key: 'EXPIRED' as const, label: `Hết Hạn (${expiredCount})` }
                ].map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setStatusFilter(tab.key)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${statusFilter === tab.key
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="relative flex-1 max-w-xs">
                <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm tên, SĐT nhân viên..."
                  className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 outline-none focus:border-emerald-500 focus:bg-white"
                />
              </div>
            </div>

            {filteredParticipants.length === 0 ? (
              <div className="p-8 text-center bg-slate-50 rounded-2xl border border-slate-100 text-xs text-slate-500 space-y-1">
                <Users className="w-7 h-7 text-slate-400 mx-auto" />
                <div className="font-bold text-slate-700">
                  Không có nhân viên nào trong danh sách lọc
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredParticipants.map(({ part, progress }) => {
                  const isExamined = progress === 'EXAMINED';
                  const canViewDetail =
                    privacyRefreshTick >= 0 &&
                    (Boolean(part.isHealthShareConsented) ||
                      getUserExamResultSharePreference({
                        id: part.userId,
                        patientCode: part.patientCode
                      }));
                  return (
                    <div
                      key={part.id}
                      className={`p-3.5 rounded-2xl border text-xs space-y-1.5 ${progress === 'EXAMINED'
                          ? 'bg-emerald-50/40 border-emerald-200'
                          : progress === 'SCHEDULED'
                            ? 'bg-blue-50/40 border-blue-200'
                            : progress === 'EXPIRED'
                              ? 'bg-rose-50/30 border-rose-200'
                              : 'bg-slate-50/60 border-slate-200'
                        }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <strong className="text-sm text-slate-900">{part.fullName}</strong>
                          <span className="font-mono text-[10px] font-bold bg-white text-slate-700 px-2 py-0.5 rounded-md border border-slate-200">
                            {part.patientCode}
                          </span>
                        </div>

                        <span
                          className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full flex items-center gap-1 ${progress === 'EXAMINED'
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                              : progress === 'SCHEDULED'
                                ? 'bg-blue-100 text-blue-800 border border-blue-200'
                                : progress === 'EXPIRED'
                                  ? 'bg-rose-100 text-rose-800 border border-rose-200'
                                  : 'bg-slate-200 text-slate-700 border border-slate-300'
                            }`}
                        >
                          {progress === 'EXAMINED' ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Đã Khám</span>
                            </>
                          ) : progress === 'SCHEDULED' ? (
                            <>
                              <Clock className="w-3.5 h-3.5" />
                              <span>Đã Đặt Lịch</span>
                            </>
                          ) : progress === 'EXPIRED' ? (
                            <>
                              <Clock className="w-3.5 h-3.5" />
                              <span>Hết Hạn</span>
                            </>
                          ) : (
                            <>
                              <Clock className="w-3.5 h-3.5" />
                              <span>Chưa Đặt Lịch</span>
                            </>
                          )}
                        </span>
                      </div>

                      <div className="text-slate-600 flex flex-wrap items-center gap-3 text-[11px]">
                        <span>
                          Giới tính: <strong>{part.gender}</strong>
                        </span>
                        <span>
                          Tuổi: <strong>{part.age}</strong>
                        </span>
                        <span>
                          SĐT: <strong className="text-blue-700">{part.phone}</strong>
                        </span>
                        {part.department && (
                          <span className="text-indigo-700 font-medium">• {part.department}</span>
                        )}
                      </div>

                      {isExamined && (part.completedAt || part.resultSummary) && (
                        <div className="text-[11px] bg-white px-2.5 py-1.5 rounded-lg border border-emerald-200/80 inline-flex flex-wrap items-center gap-1.5">
                          {part.completedAt && (
                            <span className="text-emerald-800 font-medium">
                              Hoàn tất: {part.completedAt}
                            </span>
                          )}
                          {part.resultSummary &&
                            (canViewDetail ? (
                              <span className="text-emerald-800">— {part.resultSummary}</span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-slate-500 font-medium">
                                <Lock className="w-3 h-3 text-slate-400" />
                                <span>Chi tiết kết quả khám được nhân viên bảo mật</span>
                              </span>
                            ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
