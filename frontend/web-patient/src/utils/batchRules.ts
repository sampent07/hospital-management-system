import { patientApi } from '../services/api';
import type { CompanyExamBatchItem, CompanyPackageOption } from '../types/api';

/**
 * Tìm các đợt khám đang hiệu lực có khoảng thời gian giao với [startDate, endDate].
 */
export function findOverlappingBatches(
  batches: CompanyExamBatchItem[],
  startDate: string,
  endDate: string,
  excludeBatchId?: string,
): CompanyExamBatchItem[] {
  if (!startDate || !endDate || endDate < startDate) {
    return [];
  }
  return batches.filter(
    (b) =>
      b.id !== excludeBatchId &&
      b.status !== 'CANCELLED' &&
      b.start_date <= endDate &&
      b.end_date >= startDate,
  );
}

/**
 * Nhãn và màu hiển thị trạng thái đợt khám (đã bỏ trạng thái Bản nháp).
 */
export function getBatchStatusMeta(status: CompanyExamBatchItem['status'] | string): {
  label: string;
  className: string;
} {
  switch (status) {
    case 'IN_PROGRESS':
      return { label: 'Đang diễn ra', className: 'bg-emerald-100 text-emerald-700' };
    case 'COMPLETED':
      return { label: 'Hoàn thành', className: 'bg-slate-200 text-slate-700' };
    case 'CANCELLED':
      return { label: 'Đã hủy', className: 'bg-rose-100 text-rose-700' };
    case 'CONFIRMED':
    default:
      return { label: 'Đã xác nhận', className: 'bg-blue-100 text-blue-700' };
  }
}

/**
 * Tìm gói đăng ký tương ứng với đợt khám để hiển thị hạn mức suất còn lại.
 */
export function findPackageForBatch(
  packages: CompanyPackageOption[],
  batch: CompanyExamBatchItem | null,
): CompanyPackageOption | undefined {
  if (!batch) return undefined;
  return packages.find((p) => p.registration_id === batch.company_package_registration_id);
}

/**
 * Lấy danh sách nhân viên đã được gán vào các đợt khác có lịch trùng với đợt hiện tại.
 */
export async function fetchConflictingPatientBatchMap(
  token: string,
  companyId: string,
  activeBatch: CompanyExamBatchItem,
  allBatches: CompanyExamBatchItem[],
): Promise<Record<string, string>> {
  const overlapping = findOverlappingBatches(
    allBatches,
    activeBatch.start_date,
    activeBatch.end_date,
    activeBatch.id,
  );
  if (overlapping.length === 0) {
    return {};
  }
  const results = await Promise.all(
    overlapping.map(async (b) => {
      const patients = await patientApi.batchPatients(token, companyId, b.id);
      return { batchName: b.name, patients };
    }),
  );
  const conflictMap: Record<string, string> = {};
  for (const { batchName, patients } of results) {
    for (const p of patients) {
      conflictMap[p.patient_id] = conflictMap[p.patient_id]
        ? `${conflictMap[p.patient_id]}, ${batchName}`
        : batchName;
    }
  }
  return conflictMap;
}
