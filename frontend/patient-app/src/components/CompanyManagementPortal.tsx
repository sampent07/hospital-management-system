import { useState, useEffect, useCallback } from 'react';
import {
  Building2,
  Users,
  UserCheck,
  UserX,
  UserPlus,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  Clock,
  ShieldCheck,
  RefreshCw,
  X,
  CalendarDays,
  PlusCircle,
  Trash2,
  Check,
  Ban,
  Info,
  KeyRound,
} from 'lucide-react';
import { ApiError, patientApi } from '../services/api';
import { CompanyJoinCodePanel } from './CompanyJoinCodePanel';
import { DateRangePicker } from './DateRangePicker';
import type {
  CompanySummary,
  CompanyMemberItem,
  HealthSummaryItem,
  CompanyExamBatchItem,
  CompanyPackageOption,
  CompanyBatchPatientItem,
  CompanyMemberProxyCreateRequest,
  CreateBatchRequest,
  PackageSummary,
} from '../types/api';

interface CompanyManagementPortalProps {
  token: string;
  company: CompanySummary;
  onRefresh?: () => void;
}

interface BatchOverlapWarning { id: string; name: string; start_date: string; end_date: string; }

function getBatchOverlapWarning(error: unknown): BatchOverlapWarning[] | null {
  if (!(error instanceof ApiError) || error.code !== 'BATCH_DATE_OVERLAP') return null;
  const batches = error.details?.overlapping_batches;
  return Array.isArray(batches) ? batches as BatchOverlapWarning[] : [];
}

type TabType = 'pending' | 'members' | 'batches' | 'summaries' | 'join-code';

