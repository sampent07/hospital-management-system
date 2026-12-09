import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, Check, ChevronDown, ChevronUp, ClipboardCheck, Users } from 'lucide-react';
import { companyBatchApprovalsApi } from '../services/companyBatchApprovals';
import { vi } from '../i18n/vi';
import type { CompanyBatchApprovalPatient, PendingCompanyExamBatch } from '../types';

interface CompanyBatchApprovalsProps {
  token: string;
}

const DEMO_BATCHES: PendingCompanyExamBatch[] = [
  {
    id: 'demo-batch-001',
    company_name: 'Công ty Minh Phát',
    batch_code: 'DEMO-2026-001',
    name: 'Khám sức khỏe định kỳ - Khối văn phòng',
    package_name: 'Gói khám doanh nghiệp tiêu chuẩn',
    start_date: '2026-12-10',
    end_date: '2026-12-12',
    general_notes: 'Danh sách đã được doanh nghiệp khóa và gửi bệnh viện duyệt.',
    total_patients: 3,
    locked_at: '2026-12-02T08:30:00+07:00',
  },
  {
    id: 'demo-batch-002',
    company_name: 'Công ty An Bình',
    batch_code: 'DEMO-2026-002',
    name: 'Khám sức khỏe định kỳ - Nhà máy',
    package_name: 'Gói khám doanh nghiệp nâng cao',
    start_date: '2026-12-15',
    end_date: '2026-12-16',
    general_notes: 'Đợt mẫu thứ hai để thử duyệt nhiều đợt.',
    total_patients: 2,
    locked_at: '2026-12-02T09:15:00+07:00',
  },
];

const DEMO_PATIENTS: Record<string, CompanyBatchApprovalPatient[]> = {
  'demo-batch-001': [
    { patient_id: 'demo-patient-001', patient_code: 'BN-DEMO-001', employee_code: 'MP-001', department: 'Nhân sự', full_name: 'Nguyễn Minh Anh' },
    { patient_id: 'demo-patient-002', patient_code: 'BN-DEMO-002', employee_code: 'MP-002', department: 'Kế toán', full_name: 'Trần Quốc Bảo' },
    { patient_id: 'demo-patient-003', patient_code: 'BN-DEMO-003', employee_code: 'MP-003', department: 'Kinh doanh', full_name: 'Lê Thu Hà' },
  ],
  'demo-batch-002': [
    { patient_id: 'demo-patient-004', patient_code: 'BN-DEMO-004', employee_code: 'AB-001', department: 'Sản xuất', full_name: 'Phạm Thành Nam' },
    { patient_id: 'demo-patient-005', patient_code: 'BN-DEMO-005', employee_code: 'AB-002', department: 'Kho vận', full_name: 'Võ Ngọc Mai' },
  ],
};

