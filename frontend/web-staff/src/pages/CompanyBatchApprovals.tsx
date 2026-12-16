import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, Check, ChevronDown, ChevronUp, ClipboardCheck, Users } from 'lucide-react';
import { companyBatchApprovalsApi } from '../services/companyBatchApprovals';
import { vi } from '../i18n/vi';
import type { CompanyBatchPatientItem, CompanyExamBatchResponse } from '../types/admin-api';

type CompanyBatchApprovalPatient = CompanyBatchPatientItem;
type PendingCompanyExamBatch = CompanyExamBatchResponse;

interface CompanyBatchApprovalsProps {
  token: string;
}

export function CompanyBatchApprovals({ token }: CompanyBatchApprovalsProps) {
  const [batches, setBatches] = useState<PendingCompanyExamBatch[]>([]);
  const [patientsByBatch, setPatientsByBatch] = useState<Record<string, CompanyBatchApprovalPatient[]>>({});
  const [expandedBatchId, setExpandedBatchId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingPatients, setLoadingPatients] = useState<string | null>(null);
  const [approvingBatchId, setApprovingBatchId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const loadBatches = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const pendingBatches = await companyBatchApprovalsApi.listPending(token);
      setBatches(pendingBatches);
      setPatientsByBatch({});
      setExpandedBatchId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : vi.companyBatchApprovals.loadError);
    } finally {
      setLoading(false);
    }
  }, [token]);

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
          </div>
        </div>
      </header>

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
                      {batch.overlap_reason && <p className="max-w-3xl rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{vi.companyBatchApprovals.overlapReason}: {batch.overlap_reason}</p>}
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
                    <span className="inline-flex items-center gap-1.5"><Users size={15} />{batch.total_patients}/{batch.max_quantity} {vi.companyBatchApprovals.capacity}</span>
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

    </section>
  );
}
