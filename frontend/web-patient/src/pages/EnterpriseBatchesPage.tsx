import { useState } from 'react';
import {
  CalendarDays,
  PlusCircle,
  Users,
  UserPlus,
  Ban,
  Trash2,
  X,
  Check,
  Info,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import { patientApi } from '../services/api';
import {
  fetchConflictingPatientBatchMap,
  findOverlappingBatches,
  findPackageForBatch,
  getBatchStatusMeta,
} from '../utils/batchRules';
import type {
  CompanyExamBatchItem,
  CompanyPackageOption,
  CompanyMemberItem,
  CompanyBatchPatientItem,
  CreateBatchRequest,
} from '../types/api';

interface EnterpriseBatchesPageProps {
  token: string;
  companyId: string;
  batches: CompanyExamBatchItem[];
  packages: CompanyPackageOption[];
  members: CompanyMemberItem[];
  onRefresh: () => Promise<void>;
  showCreateModalInit?: boolean;
  onCloseCreateModalInit?: () => void;
}

export function EnterpriseBatchesPage({
  token,
  companyId,
  batches,
  packages,
  members,
  onRefresh,
  showCreateModalInit = false,
  onCloseCreateModalInit,
}: EnterpriseBatchesPageProps) {
  const [showCreateModal, setShowCreateModal] = useState(showCreateModalInit);
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [activeBatch, setActiveBatch] = useState<CompanyExamBatchItem | null>(null);
  const [batchPatients, setBatchPatients] = useState<CompanyBatchPatientItem[]>([]);
  const [selectedPatientIds, setSelectedPatientIds] = useState<string[]>([]);
  const [loadingBatchPatients, setLoadingBatchPatients] = useState(false);
  const [conflictingPatientMap, setConflictingPatientMap] = useState<Record<string, string>>({});
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [createForm, setCreateForm] = useState<CreateBatchRequest>({
    name: '',
    company_package_registration_id: packages[0]?.registration_id || '',
    start_date: new Date().toISOString().split('T')[0],
    end_date: new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0],
    general_notes: '',
    overlap_reason: '',
  });

  const approvedMembers = members.filter((m) => m.company_join_status === 'DA_THAM_GIA');
  const overlappingBatchesOnCreate = findOverlappingBatches(
    batches,
    createForm.start_date,
    createForm.end_date,
  );

  // Mở modal tạo đợt khám mới
  function openCreateModal() {
    setCreateForm({
      name: '',
      company_package_registration_id: packages[0]?.registration_id || '',
      start_date: new Date().toISOString().split('T')[0],
      end_date: new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0],
      general_notes: '',
      overlap_reason: '',
    });
    setShowCreateModal(true);
  }

  // Xử lý tạo đợt khám (D05)
  async function handleCreateBatch(e: React.FormEvent) {
    e.preventDefault();
    if (!createForm.company_package_registration_id) {
      setError('Vui lòng chọn hợp đồng gói khám sức khỏe.');
      return;
    }
    if (!createForm.name.trim()) {
      setError('Vui lòng nhập tên đợt khám.');
      return;
    }
    if (overlappingBatchesOnCreate.length > 0 && !(createForm.overlap_reason || '').trim()) {
      setError('Khoảng thời gian trùng với đợt khác. Vui lòng nhập lý do trùng lịch.');
      return;
    }
    setActionBusy(true);
    setError(null);
    try {
      await patientApi.createCompanyBatch(token, companyId, {
        ...createForm,
        overlap_reason: overlappingBatchesOnCreate.length > 0 ? createForm.overlap_reason?.trim() : undefined,
      });
      setShowCreateModal(false);
      onCloseCreateModalInit?.();
      setNotice(`Đã tạo đợt khám "${createForm.name}" thành công!`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi khi tạo đợt khám');
    } finally {
      setActionBusy(false);
    }
  }

  // Hủy đợt khám (D06.2)
  async function handleCancelBatch(batchId: string, batchName: string) {
    if (!window.confirm(`Bạn có chắc chắn muốn hủy đợt khám "${batchName}"?`)) return;
    setActionBusy(true);
    setError(null);
    try {
      await patientApi.cancelCompanyBatch(token, companyId, batchId);
      setNotice(`Đã hủy đợt khám "${batchName}".`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi khi hủy đợt khám');
    } finally {
      setActionBusy(false);
    }
  }

  // Xem chi tiết nhân viên trong đợt (D07)
  async function handleOpenDetail(batch: CompanyExamBatchItem) {
    setActiveBatch(batch);
    setShowDetailModal(true);
    setLoadingBatchPatients(true);
    try {
      const list = await patientApi.batchPatients(token, companyId, batch.id);
      setBatchPatients(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách nhân sự');
    } finally {
      setLoadingBatchPatients(false);
    }
  }

  // Xóa nhân viên khỏi đợt khám (D06.1)
  async function handleRemovePatientFromBatch(patientId: string, patientName: string) {
    if (!activeBatch) return;
    if (!window.confirm(`Xóa nhân viên "${patientName}" khỏi đợt này?`)) return;
    setActionBusy(true);
    try {
      await patientApi.removeBatchPatient(token, companyId, activeBatch.id, patientId);
      setNotice(`Đã xóa ${patientName} khỏi đợt khám.`);
      const updated = await patientApi.batchPatients(token, companyId, activeBatch.id);
      setBatchPatients(updated);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa nhân viên');
    } finally {
      setActionBusy(false);
    }
  }

  // Mở modal gán nhân viên vào đợt (D05)
  async function handleOpenAssign(batch: CompanyExamBatchItem) {
    setActiveBatch(batch);
    setSelectedPatientIds([]);
    setConflictingPatientMap({});
    setShowAssignModal(true);
    setLoadingBatchPatients(true);
    try {
      const [existing, conflicts] = await Promise.all([
        patientApi.batchPatients(token, companyId, batch.id),
        fetchConflictingPatientBatchMap(token, companyId, batch, batches),
      ]);
      setBatchPatients(existing);
      setConflictingPatientMap(conflicts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách');
    } finally {
      setLoadingBatchPatients(false);
    }
  }

  // Chọn / bỏ chọn nhân viên
  function toggleSelectPatient(patientId: string) {
    if (conflictingPatientMap[patientId]) return;
    setSelectedPatientIds((prev) =>
      prev.includes(patientId) ? prev.filter((id) => id !== patientId) : [...prev, patientId],
    );
  }

  // Xác nhận gán nhân sự vào đợt (D05)
  async function handleConfirmAssign() {
    if (!activeBatch || selectedPatientIds.length === 0) return;
    if (activeBatchPackage && selectedPatientIds.length > activeBatchPackage.quantity_available) {
      setError(
        `Vượt quá hạn mức suất còn lại của gói (${activeBatchPackage.quantity_available} suất).`,
      );
      return;
    }
    setActionBusy(true);
    setError(null);
    try {
      await patientApi.assignBatchPatients(token, companyId, activeBatch.id, selectedPatientIds);
      setNotice(`Đã gán ${selectedPatientIds.length} nhân viên vào đợt "${activeBatch.name}"!`);
      setShowAssignModal(false);
      setSelectedPatientIds([]);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi khi gán nhân viên');
    } finally {
      setActionBusy(false);
    }
  }

  const existingPatientIdsInBatch = new Set(batchPatients.map((p) => p.patient_id));
  const availableMembersToAssign = approvedMembers.filter(
    (m) => !existingPatientIdsInBatch.has(m.patient_id),
  );
  const selectableMembersToAssign = availableMembersToAssign.filter(
    (m) => !conflictingPatientMap[m.patient_id],
  );
  const activeBatchPackage = findPackageForBatch(packages, activeBatch);
  const isOverPackageQuota = Boolean(
    activeBatchPackage && selectedPatientIds.length > activeBatchPackage.quantity_available,
  );

  return (
    <section className="space-y-4">
      {/* Tiêu đề & Nút Tạo đợt */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-black text-slate-900">Quản lý đợt khám</h2>
          <p className="text-[11px] text-slate-500">
            Theo dõi tiến độ khám và phân bổ nhân sự (D05 - D07)
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-blue-700"
        >
          <PlusCircle size={15} />
          Tạo đợt khám
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl bg-rose-50 p-3 text-xs text-rose-700">
          <AlertTriangle size={15} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800">
          <CheckCircle2 size={15} className="shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Danh sách đợt khám */}
      {batches.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white py-12 text-center text-xs text-slate-500 space-y-3">
          <CalendarDays size={36} className="mx-auto text-slate-300" />
          <p className="font-medium">Chưa có đợt khám sức khỏe nào được tạo.</p>
          <button
            type="button"
            onClick={openCreateModal}
            className="rounded-xl bg-blue-50 px-4 py-2 font-bold text-blue-700 hover:bg-blue-100"
          >
            + Bấm vào đây để tạo đợt khám đầu tiên
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {batches.map((b) => {
            const isCancelled = b.status === 'CANCELLED';
            const isCompleted = b.status === 'COMPLETED';
            const percent =
              b.total_patients > 0
                ? Math.round((b.completed_patients / b.total_patients) * 100)
                : 0;

            return (
              <div
                key={b.id}
                className={`rounded-2xl border p-4 space-y-3 text-xs transition ${
                  isCancelled
                    ? 'border-slate-200 bg-slate-50/70 opacity-70'
                    : 'border-slate-200 bg-white hover:border-blue-300 shadow-sm'
                }`}
              >
                {/* Header đợt khám */}
                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                        {b.batch_code}
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                          getBatchStatusMeta(b.status).className
                        }`}
                      >
                        {getBatchStatusMeta(b.status).label}
                      </span>
                    </div>
                    <h3 className="font-black text-slate-900 text-sm mt-1">{b.name}</h3>
                    <p className="text-[11px] text-blue-600 font-semibold mt-0.5">
                      {b.package_name || 'Gói khám sức khỏe'}
                    </p>
                  </div>

                  <div className="text-right text-[11px] text-slate-500 font-medium">
                    {b.start_date} <span className="text-slate-300">→</span> {b.end_date}
                  </div>
                </div>

                {/* Chỉ số dẫn xuất từ ERD: [TongSoNhanVien], [SoDaKham], [SoVang], [ChuaKham] */}
                <div className="grid grid-cols-4 gap-2 rounded-xl bg-slate-50 p-2.5 text-center">
                  <div className="space-y-0.5">
                    <span className="text-[10px] text-slate-400 block font-medium">Tổng số NV</span>
                    <span className="text-sm font-black text-slate-800">{b.total_patients}</span>
                  </div>
                  <div className="space-y-0.5">
                    <span className="text-[10px] text-emerald-600 block font-medium">Đã khám</span>
                    <span className="text-sm font-black text-emerald-600">{b.completed_patients}</span>
                  </div>
                  <div className="space-y-0.5">
                    <span className="text-[10px] text-amber-600 block font-medium">Chưa khám</span>
                    <span className="text-sm font-black text-amber-600">{b.pending_patients}</span>
                  </div>
                  <div className="space-y-0.5">
                    <span className="text-[10px] text-rose-500 block font-medium">Vắng mặt</span>
                    <span className="text-sm font-black text-rose-500">{b.absent_patients}</span>
                  </div>
                </div>

                {/* Thanh tiến độ */}
                <div className="space-y-1">
                  <div className="flex justify-between text-[10px] text-slate-400 font-medium">
                    <span>Tiến độ hoàn thành đợt khám</span>
                    <span className="font-bold text-slate-700">{percent}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full bg-blue-600 rounded-full transition-all duration-300"
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                </div>

                {/* Các nút thao tác */}
                {!isCancelled && (
                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                    {!isCompleted && (
                      <button
                        type="button"
                        onClick={() => handleCancelBatch(b.id, b.name)}
                        disabled={actionBusy}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                      >
                        <Ban size={13} />
                        Hủy đợt
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleOpenAssign(b)}
                      disabled={actionBusy || isCompleted}
                      className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50/60 px-3 py-1.5 text-[11px] font-bold text-blue-700 hover:bg-blue-100 disabled:opacity-50"
                    >
                      <UserPlus size={13} />
                      Gán nhân sự
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenDetail(b)}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-slate-800"
                    >
                      <Users size={13} />
                      Xem nhân sự ({b.total_patients})
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal 1: Tạo đợt khám mới (D05) */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <CalendarDays className="text-blue-600" size={20} />
                <h4 className="text-base font-bold text-slate-900">Tạo đợt khám mới cho nhân viên</h4>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowCreateModal(false);
                  onCloseCreateModalInit?.();
                }}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateBatch} className="space-y-3 overflow-y-auto flex-1 pr-1 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Gói khám đăng ký *</label>
                {packages.length === 0 ? (
                  <div className="rounded-xl bg-amber-50 p-2.5 text-[11px] text-amber-800 border border-amber-200">
                    Doanh nghiệp chưa có hợp đồng gói khám còn hiệu lực.
                  </div>
                ) : (
                  <select
                    required
                    value={createForm.company_package_registration_id}
                    onChange={(e) =>
                      setCreateForm({ ...createForm, company_package_registration_id: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-blue-500 font-medium"
                  >
                    {packages.map((pkg) => (
                      <option key={pkg.registration_id} value={pkg.registration_id}>
                        {pkg.package_name} (Còn {pkg.quantity_available}/{pkg.quantity_registered} suất)
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tên đợt khám *</label>
                <input
                  type="text"
                  required
                  placeholder="Ví dụ: Đợt 1 - Khám sức khỏe Khối Công nghệ"
                  value={createForm.name}
                  onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-blue-500 font-medium"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Ngày bắt đầu *</label>
                  <input
                    type="date"
                    required
                    value={createForm.start_date}
                    onChange={(e) => setCreateForm({ ...createForm, start_date: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Ngày kết thúc *</label>
                  <input
                    type="date"
                    required
                    value={createForm.end_date}
                    onChange={(e) => setCreateForm({ ...createForm, end_date: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Ghi chú chung cho đợt</label>
                <textarea
                  rows={2}
                  placeholder="Hướng dẫn nhân viên nhịn ăn sáng, địa điểm tập trung..."
                  value={createForm.general_notes ?? ''}
                  onChange={(e) => setCreateForm({ ...createForm, general_notes: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-blue-500"
                />
              </div>

              {overlappingBatchesOnCreate.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-2">
                  <div className="flex items-start gap-2 text-[11px] text-amber-800">
                    <AlertTriangle size={15} className="shrink-0 mt-0.5" />
                    <span>
                      Khoảng thời gian này trùng với đợt:{' '}
                      <strong>{overlappingBatchesOnCreate.map((b) => b.name).join(', ')}</strong>.
                      Vui lòng nhập lý do để tiếp tục tạo đợt.
                    </span>
                  </div>
                  <div>
                    <label className="block font-semibold text-amber-900 mb-1">
                      Lý do trùng thời gian *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Ví dụ: Chia ca khám theo khu vực hoặc khám bổ sung..."
                      value={createForm.overlap_reason ?? ''}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, overlap_reason: e.target.value })
                      }
                      className="w-full rounded-xl border border-amber-300 bg-white p-2.5 outline-none focus:border-amber-500"
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateModal(false);
                    onCloseCreateModalInit?.();
                  }}
                  className="rounded-xl border border-slate-200 px-3.5 py-2 font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={actionBusy || packages.length === 0}
                  className="rounded-xl bg-blue-600 px-4 py-2 font-bold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {actionBusy ? 'Đang tạo...' : 'Xác nhận tạo đợt'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Gán nhân viên vào đợt (D05) */}
      {showAssignModal && activeBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl space-y-4 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h4 className="text-base font-bold text-slate-900">Gán nhân sự vào đợt khám</h4>
                <p className="text-[11px] text-slate-500">{activeBatch.name} ({activeBatch.batch_code})</p>
              </div>
              <button
                type="button"
                onClick={() => setShowAssignModal(false)}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            {activeBatchPackage && (
              <div
                className={`rounded-xl p-2.5 text-[11px] font-medium border ${
                  isOverPackageQuota
                    ? 'border-rose-200 bg-rose-50 text-rose-700'
                    : 'border-slate-200 bg-slate-50 text-slate-700'
                }`}
              >
                Hạn mức gói <strong>{activeBatchPackage.package_name}</strong>: đã dùng{' '}
                <strong>
                  {activeBatchPackage.quantity_used}/{activeBatchPackage.quantity_registered}
                </strong>{' '}
                · Còn lại <strong>{activeBatchPackage.quantity_available} suất</strong>
                {isOverPackageQuota && ' (Đang chọn vượt quá hạn mức còn lại!)'}
              </div>
            )}

            <div className="flex items-center justify-between bg-blue-50/70 p-2.5 rounded-xl text-xs text-blue-800">
              <span>Đã chọn: <strong>{selectedPatientIds.length}</strong> nhân viên</span>
              {selectableMembersToAssign.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (selectedPatientIds.length === selectableMembersToAssign.length) {
                      setSelectedPatientIds([]);
                    } else {
                      setSelectedPatientIds(selectableMembersToAssign.map((m) => m.patient_id));
                    }
                  }}
                  className="font-bold text-blue-600 hover:underline"
                >
                  {selectedPatientIds.length === selectableMembersToAssign.length
                    ? 'Bỏ chọn tất cả'
                    : 'Chọn tất cả hợp lệ'}
                </button>
              )}
            </div>

            {loadingBatchPatients ? (
              <div className="py-8 text-center text-xs text-slate-400">Đang tải danh sách...</div>
            ) : availableMembersToAssign.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 space-y-1">
                <Info size={24} className="mx-auto text-slate-300" />
                <p>Tất cả nhân sự đã có trong đợt hoặc chưa có nhân sự mới.</p>
              </div>
            ) : (
              <div className="space-y-1.5 overflow-y-auto max-h-64 pr-1 text-xs">
                {availableMembersToAssign.map((m) => {
                  const conflictBatchNames = conflictingPatientMap[m.patient_id];
                  const isConflict = Boolean(conflictBatchNames);
                  const isSelected = selectedPatientIds.includes(m.patient_id);
                  return (
                    <div
                      key={m.patient_id}
                      onClick={() => toggleSelectPatient(m.patient_id)}
                      className={`flex items-center justify-between p-2.5 rounded-xl border transition ${
                        isConflict
                          ? 'border-amber-200 bg-amber-50/60 opacity-75 cursor-not-allowed'
                          : isSelected
                          ? 'border-blue-500 bg-blue-50/50 cursor-pointer'
                          : 'border-slate-200 bg-white hover:border-slate-300 cursor-pointer'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <div
                          className={`flex h-5 w-5 items-center justify-center rounded-md border ${
                            isConflict
                              ? 'border-amber-300 bg-amber-100 text-amber-600'
                              : isSelected
                              ? 'border-blue-600 bg-blue-600 text-white'
                              : 'border-slate-300 bg-white'
                          }`}
                        >
                          {isSelected && <Check size={13} strokeWidth={3} />}
                        </div>
                        <div>
                          <strong className="text-slate-900 block">{m.full_name}</strong>
                          <span className="text-[10px] text-slate-400">
                            {m.patient_code} {m.employee_code && `· Mã NV: ${m.employee_code}`} {m.department && `· ${m.department}`}
                          </span>
                          {isConflict && (
                            <span className="block text-[10px] font-semibold text-amber-700 mt-0.5">
                              Trùng lịch: {conflictBatchNames}
                            </span>
                          )}
                        </div>
                      </div>
                      <span className="text-[10px] text-slate-500">{m.phone_number}</span>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowAssignModal(false)}
                className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={actionBusy || selectedPatientIds.length === 0 || isOverPackageQuota}
                onClick={() => void handleConfirmAssign()}
                className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {actionBusy ? 'Đang gán...' : `Xác nhận gán (${selectedPatientIds.length})`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 3: Xem chi tiết nhân viên trong đợt (D07) */}
      {showDetailModal && activeBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl space-y-4 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h4 className="text-base font-bold text-slate-900">Danh sách nhân sự đợt khám</h4>
                <p className="text-[11px] text-slate-500 font-medium">
                  {activeBatch.name} · {batchPatients.length} nhân viên
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowDetailModal(false)}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            {loadingBatchPatients ? (
              <div className="py-8 text-center text-xs text-slate-400">Đang tải danh sách...</div>
            ) : batchPatients.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                Chưa có nhân viên nào được gán vào đợt khám này.
              </div>
            ) : (
              <div className="space-y-2 overflow-y-auto max-h-72 pr-1 text-xs">
                {batchPatients.map((p) => {
                  const isCompleted = p.status === 'COMPLETED';
                  const isCheckedIn = p.status === 'CHECKED_IN';
                  const isAbsent = p.status === 'ABSENT';

                  return (
                    <div
                      key={p.id}
                      className="flex items-center justify-between p-3 rounded-xl border border-slate-200 bg-white hover:border-slate-300"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          <strong className="text-slate-900">{p.full_name}</strong>
                          <span className="font-mono text-[10px] text-slate-400">({p.patient_code})</span>
                        </div>
                        <div className="text-[10px] text-slate-500">
                          SĐT: {p.phone_number} {p.department && `· ${p.department}`} {p.employee_code && `· Mã: ${p.employee_code}`}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                            isCompleted
                              ? 'bg-emerald-100 text-emerald-800'
                              : isCheckedIn
                              ? 'bg-blue-100 text-blue-800'
                              : isAbsent
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {isCompleted
                            ? 'Đã khám'
                            : isCheckedIn
                            ? 'Đã tiếp nhận'
                            : isAbsent
                            ? 'Vắng mặt'
                            : 'Chưa khám'}
                        </span>

                        {!isCompleted && !isCheckedIn && (
                          <button
                            type="button"
                            onClick={() => handleRemovePatientFromBatch(p.patient_id, p.full_name)}
                            disabled={actionBusy}
                            title="Xóa khỏi đợt khám"
                            className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex items-center justify-end pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowDetailModal(false)}
                className="rounded-xl bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
