import { useMemo } from 'react';
import {
  CalendarDays,
  Users,
  Clock,
  FileSpreadsheet,
  PlusCircle,
  Building2,
  UserCheck,
  ChevronRight,
} from 'lucide-react';
import type {
  CompanySummary,
  CompanyExamBatchItem,
  CompanyMemberItem,
  HealthSummaryItem,
  CompanyPackageOption,
} from '../types/api';
import type { PatientPage } from '../types/navigation';

interface EnterpriseDashboardPageProps {
  company: CompanySummary;
  batches: CompanyExamBatchItem[];
  members: CompanyMemberItem[];
  summaries: HealthSummaryItem[];
  packages: CompanyPackageOption[];
  onNavigate: (page: PatientPage) => void;
  onOpenCreateBatch: () => void;
}

export function EnterpriseDashboardPage({
  company,
  batches,
  members,
  summaries,
  packages,
  onNavigate,
  onOpenCreateBatch,
}: EnterpriseDashboardPageProps) {
  const pendingMembers = useMemo(
    () => members.filter((m) => m.company_join_status === 'CHO_DUYET'),
    [members],
  );
  const approvedMembers = useMemo(
    () => members.filter((m) => m.company_join_status === 'DA_THAM_GIA'),
    [members],
  );

  // Tính tổng số suất khả dụng trên toàn bộ hợp đồng
  const totalAvailableSlots = useMemo(
    () => packages.reduce((acc, pkg) => acc + (pkg.quantity_available || 0), 0),
    [packages],
  );

  return (
    <section className="space-y-4">
      {/* Brand Header Doanh nghiệp */}
      <div className="rounded-3xl border border-blue-200 bg-gradient-to-br from-blue-700 via-blue-800 to-indigo-900 p-5 text-white shadow-lg">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 backdrop-blur-md text-white border border-white/20">
              <Building2 size={26} />
            </div>
            <div>
              <span className="inline-block rounded-full bg-blue-500/30 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-blue-200 border border-blue-400/30">
                CỔNG DOANH NGHIỆP
              </span>
              <h2 className="text-base font-black tracking-tight text-white mt-0.5 line-clamp-1">
                {company.name}
              </h2>
              <p className="text-[11px] text-blue-200 font-mono">MST: {company.tax_code}</p>
            </div>
          </div>
        </div>

        {company.contact_person && (
          <div className="mt-4 pt-3 border-t border-white/15 flex items-center justify-between text-xs text-blue-100">
            <span>Đại diện: <strong>{company.contact_person}</strong></span>
            {company.phone_number && <span>SĐT: <strong>{company.phone_number}</strong></span>}
          </div>
        )}
      </div>

      {/* 4 Thẻ KPI Dashboard Tổng quan */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {/* KPI 1: Đợt khám */}
        <button
          type="button"
          onClick={() => onNavigate('batches')}
          className="rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-sm transition hover:border-blue-300 hover:shadow"
        >
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-[11px] font-bold">Đợt khám</span>
            <div className="flex h-7 w-7 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <CalendarDays size={15} />
            </div>
          </div>
          <div className="text-xl font-black text-slate-900">{batches.length}</div>
          <p className="text-[10px] text-slate-500 mt-0.5">
            {batches.filter((b) => b.status === 'IN_PROGRESS').length} đợt đang diễn ra
          </p>
        </button>

        {/* KPI 2: Nhân sự đoàn */}
        <button
          type="button"
          onClick={() => onNavigate('members')}
          className="rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-sm transition hover:border-blue-300 hover:shadow"
        >
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-[11px] font-bold">Nhân sự</span>
            <div className="flex h-7 w-7 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <Users size={15} />
            </div>
          </div>
          <div className="text-xl font-black text-slate-900">{approvedMembers.length}</div>
          <p className="text-[10px] text-slate-500 mt-0.5">Đã tham gia đoàn</p>
        </button>

        {/* KPI 3: Chờ duyệt (D03) */}
        <button
          type="button"
          onClick={() => onNavigate('members')}
          className={`rounded-2xl border p-3.5 text-left shadow-sm transition hover:shadow ${
            pendingMembers.length > 0
              ? 'border-amber-300 bg-amber-50/60'
              : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className={`text-[11px] font-bold ${pendingMembers.length > 0 ? 'text-amber-800' : ''}`}>
              Chờ duyệt
            </span>
            <div
              className={`flex h-7 w-7 items-center justify-center rounded-xl ${
                pendingMembers.length > 0
                  ? 'bg-amber-500 text-white font-bold animate-pulse'
                  : 'bg-amber-50 text-amber-600'
              }`}
            >
              <Clock size={15} />
            </div>
          </div>
          <div
            className={`text-xl font-black ${
              pendingMembers.length > 0 ? 'text-amber-700' : 'text-slate-900'
            }`}
          >
            {pendingMembers.length}
          </div>
          <p className="text-[10px] text-slate-500 mt-0.5">
            {pendingMembers.length > 0 ? 'Yêu cầu cần duyệt ngay' : 'Không có yêu cầu chờ'}
          </p>
        </button>

        {/* KPI 4: Kết luận sức khỏe (D08) */}
        <button
          type="button"
          onClick={() => onNavigate('summaries')}
          className="rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-sm transition hover:border-blue-300 hover:shadow"
        >
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-[11px] font-bold">Báo cáo SK</span>
            <div className="flex h-7 w-7 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <FileSpreadsheet size={15} />
            </div>
          </div>
          <div className="text-xl font-black text-slate-900">{summaries.length}</div>
          <p className="text-[10px] text-slate-500 mt-0.5">Hồ sơ đã kết luận</p>
        </button>
      </div>

      {/* Lưới chức năng Use Case Doanh nghiệp (D01 - D09) */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
            Chức năng quản lý khám đoàn
          </h3>
          <span className="text-[11px] font-semibold text-blue-600">19 Use Case</span>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {/* Action 1: Đợt khám sức khỏe */}
          <button
            type="button"
            onClick={() => onNavigate('batches')}
            className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-blue-400 hover:shadow-md"
          >
            <div className="flex items-center justify-between mb-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-100 text-blue-700">
                <CalendarDays size={20} />
              </div>
              <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[9px] font-bold text-blue-700 font-mono">
                D05 - D07
              </span>
            </div>
            <div>
              <strong className="block text-sm font-bold text-slate-900">Đợt khám sức khỏe</strong>
              <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                Theo dõi tiến độ, số đã khám, chưa khám và vắng mặt
              </p>
            </div>
          </button>

          {/* Action 2: Tạo đợt khám mới */}
          <button
            type="button"
            onClick={onOpenCreateBatch}
            className="flex flex-col justify-between rounded-2xl border border-blue-200 bg-gradient-to-br from-blue-50 to-indigo-50/40 p-4 text-left shadow-sm transition hover:border-blue-400 hover:shadow-md"
          >
            <div className="flex items-center justify-between mb-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
                <PlusCircle size={20} />
              </div>
              <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[9px] font-bold text-blue-800 font-mono">
                D05.1
              </span>
            </div>
            <div>
              <strong className="block text-sm font-bold text-blue-950">+ Tạo đợt khám</strong>
              <p className="text-[11px] text-blue-700/80 mt-0.5 leading-relaxed">
                Chọn gói khám, phân bổ nhân sự và ấn định thời gian
              </p>
            </div>
          </button>

          {/* Action 3: Duyệt yêu cầu tham gia (D03) */}
          <button
            type="button"
            onClick={() => onNavigate('members')}
            className={`flex flex-col justify-between rounded-2xl border p-4 text-left shadow-sm transition hover:shadow-md ${
              pendingMembers.length > 0
                ? 'border-amber-300 bg-amber-50/50 hover:border-amber-400'
                : 'border-slate-200 bg-white hover:border-blue-400'
            }`}
          >
            <div className="flex items-center justify-between mb-3">
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                  pendingMembers.length > 0
                    ? 'bg-amber-500 text-white shadow-sm'
                    : 'bg-emerald-100 text-emerald-700'
                }`}
              >
                <UserCheck size={20} />
              </div>
              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800 font-mono">
                D03
              </span>
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <strong className="text-sm font-bold text-slate-900">Duyệt tham gia</strong>
                {pendingMembers.length > 0 && (
                  <span className="rounded-full bg-amber-500 px-1.5 py-0.2 text-[9px] font-extrabold text-white">
                    {pendingMembers.length}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                Đối chiếu mã nhân viên, phòng ban và duyệt vào đoàn
              </p>
            </div>
          </button>

          {/* Action 4: Quản lý nhân viên (D04) */}
          <button
            type="button"
            onClick={() => onNavigate('members')}
            className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-blue-400 hover:shadow-md"
          >
            <div className="flex items-center justify-between mb-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700">
                <Users size={20} />
              </div>
              <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[9px] font-bold text-indigo-700 font-mono">
                D04
              </span>
            </div>
            <div>
              <strong className="block text-sm font-bold text-slate-900">Danh sách nhân sự</strong>
              <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                Quản lý nhân viên, tạo hộ hồ sơ và kiểm tra chia sẻ SK
              </p>
            </div>
          </button>

          {/* Action 5: Báo cáo sức khỏe (D08) */}
          <button
            type="button"
            onClick={() => onNavigate('summaries')}
            className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-blue-400 hover:shadow-md"
          >
            <div className="flex items-center justify-between mb-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-100 text-teal-700">
                <FileSpreadsheet size={20} />
              </div>
              <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[9px] font-bold text-teal-700 font-mono">
                D08
              </span>
            </div>
            <div>
              <strong className="block text-sm font-bold text-slate-900">Báo cáo sức khỏe</strong>
              <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                Phân loại I - V, tái khám, khám chuyên khoa và xuất file
              </p>
            </div>
          </button>

          {/* Action 6: Hồ sơ doanh nghiệp (D02) */}
          <button
            type="button"
            onClick={() => onNavigate('profile')}
            className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-blue-400 hover:shadow-md"
          >
            <div className="flex items-center justify-between mb-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                <Building2 size={20} />
              </div>
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold text-slate-700 font-mono">
                D02
              </span>
            </div>
            <div>
              <strong className="block text-sm font-bold text-slate-900">Hồ sơ pháp nhân</strong>
              <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                Thông tin pháp nhân, người liên hệ và hợp đồng gói
              </p>
            </div>
          </button>
        </div>
      </div>

      {/* Đợt khám gần đây */}
      {batches.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-900">Đợt khám gần nhất</span>
            <button
              type="button"
              onClick={() => onNavigate('batches')}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:underline"
            >
              Xem tất cả ({batches.length}) <ChevronRight size={13} />
            </button>
          </div>

          {batches.slice(0, 2).map((b) => {
            const percent =
              b.total_patients > 0
                ? Math.round((b.completed_patients / b.total_patients) * 100)
                : 0;

            return (
              <div
                key={b.id}
                onClick={() => onNavigate('batches')}
                className="rounded-xl border border-slate-100 bg-slate-50/50 p-3 space-y-2 cursor-pointer hover:border-blue-200 transition"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="font-bold text-slate-900 text-xs">{b.name}</h4>
                    <span className="text-[10px] text-slate-400 font-mono">{b.batch_code} · {b.start_date} → {b.end_date}</span>
                  </div>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                      b.status === 'CONFIRMED'
                        ? 'bg-blue-100 text-blue-700'
                        : b.status === 'IN_PROGRESS'
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {b.status}
                  </span>
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-600">
                  <span>Tiến độ: <strong>{b.completed_patients}/{b.total_patients}</strong> người ({percent}%)</span>
                  {b.absent_patients > 0 && (
                    <span className="text-rose-600 font-bold">Vắng: {b.absent_patients}</span>
                  )}
                </div>

                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                  <div className="h-full bg-blue-600 rounded-full" style={{ width: `${percent}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Thông tin Hợp đồng gói khám */}
      {packages.length > 0 && (
        <div className="rounded-2xl border border-blue-100 bg-blue-50/40 p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-blue-950">Gói khám hợp đồng khả dụng</span>
            <span className="rounded-full bg-blue-600 px-2 py-0.5 text-[10px] font-black text-white">
              Còn {totalAvailableSlots} suất
            </span>
          </div>

          <div className="space-y-1.5">
            {packages.map((pkg) => (
              <div
                key={pkg.registration_id}
                className="flex items-center justify-between rounded-xl bg-white p-2.5 text-xs border border-blue-100 shadow-2xs"
              >
                <div>
                  <strong className="text-slate-900 block">{pkg.package_name}</strong>
                  <span className="text-[10px] text-slate-400">
                    Đối tượng: {pkg.target_group} · Hiệu lực đến: {pkg.valid_to?.split('T')[0]}
                  </span>
                </div>
                <div className="text-right">
                  <span className="font-black text-blue-700 block">
                    {pkg.quantity_available} / {pkg.quantity_registered}
                  </span>
                  <span className="text-[9px] text-slate-400">suất còn dành cho đợt mới</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
