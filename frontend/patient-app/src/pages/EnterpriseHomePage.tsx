import { useState, useEffect } from 'react';
import {
  ArrowLeft as ArrowLeftIcon,
  ArrowRight,
  Stethoscope,
  CalendarDays,
  Layers,
  HeartPulse,
  FileText,
  ArrowLeft,
  PlusCircle,
  Users,
  UserPlus,
  Ban,
  Trash2,
  X,
  Check,
  AlertTriangle,
  CheckCircle2,
  ShieldCheck,
  FileCheck,
  Search,
  Lock,
  Unlock,
  Receipt,
  Pause,
  Play,
} from 'lucide-react';
import { ApiError, patientApi } from '../services/api';
import { CompanyJoinCodePanel } from '../components/CompanyJoinCodePanel';
import { DateRangePicker } from '../components/DateRangePicker';
import { EnterpriseInvoicesPage } from './EnterpriseInvoicesPage';
import { previewCompanyEmployeeCsv, type CompanyEmployeeCsvPreviewRow } from '../utils/companyEmployeeCsv';
import { vi } from '../i18n/vi';
import type {
  CompanySummary,
  CompanyExamBatchItem,
  CompanyPackageOption,
  CompanyMemberItem,
  HealthSummaryItem,
  CompanyBatchPatientItem,
  PackageSummary,
  CreateBatchRequest,
  CompanyExamBatchUpdate,
} from '../types/api';

interface EnterpriseHomePageProps {
  token: string;
  company: CompanySummary;
  batches: CompanyExamBatchItem[];
  packages: CompanyPackageOption[];
  members: CompanyMemberItem[];
  summaries: HealthSummaryItem[];
  facilityTimezone: string;
  initialView?: HomeView;
  onViewChange?: (view: HomeView) => void;
  onRefresh: () => Promise<void>;
  onSignOut?: () => void;
}

export type HomeView = 'menu' | 'orderPackage' | 'examSchedule' | 'openBatch' | 'healthReport' | 'packageHistory' | 'invoices';

interface BatchOverlapWarning {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
}

function getBatchOverlapWarning(error: unknown): BatchOverlapWarning[] | null {
  if (!(error instanceof ApiError) || error.code !== 'BATCH_DATE_OVERLAP') return null;
  const batches = error.details?.overlapping_batches;
  return Array.isArray(batches) ? batches as BatchOverlapWarning[] : [];
}

