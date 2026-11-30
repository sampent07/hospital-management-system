import { useMemo } from 'react';
import {
  Bell,
  Clock,
  CalendarDays,
  FileSpreadsheet,
  ChevronRight,
} from 'lucide-react';
import type {
  CompanyExamBatchItem,
  CompanyMemberItem,
  HealthSummaryItem,
} from '../types/api';
import type { PatientPage } from '../types/navigation';

interface EnterpriseNotificationsPageProps {
  batches: CompanyExamBatchItem[];
  members: CompanyMemberItem[];
  summaries: HealthSummaryItem[];
  onNavigate: (page: PatientPage) => void;
}

export function EnterpriseNotificationsPage({
  batches,
  members,
  summaries,
  onNavigate,
}: EnterpriseNotificationsPageProps) {
  const pendingMembers = useMemo(
    () => members.filter((m) => m.company_join_status === 'CHO_DUYET'),
    [members],
  );

  const ongoingBatches = useMemo(
    () => batches.filter((b) => b.status === 'IN_PROGRESS' || b.status === 'CONFIRMED'),
    [batches],
  );

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-base font-black text-slate-900">Thông báo doanh nghiệp</h2>
        <p className="text-[11px] text-slate-500">
          Cập nhật yêu cầu gia nhập, đợt khám và kết luận sức khỏe (D09)
        </p>
      </div>

      <div className="space-y-3">
        {/* Thông báo 1: Yêu cầu tham gia mới cần duyệt (D03) */}
        {pendingMembers.length > 0 && (
          <div
            onClick={() => onNavigate('members')}
            className="rounded-2xl border border-amber-300 bg-amber-50/70 p-4 space-y-2 cursor-pointer shadow-sm hover:border-amber-400 transition"
          >
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500 text-white font-bold">
                  <Clock size={16} />
                </div>
                <div>
                  <h4 className="font-bold text-amber-950 text-xs">
                    Có {pendingMembers.length} yêu cầu tham gia mới chờ duyệt
                  </h4>
                  <span className="text-[10px] text-amber-700">Cần xử lý sớm</span>
                </div>
              </div>
              <ChevronRight size={16} className="text-amber-600" />
            </div>

            <p className="text-[11px] text-amber-900/80 leading-relaxed">
              Các nhân viên mới gửi yêu cầu gia nhập đoàn khám của doanh nghiệp. Vui lòng đối chiếu mã nhân viên và bộ phận để phê duyệt.
            </p>
          </div>
        )}

        {/* Thông báo 2: Đợt khám đang diễn ra / sắp tới (D06, D07) */}
        {ongoingBatches.map((b) => (
          <div
            key={b.id}
            onClick={() => onNavigate('batches')}
            className="rounded-2xl border border-blue-200 bg-white p-4 space-y-2 cursor-pointer shadow-2xs hover:border-blue-400 transition"
          >
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-100 text-blue-700 font-bold">
                  <CalendarDays size={16} />
                </div>
                <div>
                  <h4 className="font-bold text-slate-900 text-xs">{b.name}</h4>
                  <span className="text-[10px] text-slate-400 font-mono">
                    {b.batch_code} · {b.start_date} → {b.end_date}
                  </span>
                </div>
              </div>
              <span className="rounded bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-800">
                {b.status}
              </span>
            </div>

            <p className="text-[11px] text-slate-600">
              Đợt khám có <strong>{b.total_patients}</strong> nhân sự được phân bổ. Hiện tại có{' '}
              <strong className="text-emerald-600">{b.completed_patients}</strong> người đã hoàn thành khám,{' '}
              <strong className="text-amber-600">{b.pending_patients}</strong> người chưa khám.
            </p>
          </div>
        ))}

        {/* Thông báo 3: Kết quả sức khỏe mới được bác sĩ công bố (D08) */}
        {summaries.length > 0 && (
          <div
            onClick={() => onNavigate('summaries')}
            className="rounded-2xl border border-teal-200 bg-teal-50/40 p-4 space-y-2 cursor-pointer shadow-2xs hover:border-teal-300 transition"
          >
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-teal-600 text-white font-bold">
                  <FileSpreadsheet size={16} />
                </div>
                <div>
                  <h4 className="font-bold text-teal-950 text-xs">
                    {summaries.length} hồ sơ tóm tắt sức khỏe đã được công bố
                  </h4>
                  <span className="text-[10px] text-teal-700">Bác sĩ vừa hoàn tất kết luận</span>
                </div>
              </div>
              <ChevronRight size={16} className="text-teal-600" />
            </div>

            <p className="text-[11px] text-teal-900/80 leading-relaxed">
              Bệnh viện đã công bố kết quả phân loại sức khỏe chung cho các nhân viên đồng ý chia sẻ thông tin. Bạn có thể xem và xuất báo cáo tổng hợp.
            </p>
          </div>
        )}

        {pendingMembers.length === 0 && ongoingBatches.length === 0 && summaries.length === 0 && (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-white py-12 text-center text-xs text-slate-500">
            <Bell size={32} className="mx-auto text-slate-300 mb-2" />
            <p>Hiện không có thông báo mới nào cho doanh nghiệp.</p>
          </div>
        )}
      </div>
    </section>
  );
}