export function CompanyManagementPortal({ token, company }: CompanyManagementPortalProps) {
  const [activeTab, setActiveTab] = useState<TabType>('batches');
  const [members, setMembers] = useState<CompanyMemberItem[]>([]);
  const [healthSummaries, setHealthSummaries] = useState<HealthSummaryItem[]>([]);
  const [batches, setBatches] = useState<CompanyExamBatchItem[]>([]);
  const [packages, setPackages] = useState<CompanyPackageOption[]>([]);
  const [packageCatalog, setPackageCatalog] = useState<PackageSummary[]>([]);
  const [packageRequests, setPackageRequests] = useState<{ id: string; package_id: string; quantity_registered: number; valid_from: string; valid_to: string; status: string; review_note: string | null }[]>([]);
  const [packageOrder, setPackageOrder] = useState({ package_id: '', quantity: '1', valid_from: '', valid_to: '' });
  const [loading, setLoading] = useState(true);
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Modal tạo hộ hồ sơ nhân viên
  const [showProxyModal, setShowProxyModal] = useState(false);
  const [proxyForm, setProxyForm] = useState<CompanyMemberProxyCreateRequest>({
    full_name: '',
    date_of_birth: '',
    gender: 'MALE',
    phone_number: '',
    id_card_number: '',
    email: '',
    address: '',
  });

  // Modal từ chối nhân viên kèm lý do (D03)
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [rejectingPatient, setRejectingPatient] = useState<{ id: string; name: string } | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');

  // Modal tạo đợt khám mới (D05)
  const [showCreateBatchModal, setShowCreateBatchModal] = useState(false);
  const [createBatchForm, setCreateBatchForm] = useState<CreateBatchRequest>({
    name: '',
    company_package_registration_id: '',
    start_date: new Date().toISOString().split('T')[0],
    end_date: new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0],
    max_quantity: 1,
    overlap_reason: '',
    general_notes: '',
  });
  const [batchOverlapWarning, setBatchOverlapWarning] = useState<BatchOverlapWarning[]>([]);

  // Modal chi tiết đợt khám / Xem nhân sự (D06, D07)
  const [showBatchDetailModal, setShowBatchDetailModal] = useState(false);
  const [activeBatch, setActiveBatch] = useState<CompanyExamBatchItem | null>(null);
  const [pendingBatchPatientRemoval, setPendingBatchPatientRemoval] = useState<{ patientId: string; name: string } | null>(null);
  const [batchPatients, setBatchPatients] = useState<CompanyBatchPatientItem[]>([]);
  const [loadingBatchPatients, setLoadingBatchPatients] = useState(false);

  // Modal gán nhân viên vào đợt khám (D05)
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [selectedPatientIds, setSelectedPatientIds] = useState<string[]>([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [membersData, summariesData, batchesData, packagesData, catalogData, requestsData] = await Promise.all([
        patientApi.companyMembers(token, company.id),
        patientApi.companyHealthSummaries(token, company.id).catch(() => []),
        patientApi.companyBatches(token, company.id).catch(() => []),
        patientApi.companyPackages(token, company.id).catch(() => []),
        patientApi.packages().catch(() => []),
        patientApi.companyPackageRequests(token, company.id).catch(() => []),
      ]);
      setMembers(membersData);
      setHealthSummaries(summariesData);
      setBatches(batchesData);
      setPackages(packagesData);
      const enterpriseCatalog = catalogData.filter((pkg) => pkg.package_type === 'ENTERPRISE');
      setPackageCatalog(enterpriseCatalog);
      setPackageRequests(requestsData);
      if (!packageOrder.package_id && enterpriseCatalog.length) {
        setPackageOrder((prev) => ({ ...prev, package_id: enterpriseCatalog[0].id }));
      }

      // Mặc định chọn gói khám đầu tiên nếu có
      if (packagesData.length > 0 && !createBatchForm.company_package_registration_id) {
        setCreateBatchForm((prev) => ({
          ...prev,
          company_package_registration_id: packagesData[0].registration_id,
          max_quantity: Math.max(1, packagesData[0].quantity_available),
        }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải dữ liệu doanh nghiệp');
    } finally {
      setLoading(false);
    }
  }, [token, company.id, createBatchForm.company_package_registration_id, packageOrder.package_id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const pendingMembers = members.filter((m) => m.company_join_status === 'CHO_DUYET');
  const approvedMembers = members.filter((m) => m.company_join_status === 'DA_THAM_GIA');
  const selectedCreatePackage = packages.find((pkg) => pkg.registration_id === createBatchForm.company_package_registration_id);

  // Duyệt nhân viên
  async function handleApprove(patientId: string, name: string) {
    setActionBusy(true);
    setError(null);
    try {
      await patientApi.approveCompanyMember(token, company.id, patientId);
      setNotice(`Đã duyệt nhân viên ${name} thành công!`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi khi duyệt nhân viên');
    } finally {
      setActionBusy(false);
    }
  }

  // Mở modal từ chối
  function openRejectModal(patientId: string, name: string) {
    setRejectingPatient({ id: patientId, name });
    setRejectionReason('Thông tin nhân sự không khớp danh sách nội bộ');
    setShowRejectModal(true);
  }

  // Xác nhận từ chối kèm lý do
  async function handleConfirmReject() {
    if (!rejectingPatient) return;
    setActionBusy(true);
    setError(null);
    try {
      await patientApi.rejectCompanyMember(token, company.id, rejectingPatient.id, rejectionReason.trim());
      setNotice(`Đã từ chối yêu cầu của ${rejectingPatient.name}.`);
      setShowRejectModal(false);
      setRejectingPatient(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi khi từ chối yêu cầu');
    } finally {
      setActionBusy(false);
    }
  }

  // Tạo hộ nhân viên chưa dùng app (D04.1)
  async function handleCreateProxy(e: React.FormEvent) {
    e.preventDefault();
    if (!proxyForm.full_name || !proxyForm.date_of_birth || !proxyForm.phone_number) {
      setError('Vui lòng điền đầy đủ họ tên, ngày sinh và số điện thoại.');
      return;
    }
    setActionBusy(true);
    setError(null);
    try {
      await patientApi.createProxyCompanyMember(token, company.id, proxyForm);
      setShowProxyModal(false);
      setNotice(`Đã tạo hộ hồ sơ cho nhân viên ${proxyForm.full_name} thành công!`);
      setProxyForm({
        full_name: '',
        date_of_birth: '',
        gender: 'MALE',
        phone_number: '',
        id_card_number: '',
        email: '',
        address: '',
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi tạo hộ nhân viên');
    } finally {
      setActionBusy(false);
    }
  }

  // Tạo đợt khám mới (D05)
  async function handleCreateBatch(e: React.FormEvent) {
    e.preventDefault();
    if (!createBatchForm.company_package_registration_id) {
      setError('Vui lòng chọn hợp đồng gói khám sức khỏe.');
      return;
    }
    if (!createBatchForm.name.trim()) {
      setError('Vui lòng nhập tên đợt khám.');
      return;
    }
    if (!createBatchForm.start_date || !createBatchForm.end_date || createBatchForm.end_date < createBatchForm.start_date) {
      setError('Vui lòng chọn ngày bắt đầu và ngày kết thúc hợp lệ cho đợt khám.');
      return;
    }
    setActionBusy(true);
    setError(null);
    try {
      await patientApi.createCompanyBatch(token, company.id, {
        ...createBatchForm,
        overlap_reason: createBatchForm.overlap_reason?.trim() || undefined,
      });
      setShowCreateBatchModal(false);
      setNotice(`Đã tạo đợt khám "${createBatchForm.name}" thành công!`);
      setCreateBatchForm((prev) => ({
        ...prev,
        name: '',
        general_notes: '',
      }));
      await loadData();
    } catch (err) {
      const overlapWarning = getBatchOverlapWarning(err);
      if (overlapWarning) {
        setBatchOverlapWarning(overlapWarning);
        setError(null);
      } else {
        setError(err instanceof Error ? err.message : 'Lỗi tạo đợt khám');
      }
    } finally {
      setActionBusy(false);
    }
  }

  // Hủy đợt khám (D06.2)
  async function handleCancelBatch(batchId: string, batchName: string) {
    if (!window.confirm(`Bạn có chắc chắn muốn hủy đợt khám "${batchName}"?`)) {
      return;
    }
    setActionBusy(true);
    setError(null);
    try {
      await patientApi.cancelCompanyBatch(token, company.id, batchId);
      setNotice(`Đã hủy đợt khám "${batchName}".`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi khi hủy đợt khám');
    } finally {
      setActionBusy(false);
    }
  }

  // Mở modal xem danh sách nhân sự trong đợt khám (D07)
  async function handleOpenBatchDetail(batch: CompanyExamBatchItem) {
    setActiveBatch(batch);
    setShowBatchDetailModal(true);
    setLoadingBatchPatients(true);
    try {
      const patients = await patientApi.batchPatients(token, company.id, batch.id);
      setBatchPatients(patients);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách nhân sự của đợt');
    } finally {
      setLoadingBatchPatients(false);
    }
  }

  // Xóa nhân viên khỏi đợt khám (D06.1)
  async function handleRemovePatientFromBatch(patientId: string, patientName: string) {
    if (!activeBatch) return;
    setPendingBatchPatientRemoval({ patientId, name: patientName });
  }

  async function handleConfirmRemovePatientFromBatch() {
    if (!activeBatch || !pendingBatchPatientRemoval) return;
    setActionBusy(true);
    try {
      await patientApi.removeBatchPatient(token, company.id, activeBatch.id, pendingBatchPatientRemoval.patientId);
      setNotice(`Đã xóa ${pendingBatchPatientRemoval.name} khỏi đợt khám.`);
      setPendingBatchPatientRemoval(null);
      // Tải lại danh sách nhân sự của đợt và dữ liệu chung
      const updatedPatients = await patientApi.batchPatients(token, company.id, activeBatch.id);
      setBatchPatients(updatedPatients);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa nhân viên khỏi đợt');
    } finally {
      setActionBusy(false);
    }
  }

  // Mở modal gán nhân viên vào đợt khám (D05)
  async function handleOpenAssignModal(batch: CompanyExamBatchItem) {
    setActiveBatch(batch);
    setSelectedPatientIds([]);
    setShowAssignModal(true);
    setLoadingBatchPatients(true);
    try {
      const existing = await patientApi.batchPatients(token, company.id, batch.id);
      setBatchPatients(existing);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách kiểm tra');
    } finally {
      setLoadingBatchPatients(false);
    }
  }

  // Chọn / bỏ chọn nhân viên gán vào đợt
  function togglePatientSelection(patientId: string) {
    setSelectedPatientIds((prev) =>
      prev.includes(patientId) ? prev.filter((id) => id !== patientId) : [...prev, patientId],
    );
  }

  // Xác nhận gán nhân viên
  async function handleConfirmAssign() {
    if (!activeBatch || selectedPatientIds.length === 0) return;
    setActionBusy(true);
    setError(null);
    try {
      await patientApi.assignBatchPatients(token, company.id, activeBatch.id, selectedPatientIds);
      setNotice(`Đã gán ${selectedPatientIds.length} nhân viên vào đợt "${activeBatch.name}"!`);
      setShowAssignModal(false);
      setSelectedPatientIds([]);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi khi gán nhân viên vào đợt khám');
    } finally {
      setActionBusy(false);
    }
  }

  async function handleAssignAll() {
    if (!activeBatch) return;
    setActionBusy(true); setError(null);
    try {
      const result = await patientApi.assignAllBatchPatients(token, company.id, activeBatch.id);
      setNotice(`Đã cập nhật phân công cho toàn bộ nhân viên (${result.length}).`);
      setShowAssignModal(false);
      await loadData();
    } catch (err) { setError(err instanceof Error ? err.message : 'Không thể gán toàn bộ nhân viên'); }
    finally { setActionBusy(false); }
  }

  async function handleImportCsv(file: File) {
    if (!activeBatch) return;
    setActionBusy(true); setError(null);
    try {
      const result = await patientApi.importCompanyMembersCsv(token, company.id, activeBatch.id, await file.text());
      setNotice(`Đã nhập và gán ${result.length} nhân viên từ CSV.`);
      setShowAssignModal(false);
      await loadData();
    } catch (err) { setError(err instanceof Error ? err.message : 'Không thể nhập CSV'); }
    finally { setActionBusy(false); }
  }

  // Lọc nhân sự công ty chưa có trong đợt để gán
  const existingPatientIdsInBatch = new Set(batchPatients.map((p) => p.patient_id));
  const availableMembersToAssign = approvedMembers.filter(
    (m) => !existingPatientIdsInBatch.has(m.patient_id),
  );

  return (
    <div className="surface-card overflow-hidden p-5 space-y-4 border-2 border-blue-500/30 bg-gradient-to-b from-blue-50/20 to-white">
      {/* Header Doanh nghiệp */}
      <div className="flex items-start justify-between border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-sm">
            <Building2 size={24} />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-700">
                CỔNG DOANH NGHIỆP
              </span>
              <span className="text-[10px] text-slate-400 font-mono">MST: {company.tax_code}</span>
            </div>
            <h3 className="text-sm font-black text-slate-900 mt-0.5">{company.name}</h3>
            {company.contact_person && (
              <p className="text-[11px] text-slate-500">Đại diện: {company.contact_person}</p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadData()}
          disabled={loading || actionBusy}
          title="Làm mới dữ liệu"
          className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50"
        >
          <RefreshCw size={16} className={loading ? 'animate-spin text-blue-600' : ''} />
        </button>
      </div>

      {/* Thông báo lỗi / thành công */}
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

      {/* Tabs chuyển đổi */}
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 text-[11px] font-bold text-slate-600 sm:grid-cols-5">
        <button
          type="button"
          onClick={() => setActiveTab('batches')}
          className={`flex items-center justify-center gap-1 rounded-lg py-2 transition ${
            activeTab === 'batches' ? 'bg-white text-blue-600 shadow-sm' : 'hover:text-slate-900'
          }`}
        >
          <CalendarDays size={14} />
          <span>Đợt khám</span>
          {batches.length > 0 && (
            <span className="rounded-full bg-blue-100 px-1.5 py-0.2 text-[9px] text-blue-700 font-extrabold">
              {batches.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('pending')}
          className={`flex items-center justify-center gap-1 rounded-lg py-2 transition ${
            activeTab === 'pending' ? 'bg-white text-blue-600 shadow-sm' : 'hover:text-slate-900'
          }`}
        >
          <Clock size={14} />
          <span>Chờ duyệt</span>
          {pendingMembers.length > 0 && (
            <span className="rounded-full bg-amber-500 px-1.5 py-0.2 text-[9px] text-white font-extrabold">
              {pendingMembers.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('members')}
          className={`flex items-center justify-center gap-1 rounded-lg py-2 transition ${
            activeTab === 'members' ? 'bg-white text-blue-600 shadow-sm' : 'hover:text-slate-900'
          }`}
        >
          <Users size={14} />
          <span>Nhân sự</span>
          <span className="text-[10px] text-slate-400 font-normal">({approvedMembers.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('summaries')}
          className={`flex items-center justify-center gap-1 rounded-lg py-2 transition ${
            activeTab === 'summaries' ? 'bg-white text-blue-600 shadow-sm' : 'hover:text-slate-900'
          }`}
        >
          <FileSpreadsheet size={14} />
          <span>Tóm tắt</span>
          <span className="text-[10px] text-slate-400 font-normal">({healthSummaries.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('join-code')}
          className={`flex items-center justify-center gap-1 rounded-lg py-2 transition ${
            activeTab === 'join-code' ? 'bg-white text-blue-600 shadow-sm' : 'hover:text-slate-900'
          }`}
        >
          <KeyRound size={14} />
          <span>Mã tham gia</span>
        </button>
      </div>

      {/* ============================================================ */}
      {/* NỘI DUNG TAB 1: QUẢN LÝ ĐỢT KHÁM DOANH NGHIỆP (D05, D06, D07) */}
      {/* ============================================================ */}
      {activeTab === 'batches' && (
        <div className="space-y-3">
          <form className="grid gap-2 rounded-xl border border-blue-100 bg-blue-50/50 p-3 sm:grid-cols-2" onSubmit={async (event) => {
            event.preventDefault();
            if (!packageOrder.package_id || !packageOrder.valid_from || !packageOrder.valid_to) return;
            setActionBusy(true); setError(null);
            try {
              const result = await patientApi.orderCompanyPackage(token, company.id, {
                package_id: packageOrder.package_id,
                quantity: Number(packageOrder.quantity),
                max_quantity: Number(packageOrder.quantity),
                valid_from: `${packageOrder.valid_from}T00:00:00Z`,
                valid_to: `${packageOrder.valid_to}T23:59:59Z`,
              });
              setNotice(`Yêu cầu gói đã gửi, trạng thái: ${result.status}.`);
              await loadData();
            } catch (err) { setError(err instanceof Error ? err.message : 'Không thể gửi yêu cầu gói khám'); }
            finally { setActionBusy(false); }
          }}>
            <label className="text-xs font-semibold text-slate-700">Gói khám doanh nghiệp
              <select className="form-control mt-1" value={packageOrder.package_id} onChange={(e) => setPackageOrder({ ...packageOrder, package_id: e.target.value })} required>
                {packageCatalog.map((pkg) => <option key={pkg.id} value={pkg.id}>{pkg.name}</option>)}
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-700">Số lượng tối đa
              <input className="form-control mt-1" type="number" min="1" value={packageOrder.quantity} onChange={(e) => setPackageOrder({ ...packageOrder, quantity: e.target.value })} required />
            </label>
            <label className="text-xs font-semibold text-slate-700">Có hiệu lực từ
              <input className="form-control mt-1" type="date" value={packageOrder.valid_from} onChange={(e) => setPackageOrder({ ...packageOrder, valid_from: e.target.value })} required />
            </label>
            <label className="text-xs font-semibold text-slate-700">Đến ngày
              <input className="form-control mt-1" type="date" min={packageOrder.valid_from} value={packageOrder.valid_to} onChange={(e) => setPackageOrder({ ...packageOrder, valid_to: e.target.value })} required />
            </label>
            <button className="primary-button sm:col-span-2" disabled={actionBusy || packageCatalog.length === 0}>Gửi yêu cầu gói để bệnh viện duyệt</button>
          </form>
          {packageRequests.length > 0 && <div className="rounded-xl border border-slate-200 p-3"><p className="mb-2 text-xs font-bold text-slate-800">Yêu cầu gói đã gửi</p><div className="space-y-2">{packageRequests.map((request) => <div key={request.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-2 text-xs"><span>{packageCatalog.find((pkg) => pkg.id === request.package_id)?.name ?? 'Gói khám'} · tối đa {request.quantity_registered} suất · {request.valid_from.slice(0, 10)} → {request.valid_to.slice(0, 10)}</span><strong className={request.status === 'APPROVED' ? 'text-emerald-700' : request.status === 'REJECTED' ? 'text-rose-700' : 'text-amber-700'}>{request.status === 'APPROVED' ? 'Đã duyệt' : request.status === 'REJECTED' ? 'Từ chối' : 'Chờ duyệt'}</strong></div>)}</div></div>}
          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs font-bold text-slate-800">Các đợt khám sức khỏe</span>
              <p className="text-[10px] text-slate-400">Theo dõi tiến độ và phân bổ nhân sự</p>
            </div>
            <button
              type="button"
              onClick={() => setShowCreateBatchModal(true)}
              className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-blue-700"
            >
              <PlusCircle size={14} />
              Tạo đợt khám mới
            </button>
          </div>

          {batches.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500 space-y-2">
              <CalendarDays size={28} className="mx-auto text-slate-300" />
              <p>Chưa có đợt khám nào được tạo.</p>
              <button
                type="button"
                onClick={() => setShowCreateBatchModal(true)}
                className="text-xs font-bold text-blue-600 hover:underline"
              >
                + Bấm vào đây để tạo đợt khám đầu tiên
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {batches.map((b) => {
                const isCancelled = b.status === 'CANCELLED';
                const isCompleted = b.status === 'COMPLETED';
                const isApproved = b.approval_status === 'APPROVED';
                const progressPercent =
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
                          <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                            {b.batch_code}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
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
                          {isApproved && (
                            <span className="rounded px-1.5 py-0.5 text-[10px] font-bold bg-emerald-100 text-emerald-800">
                              Bệnh viện đã duyệt
                            </span>
                          )}
                          {b.approval_status === 'PENDING_APPROVAL' && (
                            <span className="rounded px-1.5 py-0.5 text-[10px] font-bold bg-amber-100 text-amber-800">
                              Chờ bệnh viện duyệt
                            </span>
                          )}
                        </div>
                        <h4 className="font-black text-slate-900 text-sm mt-1">{b.name}</h4>
                        <p className="text-[11px] text-blue-600 font-semibold mt-0.5">
                          {b.package_name || 'Gói khám tiêu chuẩn'}
                        </p>
                      </div>

                      <div className="text-right text-[11px] text-slate-500">
                        <div className="font-medium">
                          {b.start_date} <span className="text-slate-300">→</span> {b.end_date}
                        </div>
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
                        <span>Tiến độ hoàn thành</span>
                        <span className="font-bold text-slate-700">{progressPercent}%</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full bg-blue-600 rounded-full transition-all duration-300"
                          style={{ width: `${progressPercent}%` }}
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
                            disabled={actionBusy || isApproved}
                            title={isApproved ? 'Đợt đã được bệnh viện duyệt nên không thể hủy.' : 'Hủy đợt khám'}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                          >
                            <Ban size={13} />
                            Hủy đợt
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleOpenAssignModal(b)}
                          disabled={actionBusy || isCompleted || b.is_locked || isApproved}
                          title={isApproved ? 'Đợt đã được bệnh viện duyệt nên không thể thay đổi nhân sự.' : b.is_locked ? 'Đợt khám đã khóa chốt danh sách.' : 'Gán nhân sự'}
                          className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50/60 px-3 py-1.5 text-[11px] font-bold text-blue-700 hover:bg-blue-100 disabled:opacity-50"
                        >
                          <UserPlus size={13} />
                          Gán nhân sự
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenBatchDetail(b)}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-slate-800"
                        >
                          <Users size={13} />
                          Xem danh sách ({b.total_patients})
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ============================================================ */}
      {/* NỘI DUNG TAB 2: NHÂN VIÊN CHỜ DUYỆT (D03)                     */}
      {/* ============================================================ */}
      {activeTab === 'pending' && (
        <div className="space-y-3">
          {pendingMembers.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-xs text-slate-500">
              Không có yêu cầu tham gia nào đang chờ duyệt.
            </div>
          ) : (
            pendingMembers.map((m) => (
              <div
                key={m.patient_id}
                className="rounded-xl border border-amber-200 bg-amber-50/40 p-3.5 space-y-2 text-xs"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="font-bold text-slate-900 text-sm">{m.full_name}</h4>
                    <p className="text-[11px] text-slate-500 font-mono">
                      Mã BN: {m.patient_code} {m.employee_code && `· Mã NV: ${m.employee_code}`}
                    </p>
                    {m.department && (
                      <p className="text-[11px] text-slate-600 font-medium">Bộ phận: {m.department}</p>
                    )}
                  </div>
                  <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                    Chờ duyệt
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-1 text-[11px] text-slate-600">
                  <div>SĐT: <strong>{m.phone_number}</strong></div>
                  <div>Ngày sinh: <strong>{m.date_of_birth}</strong></div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-1 border-t border-amber-200/60">
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => openRejectModal(m.patient_id, m.full_name)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                  >
                    <UserX size={14} />
                    Từ chối
                  </button>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => handleApprove(m.patient_id, m.full_name)}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <UserCheck size={14} />
                    Duyệt vào đoàn
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* ============================================================ */}
      {/* NỘI DUNG TAB 3: DANH SÁCH NHÂN SỰ & TẠO HỘ (D04, D04.1)       */}
      {/* ============================================================ */}
      {activeTab === 'members' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500 font-medium">Danh sách nhân sự đã tham gia</span>
            <button
              type="button"
              onClick={() => setShowProxyModal(true)}
              className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-blue-700"
            >
              <UserPlus size={14} />
              Tạo hộ nhân viên
            </button>
          </div>

          {approvedMembers.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-xs text-slate-500">
              Chưa có nhân viên nào trong đoàn.
            </div>
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {approvedMembers.map((m) => (
                <div
                  key={m.patient_id}
                  className="rounded-xl border border-slate-200 bg-white p-3 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <strong className="text-slate-900 text-sm">{m.full_name}</strong>
                      <span className="text-[10px] text-slate-400 font-mono ml-2">({m.patient_code})</span>
                      {m.employee_code && (
                        <span className="text-[10px] text-blue-600 font-mono ml-1">· {m.employee_code}</span>
                      )}
                    </div>
                    {m.creator_type === 'COMPANY' ? (
                      <span className="rounded bg-purple-50 px-1.5 py-0.5 text-[10px] font-semibold text-purple-700">
                        Tạo hộ
                      </span>
                    ) : (
                      <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
                        Tự đăng ký
                      </span>
                    )}
                  </div>

                  {m.department && (
                    <div className="text-[11px] text-slate-600">Phòng ban: <strong>{m.department}</strong></div>
                  )}

                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>SĐT: {m.phone_number}</span>
                    <span>
                      {m.is_health_share_consented ? (
                        <span className="inline-flex items-center gap-1 text-emerald-600 font-bold">
                          <ShieldCheck size={13} /> Đã chia sẻ
                        </span>
                      ) : (
                        <span className="text-slate-400">Chưa chia sẻ</span>
                      )}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ============================================================ */}
      {/* NỘI DUNG TAB 4: BÁO CÁO TÓM TẮT SỨC KHỎE (D08 - TOMTATSUCKHOE) */}
      {/* ============================================================ */}
      {activeTab === 'summaries' && (
        <div className="space-y-3">
          <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-2.5 text-[11px] text-slate-600 space-y-1">
            <div className="flex items-start gap-1.5">
              <ShieldCheck size={15} className="text-blue-600 shrink-0 mt-0.5" />
              <p>
                <strong>Quy định bảo mật y tế:</strong> Bảng tóm tắt chỉ hiển thị kết quả phân loại sức khỏe chung của nhân viên <strong>ĐÃ THAM GIA</strong> và <strong>ĐỒNG Ý CHIA SẺ</strong>.
              </p>
            </div>
          </div>

          {healthSummaries.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-xs text-slate-500">
              Chưa có kết quả tóm tắt sức khỏe nào được công bố hoặc nhân viên chưa bật chia sẻ.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
              {healthSummaries.map((s) => (
                <div
                  key={s.id}
                  className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <strong className="text-slate-900 text-sm">{s.patient_name}</strong>
                      <p className="text-[10px] text-slate-400 font-mono">
                        Mã: {s.patient_code} · Đợt khám: {s.visit_code || 'Khám đoàn'}
                      </p>
                    </div>
                    <span className="rounded-lg bg-emerald-50 px-2 py-1 text-xs font-black text-emerald-700">
                      {s.health_classification}
                    </span>
                  </div>

                  {s.general_notes && (
                    <p className="text-[11px] text-slate-600 bg-slate-50 p-2 rounded-lg leading-relaxed">
                      {s.general_notes}
                    </p>
                  )}

                  <div className="flex items-center gap-3 text-[11px] pt-1 border-t border-slate-100">
                    <span className={s.need_followup ? 'text-amber-700 font-bold' : 'text-slate-500'}>
                      Tái khám: {s.need_followup ? 'Cần tái khám' : 'Không'}
                    </span>
                    <span className={s.need_specialist_exam ? 'text-blue-700 font-bold' : 'text-slate-500'}>
                      Khám CK: {s.need_specialist_exam ? 'Cần khám CK' : 'Không'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'join-code' && (
        <CompanyJoinCodePanel token={token} company={company} />
      )}

      {/* ============================================================ */}
      {/* MODAL 1: TẠO ĐỢT KHÁM MỚI (D05)                             */}
      {/* ============================================================ */}
      {showCreateBatchModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <CalendarDays className="text-blue-600" size={20} />
                <h4 className="text-base font-bold text-slate-900">Tạo đợt khám mới cho nhân viên</h4>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateBatchModal(false)}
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
                    Doanh nghiệp chưa đăng ký gói khám nào hoặc gói khám đã hết hiệu lực.
                  </div>
                ) : (
                  <select
                    required
                    value={createBatchForm.company_package_registration_id}
                    onChange={(e) =>
                      setCreateBatchForm({
                        ...createBatchForm,
                        company_package_registration_id: e.target.value,
                        max_quantity: Math.max(1, packages.find((pkg) => pkg.registration_id === e.target.value)?.quantity_available ?? 1),
                      })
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
                  placeholder="Ví dụ: Đợt 1 - Khám định kỳ Khối Văn Phòng"
                  value={createBatchForm.name}
                  onChange={(e) => setCreateBatchForm({ ...createBatchForm, name: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-blue-500 font-medium"
                />
              </div>

              <DateRangePicker
                label="Thời gian đợt khám *"
                floating
                from={createBatchForm.start_date}
                to={createBatchForm.end_date}
                min={selectedCreatePackage?.valid_from.split('T')[0]}
                max={selectedCreatePackage?.valid_to.split('T')[0]}
                onChange={(start_date, end_date) => {
                  setCreateBatchForm({ ...createBatchForm, start_date, end_date, overlap_reason: '' });
                  setBatchOverlapWarning([]);
                }}
              />

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Số nhân viên tối đa của đợt *</label>
                <input type="number" min={1} max={selectedCreatePackage?.quantity_available} required disabled={!selectedCreatePackage || selectedCreatePackage.quantity_available <= 0}
                  value={createBatchForm.max_quantity}
                  onChange={(e) => setCreateBatchForm({ ...createBatchForm, max_quantity: Number(e.target.value) })}
                  className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-blue-500" />
              </div>

              {batchOverlapWarning.length > 0 && (
                <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950">
                  <p className="font-bold">Khoảng ngày này giao với đợt khám chưa hủy:</p>
                  <ul className="list-disc space-y-1 pl-5">
                    {batchOverlapWarning.map((batch) => <li key={batch.id}>{batch.name} ({batch.start_date} → {batch.end_date})</li>)}
                  </ul>
                  <label className="block font-semibold">Lý do vẫn mở đợt giao ngày (ít nhất 5 ký tự) *</label>
                  <textarea required minLength={5} maxLength={1000} value={createBatchForm.overlap_reason ?? ''}
                    onChange={(e) => setCreateBatchForm({ ...createBatchForm, overlap_reason: e.target.value })}
                    className="w-full rounded-lg border border-amber-300 bg-white p-2 outline-none" />
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Ghi chú chung cho đợt</label>
                <textarea
                  rows={2}
                  placeholder="Ghi chú về địa điểm, hướng dẫn chuẩn bị nhịn ăn sáng..."
                  value={createBatchForm.general_notes ?? ''}
                  onChange={(e) =>
                    setCreateBatchForm({ ...createBatchForm, general_notes: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-blue-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowCreateBatchModal(false)}
                  className="rounded-xl border border-slate-200 px-3.5 py-2 font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={actionBusy || !selectedCreatePackage || selectedCreatePackage.quantity_available <= 0}
                  className="rounded-xl bg-blue-600 px-4 py-2 font-bold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {actionBusy ? 'Đang tạo...' : 'Xác nhận tạo đợt'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL 2: GÁN NHÂN VIÊN VÀO ĐỢT KHÁM (D05)                   */}
      {/* ============================================================ */}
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
                <p>Tất cả nhân sự đã được gán vào đợt này hoặc chưa có nhân sự mới.</p>
              </div>
            ) : (
              <div className="space-y-1.5 overflow-y-auto max-h-64 pr-1 text-xs">
                {availableMembersToAssign.map((m) => {
                  const isSelected = selectedPatientIds.includes(m.patient_id);
                  return (
                    <div
                      key={m.patient_id}
                      onClick={() => togglePatientSelection(m.patient_id)}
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
              <button type="button" disabled={actionBusy} onClick={() => void handleAssignAll()} className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-bold text-blue-800">Gán toàn bộ</button>
              <label className="cursor-pointer rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800">
                Upload CSV<input type="file" accept=".csv,text/csv" className="hidden" disabled={actionBusy} onChange={(event) => { const file = event.target.files?.[0]; if (file) void handleImportCsv(file); event.target.value = ''; }} />
              </label>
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

      {/* ============================================================ */}
      {/* MODAL 3: XEM DANH SÁCH NHÂN SỰ TRONG ĐỢT (D06.1, D07)        */}
      {/* ============================================================ */}
      {showBatchDetailModal && activeBatch && (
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
                onClick={() => setShowBatchDetailModal(false)}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            {activeBatch.approval_status === 'APPROVED' && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-800">
                Đợt đã được bệnh viện duyệt. Không thể chỉnh sửa, thay đổi nhân sự hoặc hủy đợt.
              </div>
            )}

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

                        {!activeBatch.is_locked && activeBatch.approval_status !== 'APPROVED' && !isCompleted && !isCheckedIn && (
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
                onClick={() => setShowBatchDetailModal(false)}
                className="rounded-xl bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL 4: TỪ CHỐI NHÂN VIÊN KÈM LÝ DO (D03)                   */}
      {/* ============================================================ */}
      {showRejectModal && rejectingPatient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h4 className="text-sm font-bold text-slate-900">Từ chối yêu cầu gia nhập</h4>
              <button
                type="button"
                onClick={() => setShowRejectModal(false)}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100"
              >
                <X size={16} />
              </button>
            </div>

            <p className="text-xs text-slate-600">
              Bạn đang từ chối yêu cầu tham gia của nhân viên: <strong>{rejectingPatient.name}</strong>.
            </p>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Lý do từ chối (hiển thị cho nhân viên):
              </label>
              <textarea
                rows={2}
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                className="w-full rounded-xl border border-slate-200 p-2 text-xs outline-none focus:border-rose-500"
                placeholder="Nhập lý do từ chối..."
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 text-xs">
              <button
                type="button"
                onClick={() => setShowRejectModal(false)}
                className="rounded-xl border border-slate-200 px-3 py-1.5 font-semibold text-slate-600 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => void handleConfirmReject()}
                className="rounded-xl bg-rose-600 px-3.5 py-1.5 font-bold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {actionBusy ? 'Đang xử lý...' : 'Xác nhận từ chối'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL 5: TẠO HỘ HỒ SƠ NHÂN VIÊN (D04.1)                     */}
      {/* ============================================================ */}
      {showProxyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <UserPlus className="text-blue-600" size={20} />
                <h4 className="text-base font-bold text-slate-900">Tạo hộ nhân viên chưa dùng App</h4>
              </div>
              <button
                type="button"
                onClick={() => setShowProxyModal(false)}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateProxy} className="space-y-3 overflow-y-auto flex-1 pr-1 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Họ và tên *</label>
                <input
                  type="text"
                  required
                  placeholder="Ví dụ: Nguyễn Văn A"
                  value={proxyForm.full_name}
                  onChange={(e) => setProxyForm({ ...proxyForm, full_name: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-blue-500 font-medium"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Ngày sinh *</label>
                  <input
                    type="date"
                    required
                    value={proxyForm.date_of_birth}
                    onChange={(e) => setProxyForm({ ...proxyForm, date_of_birth: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Giới tính</label>
                  <select
                    value={proxyForm.gender}
                    onChange={(e) =>
                      setProxyForm({ ...proxyForm, gender: e.target.value as 'MALE' | 'FEMALE' | 'OTHER' })
                    }
                    className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-blue-500"
                  >
                    <option value="MALE">Nam</option>
                    <option value="FEMALE">Nữ</option>
                    <option value="OTHER">Khác</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Số điện thoại *</label>
                <input
                  type="tel"
                  required
                  placeholder="0912xxxxxx"
                  value={proxyForm.phone_number}
                  onChange={(e) => setProxyForm({ ...proxyForm, phone_number: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">CCCD / CMND</label>
                <input
                  type="text"
                  placeholder="0790xxxxxxxx"
                  value={proxyForm.id_card_number ?? ''}
                  onChange={(e) => setProxyForm({ ...proxyForm, id_card_number: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-blue-500"
                />
              </div>

              <div className="rounded-xl bg-amber-50 p-3 text-[11px] text-amber-800 leading-relaxed border border-amber-200">
                <strong>Lưu ý bảo mật:</strong> Hồ sơ doanh nghiệp tạo hộ sẽ tự động có trạng thái <em>Đã tham gia</em>, nhưng cờ <em>Đồng ý chia sẻ sức khỏe</em> mặc định là <strong>KHÔNG</strong>. Doanh nghiệp không thể chia sẻ thay nhân viên cho đến khi nhân viên tự kích hoạt tài khoản hoặc xác nhận tại quầy.
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowProxyModal(false)}
                  className="rounded-xl border border-slate-200 px-3.5 py-2 font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={actionBusy}
                  className="rounded-xl bg-blue-600 px-4 py-2 font-bold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {actionBusy ? 'Đang tạo...' : 'Xác nhận tạo hộ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {pendingBatchPatientRemoval && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm">
          <div role="dialog" aria-modal="true" aria-labelledby="portal-remove-patient-title" className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-rose-100 text-rose-700"><Trash2 size={18} /></span>
              <div className="min-w-0 flex-1">
                <h3 id="portal-remove-patient-title" className="text-sm font-extrabold text-slate-900">Xóa nhân viên khỏi đợt khám?</h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">Bạn có chắc muốn xóa <strong className="text-slate-900">{pendingBatchPatientRemoval.name}</strong> khỏi đợt này không?</p>
              </div>
              <button type="button" aria-label="Đóng hộp thoại" disabled={actionBusy} onClick={() => setPendingBatchPatientRemoval(null)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-50"><X size={17} /></button>
            </div>
            <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button type="button" disabled={actionBusy} onClick={() => setPendingBatchPatientRemoval(null)} className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50">Giữ lại</button>
              <button type="button" disabled={actionBusy} onClick={() => void handleConfirmRemovePatientFromBatch()} className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"><Trash2 size={14} />{actionBusy ? 'Đang xóa...' : 'Xóa nhân viên'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
