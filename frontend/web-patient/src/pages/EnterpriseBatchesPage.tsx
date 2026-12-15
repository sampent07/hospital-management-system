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
import { ApiError, patientApi } from '../services/api';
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

interface BatchOverlapWarning { id: string; name: string; start_date: string; end_date: string; }

function getBatchOverlapWarning(error: unknown): BatchOverlapWarning[] | null {
  if (!(error instanceof ApiError) || error.code !== 'BATCH_DATE_OVERLAP') return null;
  const batches = error.details?.overlapping_batches;
  return Array.isArray(batches) ? batches as BatchOverlapWarning[] : [];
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
  const [pendingPatientRemoval, setPendingPatientRemoval] = useState<{ patientId: string; name: string } | null>(null);
  const [batchPatients, setBatchPatients] = useState<CompanyBatchPatientItem[]>([]);
  const [selectedPatientIds, setSelectedPatientIds] = useState<string[]>([]);
  const [loadingBatchPatients, setLoadingBatchPatients] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [overlapWarning, setOverlapWarning] = useState<BatchOverlapWarning[]>([]);

  const [createForm, setCreateForm] = useState<CreateBatchRequest>({
    name: '',
    company_package_registration_id: packages[0]?.registration_id || '',
    start_date: new Date().toISOString().split('T')[0],
    end_date: new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0],
    max_quantity: Math.max(1, packages[0]?.quantity_available ?? 1),
    overlap_reason: '',
    general_notes: '',
  });

  const approvedMembers = members.filter((m) => m.company_join_status === 'DA_THAM_GIA');

  // Mở modal tạo đợt khám mới
  function openCreateModal() {
    setCreateForm({
      name: '',
      company_package_registration_id: packages[0]?.registration_id || '',
      start_date: new Date().toISOString().split('T')[0],
      end_date: new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0],
      max_quantity: Math.max(1, packages[0]?.quantity_available ?? 1),
      overlap_reason: '',
      general_notes: '',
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
    setActionBusy(true);
    setError(null);
    try {
      await patientApi.createCompanyBatch(token, companyId, {
        ...createForm,
        overlap_reason: createForm.overlap_reason?.trim() || undefined,
      });
      setShowCreateModal(false);
      setOverlapWarning([]);
      onCloseCreateModalInit?.();
      setNotice(`Đã tạo đợt khám "${createForm.name}" thành công!`);
      await onRefresh();
    } catch (err) {
      const warning = getBatchOverlapWarning(err);
      if (warning) {
        setOverlapWarning(warning);
        setError(null);
      } else {
        setError(err instanceof Error ? err.message : 'Lỗi khi tạo đợt khám');
      }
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
    setPendingPatientRemoval({ patientId, name: patientName });
  }

  async function handleConfirmRemovePatientFromBatch() {
    if (!activeBatch || !pendingPatientRemoval) return;
    setActionBusy(true);
    try {
      await patientApi.removeBatchPatient(token, companyId, activeBatch.id, pendingPatientRemoval.patientId);
      setNotice(`Đã xóa ${pendingPatientRemoval.name} khỏi đợt khám.`);
      setPendingPatientRemoval(null);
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
    setShowAssignModal(true);
    setLoadingBatchPatients(true);
    try {
      const existing = await patientApi.batchPatients(token, companyId, batch.id);
      setBatchPatients(existing);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách');
    } finally {
      setLoadingBatchPatients(false);
    }
  }

  // Chọn / bỏ chọn nhân viên
  function toggleSelectPatient(patientId: string) {
    setSelectedPatientIds((prev) =>
      prev.includes(patientId) ? prev.filter((id) => id !== patientId) : [...prev, patientId],
    );
  }

  // Xác nhận gán nhân sự vào đợt (D05)
  async function handleConfirmAssign() {
    if (!activeBatch || selectedPatientIds.length === 0) return;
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
                          b.status === 'CONFIRMED'
                            ? 'bg-blue-100 text-blue-700'
                            : b.status === 'IN_PROGRESS'
                            ? 'bg-emerald-100 text-emerald-700'
                            : b.status === 'COMPLETED'
                            ? 'bg-slate-200 text-slate-700'
                            : b.status === 'CANCELLED'
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {b.status === 'CONFIRMED'
                          ? 'Đã xác nhận'
                          : b.status === 'IN_PROGRESS'
                          ? 'Đang diễn ra'
                          : b.status === 'COMPLETED'
                          ? 'Hoàn thành'
                          : b.status === 'CANCELLED'
                          ? 'Đã hủy'
                          : b.status}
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
                      setCreateForm({ ...createForm, company_package_registration_id: e.target.value,
                        max_quantity: Math.max(1, packages.find((pkg) => pkg.registration_id === e.target.value)?.quantity_available ?? 1) })
                    }
                    className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-blue-500 font-medium"
                  >
                    {packages.map((pkg) => (
                      <option key={pkg.registration_id} value={pkg.registration_id}>
                        {pkg.package_name} · ĐK {pkg.registration_id.slice(0, 8)} (đã dành {pkg.quantity_reserved}, còn {pkg.quantity_available}/{pkg.quantity_registered} suất)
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
                <label className="block font-semibold text-slate-700 mb-1">Số nhân viên tối đa của đợt *</label>
                <input type="number" min={1} max={packages.find((pkg) => pkg.registration_id === createForm.company_package_registration_id)?.quantity_available} required disabled={(packages.find((pkg) => pkg.registration_id === createForm.company_package_registration_id)?.quantity_available ?? 0) <= 0}
                  value={createForm.max_quantity}
                  onChange={(e) => setCreateForm({ ...createForm, max_quantity: Number(e.target.value) })}
                  className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-blue-500" />
              </div>

              {overlapWarning.length > 0 && (
                <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950">
                  <p className="font-bold">Khoảng ngày này giao với đợt khám chưa hủy:</p>
                  <ul className="list-disc space-y-1 pl-5">
                    {overlapWarning.map((batch) => <li key={batch.id}>{batch.name} ({batch.start_date} → {batch.end_date})</li>)}
                  </ul>
                  <label className="block font-semibold">Lý do vẫn mở đợt giao ngày (ít nhất 5 ký tự) *</label>
                  <textarea required minLength={5} maxLength={1000} value={createForm.overlap_reason ?? ''}
                    onChange={(e) => setCreateForm({ ...createForm, overlap_reason: e.target.value })}
                    className="w-full rounded-lg border border-amber-300 bg-white p-2 outline-none" />
                </div>
              )}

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
                  disabled={actionBusy || (packages.find((pkg) => pkg.registration_id === createForm.company_package_registration_id)?.quantity_available ?? 0) <= 0}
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

            <div className="flex items-center justify-between bg-blue-50/70 p-2.5 rounded-xl text-xs text-blue-800">
              <span>Đã chọn: <strong>{selectedPatientIds.length}</strong> nhân viên</span>
              {availableMembersToAssign.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (selectedPatientIds.length === availableMembersToAssign.length) {
                      setSelectedPatientIds([]);
                    } else {
                      setSelectedPatientIds(availableMembersToAssign.map((m) => m.patient_id));
                    }
                  }}
                  className="font-bold text-blue-600 hover:underline"
                >
                  {selectedPatientIds.length === availableMembersToAssign.length
                    ? 'Bỏ chọn tất cả'
                    : 'Chọn tất cả'}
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
                  const isSelected = selectedPatientIds.includes(m.patient_id);
                  return (
                    <div
                      key={m.patient_id}
                      onClick={() => toggleSelectPatient(m.patient_id)}
                      className={`flex items-center justify-between p-2.5 rounded-xl border cursor-pointer transition ${
                        isSelected
                          ? 'border-blue-500 bg-blue-50/50'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <div
                          className={`flex h-5 w-5 items-center justify-center rounded-md border ${
                            isSelected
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
                disabled={actionBusy || selectedPatientIds.length === 0}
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
      {pendingPatientRemoval && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm">
          <div role="dialog" aria-modal="true" aria-labelledby="remove-patient-title" className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-rose-100 text-rose-700"><Trash2 size={18} /></span><div className="min-w-0 flex-1"><h3 id="remove-patient-title" className="text-sm font-extrabold text-slate-900">Xóa nhân viên khỏi đợt khám?</h3><p className="mt-2 text-xs leading-relaxed text-slate-600">Bạn có chắc muốn xóa <strong className="text-slate-900">{pendingPatientRemoval.name}</strong> khỏi đợt này không?</p></div><button type="button" aria-label="Đóng hộp thoại" disabled={actionBusy} onClick={() => setPendingPatientRemoval(null)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-50"><X size={17} /></button></div>
            <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-3"><button type="button" disabled={actionBusy} onClick={() => setPendingPatientRemoval(null)} className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50">Giữ lại</button><button type="button" disabled={actionBusy} onClick={() => void handleConfirmRemovePatientFromBatch()} className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"><Trash2 size={14} />{actionBusy ? 'Đang xóa...' : 'Xóa nhân viên'}</button></div>
          </div>
        </div>
      )}
    </section>
  );
}
