import type { CompanyBatchPatientItem as CompanyBatchApprovalPatient, CompanyExamBatchResponse as PendingCompanyExamBatch } from '../types/admin-api';
import { vi } from '../i18n/vi';

async function request<T>(path: string, token: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch(`/api/v1/admin${path}`, { ...init, headers });
  if (!response.ok) {
    let message = vi.companyBatchApprovals.requestFailed.replace('{status}', String(response.status));
    try {
      const body: unknown = await response.json();
      if (body && typeof body === 'object') {
        const errorBody = body as { detail?: unknown; message?: unknown };
        if (typeof errorBody.message === 'string') message = errorBody.message;
        else if (typeof errorBody.detail === 'string') message = errorBody.detail;
      }
    } catch {
      message = vi.companyBatchApprovals.requestFailed.replace('{status}', String(response.status));
    }
    throw new Error(message);
  }
  return (await response.json()) as T;
}

export const companyBatchApprovalsApi = {
  listPending: (token: string) =>
    request<PendingCompanyExamBatch[]>('/company-exam-batches/pending', token),
  listPatients: (token: string, batchId: string) =>
    request<CompanyBatchApprovalPatient[]>(
      `/company-exam-batches/pending/${encodeURIComponent(batchId)}/patients`,
      token,
    ),
  approve: (token: string, batchId: string) =>
    request<PendingCompanyExamBatch>(
      `/company-exam-batches/${encodeURIComponent(batchId)}/approve`,
      token,
      { method: 'POST' },
    ),
};
