import { useState, useMemo } from 'react';
import {
  ShieldCheck,
  Download,
  Filter,
} from 'lucide-react';
import type { HealthSummaryItem } from '../types/api';

interface EnterpriseSummariesPageProps {
  summaries: HealthSummaryItem[];
  companyName: string;
}

export function EnterpriseSummariesPage({
  summaries,
  companyName,
}: EnterpriseSummariesPageProps) {
  const [filterClass, setFilterClass] = useState<string>('ALL');
  const [filterFollowup, setFilterFollowup] = useState<boolean | null>(null);
  const [filterSpecialist, setFilterSpecialist] = useState<boolean | null>(null);

  // Lọc dữ liệu (D08.1)
  const filteredSummaries = useMemo(() => {
    return summaries.filter((s) => {
      if (filterClass !== 'ALL' && s.health_classification !== filterClass) {
        return false;
      }
      if (filterFollowup !== null && s.need_followup !== filterFollowup) {
        return false;
      }
      if (filterSpecialist !== null && s.need_specialist_exam !== filterSpecialist) {
        return false;
      }
      return true;
    });
  }, [summaries, filterClass, filterFollowup, filterSpecialist]);

  // Xuất báo cáo tổng hợp (D08.2)
  function handleExportCsv() {
    if (filteredSummaries.length === 0) return;

    const headers = [
      'Họ và tên',
      'Mã bệnh nhân',
      'Đợt khám',
      'Phân loại sức khỏe',
      'Cần tái khám',
      'Cần khám chuyên khoa',
      'Ghi chú chung',
      'Ngày công bố',
    ];

    const rows = filteredSummaries.map((s) => [
      `"${s.patient_name}"`,
      `"${s.patient_code}"`,
      `"${s.visit_code || 'Khám đoàn'}"`,
      `"${s.health_classification}"`,
      s.need_followup ? 'Có' : 'Không',
      s.need_specialist_exam ? 'Có' : 'Không',
      `"${(s.general_notes || '').replace(/"/g, '""')}"`,
      `"${s.published_at || ''}"`,
    ]);

    const csvContent =
      '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `Bao_cao_suc_khoe_${companyName}_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  // Thống kê phân loại sức khỏe
  const classStats = useMemo(() => {
    const stats: Record<string, number> = { 'Loại I': 0, 'Loại II': 0, 'Loại III': 0, 'Loại IV': 0, 'Loại V': 0 };
    for (const s of summaries) {
      if (stats[s.health_classification] !== undefined) {
        stats[s.health_classification]++;
      }
    }
    return stats;
  }, [summaries]);

  return (
    <section className="space-y-4">
      {/* Tiêu đề & Nút Xuất báo cáo (D08.2) */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-black text-slate-900">Báo cáo sức khỏe tổng quát</h2>
          <p className="text-[11px] text-slate-500">
            Xem phân loại sức khỏe & xuất báo cáo (D08.1, D08.2)
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          disabled={filteredSummaries.length === 0}
          className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-teal-700 disabled:opacity-50"
        >
          <Download size={14} />
          Xuất báo cáo CSV
        </button>
      </div>

      {/* Banner Quy định bảo mật y tế */}
      <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-3.5 text-xs text-blue-900 space-y-1 shadow-2xs">
        <div className="flex items-start gap-2">
          <ShieldCheck size={18} className="text-blue-600 shrink-0 mt-0.5" />
          <div className="leading-relaxed">
            <strong>Quy định bảo mật y tế:</strong> Bảng tóm tắt chỉ hiển thị kết quả phân loại sức khỏe chung của những nhân viên <strong>ĐÃ THAM GIA ĐOÀN</strong> và đã <strong>ĐỒNG Ý CHIA SẺ</strong> với doanh nghiệp.
          </div>
        </div>
      </div>

      {/* Thẻ thống kê phân loại */}
      <div className="grid grid-cols-5 gap-1.5 rounded-2xl bg-white p-3 border border-slate-200 shadow-2xs text-center text-xs">
        {Object.entries(classStats).map(([cls, count]) => (
          <div
            key={cls}
            onClick={() => setFilterClass((prev) => (prev === cls ? 'ALL' : cls))}
            className={`p-2 rounded-xl cursor-pointer transition ${
              filterClass === cls
                ? 'bg-blue-600 text-white font-bold'
                : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <span className="block text-[10px] opacity-80">{cls}</span>
            <span className="text-sm font-black">{count}</span>
          </div>
        ))}
      </div>

      {/* Bộ lọc dữ liệu (D08.1) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-3 space-y-2 text-xs shadow-2xs">
        <div className="flex items-center gap-1.5 text-slate-500 font-bold text-[11px]">
          <Filter size={13} />
          <span>Bộ lọc dữ liệu (D08.1)</span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setFilterClass('ALL')}
            className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
              filterClass === 'ALL'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Tất cả phân loại
          </button>
          <button
            type="button"
            onClick={() =>
              setFilterFollowup((prev) => (prev === true ? null : true))
            }
            className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
              filterFollowup === true
                ? 'bg-amber-600 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Cần tái khám
          </button>
          <button
            type="button"
            onClick={() =>
              setFilterSpecialist((prev) => (prev === true ? null : true))
            }
            className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
              filterSpecialist === true
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Cần khám CK
          </button>
        </div>
      </div>

      {/* Danh sách kết luận sức khỏe */}
      {filteredSummaries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white py-12 text-center text-xs text-slate-500">
          Chưa có hồ sơ tóm tắt sức khỏe nào khớp với bộ lọc hoặc nhân viên chưa bật chia sẻ.
        </div>
      ) : (
        <div className="space-y-2.5 max-h-[60vh] overflow-y-auto pr-1">
          {filteredSummaries.map((s) => (
            <div
              key={s.id}
              className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5 text-xs shadow-2xs hover:border-blue-200 transition"
            >
              <div className="flex items-center justify-between">
                <div>
                  <strong className="text-slate-900 text-sm">{s.patient_name}</strong>
                  <p className="text-[10px] text-slate-400 font-mono">
                    Mã BN: {s.patient_code} · Đợt: {s.visit_code || 'Khám đoàn'}
                  </p>
                </div>
                <span className="rounded-xl bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-xs font-black text-emerald-700">
                  {s.health_classification}
                </span>
              </div>

              {s.general_notes && (
                <div className="rounded-xl bg-slate-50 p-2.5 text-[11px] text-slate-600 leading-relaxed border border-slate-100">
                  {s.general_notes}
                </div>
              )}

              <div className="flex items-center justify-between text-[11px] pt-1.5 border-t border-slate-100">
                <div className="flex items-center gap-3">
                  <span className={s.need_followup ? 'text-amber-700 font-bold' : 'text-slate-400'}>
                    Tái khám: {s.need_followup ? 'Cần tái khám' : 'Không'}
                  </span>
                  <span className={s.need_specialist_exam ? 'text-indigo-700 font-bold' : 'text-slate-400'}>
                    Khám CK: {s.need_specialist_exam ? 'Cần khám CK' : 'Không'}
                  </span>
                </div>
                {s.published_at && (
                  <span className="text-[10px] text-slate-400">
                    Công bố: {s.published_at.split('T')[0]}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