function facilityDateInputValue(offsetDays: number, timeZone: string): string {
  const date = new Date(Date.now() + offsetDays * 86400000);
  const parts = new Intl.DateTimeFormat('en', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function facilityDateTimeIso(value: string, timeZone: string, endOfDay = false): string {
  const [year, month, day] = value.split('-').map(Number);
  const hour = endOfDay ? 23 : 0;
  const minute = endOfDay ? 59 : 0;
  const second = endOfDay ? 59 : 0;
  const targetUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  const parts = new Intl.DateTimeFormat('en', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(targetUtc));
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((item) => item.type === type)?.value ?? 0);
  const localAsUtc = Date.UTC(part('year'), part('month') - 1, part('day'), part('hour'), part('minute'), part('second'));
  const utc = targetUtc - (localAsUtc - targetUtc) + (endOfDay ? 999 : 0);
  return new Date(utc).toISOString();
}

export function EnterpriseHomePage({
  token,
  company,
  batches,
  packages,
  members,
  summaries,
  facilityTimezone,
  initialView,
  onViewChange,
  onRefresh,
}: EnterpriseHomePageProps) {
  const [activeView, setActiveView] = useState<HomeView>(initialView || 'menu');
  const [promotionVisible, setPromotionVisible] = useState(true);
  const [promotionIndex, setPromotionIndex] = useState(0);
  const [promotionPaused, setPromotionPaused] = useState(false);
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const promotionSlides = vi.enterprisePromotionSlides;

  useEffect(() => {
    if (promotionPaused || !promotionVisible || activeView !== 'menu') return;
    const timer = window.setInterval(() => {
      setPromotionIndex((index) => (index + 1) % promotionSlides.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [activeView, promotionPaused, promotionSlides.length, promotionVisible]);

  useEffect(() => {
    if (initialView) {
      setActiveView(initialView);
    }
  }, [initialView]);

  function handleViewChange(v: HomeView) {
    setActiveView(v);
    if (onViewChange) onViewChange(v);
  }

  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!error && !notice) return undefined;
    const timeoutId = window.setTimeout(() => {
      setError(null);
      setNotice(null);
    }, 7000);
    return () => window.clearTimeout(timeoutId);
  }, [error, notice]);

  // Tìm kiếm & lọc cho Báo cáo sức khỏe
  const [healthSearchQuery, setHealthSearchQuery] = useState('');
  const [healthFilterStatus, setHealthFilterStatus] = useState<'ALL' | 'HAS_SUMMARY' | 'NO_SUMMARY'>('ALL');

  // Bộ lọc đợt khám: chưa hủy, đã hủy, tất cả.
  const [batchStatusTab, setBatchStatusTab] = useState<'ACTIVE' | 'CANCELLED' | 'ALL'>('ACTIVE');

  // Bộ lọc ngày tháng cho Lịch khám
  const [scheduleFromDate, setScheduleFromDate] = useState('');
  const [scheduleToDate, setScheduleToDate] = useState('');

  // 1. ĐẶT KHÁM: Danh mục gói khám từ bệnh viện
  const [hospitalPackages, setHospitalPackages] = useState<PackageSummary[]>([]);
  const [loadingHospitalPackages, setLoadingHospitalPackages] = useState(false);
  const [selectedHospitalPkg, setSelectedHospitalPkg] = useState<PackageSummary | null>(null);
  const [orderQuantity, setOrderQuantity] = useState<number>(50);
  const [orderTargetGroup, setOrderTargetGroup] = useState<string>('Toàn thể cán bộ nhân viên');
  const [orderValidFrom, setOrderValidFrom] = useState(() => facilityDateInputValue(0, facilityTimezone));
  const [orderValidTo, setOrderValidTo] = useState(() => facilityDateInputValue(30, facilityTimezone));

  // 2. MỞ ĐỢT KHÁM: Modal tạo đợt khám (ràng buộc gói)
  const [showCreateBatchModal, setShowCreateBatchModal] = useState(false);
  const [selectedPackageForBatch, setSelectedPackageForBatch] = useState<CompanyPackageOption | null>(null);
  const [createBatchForm, setCreateBatchForm] = useState<CreateBatchRequest>({
    name: '',
    company_package_registration_id: '',
    start_date: new Date().toISOString().split('T')[0],
    end_date: new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0],
    max_quantity: 1,
    overlap_reason: '',
    general_notes: '',
  });

  // Modal gán nhân sự vào đợt (Mở đợt khám)
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [activeBatchForAssign, setActiveBatchForAssign] = useState<CompanyExamBatchItem | null>(null);
  const [batchPatients, setBatchPatients] = useState<CompanyBatchPatientItem[]>([]);
  const [selectedPatientIds, setSelectedPatientIds] = useState<string[]>([]);
  const [loadingBatchPatients, setLoadingBatchPatients] = useState(false);
  const [employeeCsvRows, setEmployeeCsvRows] = useState<CompanyEmployeeCsvPreviewRow[]>([]);
  const [employeeCsvError, setEmployeeCsvError] = useState<string | null>(null);

  // Modal chỉnh sửa đợt khám
  const [showEditBatchModal, setShowEditBatchModal] = useState(false);
  const [editingBatch, setEditingBatch] = useState<CompanyExamBatchItem | null>(null);
  const [editBatchForm, setEditBatchForm] = useState<CompanyExamBatchUpdate>({
    name: '',
    start_date: '',
    end_date: '',
    max_quantity: 1,
    overlap_reason: '',
    general_notes: '',
  });
  const [createOverlapWarning, setCreateOverlapWarning] = useState<BatchOverlapWarning[]>([]);
  const [editOverlapWarning, setEditOverlapWarning] = useState<BatchOverlapWarning[]>([]);

  // Modal xem chi tiết nhân sự trong đợt (Mở đợt khám)
  const [showBatchDetailModal, setShowBatchDetailModal] = useState(false);
  const [activeBatchForDetail, setActiveBatchForDetail] = useState<CompanyExamBatchItem | null>(null);
  const [pendingBatchPatientRemoval, setPendingBatchPatientRemoval] = useState<{ patientId: string; name: string } | null>(null);
  const [batchDetailSearchQuery, setBatchDetailSearchQuery] = useState('');
  const [batchDetailStatusFilter, setBatchDetailStatusFilter] = useState<
    'ALL' | 'ASSIGNED' | 'BOOKED' | 'CHECKED_IN' | 'COMPLETED' | 'USED' | 'ABSENT'
  >('ALL');

  // Modal xác nhận khóa đợt khám
  const [showLockBatchModal, setShowLockBatchModal] = useState(false);
  const [activeBatchForLock, setActiveBatchForLock] = useState<CompanyExamBatchItem | null>(null);

  // Modal Mở lại đợt khám (yêu cầu lý do bắt buộc)
  const [showUnlockBatchModal, setShowUnlockBatchModal] = useState(false);
  const [activeBatchForUnlock, setActiveBatchForUnlock] = useState<CompanyExamBatchItem | null>(null);
  const [unlockReason, setUnlockReason] = useState('');

  // 4. BÁO CÁO SỨC KHỎE: Chi tiết hồ sơ sức khỏe nhân viên
  const [selectedEmployeeSummary, setSelectedEmployeeSummary] = useState<HealthSummaryItem | null>(null);

  // 5. LỊCH SỬ GÓI KHÁM: Chi tiết gói hợp đồng
  const [selectedContractPackage, setSelectedContractPackage] = useState<CompanyPackageOption | null>(null);

  // Tải danh mục gói khám bệnh viện khi mở view Đặt khám
  useEffect(() => {
    if (activeView === 'orderPackage' && hospitalPackages.length === 0) {
      setLoadingHospitalPackages(true);
      patientApi
        .packages()
        .then((data) => setHospitalPackages(data.filter((item) => item.package_type === 'ENTERPRISE')))
        .catch(() => undefined)
        .finally(() => setLoadingHospitalPackages(false));
    }
  }, [activeView, hospitalPackages.length]);

  const approvedMembers = members.filter((m) => m.company_join_status === 'DA_THAM_GIA');

  // XỬ LÝ 1: ĐẶT GÓI KHÁM DOANH NGHIỆP
  async function handleConfirmOrderPackage(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedHospitalPkg) return;
    if (!orderValidFrom || !orderValidTo || orderValidTo < orderValidFrom) {
      setError('Chọn thời hạn hiệu lực hợp lệ cho gói khám.');
      return;
    }
    setActionBusy(true);
    setError(null);
    try {
      await patientApi.orderCompanyPackage(token, company.id, {
        package_id: selectedHospitalPkg.id,
        quantity: Number(orderQuantity) || 1,
        target_group: orderTargetGroup,
        valid_from: facilityDateTimeIso(orderValidFrom, facilityTimezone),
        valid_to: facilityDateTimeIso(orderValidTo, facilityTimezone, true),
      });
      setSelectedHospitalPkg(null);
      setNotice(`Đã đặt thành công gói khám "${selectedHospitalPkg.name}" (${orderQuantity} suất)!`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi khi đặt gói khám');
    } finally {
      setActionBusy(false);
    }
  }

  // XỬ LÝ 2: MỞ ĐỢT KHÁM MỚI (KIỂM TRA RÀNG BUỘC THỜI GIAN CỦA GÓI)
  function handleSelectPackageToCreateBatch(pkg: CompanyPackageOption) {
    setSelectedPackageForBatch(pkg);
    const validFromStr = pkg.valid_from ? pkg.valid_from.split('T')[0] : new Date().toISOString().split('T')[0];
    const validToStr = pkg.valid_to ? pkg.valid_to.split('T')[0] : new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0];

    setCreateBatchForm({
      name: `Đợt khám - ${pkg.package_name}`,
      company_package_registration_id: pkg.registration_id,
      start_date: validFromStr,
      end_date: validToStr,
      max_quantity: Math.max(1, pkg.quantity_available),
      overlap_reason: '',
      general_notes: '',
    });
    setCreateOverlapWarning([]);
    setShowCreateBatchModal(true);
  }

  async function handleConfirmCreateBatch(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPackageForBatch) return;

    // Ràng buộc thời gian: Ngày của đợt phải nằm trong thời gian của gói khám
    const pkgFrom = selectedPackageForBatch.valid_from.split('T')[0];
    const pkgTo = selectedPackageForBatch.valid_to.split('T')[0];

    if (createBatchForm.start_date < pkgFrom || createBatchForm.end_date > pkgTo) {
      setError(`Thời gian đợt khám phải nằm trong hạn hợp đồng của gói (${pkgFrom} đến ${pkgTo}).`);
      return;
    }
    if (createBatchForm.end_date < createBatchForm.start_date) {
      setError('Ngày kết thúc đợt khám phải sau hoặc bằng ngày bắt đầu.');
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
      setSelectedPackageForBatch(null);
      setBatchPatients([]);
      setCreateOverlapWarning([]);
      setNotice(`Đã mở đợt khám "${createBatchForm.name}" thành công!`);
      await onRefresh();
    } catch (err) {
      const overlapWarning = getBatchOverlapWarning(err);
      if (overlapWarning) {
        setCreateOverlapWarning(overlapWarning);
        setError(null);
      } else {
        setError(err instanceof Error ? err.message : 'Lỗi khi mở đợt khám');
      }
    } finally {
      setActionBusy(false);
    }
  }

  // XỬ LÝ SỬA ĐỢT KHÁM
  function openEditBatch(batch: CompanyExamBatchItem) {
    setEditingBatch(batch);
    setEditBatchForm({
      name: batch.name,
      start_date: batch.start_date,
      end_date: batch.end_date,
      max_quantity: batch.max_quantity,
      overlap_reason: '',
      general_notes: batch.general_notes ?? '',
    });
    setEditOverlapWarning([]);
    setShowEditBatchModal(true);
  }

  async function handleConfirmEditBatch(e: React.FormEvent) {
    e.preventDefault();
    if (!editingBatch) return;
    if (!editBatchForm.start_date || !editBatchForm.end_date || editBatchForm.end_date < editBatchForm.start_date) {
      setError('Vui lòng chọn ngày bắt đầu và ngày kết thúc hợp lệ cho đợt khám.');
      return;
    }
    setActionBusy(true);
    setError(null);
    try {
      await patientApi.updateCompanyBatch(token, company.id, editingBatch.id, {
        ...editBatchForm,
        overlap_reason: editBatchForm.overlap_reason?.trim() || undefined,
      });
      setShowEditBatchModal(false);
      setEditingBatch(null);
      setEditOverlapWarning([]);
      setNotice(`Đã cập nhật thông tin đợt khám "${editBatchForm.name}"!`);
      await onRefresh();
    } catch (err) {
      const overlapWarning = getBatchOverlapWarning(err);
      if (overlapWarning) {
        setEditOverlapWarning(overlapWarning);
        setError(null);
      } else {
        setError(err instanceof Error ? err.message : 'Lỗi cập nhật đợt khám');
      }
    } finally {
      setActionBusy(false);
    }
  }

  // XỬ LÝ HỦY ĐỢT KHÁM
  async function handleCancelBatch(batchId: string, name: string) {
    if (!window.confirm(`Bạn có chắc chắn muốn hủy đợt khám "${name}"?`)) return;
    setActionBusy(true);
    setError(null);
    try {
      await patientApi.cancelCompanyBatch(token, company.id, batchId);
      setNotice(`Đã hủy đợt khám "${name}".`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi khi hủy đợt khám');
    } finally {
      setActionBusy(false);
    }
  }

  // XỬ LÝ KHÓA ĐỢT KHÁM (CHỐT DANH SÁCH KHÁM)
  async function handleLockBatch(batch: CompanyExamBatchItem) {
    setActionBusy(true);
    setError(null);
    try {
      await patientApi.lockCompanyBatch(token, company.id, batch.id);
      setShowLockBatchModal(false);
      setActiveBatchForLock(null);
      setNotice(vi.batchLockSuccess(batch.name));
      await onRefresh();
    } catch (err) {
      setShowLockBatchModal(false);
      setActiveBatchForLock(null);
      setError(err instanceof Error ? err.message : 'Lỗi khi khóa đợt khám');
    } finally {
      setActionBusy(false);
    }
  }

  function openLockBatchModal(batch: CompanyExamBatchItem) {
    setActiveBatchForLock(batch);
    setShowLockBatchModal(true);
  }

  // XỬ LÝ MỞ LẠI ĐỢT KHÁM (KÈM LÝ DO MỞ LẠI BẮT BUỘC)
  function openUnlockModal(batch: CompanyExamBatchItem) {
    setActiveBatchForUnlock(batch);
    setUnlockReason('');
    setShowUnlockBatchModal(true);
  }

  async function handleConfirmUnlockBatch(e: React.FormEvent) {
    e.preventDefault();
    if (!activeBatchForUnlock) return;
    const reason = unlockReason.trim();
    if (reason.length < 5) {
      setError('Vui lòng nhập lý do mở lại đợt khám (tối thiểu 5 ký tự).');
      return;
    }
    setActionBusy(true);
    setError(null);
    try {
      await patientApi.unlockCompanyBatch(token, company.id, activeBatchForUnlock.id, reason);
      setNotice(`Đã mở lại đợt khám "${activeBatchForUnlock.name}" thành công.`);
      setShowUnlockBatchModal(false);
      setActiveBatchForUnlock(null);
      setUnlockReason('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi khi mở lại đợt khám');
    } finally {
      setActionBusy(false);
    }
  }

  // XỬ LÝ GÁN NHÂN SỰ
  async function handleOpenAssign(batch: CompanyExamBatchItem) {
    setActiveBatchForAssign(batch);
    setSelectedPatientIds([]);
    setBatchPatients([]);
    setEmployeeCsvRows([]);
    setEmployeeCsvError(null);
    setShowAssignModal(true);
    setLoadingBatchPatients(true);
    try {
      const existing = await patientApi.batchPatients(token, company.id, batch.id);
      setBatchPatients(existing);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách');
    } finally {
      setLoadingBatchPatients(false);
    }
  }

  async function handleConfirmAssign() {
    if (!activeBatchForAssign || selectedPatientIds.length === 0) return;
    setActionBusy(true);
    setError(null);
    try {
      await patientApi.assignBatchPatients(token, company.id, activeBatchForAssign.id, selectedPatientIds);
      setNotice(`Đã gán ${selectedPatientIds.length} nhân sự vào đợt "${activeBatchForAssign.name}"!`);
      setShowAssignModal(false);
      setSelectedPatientIds([]);
      setBatchPatients([]);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi khi gán nhân sự');
    } finally {
      setActionBusy(false);
    }
  }

  async function handleEmployeeCsvUpload(file: File | undefined) {
    setEmployeeCsvRows([]);
    setEmployeeCsvError(null);
    if (!file) return;
    if (!file.name.toLocaleLowerCase('en-US').endsWith('.csv')) {
      setEmployeeCsvError(vi.companyCsvFileTypeError);
      return;
    }

    try {
      const result = previewCompanyEmployeeCsv(
        await file.text(),
        approvedMembers,
        new Set([
          ...batchPatients.map((patient) => patient.patient_id),
          ...selectedPatientIds,
        ]),
      );
      setEmployeeCsvRows(result.rows);
      setEmployeeCsvError(result.error);
      const matchedIds = result.rows
        .map((row) => row.patientId)
        .filter((patientId): patientId is string => patientId !== null);
      setSelectedPatientIds((current) => [...new Set([...current, ...matchedIds])]);
    } catch {
      setEmployeeCsvError(vi.companyCsvReadError);
    }
  }

  // XỬ LÝ XEM & XÓA NHÂN SỰ TRONG ĐỢT
  async function handleOpenBatchDetail(batch: CompanyExamBatchItem) {
    setActiveBatchForDetail(batch);
    setBatchPatients([]);
    setBatchDetailSearchQuery('');
    setBatchDetailStatusFilter('ALL');
    setShowBatchDetailModal(true);
    setLoadingBatchPatients(true);
    try {
      const list = await patientApi.batchPatients(token, company.id, batch.id);
      setBatchPatients(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách');
    } finally {
      setLoadingBatchPatients(false);
    }
  }

  async function handleRemovePatientFromBatch(patientId: string, name: string) {
    if (!activeBatchForDetail) return;
    setPendingBatchPatientRemoval({ patientId, name });
  }

  async function handleConfirmRemovePatientFromBatch() {
    if (!activeBatchForDetail || !pendingBatchPatientRemoval) return;
    setActionBusy(true);
    try {
      await patientApi.removeBatchPatient(token, company.id, activeBatchForDetail.id, pendingBatchPatientRemoval.patientId);
      setNotice(`Đã xóa ${pendingBatchPatientRemoval.name} khỏi đợt.`);
      setPendingBatchPatientRemoval(null);
      const updated = await patientApi.batchPatients(token, company.id, activeBatchForDetail.id);
      setBatchPatients(updated);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa nhân sự');
    } finally {
      setActionBusy(false);
    }
  }

  const existingInBatch = new Set(batchPatients.map((p) => p.patient_id));
  const normalizedBatchDetailSearch = batchDetailSearchQuery
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/đ/g, 'd');
  const filteredBatchPatients = batchPatients.filter((patient) => {
    const searchableText = `${patient.full_name} ${patient.phone_number ?? ''}`
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/đ/g, 'd');
    const matchesSearch = searchableText.includes(normalizedBatchDetailSearch);
    const matchesStatus =
      batchDetailStatusFilter === 'ALL' || patient.status === batchDetailStatusFilter;
    return matchesSearch && matchesStatus;
  });
  const batchDetailStatusOptions: Array<{
    value: typeof batchDetailStatusFilter;
    label: string;
  }> = [
    { value: 'ALL', label: 'Tất cả' },
    { value: 'ASSIGNED', label: 'Chưa khám' },
    { value: 'BOOKED', label: 'Đã đặt lịch' },
    { value: 'CHECKED_IN', label: 'Đang khám' },
    { value: 'COMPLETED', label: 'Đã khám' },
    { value: 'USED', label: 'Đã khám' },
    { value: 'ABSENT', label: 'Vắng mặt' },
  ];
  const availableToAssign = approvedMembers.filter(
    (m) =>
      !existingInBatch.has(m.patient_id) &&
      m.patient_id !== 'pat-fpt-rep' &&
      m.employee_code !== 'FPT-HR' &&
      !m.full_name.includes('HR') &&
      m.full_name !== 'Trần Thị Thu Thảo (FPT HR)'
  );

  return (
    <section className="space-y-4">
      {activeView === 'menu' && promotionVisible && (() => {
        const slide = promotionSlides[promotionIndex];
        return (
          <section
            className="enterprise-promotion relative isolate overflow-hidden rounded-3xl text-white shadow-lg"
            aria-roledescription="carousel"
            aria-label={vi.promotionLabel}
            onTouchStart={(event) => setTouchStartX(event.touches[0]?.clientX ?? null)}
            onTouchEnd={(event) => {
              if (touchStartX === null) return;
              const touchEndX = event.changedTouches[0]?.clientX;
              if (touchEndX === undefined) return;
              const delta = touchEndX - touchStartX;
              if (delta < -40) setPromotionIndex((promotionIndex + 1) % promotionSlides.length);
              if (delta > 40) setPromotionIndex((promotionIndex + promotionSlides.length - 1) % promotionSlides.length);
              setTouchStartX(null);
            }}
          >
            <button type="button" onClick={() => setPromotionVisible(false)} aria-label={vi.promotionClose} className="absolute right-3 top-3 z-10 grid h-8 w-8 place-items-center rounded-full border border-white/30 bg-blue-950/25 text-white" title={vi.promotionClose}>
              <X size={16} />
            </button>
            <div className="absolute -right-10 -top-16 -z-10 h-48 w-48 rounded-full bg-white/10 blur-2xl" aria-hidden="true" />
            <div className="min-h-56 px-5 pb-14 pt-6">
              <span className="inline-flex rounded-full border border-white/25 bg-white/10 px-3 py-1 text-[10px] font-bold tracking-wide text-blue-50">{vi.promotionLabel}</span>
              <h1 key={promotionIndex} className="mt-3 pr-6 text-xl font-black leading-tight tracking-tight promotion-copy">{slide.title}</h1>
              <p className="mt-2 text-xs leading-5 text-blue-50">{slide.description}</p>
              <button type="button" onClick={() => handleViewChange((['examSchedule', 'openBatch', 'healthReport'] as HomeView[])[promotionIndex])} className="mt-3 inline-flex items-center gap-2 rounded-xl bg-white px-3 py-2 text-xs font-extrabold text-blue-800 shadow-sm">
                {slide.action}<ArrowRight size={14} aria-hidden="true" />
              </button>
            </div>
            <div className="absolute bottom-3 right-3 flex items-center gap-2">
              <button type="button" className="enterprise-carousel-control" aria-label={vi.promotionPrevious} onClick={() => setPromotionIndex((promotionIndex + promotionSlides.length - 1) % promotionSlides.length)}><ArrowLeftIcon size={14} /></button>
              {promotionSlides.map((item, index) => <button key={item.title} type="button" aria-label={`${index + 1} / ${promotionSlides.length}`} aria-current={promotionIndex === index ? 'true' : undefined} className={`enterprise-carousel-dot ${promotionIndex === index ? 'enterprise-carousel-dot-active' : ''}`} onClick={() => setPromotionIndex(index)} />)}
              <button type="button" className="enterprise-carousel-control" aria-label={vi.promotionNext} onClick={() => setPromotionIndex((promotionIndex + 1) % promotionSlides.length)}><ArrowRight size={14} /></button>
              <button type="button" className="enterprise-carousel-control" aria-label={promotionPaused ? vi.promotionPlay : vi.promotionPause} onClick={() => setPromotionPaused(!promotionPaused)}>{promotionPaused ? <Play size={13} /> : <Pause size={13} />}</button>
            </div>
          </section>
        );
      })()}

      {(error || notice) && (
        <div className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+5rem)] z-[100] mx-auto flex max-w-[34rem] flex-col gap-2 px-4">
          {error && (
            <div role="alert" aria-live="assertive" className="pointer-events-auto flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 shadow-xl">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              <span className="flex-1 leading-relaxed">{error}</span>
              <button type="button" aria-label="Đóng thông báo lỗi" onClick={() => setError(null)} className="shrink-0 rounded-md p-1 text-rose-600 hover:bg-rose-100"><X size={15} /></button>
            </div>
          )}
          {notice && (
            <div role="status" aria-live="polite" className="pointer-events-auto flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 shadow-xl">
              <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
              <span className="flex-1 leading-relaxed">{notice}</span>
              <button type="button" aria-label="Đóng thông báo thành công" onClick={() => setNotice(null)} className="shrink-0 rounded-md p-1 text-emerald-600 hover:bg-emerald-100"><X size={15} /></button>
            </div>
          )}
        </div>
      )}

      {/* ======================================================== */}
      {/* VIEW CHÍNH: 6 Ô CHỨC NĂNG (FEATURE GRID / TILE FORMAT)  */}
      {/* ======================================================== */}
      {activeView === 'menu' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-extrabold text-slate-900">Chức năng quản lý khám đoàn</h2>
            <span className="text-xs font-medium text-slate-500">6 phân hệ nghiệp vụ</span>
          </div>

          <CompanyJoinCodePanel token={token} company={company} />

          <div className="feature-grid">
            {/* Ô 1: ĐẶT KHÁM */}
            <button
              type="button"
              onClick={() => handleViewChange('orderPackage')}
              className="feature-tile"
            >
              <span className="feature-tile-icon text-blue-600">
                <Stethoscope size={28} strokeWidth={1.8} />
              </span>
              <span className="feature-tile-title">Đặt khám</span>
              <span className="text-[10px] text-slate-400 block px-1 text-center line-clamp-1">
                Gói khám doanh nghiệp
              </span>
            </button>

            {/* Ô 2: LỊCH KHÁM */}
            <button
              type="button"
              onClick={() => handleViewChange('examSchedule')}
              className="feature-tile"
            >
              <span className="feature-tile-icon text-indigo-600">
                <CalendarDays size={28} strokeWidth={1.8} />
              </span>
              <span className="feature-tile-title">Lịch khám</span>
              <span className="text-[10px] text-slate-400 block px-1 text-center line-clamp-1">
                Lịch sử các đợt khám
              </span>
            </button>

            {/* Ô 3: MỞ ĐỢT KHÁM */}
            <button
              type="button"
              onClick={() => handleViewChange('openBatch')}
              className="feature-tile"
            >
              <span className="feature-tile-icon text-teal-600">
                <Layers size={28} strokeWidth={1.8} />
              </span>
              <span className="feature-tile-title">Mở đợt khám</span>
              <span className="text-[10px] text-slate-400 block px-1 text-center line-clamp-1">
                Tạo, sửa, hủy đợt khám
              </span>
            </button>

            {/* Ô 4: BÁO CÁO SỨC KHỎE */}
            <button
              type="button"
              onClick={() => handleViewChange('healthReport')}
              className="feature-tile"
            >
              <span className="feature-tile-icon text-emerald-600">
                <HeartPulse size={28} strokeWidth={1.8} />
              </span>
              <span className="feature-tile-title">Báo cáo sức khỏe</span>
              <span className="text-[10px] text-slate-400 block px-1 text-center line-clamp-1">
                Hồ sơ sức khỏe nhân viên
              </span>
            </button>

            {/* Ô 5: LỊCH SỬ GÓI KHÁM */}
            <button
              type="button"
              onClick={() => handleViewChange('packageHistory')}
              className="feature-tile"
            >
              <span className="feature-tile-icon text-amber-600">
                <FileText size={28} strokeWidth={1.8} />
              </span>
              <span className="feature-tile-title">Lịch sử gói khám</span>
              <span className="text-[10px] text-slate-400 block px-1 text-center line-clamp-1">
                Các gói đã đăng ký
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleViewChange('invoices')}
              className="feature-tile"
            >
              <span className="feature-tile-icon text-violet-600">
                <Receipt size={28} strokeWidth={1.8} />
              </span>
              <span className="feature-tile-title">{vi.companyInvoicesTitle}</span>
              <span className="text-[10px] text-slate-400 block px-1 text-center line-clamp-1">
                {vi.companyInvoicesDescription}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* VIEW CON 1: ĐẶT KHÁM (DOANH NGHIỆP ĐẶT CÁC GÓI KHÁM)     */}
      {/* ======================================================== */}
      {activeView === 'orderPackage' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleViewChange('menu')}
              className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"
            >
              <ArrowLeft size={18} />
            </button>
            <div>
              <h2 className="text-base font-bold text-slate-900">Đặt gói khám doanh nghiệp</h2>
              <p className="text-[11px] text-slate-500">
                Lựa chọn gói khám sức khỏe đoàn và đăng ký số lượng nhân sự
              </p>
            </div>
          </div>

          {loadingHospitalPackages ? (
            <div className="py-12 text-center text-xs text-slate-400">Đang tải danh mục gói khám...</div>
          ) : hospitalPackages.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
              Hiện bệnh viện chưa mở gói khám đoàn nào trên hệ thống.
            </div>
          ) : (
            <div className="space-y-3">
              {hospitalPackages.map((pkg) => (
                <div
                  key={pkg.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 shadow-2xs hover:border-blue-300 transition"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="rounded bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                        {pkg.target_group || 'Mọi đối tượng'}
                      </span>
                      <h3 className="font-bold text-slate-900 text-sm mt-1">{pkg.name}</h3>
                      <p className="text-[11px] text-slate-500 mt-0.5">{pkg.description}</p>
                    </div>
                    <div className="text-right">
                      <span className="text-sm font-black text-blue-700">
                        {Number(pkg.base_price).toLocaleString('vi-VN')} đ
                      </span>
                      <span className="text-[10px] text-slate-400 block">/ người</span>
                    </div>
                  </div>

                  {pkg.services && pkg.services.length > 0 && (
                    <div className="text-[11px] text-slate-600 bg-slate-50 p-2.5 rounded-xl">
                      <strong>Dịch vụ bao gồm:</strong> {pkg.services.map((s) => s.name).join(', ')}
                    </div>
                  )}

                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedHospitalPkg(pkg);
                        setOrderTargetGroup(pkg.target_group || 'Toàn thể nhân viên');
                      }}
                      className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-blue-700"
                    >
                      <PlusCircle size={14} />
                      Đăng ký gói này
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Modal xác nhận đặt gói */}
          {selectedHospitalPkg && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm animate-in fade-in duration-150">
              <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <h4 className="text-sm font-bold text-slate-900">Đăng ký gói khám doanh nghiệp</h4>
                  <button
                    type="button"
                    onClick={() => setSelectedHospitalPkg(null)}
                    className="rounded-full p-1 text-slate-400 hover:bg-slate-100"
                  >
                    <X size={16} />
                  </button>
                </div>

                <div className="rounded-xl bg-blue-50 p-3 text-xs text-blue-900 space-y-1">
                  <strong>Gói chọn:</strong> {selectedHospitalPkg.name}
                  <div className="text-[11px] text-blue-700">
                    Đơn giá: {Number(selectedHospitalPkg.base_price).toLocaleString('vi-VN')} đ / người
                  </div>
                </div>

                <form onSubmit={handleConfirmOrderPackage} className="space-y-3 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Số lượng nhân viên đăng ký *
                    </label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={orderQuantity}
                      onChange={(e) => setOrderQuantity(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-blue-500 font-bold text-sm"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Nhóm đối tượng áp dụng</label>
                    <input
                      type="text"
                      value={orderTargetGroup}
                      onChange={(e) => setOrderTargetGroup(e.target.value)}
                      placeholder="Ví dụ: Khối văn phòng, Nam giới, Nữ giới..."
                      className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-blue-500"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="block font-semibold text-slate-700">Hiệu lực từ ngày *
                      <input type="date" required value={orderValidFrom} onChange={(event) => setOrderValidFrom(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 font-normal outline-none focus:border-blue-500" />
                    </label>
                    <label className="block font-semibold text-slate-700">Hiệu lực đến ngày *
                      <input type="date" required min={orderValidFrom} value={orderValidTo} onChange={(event) => setOrderValidTo(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 font-normal outline-none focus:border-blue-500" />
                    </label>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setSelectedHospitalPkg(null)}
                      className="rounded-xl border border-slate-200 px-3.5 py-2 font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      Hủy
                    </button>
                    <button
                      type="submit"
                      disabled={actionBusy}
                      className="rounded-xl bg-blue-600 px-4 py-2 font-bold text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      {actionBusy ? 'Đang gửi đăng ký...' : 'Xác nhận đặt gói'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ======================================================== */}
      {/* VIEW CON 2: LỊCH KHÁM (CHỈ CHỨA CÁC ĐỢT ĐÃ XÁC NHẬN)      */}
      {/* ======================================================== */}
      {activeView === 'examSchedule' && (() => {
        // Chỉ hiển thị các đợt đã xác nhận / đang diễn ra / đã hoàn thành (không chứa nháp & hủy)
        const confirmedBatches = batches.filter(
          (b) => b.status === 'CONFIRMED' || b.status === 'IN_PROGRESS' || b.status === 'COMPLETED'
        );

        // Lọc theo khoảng ngày tháng
        const filteredConfirmedBatches = confirmedBatches.filter((b) => {
          if (scheduleFromDate && b.end_date < scheduleFromDate) return false;
          if (scheduleToDate && b.start_date > scheduleToDate) return false;
          return true;
        });

        return (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleViewChange('menu')}
                className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"
              >
                <ArrowLeft size={18} />
              </button>
              <div>
                <h2 className="text-base font-bold text-slate-900">Lịch khám sức khỏe</h2>
                <p className="text-[11px] text-slate-500">
                  Tiến độ các đợt khám chính thức đã xác nhận của doanh nghiệp
                </p>
              </div>
            </div>

            {/* BỘ LỌC KHOẢNG NGÀY THÁNG */}
            <div className="rounded-2xl border border-slate-200 bg-white p-3 space-y-2 text-xs shadow-2xs">
              <div className="flex items-center justify-between text-slate-700 font-bold">
                <span className="flex items-center gap-1.5 text-blue-950">
                  <CalendarDays size={14} className="text-blue-600" />
                  Lọc đợt khám theo ngày:
                </span>
                {(scheduleFromDate || scheduleToDate) && (
                  <button
                    type="button"
                    onClick={() => {
                      setScheduleFromDate('');
                      setScheduleToDate('');
                    }}
                    className="text-[11px] font-bold text-blue-600 hover:underline"
                  >
                    Xóa bộ lọc
                  </button>
                )}
              </div>

              <DateRangePicker from={scheduleFromDate} to={scheduleToDate} onChange={(from, to) => { setScheduleFromDate(from); setScheduleToDate(to); }} label="Khoảng ngày đợt khám" />
            </div>

            {filteredConfirmedBatches.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-white py-12 text-center text-xs text-slate-500">
                {confirmedBatches.length === 0
                  ? 'Hiện chưa có đợt khám chính thức nào được xác nhận.'
                  : 'Không có đợt khám nào trong khoảng thời gian đã chọn.'}
              </div>
            ) : (
              <div className="space-y-3">
                {filteredConfirmedBatches.map((b) => {
                  const percent =
                    b.total_patients > 0
                      ? Math.round((b.completed_patients / b.total_patients) * 100)
                      : 0;

                  return (
                    <div
                      key={b.id}
                      className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 text-xs shadow-2xs"
                    >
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
                                  : 'bg-slate-200 text-slate-700'
                              }`}
                            >
                              {b.status === 'CONFIRMED'
                                ? 'Đã xác nhận'
                                : b.status === 'IN_PROGRESS'
                                ? 'Đang diễn ra'
                                : 'Đã hoàn thành'}
                            </span>
                          </div>
                          <h4 className="font-bold text-slate-900 text-sm mt-1">{b.name}</h4>
                          <p className="text-[11px] text-blue-600 font-semibold mt-0.5">
                            {b.package_name || 'Gói khám tiêu chuẩn'}
                          </p>
                        </div>

                        <div className="text-right text-[11px] text-slate-500 font-medium">
                          {b.start_date} <span className="text-slate-300">→</span> {b.end_date}
                        </div>
                      </div>

                      {/* Chỉ số thống kê derived */}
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
                          <span>Tiến độ thực hiện</span>
                          <span className="font-bold text-slate-700">{percent}%</span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full bg-blue-600 rounded-full transition-all duration-300"
                            style={{ width: `${percent}%` }}
                          />
                        </div>
                      </div>

                      <div className="flex justify-end pt-1 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => handleOpenBatchDetail(b)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 transition"
                        >
                          <Users size={13} className="text-blue-600" />
                          Danh sách nhân sự đợt ({b.total_patients})
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* ======================================================== */}
      {/* VIEW CON 3: MỞ ĐỢT KHÁM (CHỨC NĂNG TẠO, SỬA, XÓA ĐỢT)   */}
      {/* ======================================================== */}
      {activeView === 'openBatch' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleViewChange('menu')}
                className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"
              >
                <ArrowLeft size={18} />
              </button>
              <div>
                <h2 className="text-base font-bold text-slate-900">Mở đợt khám</h2>
                <p className="text-[11px] text-slate-500">Tạo mới, chỉnh sửa, gán nhân sự và hủy đợt</p>
              </div>
            </div>
          </div>

          {/* HƯỚNG DẪN BƯỚC 1: CHỌN GÓI KHÁM ĐÃ ĐĂNG KÝ TRƯỚC ĐÓ ĐỂ MỞ ĐỢT */}
          <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-3.5 space-y-2 text-xs">
            <div className="flex items-center gap-2 text-blue-900 font-bold">
              <PlusCircle size={16} className="text-blue-600" />
              <span>Bước 1: Chọn gói khám đã đăng ký trước đó để mở đợt mới</span>
            </div>

            {packages.length === 0 ? (
              <p className="text-slate-600 text-[11px]">
                Doanh nghiệp chưa có gói khám nào. Vui lòng bấm vào <strong>Đặt khám</strong> trước.
              </p>
            ) : (
              <div className="space-y-1.5 pt-1">
                {packages.map((pkg) => (
                  <div
                    key={pkg.registration_id}
                    className="flex items-center justify-between rounded-xl bg-white p-2.5 border border-blue-100 shadow-2xs"
                  >
                    <div>
                      <strong className="text-slate-900 block">{pkg.package_name}</strong>
                      <span className="text-[10px] text-slate-500">
                        Mã đăng ký {pkg.registration_id.slice(0, 8)} · Hiệu lực: {pkg.valid_from.split('T')[0]} → {pkg.valid_to.split('T')[0]} · Còn dành được cho đợt mới {pkg.quantity_available}/{pkg.quantity_registered} suất
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={pkg.quantity_available <= 0}
                      onClick={() => handleSelectPackageToCreateBatch(pkg)}
                      className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-40"
                    >
                      <PlusCircle size={13} />
                      Mở đợt từ gói này
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* DANH SÁCH ĐỢT KHÁM ĐANG QUẢN LÝ (SỬA, GÁN NHÂN SỰ, HỦY) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Danh sách đợt khám ({batches.length})
              </h3>
            </div>

            {/* Bộ lọc: Chưa hủy | Đã hủy | Tất cả */}
            <div className="flex gap-1.5 overflow-x-auto pb-1 text-[11px]">
              <button
                type="button"
                onClick={() => setBatchStatusTab('ACTIVE')}
                className={`rounded-xl px-3 py-1 font-bold whitespace-nowrap transition ${
                  batchStatusTab === 'ACTIVE'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                Chưa hủy ({batches.filter((b) => b.status !== 'CANCELLED').length})
              </button>
              <button
                type="button"
                onClick={() => setBatchStatusTab('CANCELLED')}
                className={`rounded-xl px-3 py-1 font-bold whitespace-nowrap transition ${
                  batchStatusTab === 'CANCELLED'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                Đã hủy ({batches.filter((b) => b.status === 'CANCELLED').length})
              </button>
              <button
                type="button"
                onClick={() => setBatchStatusTab('ALL')}
                className={`rounded-xl px-3 py-1 font-bold whitespace-nowrap transition ${
                  batchStatusTab === 'ALL'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                Tất cả ({batches.length})
              </button>
            </div>

            {(() => {
              const filteredBatches = batches.filter((b) => {
                if (batchStatusTab === 'ACTIVE') {
                  return b.status !== 'CANCELLED';
                }
                if (batchStatusTab === 'CANCELLED') {
                  return b.status === 'CANCELLED';
                }
                return true;
              });

              if (filteredBatches.length === 0) {
                return (
                  <div className="rounded-2xl border border-dashed border-slate-200 bg-white py-8 text-center text-xs text-slate-500">
                    Không có đợt khám nào trong mục này.
                  </div>
                );
              }

              return filteredBatches.map((b) => {
                const isCancelled = b.status === 'CANCELLED';
                const isCompleted = b.status === 'COMPLETED';
                const isApproved = b.approval_status === 'APPROVED';

                return (
                  <div
                    key={b.id}
                    className={`rounded-2xl border p-4 space-y-3 text-xs transition ${
                      isCancelled
                        ? 'border-slate-200 bg-slate-50 opacity-70'
                        : 'border-slate-200 bg-white hover:border-blue-300 shadow-2xs'
                    }`}
                  >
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
                              ? 'Đã hoàn thành'
                              : b.status === 'CANCELLED'
                              ? 'Đã hủy'
                              : 'Đã xác nhận'}
                          </span>
                          {b.is_locked && !isApproved ? (
                            <span className="rounded px-2 py-0.5 text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200 inline-flex items-center gap-1">
                              <Lock size={10} />
                              Đã khóa
                            </span>
                          ) : b.unlock_reason ? (
                            <span className="rounded px-2 py-0.5 text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200 inline-flex items-center gap-1" title={`Lý do mở lại: ${b.unlock_reason}`}>
                              <Unlock size={10} />
                              Đã mở lại
                            </span>
                          ) : null}
                          {b.approval_status === 'PENDING_APPROVAL' && (
                            <span className="rounded px-2 py-0.5 text-[10px] font-bold bg-violet-100 text-violet-800 border border-violet-200">
                              {vi.batchApprovalPending}
                            </span>
                          )}
                          {b.approval_status === 'APPROVED' && (
                            <span className="rounded px-2 py-0.5 text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                              {vi.batchApprovalApproved}
                            </span>
                          )}
                        </div>
                        <h4 className="font-bold text-slate-900 text-sm mt-1">{b.name}</h4>
                        <p className="text-[11px] text-blue-600 font-semibold">{b.package_name}</p>
                      </div>

                      <div className="text-right text-[11px] text-slate-500">
                        {b.start_date} → {b.end_date}
                      </div>
                    </div>

                    <div className="text-[11px] text-slate-600 bg-slate-50 p-2 rounded-xl flex items-center justify-between">
                      <span>Đã gán: <strong>{b.total_patients}/{b.max_quantity}</strong> nhân sự</span>
                      <span>Đã khám: <strong className="text-emerald-600">{b.completed_patients}</strong> · Vắng: <strong className="text-rose-500">{b.absent_patients}</strong></span>
                    </div>

                    {b.overlap_reason && (
                      <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900">
                        <strong>Đợt giao ngày đã được xác nhận:</strong> {b.overlap_reason}
                      </div>
                    )}

                    {b.is_locked && !isApproved && (
                      <div className="text-[11px] text-amber-800 bg-amber-50/80 border border-amber-200/60 p-2.5 rounded-xl flex items-center gap-2">
                        <Lock size={13} className="shrink-0 text-amber-600" />
                        <span>
                          {b.approval_status === 'APPROVED'
                            ? vi.batchLockedApprovedNotice
                            : vi.batchLockedPendingNotice}
                        </span>
                      </div>
                    )}
                    {!b.is_locked && b.unlock_reason && (
                      <div className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200/50 p-2 rounded-xl flex items-center gap-1.5">
                        <Unlock size={12} className="shrink-0 text-blue-600" />
                        <span className="truncate">Lý do mở lại: <em>{b.unlock_reason}</em></span>
                      </div>
                    )}

                    {!isCancelled && (
                      <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 flex-wrap">
                        {!isCompleted && (
                          <button
                            type="button"
                            onClick={() => handleCancelBatch(b.id, b.name)}
                            disabled={actionBusy || isApproved}
                            title={isApproved ? vi.batchLockedApprovedNotice : 'Hủy đợt khám'}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                          >
                            <Ban size={13} />
                            Hủy đợt
                          </button>
                        )}
                        {!isCompleted && (
                          b.approval_status === 'APPROVED' ? (
                            <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-800">
                              {vi.batchApprovalApproved}
                            </span>
                          ) : b.is_locked ? (
                            <button
                              type="button"
                              onClick={() => openUnlockModal(b)}
                              disabled={actionBusy}
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-bold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                              title="Mở lại đợt để chỉnh sửa hoặc gán thêm nhân sự"
                            >
                              <Unlock size={13} />
                              Mở lại đợt
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openLockBatchModal(b)}
                              disabled={actionBusy}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                              title="Khóa đợt khám chốt danh sách nhân sự"
                            >
                              <Lock size={13} />
                              Khóa đợt
                            </button>
                          )
                        )}
                        {!isCompleted && (
                          <button
                            type="button"
                            onClick={() => openEditBatch(b)}
                            disabled={actionBusy || b.is_locked || isApproved}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed"
                            title={isApproved ? vi.batchLockedApprovedNotice : b.is_locked ? 'Đợt khám đang bị khóa' : 'Chỉnh sửa đợt khám'}
                          >
                            Chỉnh sửa
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleOpenAssign(b)}
                          disabled={actionBusy || isCompleted || b.is_locked || isApproved}
                          className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50/60 px-3 py-1.5 text-[11px] font-bold text-blue-700 hover:bg-blue-100 disabled:opacity-40 disabled:cursor-not-allowed"
                          title={isApproved ? vi.batchLockedApprovedNotice : b.is_locked ? 'Đợt khám đã khóa chốt danh sách' : 'Gán nhân sự vào đợt'}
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
                          Xem danh sách ({b.total_patients}/{b.max_quantity})
                        </button>
                      </div>
                    )}
                  </div>
                );
              });
            })()}
          </div>

          {/* Modal Mở đợt khám (Ràng buộc thời gian & số lượng của gói) */}
          {showCreateBatchModal && selectedPackageForBatch && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm animate-in fade-in duration-150">
              <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4 max-h-[90vh] flex flex-col">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <h4 className="text-base font-bold text-slate-900">Mở đợt khám sức khỏe mới</h4>
                  <button
                    type="button"
                    onClick={() => setShowCreateBatchModal(false)}
                    className="rounded-full p-1 text-slate-400 hover:bg-slate-100"
                  >
                    <X size={18} />
                  </button>
                </div>

                <div className="rounded-xl bg-blue-50 p-3 text-xs text-blue-900 space-y-1">
                  <strong>Gói hợp đồng:</strong> {selectedPackageForBatch.package_name}
                  <div className="text-[11px] text-blue-700">
                    Thời hạn hiệu lực của gói: <strong>{selectedPackageForBatch.valid_from.split('T')[0]}</strong> đến <strong>{selectedPackageForBatch.valid_to.split('T')[0]}</strong>
                  </div>
                  <div className="text-[11px] text-blue-700">
                    Đã dành cho các đợt: <strong>{selectedPackageForBatch.quantity_reserved}</strong> / {selectedPackageForBatch.quantity_registered}
                    <br />Còn có thể dành cho đợt mới: <strong>{selectedPackageForBatch.quantity_available}</strong>
                  </div>
                </div>

                <form onSubmit={handleConfirmCreateBatch} className="space-y-3 flex-1 overflow-y-auto text-xs pr-1">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Tên đợt khám *</label>
                    <input
                      type="text"
                      required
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
                    min={selectedPackageForBatch.valid_from.split('T')[0]}
                    max={selectedPackageForBatch.valid_to.split('T')[0]}
                    onChange={(start_date, end_date) => {
                      setCreateBatchForm({ ...createBatchForm, start_date, end_date, overlap_reason: '' });
                      setCreateOverlapWarning([]);
                    }}
                  />

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Số nhân viên tối đa của đợt *</label>
                    <input
                      type="number"
                      min={1}
                      max={selectedPackageForBatch.quantity_available}
                      required
                      value={createBatchForm.max_quantity}
                      onChange={(e) => setCreateBatchForm({ ...createBatchForm, max_quantity: e.target.value === '' ? 0 : Math.min(Number(e.target.value), selectedPackageForBatch.quantity_available), overlap_reason: '' })}
                      className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-blue-500"
                    />
                    <p className="mt-1 text-[10px] text-slate-500">Tối đa bằng số suất còn dành được cho đợt mới ({selectedPackageForBatch.quantity_available}).</p>
                  </div>

                  {createOverlapWarning.length > 0 && (
                    <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950">
                      <p className="font-bold">Khoảng ngày này giao với đợt khám chưa hủy:</p>
                      <ul className="list-disc space-y-1 pl-5">
                        {createOverlapWarning.map((batch) => <li key={batch.id}>{batch.name} ({batch.start_date} → {batch.end_date})</li>)}
                      </ul>
                      <label className="block font-semibold">Lý do vẫn mở đợt giao ngày (ít nhất 5 ký tự) *</label>
                      <textarea
                        required
                        minLength={5}
                        maxLength={1000}
                        value={createBatchForm.overlap_reason ?? ''}
                        onChange={(e) => setCreateBatchForm({ ...createBatchForm, overlap_reason: e.target.value })}
                        className="w-full rounded-lg border border-amber-300 bg-white p-2 outline-none"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Ghi chú đợt khám</label>
                    <textarea
                      rows={2}
                      value={createBatchForm.general_notes ?? ''}
                      onChange={(e) => setCreateBatchForm({ ...createBatchForm, general_notes: e.target.value })}
                      placeholder="Ghi chú về địa điểm, hướng dẫn nhân sự..."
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
                      disabled={actionBusy}
                      className="rounded-xl bg-blue-600 px-4 py-2 font-bold text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      {actionBusy ? 'Đang tạo...' : 'Xác nhận mở đợt'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* Modal Chỉnh sửa đợt khám */}
          {showEditBatchModal && editingBatch && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm animate-in fade-in duration-150">
              <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <h4 className="text-sm font-bold text-slate-900">Chỉnh sửa đợt khám</h4>
                  <button
                    type="button"
                    onClick={() => setShowEditBatchModal(false)}
                    className="rounded-full p-1 text-slate-400 hover:bg-slate-100"
                  >
                    <X size={16} />
                  </button>
                </div>

                <form onSubmit={handleConfirmEditBatch} className="space-y-3 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Tên đợt khám *</label>
                    <input
                      type="text"
                      required
                      value={editBatchForm.name}
                      onChange={(e) => setEditBatchForm({ ...editBatchForm, name: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-blue-500 font-medium"
                    />
                  </div>

                  <DateRangePicker
                    label="Thời gian đợt khám *"
                    floating
                    from={editBatchForm.start_date ?? ''}
                    to={editBatchForm.end_date ?? ''}
                    onChange={(start_date, end_date) => {
                      setEditBatchForm({ ...editBatchForm, start_date, end_date, overlap_reason: '' });
                      setEditOverlapWarning([]);
                    }}
                  />

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Số nhân viên tối đa của đợt *</label>
                    <input
                      type="number"
                      min={1}
                      max={(packages.find((pkg) => pkg.registration_id === editingBatch.company_package_registration_id)?.quantity_available ?? 0) + editingBatch.max_quantity}
                      required
                      value={editBatchForm.max_quantity ?? 1}
                      onChange={(e) => setEditBatchForm({ ...editBatchForm, max_quantity: Number(e.target.value) })}
                      className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-blue-500"
                    />
                  </div>

                  {editOverlapWarning.length > 0 && (
                    <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950">
                      <p className="font-bold">Khoảng ngày mới giao với đợt khám chưa hủy:</p>
                      <ul className="list-disc space-y-1 pl-5">
                        {editOverlapWarning.map((batch) => <li key={batch.id}>{batch.name} ({batch.start_date} → {batch.end_date})</li>)}
                      </ul>
                      <label className="block font-semibold">Lý do xác nhận (ít nhất 5 ký tự) *</label>
                      <textarea
                        required
                        minLength={5}
                        maxLength={1000}
                        value={editBatchForm.overlap_reason ?? ''}
                        onChange={(e) => setEditBatchForm({ ...editBatchForm, overlap_reason: e.target.value })}
                        className="w-full rounded-lg border border-amber-300 bg-white p-2 outline-none"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Ghi chú</label>
                    <textarea
                      rows={2}
                      value={editBatchForm.general_notes ?? ''}
                      onChange={(e) => setEditBatchForm({ ...editBatchForm, general_notes: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-blue-500"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setShowEditBatchModal(false)}
                      className="rounded-xl border border-slate-200 px-3.5 py-2 font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      Hủy
                    </button>
                    <button
                      type="submit"
                      disabled={actionBusy}
                      className="rounded-xl bg-blue-600 px-4 py-2 font-bold text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      {actionBusy ? 'Đang lưu...' : 'Lưu thay đổi'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* Modal Gán nhân sự */}
          {showAssignModal && activeBatchForAssign && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm animate-in fade-in duration-150">
              <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl space-y-4 max-h-[90vh] flex flex-col">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <div>
                    <h4 className="text-base font-bold text-slate-900">Gán nhân sự vào đợt khám</h4>
                    <p className="text-[11px] text-slate-500">{activeBatchForAssign.name}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAssignModal(false)}
                    className="rounded-full p-1 text-slate-400 hover:bg-slate-100"
                  >
                    <X size={18} />
                  </button>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-slate-800">{vi.companyCsvTitle}</p>
                      <p className="mt-1 font-semibold text-blue-800">Đợt này đã gán {activeBatchForAssign.total_patients}/{activeBatchForAssign.max_quantity} nhân sự.</p>
                      <p className="mt-1 text-slate-600">
                        {vi.companyCsvDescription}
                      </p>
                    </div>
                    <a
                      href="/company_employees_template.csv"
                      download
                      className="shrink-0 font-bold text-blue-700 underline underline-offset-2"
                    >
                      {vi.companyCsvTemplate}
                    </a>
                  </div>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    aria-label={vi.companyCsvInputLabel}
                    onChange={(event) => {
                      void handleEmployeeCsvUpload(event.target.files?.[0]);
                      event.target.value = '';
                    }}
                    className="mt-3 block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-100 file:px-3 file:py-2 file:font-bold file:text-blue-800"
                  />
                  {employeeCsvError && <p role="alert" className="mt-2 text-rose-700">{employeeCsvError}</p>}
                  {employeeCsvRows.length > 0 && (
                    <div className="mt-3 max-h-36 space-y-1 overflow-y-auto rounded-lg bg-white p-2">
                      <p className="mb-1 font-bold text-slate-700">
                        {vi.companyCsvPreviewCount(employeeCsvRows.filter((row) => row.patientId).length, employeeCsvRows.length)}
                      </p>
                      {employeeCsvRows.map((row) => (
                        <p key={`${row.rowNumber}-${row.employeeCode}`} className={row.error ? 'text-rose-700' : 'text-emerald-700'}>
                          {vi.companyCsvPreviewRow(
                            row.rowNumber,
                            row.fullName || row.employeeCode || vi.companyCsvNoCode,
                            row.error ?? vi.companyCsvRowAdded,
                          )}
                        </p>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between bg-blue-50 p-2.5 rounded-xl text-xs text-blue-900">
                  <span>Đã chọn: <strong>{selectedPatientIds.length}</strong> nhân sự</span>
                  {availableToAssign.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedPatientIds.length === Math.min(availableToAssign.length, Math.max(0, activeBatchForAssign.max_quantity - activeBatchForAssign.total_patients))) {
                          setSelectedPatientIds([]);
                        } else {
                          setSelectedPatientIds(availableToAssign.slice(0, Math.max(0, activeBatchForAssign.max_quantity - activeBatchForAssign.total_patients)).map((m) => m.patient_id));
                        }
                      }}
                      className="font-bold text-blue-600 hover:underline"
                    >
                      {selectedPatientIds.length === Math.min(availableToAssign.length, Math.max(0, activeBatchForAssign.max_quantity - activeBatchForAssign.total_patients)) ? 'Bỏ chọn' : 'Chọn đến hạn mức'}
                    </button>
                  )}
                </div>

                {loadingBatchPatients ? (
                  <div className="py-8 text-center text-xs text-slate-400">Đang tải danh sách...</div>
                ) : availableToAssign.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500">
                    Tất cả nhân sự đã có trong đợt này.
                  </div>
                ) : (
                  <div className="space-y-1.5 overflow-y-auto max-h-60 pr-1 text-xs">
                    {availableToAssign.map((m) => {
                      const isSelected = selectedPatientIds.includes(m.patient_id);
                      return (
                        <div
                          key={m.patient_id}
                          onClick={() =>
                            setSelectedPatientIds((prev) =>
                              prev.includes(m.patient_id)
                                ? prev.filter((id) => id !== m.patient_id)
                                : prev.length < Math.max(0, activeBatchForAssign.max_quantity - activeBatchForAssign.total_patients)
                                  ? [...prev, m.patient_id]
                                  : prev,
                            )
                          }
                          className={`flex items-center justify-between p-2.5 rounded-xl border cursor-pointer transition ${
                            isSelected
                              ? 'border-blue-500 bg-blue-50/50'
                              : 'border-slate-200 bg-white hover:border-slate-300'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <div
                              className={`flex h-4 w-4 items-center justify-center rounded border ${
                                isSelected ? 'bg-blue-600 text-white border-blue-600' : 'border-slate-300'
                              }`}
                            >
                              {isSelected && <Check size={12} strokeWidth={3} />}
                            </div>
                            <div>
                              <strong className="text-slate-900 block">{m.full_name}</strong>
                              <span className="text-[10px] text-slate-400">
                                {m.patient_code} {m.employee_code && `· Mã NV: ${m.employee_code}`}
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

        </div>
      )}

      {/* ======================================================== */}
      {/* VIEW CON 4: BÁO CÁO SỨC KHỎE (DANH SÁCH NHÂN VIÊN GỌN GÀNG) */}
      {/* ======================================================== */}
      {activeView === 'healthReport' && (() => {
        const healthMembersList = approvedMembers.map((m) => {
          const summary = summaries.find((s) => s.patient_id === m.patient_id);
          return { member: m, summary };
        });

        const filteredHealthList = healthMembersList.filter(({ member, summary }) => {
          if (healthFilterStatus === 'HAS_SUMMARY' && !summary) return false;
          if (healthFilterStatus === 'NO_SUMMARY' && summary) return false;
          if (!healthSearchQuery) return true;
          const q = healthSearchQuery.toLowerCase();
          return (
            member.full_name.toLowerCase().includes(q) ||
            (member.employee_code && member.employee_code.toLowerCase().includes(q)) ||
            (member.patient_code && member.patient_code.toLowerCase().includes(q)) ||
            (member.department && member.department.toLowerCase().includes(q))
          );
        });

        return (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleViewChange('menu')}
                className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"
              >
                <ArrowLeft size={18} />
              </button>
              <div>
                <h2 className="text-base font-bold text-slate-900">Báo cáo sức khỏe nhân viên</h2>
                <p className="text-[11px] text-slate-500">
                  Thông tin cơ bản và kết luận tổng quát của từng nhân sự
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-3 text-xs text-blue-900 flex items-center gap-2">
              <ShieldCheck size={18} className="text-blue-600 shrink-0" />
              <span>
                Hệ thống chỉ hiển thị kết luận chi tiết đối với nhân viên đã tham gia đoàn và cấp quyền chia sẻ thông tin y tế.
              </span>
            </div>

            {/* Thanh tìm kiếm & bộ lọc nhanh */}
            <div className="space-y-2">
              <div className="relative">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
                <input
                  type="text"
                  placeholder="Tìm theo tên, mã NV, phòng ban..."
                  value={healthSearchQuery}
                  onChange={(e) => setHealthSearchQuery(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2 text-xs text-slate-800 placeholder-slate-400 focus:border-blue-500 focus:outline-hidden"
                />
              </div>

              <div className="flex gap-1.5 overflow-x-auto pb-1 text-[11px]">
                <button
                  type="button"
                  onClick={() => setHealthFilterStatus('ALL')}
                  className={`rounded-xl px-3 py-1 font-bold whitespace-nowrap transition ${
                    healthFilterStatus === 'ALL'
                      ? 'bg-blue-600 text-white'
                      : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  Tất cả nhân sự ({healthMembersList.length})
                </button>
                <button
                  type="button"
                  onClick={() => setHealthFilterStatus('HAS_SUMMARY')}
                  className={`rounded-xl px-3 py-1 font-bold whitespace-nowrap transition ${
                    healthFilterStatus === 'HAS_SUMMARY'
                      ? 'bg-blue-600 text-white'
                      : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  Đã có kết luận ({healthMembersList.filter((x) => x.summary).length})
                </button>
                <button
                  type="button"
                  onClick={() => setHealthFilterStatus('NO_SUMMARY')}
                  className={`rounded-xl px-3 py-1 font-bold whitespace-nowrap transition ${
                    healthFilterStatus === 'NO_SUMMARY'
                      ? 'bg-blue-600 text-white'
                      : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  Chưa có kết luận ({healthMembersList.filter((x) => !x.summary).length})
                </button>
              </div>
            </div>

            {filteredHealthList.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-white py-12 text-center text-xs text-slate-500">
                Không tìm thấy nhân sự phù hợp với bộ lọc.
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredHealthList.map(({ member: m, summary: s }) => (
                  <div
                    key={m.patient_id}
                    className="rounded-2xl border border-slate-200 bg-white p-3.5 text-xs flex items-center justify-between shadow-2xs hover:border-blue-200 transition"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <strong className="text-slate-900 text-sm">{m.full_name}</strong>
                        {m.employee_code && (
                          <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-50 text-blue-700">
                            {m.employee_code}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 text-[11px] text-slate-500">
                        <span>{m.department || 'Đoàn khám'}</span>
                        <span>·</span>
                        <span>{m.gender === 'FEMALE' ? 'Nữ' : 'Nam'}</span>
                      </div>

                      <div className="pt-0.5">
                        {s ? (
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md font-bold text-[10px] ${
                              s.health_classification === 'LOAI_1'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : s.health_classification === 'LOAI_2'
                                ? 'bg-teal-50 text-teal-700 border border-teal-200'
                                : 'bg-amber-50 text-amber-800 border border-amber-200'
                            }`}
                          >
                            Phân loại: {s.health_classification}
                            {s.need_specialist_exam ? ' (Cần khám CK)' : ''}
                          </span>
                        ) : !m.is_health_share_consented ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md font-semibold text-[10px] bg-slate-100 text-slate-500 border border-slate-200">
                            Chưa cấp quyền chia sẻ hồ sơ
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md font-semibold text-[10px] bg-amber-50 text-amber-700 border border-amber-200">
                            Đang chờ khám / cập nhật kết luận
                          </span>
                        )}
                      </div>
                    </div>

                    {s ? (
                      <button
                        type="button"
                        onClick={() => setSelectedEmployeeSummary(s)}
                        className="rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-100 transition whitespace-nowrap"
                      >
                        Chi tiết
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-400 font-medium px-2">Chưa có kết quả</span>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Modal Xem chi tiết hồ sơ sức khỏe tổng quát của 1 nhân viên */}
            {selectedEmployeeSummary && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm animate-in fade-in duration-150">
                <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <div className="flex items-center gap-2">
                      <HeartPulse className="text-emerald-600" size={20} />
                      <h4 className="text-base font-bold text-slate-900">Hồ sơ sức khỏe tổng quát</h4>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedEmployeeSummary(null)}
                      className="rounded-full p-1 text-slate-400 hover:bg-slate-100"
                    >
                      <X size={18} />
                    </button>
                  </div>

                  <div className="space-y-3 text-xs">
                    <div className="rounded-xl bg-slate-50 p-3 space-y-1">
                      <div className="text-sm font-bold text-slate-900">
                        {selectedEmployeeSummary.patient_name}
                      </div>
                      <div className="text-slate-500 text-[11px] font-mono">
                        Mã bệnh nhân: {selectedEmployeeSummary.patient_code}
                      </div>
                    </div>

                    <div className="flex items-center justify-between p-3 rounded-xl border border-emerald-200 bg-emerald-50/60">
                      <span className="font-semibold text-emerald-900">Phân loại sức khỏe chung:</span>
                      <span className="text-sm font-black text-emerald-700">
                        {selectedEmployeeSummary.health_classification}
                      </span>
                    </div>

                    {selectedEmployeeSummary.general_notes && (
                      <div className="space-y-1">
                        <span className="font-bold text-slate-700">Kết luận / Ghi chú lâm sàng:</span>
                        <div className="rounded-xl bg-slate-50 p-2.5 text-slate-700 leading-relaxed border border-slate-100">
                          {selectedEmployeeSummary.general_notes}
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-100 text-[11px]">
                      <div>
                        Nhu cầu tái khám:{' '}
                        <strong className={selectedEmployeeSummary.need_followup ? 'text-amber-700' : 'text-slate-600'}>
                          {selectedEmployeeSummary.need_followup ? 'Cần tái khám' : 'Không'}
                        </strong>
                      </div>
                      <div>
                        Khám chuyên khoa:{' '}
                        <strong className={selectedEmployeeSummary.need_specialist_exam ? 'text-blue-700' : 'text-slate-600'}>
                          {selectedEmployeeSummary.need_specialist_exam ? 'Cần khám CK' : 'Không'}
                        </strong>
                      </div>
                    </div>

                    {selectedEmployeeSummary.published_at && (
                      <div className="text-[10px] text-slate-400 pt-1">
                        Ngày bác sĩ kết luận: {selectedEmployeeSummary.published_at.split('T')[0]}
                      </div>
                    )}
                  </div>

                  <div className="flex justify-end pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setSelectedEmployeeSummary(null)}
                      className="rounded-xl bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200"
                    >
                      Đóng
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* ======================================================== */}
      {/* VIEW CON 5: LỊCH SỬ GÓI KHÁM (CÁC GÓI ĐÃ ĐĂNG KÝ)        */}
      {/* ======================================================== */}
      {activeView === 'packageHistory' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleViewChange('menu')}
              className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"
            >
              <ArrowLeft size={18} />
            </button>
            <div>
              <h2 className="text-base font-bold text-slate-900">Lịch sử gói khám đã đăng ký</h2>
              <p className="text-[11px] text-slate-500">
                Các gói hợp đồng khám đoàn của doanh nghiệp và chi tiết
              </p>
            </div>
          </div>

          {packages.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-white py-12 text-center text-xs text-slate-500">
              Doanh nghiệp chưa đăng ký gói khám nào. Hãy bấm <strong>Đặt khám</strong> để mua gói mới.
            </div>
          ) : (
            <div className="space-y-3">
              {packages.map((pkg) => (
                <div
                  key={pkg.registration_id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 text-xs shadow-2xs"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="rounded bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                        {pkg.target_group}
                      </span>
                      <h4 className="font-bold text-slate-900 text-sm mt-1">{pkg.package_name}</h4>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Thời hạn: {pkg.valid_from.split('T')[0]} → {pkg.valid_to.split('T')[0]}
                      </p>
                    </div>
                    <span className="rounded-lg bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                      {pkg.status}
                    </span>
                  </div>

                  <div className="grid grid-cols-4 gap-2 rounded-xl bg-slate-50 p-2.5 text-center">
                    <div>
                      <span className="text-[10px] text-slate-400 block font-medium">Đã đăng ký</span>
                      <span className="text-sm font-black text-slate-900">{pkg.quantity_registered}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block font-medium">Đã phân bổ</span>
                      <span className="text-sm font-black text-blue-600">{pkg.quantity_used}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block font-medium">Đã dành cho đợt</span>
                      <span className="text-sm font-black text-amber-600">{pkg.quantity_reserved}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block font-medium">Còn mở đợt</span>
                      <span className="text-sm font-black text-emerald-600">{pkg.quantity_available}</span>
                    </div>
                  </div>

                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => setSelectedContractPackage(pkg)}
                      className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
                    >
                      <FileCheck size={14} />
                      Xem chi tiết gói
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Modal Xem chi tiết gói hợp đồng */}
          {selectedContractPackage && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm animate-in fade-in duration-150">
              <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <h4 className="text-base font-bold text-slate-900">Chi tiết gói hợp đồng</h4>
                  <button
                    type="button"
                    onClick={() => setSelectedContractPackage(null)}
                    className="rounded-full p-1 text-slate-400 hover:bg-slate-100"
                  >
                    <X size={18} />
                  </button>
                </div>

                <div className="space-y-3 text-xs">
                  <div className="rounded-xl bg-blue-50 p-3 space-y-1">
                    <div className="text-sm font-bold text-blue-950">
                      {selectedContractPackage.package_name}
                    </div>
                    <div className="text-[11px] text-blue-700">
                      Mã hợp đồng / đăng ký: {selectedContractPackage.registration_id}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600 bg-slate-50 p-3 rounded-xl">
                    <div>Đối tượng: <strong>{selectedContractPackage.target_group}</strong></div>
                    <div>Trạng thái: <strong>{selectedContractPackage.status}</strong></div>
                    <div>Từ ngày: <strong>{selectedContractPackage.valid_from.split('T')[0]}</strong></div>
                    <div>Đến ngày: <strong>{selectedContractPackage.valid_to.split('T')[0]}</strong></div>
                  </div>

                  <div className="rounded-xl border border-slate-200 p-3 space-y-1.5">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Số lượng suất đã mua:</span>
                      <strong>{selectedContractPackage.quantity_registered} suất</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Đã phân bổ nhân viên:</span>
                      <strong className="text-blue-600">{selectedContractPackage.quantity_used} suất</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Đã dành hạn mức cho các đợt:</span>
                      <strong className="text-amber-600">{selectedContractPackage.quantity_reserved} suất</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Số suất còn có thể dành cho đợt mới:</span>
                      <strong className="text-emerald-600 font-black">
                        {selectedContractPackage.quantity_available} suất
                      </strong>
                    </div>
                  </div>

                  {/* Danh sách đợt khám đã mở từ gói này */}
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-800 text-xs">Các đợt khám thuộc gói này:</span>
                      <span className="text-[10px] text-slate-400">
                        {batches.filter((b) => b.company_package_registration_id === selectedContractPackage.registration_id).length} đợt
                      </span>
                    </div>

                    {batches.filter((b) => b.company_package_registration_id === selectedContractPackage.registration_id).length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-3 text-center text-[11px] text-slate-400">
                        Gói này chưa có đợt khám nào được khởi tạo.
                      </div>
                    ) : (
                      <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                        {batches
                          .filter((b) => b.company_package_registration_id === selectedContractPackage.registration_id)
                          .map((b) => (
                            <div
                              key={b.id}
                              className="rounded-xl border border-slate-100 bg-slate-50 p-2.5 flex items-center justify-between text-[11px]"
                            >
                              <div className="space-y-0.5">
                                <div className="font-bold text-slate-800">{b.name}</div>
                                <div className="text-[10px] text-slate-500 font-mono">
                                  {b.batch_code} · {b.total_patients} nhân sự · {b.start_date}
                                </div>
                              </div>
                              <span
                                className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                                  b.status === 'COMPLETED'
                                    ? 'bg-slate-200 text-slate-700'
                                    : b.status === 'IN_PROGRESS'
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : 'bg-blue-100 text-blue-700'
                                }`}
                              >
                                {b.status}
                              </span>
                            </div>
                          ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      const pkg = selectedContractPackage;
                      setSelectedContractPackage(null);
                      handleSelectPackageToCreateBatch(pkg);
                      handleViewChange('openBatch');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-700 transition shadow-xs"
                  >
                    <PlusCircle size={14} />
                    Mở đợt khám mới từ gói này
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedContractPackage(null)}
                    className="rounded-xl bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200"
                  >
                    Đóng
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {activeView === 'invoices' && (
        <EnterpriseInvoicesPage
          token={token}
          companyId={company.id}
          facilityTimezone={facilityTimezone}
          onBack={() => handleViewChange('menu')}
          onOrderPackage={() => handleViewChange('orderPackage')}
        />
      )}

      {/* MODAL DÙNG CHUNG: DANH SÁCH NHÂN SỰ ĐỢT KHÁM (HIỂN THỊ ĐƠN GIẢN, RÕ RÀNG) */}
      {showBatchDetailModal && activeBatchForDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl space-y-4 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div>
                <h4 className="text-base font-bold text-slate-900">Danh sách nhân sự đợt khám</h4>
                <p className="text-[11px] text-slate-500 font-medium">
                  {activeBatchForDetail.name} · {batchPatients.length}/{activeBatchForDetail.max_quantity} nhân sự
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

            {activeBatchForDetail.is_locked && activeBatchForDetail.approval_status !== 'APPROVED' && (
              <div className="rounded-xl bg-amber-50 p-2.5 text-xs text-amber-800 flex items-center gap-2 border border-amber-200/60">
                <Lock size={14} className="shrink-0 text-amber-600" />
                <span>Đợt khám đã <strong>khóa chốt danh sách</strong>. Không thể xóa hoặc gán thêm nhân sự trừ khi mở lại đợt.</span>
              </div>
            )}

            {loadingBatchPatients ? (
              <div className="py-10 text-center text-xs text-slate-400">Đang tải danh sách nhân sự...</div>
            ) : batchPatients.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                Đợt khám này hiện chưa được phân bổ nhân sự nào.
              </div>
            ) : (
              <div className="flex min-h-0 flex-col gap-3 text-xs">
                <div className="shrink-0 space-y-2">
                  <label className="relative block">
                    <Search
                      size={15}
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      type="search"
                      value={batchDetailSearchQuery}
                      onChange={(event) => setBatchDetailSearchQuery(event.target.value)}
                      placeholder="Tìm theo tên hoặc số điện thoại nhân viên"
                      aria-label="Tìm nhân viên theo tên hoặc số điện thoại"
                      className="w-full rounded-xl border border-slate-200 py-2.5 pl-9 pr-3 text-xs outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    />
                  </label>
                  <div
                    role="group"
                    aria-label="Lọc nhân viên theo trạng thái khám"
                    className="grid min-w-0 grid-cols-3 gap-2"
                  >
                    {batchDetailStatusOptions.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        aria-pressed={batchDetailStatusFilter === option.value}
                        onClick={() => setBatchDetailStatusFilter(option.value)}
                        className={`min-w-0 rounded-xl border px-2 py-2 text-center text-[11px] font-semibold transition ${
                          batchDetailStatusFilter === option.value
                            ? 'border-blue-600 bg-blue-50 text-blue-700'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredBatchPatients.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500">
                    Không tìm thấy nhân viên phù hợp với bộ lọc.
                  </div>
                ) : (
                  <div className="min-h-0 max-h-[360px] space-y-2 overflow-y-auto overscroll-contain pr-1 text-xs">
                    {filteredBatchPatients.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between p-3 rounded-xl border border-slate-200 bg-slate-50/50 hover:bg-white hover:border-blue-200 transition"
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <strong className="text-slate-900 text-sm">{p.full_name}</strong>
                            {p.employee_code && (
                              <span className="font-mono text-[10px] font-bold px-1.5 py-0.2 rounded bg-blue-50 text-blue-700">
                                {p.employee_code}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                            <span>{p.department || 'Đoàn khám'}</span>
                            <span>·</span>
                            <span>{p.gender === 'FEMALE' ? 'Nữ' : 'Nam'}</span>
                            {p.phone_number && (
                              <>
                                <span>·</span>
                                <span>{p.phone_number}</span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded-lg px-2.5 py-1 text-[10px] font-bold ${
                              p.status === 'COMPLETED' || p.status === 'USED'
                                ? 'bg-emerald-100 text-emerald-800'
                                : p.status === 'CHECKED_IN'
                                ? 'bg-blue-100 text-blue-800'
                                : p.status === 'ABSENT'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {p.status === 'COMPLETED' || p.status === 'USED'
                              ? 'Đã khám xong'
                              : p.status === 'CHECKED_IN'
                              ? 'Đang khám'
                              : p.status === 'ABSENT'
                              ? 'Vắng mặt'
                              : 'Chưa khám'}
                          </span>

                          {/* Nút xóa nhân viên chỉ khả dụng khi đang ở view Mở đợt khám, đợt chưa bị khóa và người đó chưa khám */}
                          {activeView === 'openBatch' && !activeBatchForDetail.is_locked && activeBatchForDetail.approval_status !== 'APPROVED' && p.status === 'ASSIGNED' && (
                            <button
                              type="button"
                              onClick={() => handleRemovePatientFromBatch(p.patient_id, p.full_name)}
                              disabled={actionBusy}
                              title="Xóa khỏi đợt"
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end pt-2 border-t border-slate-100">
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

      {/* Modal xác nhận khóa đợt khám */}
      {showLockBatchModal && activeBatchForLock && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm animate-in fade-in duration-150">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="lock-batch-title"
            aria-describedby="lock-batch-description"
            className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div className="flex items-center gap-2">
                <span className="p-1.5 rounded-lg bg-amber-50 text-amber-700">
                  <Lock size={18} />
                </span>
                <h4 id="lock-batch-title" className="text-sm font-bold text-slate-900">
                  Khóa đợt khám
                </h4>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowLockBatchModal(false);
                  setActiveBatchForLock(null);
                }}
                disabled={actionBusy}
                aria-label="Đóng hộp thoại"
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-50"
              >
                <X size={16} />
              </button>
            </div>

            <p id="lock-batch-description" className="text-xs text-slate-600">
              {vi.batchLockDialog.replace('{batch}', activeBatchForLock.name)}
            </p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setShowLockBatchModal(false);
                  setActiveBatchForLock(null);
                }}
                disabled={actionBusy}
                className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => handleLockBatch(activeBatchForLock)}
                disabled={actionBusy}
                className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50"
              >
                {actionBusy ? 'Đang khóa...' : 'Xác nhận khóa đợt'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Mở lại đợt khám (Bắt buộc nhập lý do) */}
      {showUnlockBatchModal && activeBatchForUnlock && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div className="flex items-center gap-2">
                <span className="p-1.5 rounded-lg bg-amber-50 text-amber-700">
                  <Unlock size={18} />
                </span>
                <h4 className="text-sm font-bold text-slate-900">Mở lại đợt khám</h4>
              </div>
              <button
                type="button"
                onClick={() => setShowUnlockBatchModal(false)}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100"
              >
                <X size={16} />
              </button>
            </div>

            <p className="text-xs text-slate-600">
              {vi.batchUnlockDialog.replace('{batch}', activeBatchForUnlock.name)}
            </p>

            <form onSubmit={handleConfirmUnlockBatch} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Lý do mở lại đợt khám <span className="text-rose-500">*</span>
                </label>
                <textarea
                  rows={3}
                  required
                  value={unlockReason}
                  onChange={(e) => setUnlockReason(e.target.value)}
                  placeholder="Ví dụ: Bổ sung nhân sự phòng kế toán mới tuyển dụng; Điều chỉnh lịch khám cho khối sản xuất..."
                  className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-blue-500"
                />
                <span className="text-[10px] text-slate-400">Tối thiểu 5 ký tự (được ghi nhận vào nhật ký hệ thống).</span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowUnlockBatchModal(false)}
                  className="rounded-xl border border-slate-200 px-3.5 py-2 font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={actionBusy || unlockReason.trim().length < 5}
                  className="rounded-xl bg-blue-600 px-4 py-2 font-bold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {actionBusy ? 'Đang mở lại...' : 'Xác nhận mở lại đợt'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {pendingBatchPatientRemoval && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm" onKeyDown={(event) => { if (event.key === 'Escape' && !actionBusy) setPendingBatchPatientRemoval(null); }}>
          <div role="dialog" aria-modal="true" aria-labelledby="remove-batch-patient-title" aria-describedby="remove-batch-patient-description" className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-rose-100 text-rose-700"><Trash2 size={18} /></span>
              <div className="min-w-0 flex-1">
                <h3 id="remove-batch-patient-title" className="text-sm font-extrabold text-slate-900">Xóa nhân viên khỏi đợt khám?</h3>
                <p id="remove-batch-patient-description" className="mt-2 text-xs leading-relaxed text-slate-600">Bạn có chắc muốn xóa <strong className="text-slate-900">{pendingBatchPatientRemoval.name}</strong> khỏi đợt này không?</p>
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
    </section>
  );
}