export function CompanyBatchApprovals({ token }: CompanyBatchApprovalsProps) {
  const [batches, setBatches] = useState<PendingCompanyExamBatch[]>([]);
  const [approvedDemoBatches, setApprovedDemoBatches] = useState<PendingCompanyExamBatch[]>([]);
  const [patientsByBatch, setPatientsByBatch] = useState<Record<string, CompanyBatchApprovalPatient[]>>({});
  const [expandedBatchId, setExpandedBatchId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingPatients, setLoadingPatients] = useState<string | null>(null);
  const [approvingBatchId, setApprovingBatchId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [demoMode, setDemoMode] = useState(false);

  const loadBatches = useCallback(async () => {
    setLoading(true);
    setError(null);
    if (demoMode) {
      setBatches(DEMO_BATCHES);
      setApprovedDemoBatches([]);
      setPatientsByBatch({});
      setExpandedBatchId(null);
      setLoading(false);
      return;
    }

    try {
      const pendingBatches = await companyBatchApprovalsApi.listPending(token);
      setBatches(pendingBatches);
      setApprovedDemoBatches([]);
      setPatientsByBatch({});
      setExpandedBatchId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : vi.companyBatchApprovals.loadError);
    } finally {
      setLoading(false);
    }
  }, [demoMode, token]);

  useEffect(() => {
    void loadBatches();
  }, [loadBatches]);

  async function togglePatients(batchId: string) {
    if (expandedBatchId === batchId) {
      setExpandedBatchId(null);
      return;
    }
    setExpandedBatchId(batchId);
    if (patientsByBatch[batchId]) return;

    if (demoMode) {
      setPatientsByBatch((current) => ({ ...current, [batchId]: DEMO_PATIENTS[batchId] ?? [] }));
      return;
    }

    setLoadingPatients(batchId);
    setError(null);
    try {
      const patients = await companyBatchApprovalsApi.listPatients(token, batchId);
      setPatientsByBatch((current) => ({ ...current, [batchId]: patients }));
    } catch (err) {
      setError(err instanceof Error ? err.message : vi.companyBatchApprovals.patientLoadError);
    } finally {
      setLoadingPatients(null);
    }
  }

  async function approveBatch(batch: PendingCompanyExamBatch) {
    const confirmation = vi.companyBatchApprovals.confirmApprove
      .replace('{batch}', batch.name)
      .replace('{company}', batch.company_name ?? vi.companyBatchApprovals.companyFallback);
    if (!window.confirm(confirmation)) return;
    setApprovingBatchId(batch.id);
    setError(null);
    setNotice(null);
    if (demoMode) {
      setBatches((current) => current.filter((item) => item.id !== batch.id));
      setApprovedDemoBatches((current) => [batch, ...current]);
      setNotice(vi.companyBatchApprovals.demoApproveSuccess(batch.name));
      setExpandedBatchId(null);
      setApprovingBatchId(null);
      return;
    }

    try {
      await companyBatchApprovalsApi.approve(token, batch.id);
      setNotice(vi.companyBatchApprovals.approveSuccess.replace('{batch}', batch.name));
      setExpandedBatchId(null);
      await loadBatches();
    } catch (err) {
      setError(err instanceof Error ? err.message : vi.companyBatchApprovals.approveError);
    } finally {
      setApprovingBatchId(null);
    }
  }

  return (
    <section className="mx-auto max-w-6xl space-y-5 p-6">
      <header className="flex items-start gap-3">
        <span className="rounded-xl bg-blue-100 p-2.5 text-blue-700">
          <ClipboardCheck size={22} />
        </span>
        <div>
          <h1 className="text-xl font-bold text-slate-900">{vi.companyBatchApprovals.title}</h1>
          <p className="mt-1 text-sm text-slate-600">
            {vi.companyBatchApprovals.description}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void loadBatches()}
              disabled={loading}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-white disabled:opacity-50"
            >
              {vi.companyBatchApprovals.refresh}
            </button>
            <button
              type="button"
              onClick={() => {
                setDemoMode((current) => !current);
                setNotice(null);
                setError(null);
              }}
              disabled={loading}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold disabled:opacity-50 ${
                demoMode
                  ? 'border-violet-300 bg-violet-50 text-violet-800 hover:bg-violet-100'
                  : 'border-blue-300 bg-blue-50 text-blue-800 hover:bg-blue-100'
              }`}
            >
              {demoMode ? vi.companyBatchApprovals.exitDemo : vi.companyBatchApprovals.loadDemo}
            </button>
          </div>
        </div>
      </header>

      {demoMode && (
        <div role="status" className="rounded-xl border border-violet-200 bg-violet-50 p-3 text-sm text-violet-900">
          {vi.companyBatchApprovals.demoBanner}
        </div>
      )}
      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          {vi.companyBatchApprovals.loading}
        </div>
      ) : batches.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <ClipboardCheck className="mx-auto mb-3 text-slate-300" size={34} />
          <p className="font-semibold text-slate-700">{vi.companyBatchApprovals.emptyTitle}</p>
          <p className="mt-1 text-sm text-slate-500">{vi.companyBatchApprovals.emptyDescription}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {batches.map((batch) => {
            const expanded = expandedBatchId === batch.id;
            return (
              <article key={batch.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="space-y-4 p-5">
                  <div className="flex flex-col justify-between gap-4 md:flex-row md:items-start">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-slate-100 px-2 py-1 font-mono text-xs font-bold text-slate-700">{batch.batch_code}</span>
                        <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800">{vi.companyBatchApprovals.lockedPending}</span>
                      </div>
                      <div>
                        <h2 className="font-bold text-slate-900">{batch.name}</h2>
                        <p className="text-sm text-slate-600">{batch.company_name ?? vi.companyBatchApprovals.companyFallback} · {batch.package_name ?? vi.companyBatchApprovals.packageFallback}</p>
                      </div>
                      {batch.general_notes && <p className="max-w-3xl text-sm text-slate-500">{batch.general_notes}</p>}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void togglePatients(batch.id)}
                        className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Users size={16} />
                        {expanded ? vi.companyBatchApprovals.hidePatients : vi.companyBatchApprovals.showPatients} ({batch.total_patients})
                        {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                      </button>
                      <button
                        type="button"
                        onClick={() => void approveBatch(batch)}
                        disabled={approvingBatchId !== null}
                        className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Check size={16} />
                        {approvingBatchId === batch.id ? vi.companyBatchApprovals.approving : vi.companyBatchApprovals.approve}
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-600">
                    <span className="inline-flex items-center gap-1.5"><CalendarDays size={15} />{batch.start_date} – {batch.end_date}</span>
                    <span className="inline-flex items-center gap-1.5"><Users size={15} />{batch.total_patients} {vi.companyBatchApprovals.patients}</span>
                    {batch.locked_at && <span>{vi.companyBatchApprovals.submittedAt} {new Date(batch.locked_at).toLocaleString('vi-VN')}</span>}
                  </div>
                </div>

                {expanded && (
                  <div className="border-t border-slate-200 bg-slate-50 p-5">
                    {loadingPatients === batch.id ? (
                      <p className="text-sm text-slate-500">{vi.companyBatchApprovals.loadingPatients}</p>
                    ) : (
                      (patientsByBatch[batch.id] ?? []).length === 0 ? (
                        <p className="text-sm text-slate-500">{vi.companyBatchApprovals.noPatients}</p>
                      ) : <div className="overflow-x-auto">
                        <table className="w-full min-w-[560px] text-left text-sm">
                          <thead className="text-xs uppercase text-slate-500">
                            <tr>
                              <th className="pb-2 pr-4">{vi.companyBatchApprovals.employee}</th>
                              <th className="pb-2 pr-4">{vi.companyBatchApprovals.patientCode}</th>
                              <th className="pb-2 pr-4">{vi.companyBatchApprovals.employeeCode}</th>
                              <th className="pb-2">{vi.companyBatchApprovals.department}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {(patientsByBatch[batch.id] ?? []).map((patient) => (
                              <tr key={patient.patient_id}>
                                <td className="py-2 pr-4 font-medium text-slate-800">{patient.full_name}</td>
                                <td className="py-2 pr-4 font-mono text-slate-600">{patient.patient_code}</td>
                                <td className="py-2 pr-4 text-slate-600">{patient.employee_code ?? '—'}</td>
                                <td className="py-2 text-slate-600">{patient.department ?? '—'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {demoMode && approvedDemoBatches.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-bold text-slate-800">{vi.companyBatchApprovals.demoApprovedTitle}</h2>
          {approvedDemoBatches.map((batch) => (
            <article key={batch.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
              <div>
                <span className="font-mono text-xs font-bold text-slate-600">{batch.batch_code}</span>
                <h3 className="font-semibold text-slate-800">{batch.name}</h3>
                <p className="text-sm text-slate-600">{batch.company_name}</p>
              </div>
              <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800">{vi.companyBatchApprovals.demoApproved}</span>
            </article>
          ))}
        </section>
      )}
    </section>
  );
}
