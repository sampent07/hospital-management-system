import React, { useState, useMemo, useEffect } from 'react';
import {
  CalendarCheck,
  Users,
  UserPlus,
  Search,
  MapPin,
  X,
  PlusCircle,
  Trash2,
  Check,
  AlertCircle,
  CheckSquare,
  ArrowLeft,
  CalendarPlus,
  ChevronRight,
  Pencil,
  Send,
  CheckCircle2,
  Layers,
  CalendarRange,
  Lock,
  Unlock,
  Clock,
  Upload,
  Download,
  FileSpreadsheet
} from 'lucide-react';
import {
  BookingAppointment,
  CompanyMembershipRecord,
  CorporateExamBatch,
  CorporateExamParticipant,
  PatientUser
} from '../types';
import {
  addManualParticipantToBooking,
  addMembersToCorporateBooking,
  assignAllApprovedMembersToBatch,
  CsvImportEmployeeRow,
  getCompanyMemberships,
  getCorporateParticipants,
  getPackageAllocationSummary,
  getTodayLocalDateStr,
  importCsvParticipantsToBatch,
  removeParticipantFromBooking
} from '../utils/corporateStore';

interface CorporateBatchesViewProps {
  currentUser: PatientUser;
  bookings: BookingAppointment[];
  batches: CorporateExamBatch[];
  autoOpenSplitForBookingCode?: string | null;
  onClearAutoOpenSplit?: () => void;
  onRegisterNewPackage: () => void;
  onSplitBatch: (payload: {
    parentBookingCode: string;
    batchName: string;
    startDate: string;
    endDate: string;
    maleEmployees: number;
    femaleEmployees: number;
  }) => { error?: string };
  onCompleteBatch: (batchCode: string) => void;
  onDeleteBatch: (batchCode: string) => void;
  onToggleBatchLock: (batchCode: string, unlockReason?: string) => void;
  onSendBatchToAdmin: (batchCode: string) => void;
  onUpdateBatchHeadcount: (
    batchCode: string,
    payload: {
      batchName?: string;
      startDate?: string;
      endDate?: string;
      maleEmployees: number;
      femaleEmployees: number;
      reasonNote?: string;
    }
  ) => void;
  onGoToAdmin: () => void;
  onNotify?: (message: string, title?: string) => void;
}

/** Định dạng thời gian tạo UTC (ISO 8601) sang giờ địa phương */
function formatCreatedTime(iso?: string): string {
  if (!iso) return 'Mới tạo';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
}

/** Chuẩn hóa ô nhập số nguyên: loại bỏ ký tự không phải số và số 0 đứng đầu (tránh 0020), giữ rỗng nếu xóa hết */
function sanitizeIntegerInput(raw: string): string {
  const digitsOnly = raw.replace(/\D/g, '');
  if (digitsOnly === '') return '';
  return digitsOnly.replace(/^0+(?=\d)/, '');
}

interface CsvPreviewRow {
  rowNumber: number;
  raw: CsvImportEmployeeRow;
  isValid: boolean;
  errors: string[];
}

/** Tách 1 dòng CSV có hỗ trợ dấu ngoặc kép */
function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

/** Parse và kiểm tra từng dòng CSV nhân viên theo chuẩn seed/sample_employees.csv */
function parseAndValidateEmployeeCsv(
  csvText: string,
  existingParticipants: CorporateExamParticipant[]
): { rows: CsvPreviewRow[]; headerError?: string } {
  const cleanText = csvText.replace(/^\uFEFF/, '').trim();
  if (!cleanText) {
    return { rows: [], headerError: 'File CSV trống, chưa có dữ liệu nhân viên.' };
  }

  const lines = cleanText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    return { rows: [], headerError: 'File CSV cần có dòng tiêu đề và ít nhất 1 dòng nhân viên.' };
  }

  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const requiredCols = [
    'full_name',
    'phone_number',
    'id_card_number',
    'date_of_birth',
    'gender',
    'employee_code',
    'department'
  ];
  const missingCols = requiredCols.filter((c) => !headers.includes(c));
  if (missingCols.length > 0) {
    return {
      rows: [],
      headerError: `Thiếu cột bắt buộc theo chuẩn CSV mẫu: ${missingCols.join(', ')}`
    };
  }

  const idx = {
    fullName: headers.indexOf('full_name'),
    phone: headers.indexOf('phone_number'),
    idCard: headers.indexOf('id_card_number'),
    dob: headers.indexOf('date_of_birth'),
    gender: headers.indexOf('gender'),
    empCode: headers.indexOf('employee_code'),
    dept: headers.indexOf('department')
  };

  const existingIdCards = new Set(
    existingParticipants
      .map((p) => (p.idCardNumber || '').trim())
      .filter(Boolean)
  );
  const seenIdCardsInCsv = new Set<string>();

  const rows: CsvPreviewRow[] = lines.slice(1).map((line, i) => {
    const cols = splitCsvLine(line);
    const fullName = cols[idx.fullName] || '';
    const phoneNumber = cols[idx.phone] || '';
    const idCardNumber = cols[idx.idCard] || '';
    const dateOfBirth = cols[idx.dob] || '';
    const genderRaw = (cols[idx.gender] || '').trim();
    const employeeCode = cols[idx.empCode] || '';
    const department = cols[idx.dept] || '';

    const errors: string[] = [];
    if (!fullName) errors.push('Thiếu họ tên');

    const normalizedPhone = phoneNumber.replace(/[\s.-]/g, '');
    if (!/^0\d{8,10}$/.test(normalizedPhone)) {
      errors.push('SĐT không hợp lệ');
    }

    if (!/^\d{9,12}$/.test(idCardNumber)) {
      errors.push('CCCD phải gồm 9–12 chữ số');
    } else if (existingIdCards.has(idCardNumber)) {
      errors.push('CCCD đã có trong đợt');
    } else if (seenIdCardsInCsv.has(idCardNumber)) {
      errors.push('Trùng CCCD trong file CSV');
    } else {
      seenIdCardsInCsv.add(idCardNumber);
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth) || Number.isNaN(new Date(dateOfBirth).getTime())) {
      errors.push('Sai định dạng ngày sinh (YYYY-MM-DD)');
    }

    const lowerGender = genderRaw.toLowerCase();
    const normalizedGender: 'Nam' | 'Nữ' =
      lowerGender === 'nữ' || lowerGender === 'nu' || lowerGender === 'female' ? 'Nữ' : 'Nam';
    if (
      lowerGender !== 'nam' &&
      lowerGender !== 'nữ' &&
      lowerGender !== 'nu' &&
      lowerGender !== 'male' &&
      lowerGender !== 'female'
    ) {
      errors.push('Giới tính phải là Nam/Nữ');
    }

    return {
      rowNumber: i + 2,
      raw: {
        fullName,
        phoneNumber,
        idCardNumber,
        dateOfBirth,
        gender: normalizedGender,
        employeeCode,
        department
      },
      isValid: errors.length === 0,
      errors
    };
  });

  return { rows };
}

export const CorporateBatchesView: React.FC<CorporateBatchesViewProps> = ({
  currentUser,
  bookings,
  batches,
  autoOpenSplitForBookingCode,
  onClearAutoOpenSplit,
  onRegisterNewPackage,
  onSplitBatch,
  onCompleteBatch,
  onDeleteBatch,
  onToggleBatchLock,
  onSendBatchToAdmin,
  onUpdateBatchHeadcount,
  onGoToAdmin,
  onNotify
}) => {
  const companyId = currentUser.companyId || 'comp-smartopd';
  const todayStr = getTodayLocalDateStr();

  // Danh sách các gói khám doanh nghiệp đã đăng ký kèm thống kê hạn & suất còn lại chưa chia
  const packageSummaries = useMemo(() => {
    return bookings
      .filter((b) => b.status !== 'COMPLETED' && b.status !== 'CANCELLED')
      .map((pkg) => ({
        pkg,
        ...getPackageAllocationSummary(pkg, batches)
      }));
  }, [bookings, batches]);

  // Chỉ các gói còn thời hạn và đã được Ban Điều Hành duyệt
  const validUnexpiredPackages = useMemo(
    () =>
      packageSummaries.filter(
        (item) => !item.isExpired && (item.pkg.boardApprovalStatus || 'APPROVED') === 'APPROVED'
      ),
    [packageSummaries]
  );

  // Bộ lọc & tìm kiếm cho Gói Khám Đã Đăng Ký
  const [pkgSearchQuery, setPkgSearchQuery] = useState<string>('');
  const [pkgExpiryFilter, setPkgExpiryFilter] = useState<'ALL' | 'VALID' | 'EXPIRED'>('ALL');

  const filteredPackageSummaries = useMemo(() => {
    const q = pkgSearchQuery.trim().toLowerCase();
    return packageSummaries.filter(({ pkg, isExpired }) => {
      const matchExpiry =
        pkgExpiryFilter === 'ALL'
          ? true
          : pkgExpiryFilter === 'VALID'
            ? !isExpired
            : isExpired;
      const matchSearch =
        !q ||
        pkg.packageName.toLowerCase().includes(q) ||
        pkg.bookingCode.toLowerCase().includes(q);
      return matchExpiry && matchSearch;
    });
  }, [packageSummaries, pkgExpiryFilter, pkgSearchQuery]);

  // Các đợt khám đang mở (chưa hoàn thành) + bộ lọc tìm theo tên, hạn và khóa
  const activeBatches = useMemo(
    () => batches.filter((b) => b.status !== 'COMPLETED'),
    [batches]
  );

  const [batchSearchQuery, setBatchSearchQuery] = useState<string>('');
  const [batchFilter, setBatchFilter] = useState<
    'ALL' | 'VALID' | 'EXPIRED' | 'UNLOCKED' | 'LOCKED'
  >('ALL');

  const filteredActiveBatches = useMemo(() => {
    const q = batchSearchQuery.trim().toLowerCase();
    return activeBatches.filter((b) => {
      const isBatchExpired = b.endDate < todayStr || b.packageExpiryDate < todayStr;
      const isLocked = b.adminConfirmationStatus === 'CONFIRMED';

      const matchFilter =
        batchFilter === 'ALL'
          ? true
          : batchFilter === 'VALID'
            ? !isBatchExpired
            : batchFilter === 'EXPIRED'
              ? isBatchExpired
              : batchFilter === 'LOCKED'
                ? isLocked
                : !isLocked;

      const matchSearch =
        !q ||
        b.batchName.toLowerCase().includes(q) ||
        b.packageName.toLowerCase().includes(q) ||
        b.batchCode.toLowerCase().includes(q) ||
        b.parentBookingCode.toLowerCase().includes(q);

      return matchFilter && matchSearch;
    });
  }, [activeBatches, batchSearchQuery, batchFilter, todayStr]);

  // Mặc định chỉ hiện danh sách các đợt khám; chỉ mở chi tiết khi người dùng nhấn vào đợt cụ thể
  const [selectedBatchCode, setSelectedBatchCode] = useState<string | null>(null);

  const [participants, setParticipants] = useState<CorporateExamParticipant[]>(() =>
    getCorporateParticipants()
  );
  const [memberSearch, setMemberSearch] = useState<string>('');

  // Modal Chia Đợt Khám Mới từ Gói Đã Đăng Ký Còn Thời Hạn
  const [isSplitModalOpen, setIsSplitModalOpen] = useState<boolean>(false);
  const [splitParentCode, setSplitParentCode] = useState<string>('');
  const [splitBatchName, setSplitBatchName] = useState<string>('');
  const [splitStartDate, setSplitStartDate] = useState<string>(todayStr);
  const [splitEndDate, setSplitEndDate] = useState<string>(todayStr);
  const [splitMaleInput, setSplitMaleInput] = useState<string>('');
  const [splitFemaleInput, setSplitFemaleInput] = useState<string>('');
  const [splitError, setSplitError] = useState<string | null>(null);

  // Modal Thêm Nhân Viên Vào Đợt Khám
  const [isAddModalOpen, setIsAddModalOpen] = useState<boolean>(false);
  const [addMode, setAddMode] = useState<'MANUAL' | 'APPROVED'>('MANUAL');
  const [selectedMemberIdsToAdd, setSelectedMemberIdsToAdd] = useState<string[]>([]);
  const [addError, setAddError] = useState<string | null>(null);

  // Form nhập nhân viên trực tiếp (Tên, Tuổi, SĐT, Giới tính)
  const [empName, setEmpName] = useState<string>('');
  const [empAgeInput, setEmpAgeInput] = useState<string>('28');
  const [empPhone, setEmpPhone] = useState<string>('');
  const [empGender, setEmpGender] = useState<'Nam' | 'Nữ'>('Nam');
  const [empDept, setEmpDept] = useState<string>('');

  // Modal Chỉnh sửa thông tin đợt khám đang mở khóa (tên đợt, thời gian, số lượng thành viên)
  const [editingHeadcountBatch, setEditingHeadcountBatch] = useState<CorporateExamBatch | null>(null);
  const [editBatchNameInput, setEditBatchNameInput] = useState<string>('');
  const [editStartDate, setEditStartDate] = useState<string>('');
  const [editEndDate, setEditEndDate] = useState<string>('');
  const [editMaleInput, setEditMaleInput] = useState<string>('0');
  const [editFemaleInput, setEditFemaleInput] = useState<string>('0');
  const [editReasonNote, setEditReasonNote] = useState<string>('');
  const [editHeadcountError, setEditHeadcountError] = useState<string | null>(null);

  // Modal điền lý do gửi Admin khi mở khóa đợt khám đang ở trạng thái Đã Khóa
  const [unlockReasonBatch, setUnlockReasonBatch] = useState<CorporateExamBatch | null>(null);
  const [unlockReasonInput, setUnlockReasonInput] = useState<string>('');
  const [unlockReasonError, setUnlockReasonError] = useState<string | null>(null);

  // Modal Import CSV danh sách nhân viên hàng loạt kèm bảng Preview
  const [isCsvModalOpen, setIsCsvModalOpen] = useState<boolean>(false);
  const [csvFileName, setCsvFileName] = useState<string>('');
  const [csvPreviewRows, setCsvPreviewRows] = useState<CsvPreviewRow[]>([]);
  const [csvHeaderError, setCsvHeaderError] = useState<string | null>(null);
  const [isDraggingCsv, setIsDraggingCsv] = useState<boolean>(false);

  const openSplitModalWithPackage = (preferredCode?: string) => {
    setSplitError(null);
    const available = validUnexpiredPackages.filter((item) => item.remainingQuota > 0);
    const picked =
      (preferredCode && available.find((item) => item.pkg.bookingCode === preferredCode)) ||
      available[0] ||
      validUnexpiredPackages[0] ||
      null;

    if (picked) {
      const existingCount = batches.filter(
        (b) => b.parentBookingCode === picked.pkg.bookingCode
      ).length;
      setSplitParentCode(picked.pkg.bookingCode);
      setSplitBatchName(`Đợt ${existingCount + 1}`);
      const defaultStart = todayStr <= picked.pkg.appointmentDate ? todayStr : picked.pkg.appointmentDate;
      setSplitStartDate(defaultStart);
      setSplitEndDate(picked.pkg.appointmentDate);

      // Gợi ý số người bằng số suất còn lại
      const suggestedTotal = picked.remainingQuota;
      const suggestedMale = Math.ceil(suggestedTotal / 2);
      const suggestedFemale = Math.max(0, suggestedTotal - suggestedMale);
      setSplitMaleInput(suggestedTotal > 0 ? String(suggestedMale) : '');
      setSplitFemaleInput(suggestedTotal > 0 ? String(suggestedFemale) : '');
    } else {
      setSplitParentCode('');
      setSplitBatchName('Đợt 1');
      setSplitStartDate(todayStr);
      setSplitEndDate(todayStr);
      setSplitMaleInput('');
      setSplitFemaleInput('');
    }
    setIsSplitModalOpen(true);
  };

  useEffect(() => {
    if (autoOpenSplitForBookingCode) {
      openSplitModalWithPackage(autoOpenSplitForBookingCode);
      onClearAutoOpenSplit?.();
    }
  }, [autoOpenSplitForBookingCode]);

  const handleSelectSplitPackage = (pkgCode: string) => {
    setSplitError(null);
    const found = validUnexpiredPackages.find((item) => item.pkg.bookingCode === pkgCode);
    if (!found) return;
    setSplitParentCode(pkgCode);
    const existingCount = batches.filter((b) => b.parentBookingCode === pkgCode).length;
    setSplitBatchName(`Đợt ${existingCount + 1}`);
    const defaultStart = todayStr <= found.pkg.appointmentDate ? todayStr : found.pkg.appointmentDate;
    setSplitStartDate(defaultStart);
    setSplitEndDate(found.pkg.appointmentDate);
    const suggestedTotal = found.remainingQuota;
    const suggestedMale = Math.ceil(suggestedTotal / 2);
    const suggestedFemale = Math.max(0, suggestedTotal - suggestedMale);
    setSplitMaleInput(suggestedTotal > 0 ? String(suggestedMale) : '');
    setSplitFemaleInput(suggestedTotal > 0 ? String(suggestedFemale) : '');
  };

  const selectedSplitPackageSummary = useMemo(
    () => validUnexpiredPackages.find((item) => item.pkg.bookingCode === splitParentCode) || null,
    [validUnexpiredPackages, splitParentCode]
  );

  const handleSubmitSplitBatch = (e: React.FormEvent) => {
    e.preventDefault();
    setSplitError(null);

    if (!selectedSplitPackageSummary) {
      setSplitError('Vui lòng chọn một gói khám đã đăng ký còn thời hạn để chia đợt!');
      return;
    }

    if (selectedSplitPackageSummary.remainingQuota <= 0) {
      setSplitError('Gói khám này đã chia đủ 100% số lượng nhân viên rồi.');
      return;
    }

    if (!splitStartDate || !splitEndDate) {
      setSplitError('Vui lòng chọn đầy đủ Từ ngày và Đến ngày cho đợt khám.');
      return;
    }

    if (splitStartDate > splitEndDate) {
      setSplitError('Ngày bắt đầu đợt không được lớn hơn ngày kết thúc!');
      return;
    }

    if (splitEndDate > selectedSplitPackageSummary.pkg.appointmentDate) {
      setSplitError(
        `Ngày kết thúc đợt (${splitEndDate}) không được quá hạn ngày khám của gói (${selectedSplitPackageSummary.pkg.appointmentDate})!`
      );
      return;
    }

    if (splitMaleInput.trim() === '' || splitFemaleInput.trim() === '') {
      setSplitError('Không được để trống số lượng nhân viên Nam hoặc Nữ!');
      return;
    }

    const maleCount = parseInt(splitMaleInput, 10);
    const femaleCount = parseInt(splitFemaleInput, 10);
    const totalNew = maleCount + femaleCount;

    if (Number.isNaN(maleCount) || Number.isNaN(femaleCount) || totalNew <= 0) {
      setSplitError('Tổng số người khám của đợt phải lớn hơn 0.');
      return;
    }

    if (totalNew > selectedSplitPackageSummary.remainingQuota) {
      setSplitError(
        `Số người chia (${totalNew}) vượt quá số lượng còn lại (${selectedSplitPackageSummary.remainingQuota}/${selectedSplitPackageSummary.totalQuota} NV) của gói!`
      );
      return;
    }

    const res = onSplitBatch({
      parentBookingCode: selectedSplitPackageSummary.pkg.bookingCode,
      batchName: splitBatchName.trim() || 'Đợt khám mới',
      startDate: splitStartDate,
      endDate: splitEndDate,
      maleEmployees: maleCount,
      femaleEmployees: femaleCount
    });

    if (res.error) {
      setSplitError(res.error);
      return;
    }

    setIsSplitModalOpen(false);
  };

  const handleOpenEditHeadcountModal = (batch: CorporateExamBatch) => {
    if (batch.adminConfirmationStatus === 'CONFIRMED') return;
    const baseMale = batch.pendingHeadcountRequest?.maleEmployees ?? batch.maleEmployees ?? 0;
    const baseFemale = batch.pendingHeadcountRequest?.femaleEmployees ?? batch.femaleEmployees ?? 0;
    setEditBatchNameInput(batch.batchName || '');
    setEditStartDate(batch.startDate || '');
    setEditEndDate(batch.endDate || '');
    setEditMaleInput(String(baseMale));
    setEditFemaleInput(String(baseFemale));
    setEditReasonNote(batch.pendingHeadcountRequest?.reasonNote || '');
    setEditHeadcountError(null);
    setEditingHeadcountBatch(batch);
  };

  const handleSubmitEditHeadcount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingHeadcountBatch) return;
    setEditHeadcountError(null);

    if (editingHeadcountBatch.adminConfirmationStatus === 'CONFIRMED') {
      setEditHeadcountError('Đợt khám đã được khóa, không thể chỉnh sửa.');
      return;
    }

    if (!editStartDate || !editEndDate) {
      setEditHeadcountError('Vui lòng chọn đầy đủ Từ ngày và Đến ngày cho đợt khám.');
      return;
    }

    if (editStartDate > editEndDate) {
      setEditHeadcountError('Ngày bắt đầu đợt không được lớn hơn ngày kết thúc!');
      return;
    }

    const parentSummary = packageSummaries.find(
      (s) => s.pkg.bookingCode === editingHeadcountBatch.parentBookingCode
    );
    const maxPackageExpiry =
      parentSummary?.pkg.appointmentDate || editingHeadcountBatch.packageExpiryDate;

    if (editEndDate > maxPackageExpiry) {
      setEditHeadcountError(
        `Ngày kết thúc đợt (${editEndDate}) không được quá hạn ngày khám của gói (${maxPackageExpiry})!`
      );
      return;
    }

    if (editMaleInput.trim() === '' || editFemaleInput.trim() === '') {
      setEditHeadcountError('Không được để trống số lượng nhân viên Nam hoặc Nữ!');
      return;
    }

    const maleCount = parseInt(editMaleInput, 10);
    const femaleCount = parseInt(editFemaleInput, 10);
    const totalNew = maleCount + femaleCount;
    const currentAdded = participants.filter(
      (p) => p.bookingCode === editingHeadcountBatch.batchCode
    ).length;

    if (
      Number.isNaN(maleCount) ||
      Number.isNaN(femaleCount) ||
      maleCount < 0 ||
      femaleCount < 0 ||
      totalNew <= 0
    ) {
      setEditHeadcountError('Tổng số lượng thành viên phải lớn hơn 0.');
      return;
    }

    if (totalNew < currentAdded) {
      setEditHeadcountError(
        `Tổng nhân viên mới (${totalNew}) không được nhỏ hơn số nhân viên đã add vào đợt (${currentAdded} người)!`
      );
      return;
    }

    // Kiểm tra tổng không vượt quá phần còn lại của gói gốc
    if (parentSummary) {
      const maxAllowedForBatch =
        editingHeadcountBatch.totalEmployees + parentSummary.remainingQuota;
      if (totalNew > maxAllowedForBatch) {
        setEditHeadcountError(
          `Tổng mới (${totalNew}) vượt quá số suất khả dụng còn lại của gói #${parentSummary.pkg.bookingCode} (tối đa ${maxAllowedForBatch}/${parentSummary.totalQuota} NV)!`
        );
        return;
      }
    }

    onUpdateBatchHeadcount(editingHeadcountBatch.batchCode, {
      batchName: editBatchNameInput.trim() || editingHeadcountBatch.batchName,
      startDate: editStartDate,
      endDate: editEndDate,
      maleEmployees: maleCount,
      femaleEmployees: femaleCount,
      reasonNote: editReasonNote
    });
    setEditingHeadcountBatch(null);
  };

  const selectedBatch = useMemo(() => {
    if (!selectedBatchCode) return null;
    return activeBatches.find((b) => b.batchCode === selectedBatchCode) || null;
  }, [activeBatches, selectedBatchCode]);

  const maxAllowedLimit = selectedBatch?.totalEmployees || 0;
  const isSelectedBatchLocked = selectedBatch?.adminConfirmationStatus === 'CONFIRMED';

  const batchParticipants = useMemo(() => {
    if (!selectedBatch) return [];
    return participants.filter((p) => p.bookingCode === selectedBatch.batchCode);
  }, [participants, selectedBatch]);

  const remainingSlots = Math.max(0, maxAllowedLimit - batchParticipants.length);
  const isBatchFull = remainingSlots <= 0;

  const filteredBatchParticipants = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return batchParticipants;
    return batchParticipants.filter(
      (p) =>
        p.fullName.toLowerCase().includes(q) ||
        p.patientCode.toLowerCase().includes(q) ||
        p.phone.toLowerCase().includes(q) ||
        (p.department || '').toLowerCase().includes(q)
    );
  }, [batchParticipants, memberSearch]);

  // Thành viên đã duyệt trong công ty
  const approvedMembers: CompanyMembershipRecord[] = useMemo(
    () =>
      getCompanyMemberships().filter(
        (m) => m.companyId === companyId && m.status === 'APPROVED'
      ),
    [companyId, isAddModalOpen]
  );

  const alreadyAssignedUserIds = new Set(batchParticipants.map((p) => p.userId));
  const availableMembersToAdd = approvedMembers.filter(
    (m) => !alreadyAssignedUserIds.has(m.userId)
  );

  const handleOpenBatchDetail = (batchCode: string) => {
    setSelectedBatchCode(batchCode);
    setMemberSearch('');
  };

  const handleOpenAddModal = () => {
    if (selectedBatch?.adminConfirmationStatus === 'CONFIRMED') {
      onNotify?.(
        'Đợt khám đang ở trạng thái Đã Khóa. Vui lòng mở khóa trước khi thêm nhân viên.',
        'Đợt Khám Đã Khóa'
      );
      return;
    }
    setAddError(null);
    setSelectedMemberIdsToAdd([]);
    setEmpName('');
    setEmpAgeInput('28');
    setEmpPhone('');
    setEmpGender('Nam');
    setEmpDept('');
    setAddMode(availableMembersToAdd.length > 0 ? 'APPROVED' : 'MANUAL');
    setIsAddModalOpen(true);
  };

  const handleConfirmAddApproved = () => {
    if (!selectedBatch) return;
    if (selectedBatch.adminConfirmationStatus === 'CONFIRMED') {
      setAddError('Đợt khám đang ở trạng thái Đã Khóa, không thể thêm nhân viên!');
      return;
    }
    setAddError(null);

    if (selectedMemberIdsToAdd.length === 0) {
      setAddError('Vui lòng chọn ít nhất 1 nhân viên để thêm vào đợt khám!');
      return;
    }

    if (selectedMemberIdsToAdd.length > remainingSlots) {
      setAddError(
        `Số lượng nhân viên chọn (${selectedMemberIdsToAdd.length}) vượt quá số suất còn lại (${remainingSlots}/${maxAllowedLimit}) của đợt này!`
      );
      return;
    }

    const toAdd = approvedMembers.filter((m) => selectedMemberIdsToAdd.includes(m.id));
    const updated = addMembersToCorporateBooking(
      selectedBatch.batchCode,
      toAdd,
      maxAllowedLimit
    );
    setParticipants(updated);
    setIsAddModalOpen(false);
    onNotify?.(
      `Đã thêm ${toAdd.length} nhân viên vào ${selectedBatch.batchName} (#${selectedBatch.batchCode}).`,
      'Thêm Nhân Viên Thành Công'
    );
  };

  const handleAddManualEmployee = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBatch) return;
    if (selectedBatch.adminConfirmationStatus === 'CONFIRMED') {
      setAddError('Đợt khám đang ở trạng thái Đã Khóa, không thể thêm nhân viên!');
      return;
    }
    setAddError(null);

    if (isBatchFull) {
      setAddError(
        `Đã đạt đủ số lượng tối đa ${maxAllowedLimit} nhân viên của đợt khám này!`
      );
      return;
    }

    if (!empName.trim()) {
      setAddError('Vui lòng nhập Họ và Tên nhân viên!');
      return;
    }
    if (empAgeInput.trim() === '') {
      setAddError('Không được để trống Độ Tuổi nhân viên!');
      return;
    }
    const parsedAge = parseInt(empAgeInput, 10);
    if (Number.isNaN(parsedAge) || parsedAge <= 0 || parsedAge > 110) {
      setAddError('Vui lòng nhập Tuổi hợp lệ (1 - 110)!');
      return;
    }
    if (!empPhone.trim()) {
      setAddError('Vui lòng nhập Số điện thoại nhân viên!');
      return;
    }

    const res = addManualParticipantToBooking(
      selectedBatch.batchCode,
      {
        fullName: empName,
        age: parsedAge,
        phone: empPhone,
        gender: empGender,
        department: empDept
      },
      maxAllowedLimit
    );

    if (res.error) {
      setAddError(res.error);
      return;
    }

    setParticipants(res.participants);
    setEmpName('');
    setEmpAgeInput('28');
    setEmpPhone('');
    setEmpDept('');
    setIsAddModalOpen(false);
    onNotify?.(
      `Đã thêm nhân viên "${empName.trim()}" (${empGender}, ${parsedAge} tuổi) vào đợt #${selectedBatch.batchCode}.`,
      'Thêm Nhân Viên Thành Công'
    );
  };

  const handleToggleMemberCheckbox = (memberId: string) => {
    setAddError(null);
    if (selectedMemberIdsToAdd.includes(memberId)) {
      setSelectedMemberIdsToAdd((prev) => prev.filter((id) => id !== memberId));
      return;
    }

    if (selectedMemberIdsToAdd.length >= remainingSlots) {
      setAddError(
        `Không thể chọn thêm! Đợt khám chỉ giới hạn ${maxAllowedLimit} nhân viên (hiện còn ${remainingSlots} suất trống).`
      );
      return;
    }

    setSelectedMemberIdsToAdd((prev) => [...prev, memberId]);
  };

  const handleRemoveParticipant = (participant: CorporateExamParticipant) => {
    if (selectedBatch?.adminConfirmationStatus === 'CONFIRMED') {
      onNotify?.(
        'Đợt khám đang ở trạng thái Đã Khóa, không thể xóa nhân viên khỏi danh sách.',
        'Đợt Khám Đã Khóa'
      );
      return;
    }
    const updated = removeParticipantFromBooking(participant.id);
    setParticipants(updated);
    onNotify?.(
      `Đã xóa "${participant.fullName}" khỏi danh sách đợt khám.`,
      'Đã Xóa Nhân Viên'
    );
  };

  /** Gán nhanh toàn bộ nhân viên đang hoạt động (APPROVED) của công ty vào đợt */
  const handleAssignAllMembers = () => {
    if (!selectedBatch) return;
    const res = assignAllApprovedMembersToBatch(
      selectedBatch.batchCode,
      companyId,
      maxAllowedLimit
    );
    if (res.error) {
      onNotify?.(res.error, 'Không Thể Gán Toàn Bộ');
      return;
    }
    setParticipants(res.participants);
    onNotify?.(
      `Đã gán nhanh ${res.addedCount} nhân viên đang hoạt động vào đợt #${selectedBatch.batchCode}.`,
      'Đã Gán Toàn Bộ Nhân Viên'
    );
  };

  /** Tải xuống file CSV mẫu đúng chuẩn seed/sample_employees.csv */
  const handleDownloadSampleCsv = () => {
    const sampleContent = `\uFEFFfull_name,phone_number,id_card_number,date_of_birth,gender,employee_code,department\r\nNguyễn Minh Khoa,0901234567,079097001122,1997-04-12,Nam,NV-SO-001,Phòng Kỹ thuật Phần mềm\r\nTrần Thị Thanh Hà,0902345678,079199002233,1999-08-25,Nữ,NV-SO-002,Phòng Kiểm thử & QA\r\n`;
    const blob = new Blob([sampleContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'sample_employees.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleOpenCsvModal = () => {
    if (selectedBatch?.adminConfirmationStatus === 'CONFIRMED') {
      onNotify?.(
        'Đợt khám đang ở trạng thái Đã Khóa. Vui lòng mở khóa trước khi import nhân viên.',
        'Đợt Khám Đã Khóa'
      );
      return;
    }
    setCsvFileName('');
    setCsvPreviewRows([]);
    setCsvHeaderError(null);
    setIsCsvModalOpen(true);
  };

  const handleProcessCsvFile = (file: File) => {
    if (!file.name.toLowerCase().endsWith('.csv')) {
      setCsvHeaderError('Vui lòng chọn đúng định dạng tệp .csv (UTF-8).');
      setCsvPreviewRows([]);
      return;
    }
    setCsvFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const parsed = parseAndValidateEmployeeCsv(text, batchParticipants);
      setCsvHeaderError(parsed.headerError || null);
      setCsvPreviewRows(parsed.rows);
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleConfirmCsvImport = () => {
    if (!selectedBatch) return;
    const validRows = csvPreviewRows.filter((r) => r.isValid).map((r) => r.raw);
    if (validRows.length === 0) {
      setCsvHeaderError('Không có dòng hợp lệ nào để import vào đợt.');
      return;
    }
    const res = importCsvParticipantsToBatch(
      selectedBatch.batchCode,
      validRows,
      maxAllowedLimit
    );
    if (res.error) {
      setCsvHeaderError(res.error);
      return;
    }
    setParticipants(res.participants);
    setIsCsvModalOpen(false);
    onNotify?.(
      `Đã import thành công ${res.addedCount} nhân viên hợp lệ từ file "${csvFileName}" vào đợt #${selectedBatch.batchCode}.`,
      'Import CSV Thành Công'
    );
  };

  // Max allowed cho batch đang sửa trong Edit Modal
  const editModalMaxAllowed = useMemo(() => {
    if (!editingHeadcountBatch) return 0;
    const parentSummary = packageSummaries.find(
      (s) => s.pkg.bookingCode === editingHeadcountBatch.parentBookingCode
    );
    if (!parentSummary) return editingHeadcountBatch.totalEmployees;
    return editingHeadcountBatch.totalEmployees + parentSummary.remainingQuota;
  }, [editingHeadcountBatch, packageSummaries]);

  return (
    <>
      <div className="space-y-6 font-sans animate-in fade-in duration-200">
      {/* Header Trang Đợt Khám */}
      <div className="bg-white p-5 md:p-6 rounded-3xl border-2 border-indigo-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-indigo-50 text-indigo-700 text-xs font-bold rounded-xl border border-indigo-200 mb-2">
            <CalendarCheck className="w-3.5 h-3.5" />
            <span>Chia Đợt &amp; Quản Lý Đợt Khám Doanh Nghiệp</span>
          </div>
          <h1 className="text-xl md:text-2xl font-black text-slate-900 tracking-tight">
            Đợt Khám Doanh Nghiệp
          </h1>
          <p className="text-xs md:text-sm text-slate-500 mt-1">
            {selectedBatch
              ? `Chi tiết danh sách nhân viên ${selectedBatch.batchName} (#${selectedBatch.batchCode})`
              : 'Chọn các gói khám đã đăng ký còn thời hạn để chia thành nhiều đợt khám (trong hạn ngày khám) và thêm/xóa nhân viên.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onRegisterNewPackage}
            className="px-3.5 py-2.5 bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-bold rounded-2xl transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <Layers className="w-4 h-4" />
            <span>Đăng Ký Gói Mới</span>
          </button>
          <button
            type="button"
            onClick={() => openSplitModalWithPackage()}
            className="px-4 py-2.5 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white text-xs font-bold rounded-2xl shadow-md shadow-indigo-500/20 transition-all flex items-center justify-center gap-1.5 cursor-pointer active:scale-95"
          >
            <PlusCircle className="w-4 h-4" />
            <span>+ Tạo Mới Đợt Khám</span>
          </button>
        </div>
      </div>

      {!selectedBatch ? (
        <div className="space-y-6">
          {/* KHU VỰC GÓI KHÁM ĐÃ ĐĂNG KÝ (BỘ LỌC TÊN + CÒN HẠN / QUÁ HẠN) */}
          {packageSummaries.length > 0 && (
            <div className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200 shadow-xs space-y-3.5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="text-xs font-black uppercase tracking-wider text-slate-700 flex items-center gap-2">
                  <Layers className="w-4 h-4 text-indigo-600" />
                  <span>Gói Khám Đã Đăng Ký ({filteredPackageSummaries.length}/{packageSummaries.length})</span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
                    {[
                      { key: 'ALL' as const, label: 'Tất Cả' },
                      { key: 'VALID' as const, label: 'Còn Hạn' },
                      { key: 'EXPIRED' as const, label: 'Quá Hạn' }
                    ].map((tab) => (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => setPkgExpiryFilter(tab.key)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                          pkgExpiryFilter === tab.key
                            ? 'bg-white text-indigo-700 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-2 text-slate-400" />
                    <input
                      type="text"
                      value={pkgSearchQuery}
                      onChange={(e) => setPkgSearchQuery(e.target.value)}
                      placeholder="Tìm tên gói, mã #DK..."
                      className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                    />
                  </div>
                </div>
              </div>

              {filteredPackageSummaries.length === 0 ? (
                <div className="p-6 text-center bg-slate-50 rounded-2xl border border-slate-100 text-xs text-slate-500">
                  Không tìm thấy gói khám nào khớp với bộ lọc hiện tại.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {filteredPackageSummaries.map(
                    ({ pkg, totalQuota, allocatedCount, remainingQuota, isExpired }) => {
                      const boardStatus = pkg.boardApprovalStatus || 'APPROVED';
                      const canSplitPkg =
                        !isExpired && remainingQuota > 0 && boardStatus === 'APPROVED';
                      const estimatedCost = (pkg.totalPrice || 0) * totalQuota;
                      return (
                      <div
                        key={pkg.bookingCode}
                        className={`p-4 rounded-2xl border flex flex-col justify-between gap-3 text-xs ${
                          isExpired || boardStatus === 'REJECTED'
                            ? 'border-rose-200 bg-rose-50/30 opacity-90'
                            : boardStatus === 'PENDING'
                              ? 'border-amber-200 bg-amber-50/35'
                              : 'border-indigo-100 bg-indigo-50/35'
                        }`}
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="font-mono text-[11px] font-bold text-indigo-700 bg-white px-2 py-0.5 rounded-md border border-indigo-200">
                              Gói #{pkg.bookingCode}
                            </span>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {boardStatus === 'APPROVED' ? (
                                <span className="text-[10px] font-bold text-indigo-700 bg-indigo-100 px-2 py-0.5 rounded-full">
                                  ✓ BĐH Đã Duyệt
                                </span>
                              ) : boardStatus === 'REJECTED' ? (
                                <span className="text-[10px] font-bold text-rose-700 bg-rose-100 px-2 py-0.5 rounded-full">
                                  ✕ BĐH Từ Chối
                                </span>
                              ) : (
                                <span className="text-[10px] font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full">
                                  ⏳ Chờ BĐH Duyệt
                                </span>
                              )}
                              {isExpired ? (
                                <span className="text-[11px] font-bold text-rose-700 bg-rose-100 px-2.5 py-0.5 rounded-full border border-rose-200">
                                  Quá hạn ({pkg.validTo || pkg.appointmentDate})
                                </span>
                              ) : (
                                <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                                  {pkg.validFrom
                                    ? `${pkg.validFrom} → ${pkg.validTo || pkg.appointmentDate}`
                                    : `Còn hạn đến ${pkg.appointmentDate}`}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="text-sm font-extrabold text-slate-900 leading-snug">
                            {pkg.packageName}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Chi phí dự kiến:{' '}
                            <strong className="text-indigo-700">
                              {estimatedCost.toLocaleString('vi-VN')} VNĐ
                            </strong>
                          </div>
                          {boardStatus === 'REJECTED' && pkg.boardRejectionReason && (
                            <div className="p-2 bg-rose-50 border border-rose-200 rounded-xl text-[11px] text-rose-800">
                              <strong>Lý do từ chối:</strong> {pkg.boardRejectionReason}
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-indigo-100/80">
                          <div className="flex items-center gap-2 text-[11px]">
                            <span className="px-2 py-0.5 rounded-lg bg-white border border-slate-200 text-slate-700">
                              Tổng gói: <strong>{totalQuota}</strong> NV
                            </span>
                            <span className="px-2 py-0.5 rounded-lg bg-white border border-indigo-200 text-indigo-700">
                              Đã chia: <strong>{allocatedCount}/{totalQuota}</strong>
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-lg font-bold ${
                                !isExpired && remainingQuota > 0
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-slate-200 text-slate-600'
                              }`}
                            >
                              Còn: {remainingQuota} NV
                            </span>
                          </div>

                          <button
                            type="button"
                            disabled={!canSplitPkg}
                            onClick={() => openSplitModalWithPackage(pkg.bookingCode)}
                            className={`px-3 py-1.5 rounded-xl font-bold text-[11px] transition-all flex items-center gap-1 ${
                              canSplitPkg
                                ? 'bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer shadow-2xs'
                                : 'bg-slate-200 text-slate-500 cursor-not-allowed'
                            }`}
                          >
                            <PlusCircle className="w-3.5 h-3.5" />
                            <span>
                              {boardStatus === 'PENDING'
                                ? 'Chờ Duyệt'
                                : boardStatus === 'REJECTED'
                                  ? 'Bị Từ Chối'
                                  : isExpired
                                    ? 'Đã Quá Hạn'
                                    : remainingQuota > 0
                                      ? 'Chia Đợt Mới'
                                      : 'Đã Chia Đủ'}
                            </span>
                          </button>
                        </div>
                      </div>
                      );
                    }
                  )}
                </div>
              )}
            </div>
          )}

          {/* DANH SÁCH ĐỢT KHÁM ĐANG MỞ */}
          {activeBatches.length === 0 ? (
            <div className="bg-white p-10 rounded-3xl border-2 border-dashed border-slate-300 text-center space-y-3">
              <CalendarCheck className="w-10 h-10 text-slate-400 mx-auto" />
              <h3 className="text-base font-bold text-slate-800">
                Hiện chưa có đợt khám nào đang mở
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {validUnexpiredPackages.some((p) => p.remainingQuota > 0)
                  ? 'Bạn đang có gói khám còn thời hạn chưa chia hết. Bấm "+ Tạo Mới Đợt Khám" để chia đợt và thêm nhân viên.'
                  : 'Hãy đăng ký gói khám doanh nghiệp trước, sau đó chia thành các đợt khám linh hoạt theo thời gian.'}
              </p>
              <button
                type="button"
                onClick={() =>
                  validUnexpiredPackages.some((p) => p.remainingQuota > 0)
                    ? openSplitModalWithPackage()
                    : onRegisterNewPackage()
                }
                className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl cursor-pointer inline-flex items-center gap-1.5"
              >
                <PlusCircle className="w-4 h-4" />
                <span>
                  {validUnexpiredPackages.some((p) => p.remainingQuota > 0)
                    ? 'Chia Đợt Khám Ngay'
                    : 'Đăng Ký Gói Khám Mới'}
                </span>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Thanh tiêu đề & bộ lọc Danh Sách Đợt Khám Đang Mở */}
              <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200 shadow-2xs flex flex-col xl:flex-row xl:items-center justify-between gap-3">
                <div className="text-xs font-black uppercase tracking-wider text-slate-700 px-1">
                  Danh Sách Đợt Khám Đang Mở ({filteredActiveBatches.length}/{activeBatches.length})
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-xl">
                    {[
                      { key: 'ALL' as const, label: 'Tất Cả' },
                      { key: 'VALID' as const, label: 'Còn Hạn' },
                      { key: 'EXPIRED' as const, label: 'Quá Hạn' },
                      { key: 'UNLOCKED' as const, label: 'Mở Khóa' },
                      { key: 'LOCKED' as const, label: 'Đã Khóa' }
                    ].map((tab) => (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => setBatchFilter(tab.key)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                          batchFilter === tab.key
                            ? 'bg-white text-indigo-700 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-2 text-slate-400" />
                    <input
                      type="text"
                      value={batchSearchQuery}
                      onChange={(e) => setBatchSearchQuery(e.target.value)}
                      placeholder="Tìm tên đợt, tên gói, mã #DOT..."
                      className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                    />
                  </div>
                </div>
              </div>

              {filteredActiveBatches.length === 0 ? (
                <div className="bg-white p-8 rounded-3xl border border-slate-200 text-center text-xs text-slate-500">
                  Không có đợt khám nào phù hợp với từ khóa / bộ lọc đã chọn.
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredActiveBatches.map((b) => {
                    const addedCount = participants.filter((p) => p.bookingCode === b.batchCode).length;
                    const limit = b.totalEmployees || 0;
                    const createdStr = formatCreatedTime(b.createdAt);
                    const isLocked = b.adminConfirmationStatus === 'CONFIRMED';
                    const isApproved =
                      b.adminApprovalStatus === 'APPROVED' || (!b.adminApprovalStatus && isLocked);
                    const isBatchExpired = b.endDate < todayStr || b.packageExpiryDate < todayStr;

                    return (
                      <div
                        key={b.batchCode}
                        role="button"
                        tabIndex={0}
                        onClick={() => handleOpenBatchDetail(b.batchCode)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleOpenBatchDetail(b.batchCode);
                          }
                        }}
                        className="w-full text-left p-5 rounded-3xl border-2 border-slate-200 bg-white hover:border-indigo-500 hover:shadow-md transition-all cursor-pointer space-y-3 group"
                      >
                        {/* Hàng trên cùng: Mã đợt, Gói gốc, Đang Mở, Đã Khóa / Mở Khóa & Ổ khóa + Cây bút + Thùng rác góc phải */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-xs font-bold text-indigo-700 bg-indigo-50 px-2.5 py-1 rounded-lg border border-indigo-200">
                              #{b.batchCode}
                            </span>
                            <span className="font-mono text-[11px] font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-lg border border-slate-200">
                              Gói gốc: #{b.parentBookingCode}
                            </span>
                            <span className="text-[11px] font-bold text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-200">
                              Đang Mở
                            </span>
                            {isBatchExpired && (
                              <span className="text-[11px] font-bold text-rose-700 bg-rose-50 px-2.5 py-0.5 rounded-full border border-rose-200">
                                Quá Hạn
                              </span>
                            )}
                            {isLocked ? (
                              <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200 inline-flex items-center gap-1">
                                <Lock className="w-3 h-3" />
                                <span>Đã Khóa</span>
                              </span>
                            ) : (
                              <span className="text-[11px] font-bold text-amber-800 bg-amber-50 px-2.5 py-0.5 rounded-full border border-amber-200 inline-flex items-center gap-1">
                                <Unlock className="w-3 h-3" />
                                <span>Mở Khóa</span>
                              </span>
                            )}
                            {isApproved ? (
                              <span className="text-[11px] font-bold text-indigo-700 bg-indigo-50 px-2.5 py-0.5 rounded-full border border-indigo-200 inline-flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Đã Duyệt</span>
                              </span>
                            ) : (
                              <span className="text-[11px] font-bold text-orange-700 bg-orange-50 px-2.5 py-0.5 rounded-full border border-orange-200 inline-flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                <span>Chờ Duyệt</span>
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (isLocked) {
                                  setUnlockReasonInput('');
                                  setUnlockReasonError(null);
                                  setUnlockReasonBatch(b);
                                } else {
                                  onToggleBatchLock(b.batchCode);
                                }
                              }}
                              title={
                                isLocked
                                  ? 'Đợt khám Đã Khóa — Bấm để điền lý do Mở Khóa gửi Admin'
                                  : 'Đợt khám đang Mở Khóa — Bấm để Khóa đợt'
                              }
                              className={`p-2 rounded-xl border shadow-2xs transition-colors cursor-pointer shrink-0 ${
                                isLocked
                                  ? 'text-emerald-700 bg-emerald-50/80 border-emerald-300 hover:bg-emerald-100 hover:border-emerald-500'
                                  : 'text-amber-700 bg-amber-50/80 border-amber-300 hover:bg-amber-100 hover:border-amber-500'
                              }`}
                            >
                              {isLocked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                            </button>

                            <button
                              type="button"
                              disabled={isLocked}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleOpenEditHeadcountModal(b);
                              }}
                              title={
                                isLocked
                                  ? 'Đợt khám Đã Khóa, không thể chỉnh sửa số lượng'
                                  : 'Chỉnh sửa số lượng thành viên của đợt'
                              }
                              className={`p-2 rounded-xl border transition-colors shrink-0 ${
                                isLocked
                                  ? 'text-slate-400 bg-slate-100 border-slate-300 cursor-not-allowed opacity-55'
                                  : 'text-indigo-600 bg-indigo-50/70 border-indigo-300 hover:bg-indigo-100 hover:border-indigo-500 shadow-2xs cursor-pointer'
                              }`}
                            >
                              <Pencil className="w-4 h-4" />
                            </button>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (
                                  window.confirm(
                                    `Bạn có chắc muốn xóa đợt khám #${b.batchCode} ("${b.batchName}")? Số suất đã chia sẽ được hoàn lại vào gói gốc.`
                                  )
                                ) {
                                  onDeleteBatch(b.batchCode);
                                }
                              }}
                              title="Xóa đợt khám khỏi danh sách"
                              className="p-2 rounded-xl text-rose-600 bg-rose-50/70 border border-rose-300 hover:bg-rose-100 hover:border-rose-500 shadow-2xs transition-colors cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {/* Hàng nội dung dàn ngang */}
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                          <div className="space-y-2 flex-1 min-w-0">
                            <h3 className="text-base sm:text-lg font-black text-slate-900 leading-snug group-hover:text-indigo-700 transition-colors">
                              {b.batchName} — <span className="font-bold text-slate-700">{b.packageName}</span>
                            </h3>

                            <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-5 gap-y-1.5">
                              <span className="flex items-center gap-1.5">
                                <CalendarPlus className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                                <span>
                                  Thời gian tạo: <strong className="text-slate-800">{createdStr}</strong>
                                </span>
                              </span>
                              <span className="flex items-center gap-1.5">
                                <CalendarRange className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                                <span>
                                  Thời gian đợt:{' '}
                                  <strong className="text-slate-800">
                                    {b.startDate} → {b.endDate}
                                  </strong>{' '}
                                  <span className="text-slate-400">(Hạn gói: {b.packageExpiryDate})</span>
                                </span>
                              </span>
                              <span className="flex items-center gap-1.5">
                                <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                                <span>{b.facilityName}</span>
                              </span>
                            </div>

                            {b.unlockRequestReason && !isLocked && (
                              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-900 mr-2">
                                <Unlock className="w-3 h-3 text-amber-600 shrink-0" />
                                <span>
                                  Lý do mở khóa đã gửi Admin: <strong>{b.unlockRequestReason}</strong>
                                </span>
                              </div>
                            )}

                            {b.sentToAdminAt && !isApproved && (
                              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-sky-50 border border-sky-200 text-[11px] font-semibold text-sky-900 mr-2">
                                <Send className="w-3 h-3 text-sky-600 shrink-0" />
                                <span>
                                  Đã gửi hồ sơ tới Admin lúc {formatCreatedTime(b.sentToAdminAt)}
                                </span>
                              </div>
                            )}

                            {b.pendingHeadcountRequest && !isLocked && (
                              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-900">
                                <Send className="w-3 h-3 text-amber-600 shrink-0" />
                                <span>
                                  Đã gửi YC điều chỉnh tới Admin:{' '}
                                  <strong>{b.pendingHeadcountRequest.totalEmployees} NV</strong> (Nam:{' '}
                                  {b.pendingHeadcountRequest.maleEmployees} • Nữ:{' '}
                                  {b.pendingHeadcountRequest.femaleEmployees})
                                </span>
                              </div>
                            )}
                          </div>

                          {/* Dàn ngang bên phải: Đã add, nút Gửi Admin và nút Chi tiết */}
                          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0 pt-3 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                            <div className="px-3.5 py-2 rounded-2xl bg-indigo-50 border border-indigo-200 text-center min-w-[96px]">
                              <div className="text-[10px] font-semibold text-indigo-700">Đã Add</div>
                              <div className="text-base font-black text-indigo-900">
                                {addedCount}/{limit}
                              </div>
                            </div>

                            <button
                              type="button"
                              disabled={isApproved && isLocked}
                              onClick={(e) => {
                                e.stopPropagation();
                                onSendBatchToAdmin(b.batchCode);
                              }}
                              title={
                                isApproved && isLocked
                                  ? 'Đợt khám đã được Admin duyệt và khóa'
                                  : 'Gửi hồ sơ đợt khám tới Admin phê duyệt'
                              }
                              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-bold border transition-all ${
                                isApproved && isLocked
                                  ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                                  : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-300 shadow-2xs cursor-pointer active:scale-95'
                              }`}
                            >
                              <Send className="w-3.5 h-3.5" />
                              <span>Gửi Admin</span>
                            </button>

                            <span className="inline-flex items-center gap-1 px-3.5 py-2.5 rounded-xl bg-indigo-600 group-hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition-all">
                              <span>Chi Tiết</span>
                              <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        /* MÀN HÌNH 2: CHI TIẾT ĐỢT KHÁM CỤ THỂ KHI NGƯỜI DÙNG NHẤN VÀO */
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => setSelectedBatchCode(null)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold shadow-2xs transition-all cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Quay lại danh sách đợt khám</span>
          </button>

          <div className="bg-white p-5 sm:p-6 rounded-3xl border-2 border-indigo-200 shadow-sm space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-100">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-bold text-indigo-700 bg-indigo-50 px-2.5 py-0.5 rounded-lg border border-indigo-200">
                    #{selectedBatch.batchCode}
                  </span>
                  <span className="font-mono text-[11px] font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-lg border border-slate-200">
                    Gói gốc: #{selectedBatch.parentBookingCode}
                  </span>
                  <span className="text-[11px] font-bold text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-200">
                    Đang Mở
                  </span>
                  {selectedBatch.adminConfirmationStatus === 'CONFIRMED' ? (
                    <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200 inline-flex items-center gap-1">
                      <Lock className="w-3 h-3" />
                      <span>Đã Khóa</span>
                    </span>
                  ) : (
                    <span className="text-[11px] font-bold text-amber-800 bg-amber-50 px-2.5 py-0.5 rounded-full border border-amber-200 inline-flex items-center gap-1">
                      <Unlock className="w-3 h-3" />
                      <span>Mở Khóa</span>
                    </span>
                  )}
                  {(selectedBatch.adminApprovalStatus === 'APPROVED' ||
                    (!selectedBatch.adminApprovalStatus &&
                      selectedBatch.adminConfirmationStatus === 'CONFIRMED')) ? (
                    <span className="text-[11px] font-bold text-indigo-700 bg-indigo-50 px-2.5 py-0.5 rounded-full border border-indigo-200 inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Đã Duyệt</span>
                    </span>
                  ) : (
                    <span className="text-[11px] font-bold text-orange-700 bg-orange-50 px-2.5 py-0.5 rounded-full border border-orange-200 inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      <span>Chờ Duyệt</span>
                    </span>
                  )}
                </div>
                <h2 className="text-lg font-black text-slate-900">
                  {selectedBatch.batchName} — {selectedBatch.packageName}
                </h2>
                <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-0.5">
                  <span className="flex items-center gap-1.5">
                    <CalendarPlus className="w-3.5 h-3.5 text-indigo-500" />
                    Thời gian tạo:{' '}
                    <strong className="text-slate-800">
                      {formatCreatedTime(selectedBatch.createdAt)}
                    </strong>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <CalendarRange className="w-3.5 h-3.5 text-blue-600" />
                    Thời gian đợt:{' '}
                    <strong className="text-slate-800">
                      {selectedBatch.startDate} → {selectedBatch.endDate}
                    </strong>{' '}
                    (Hạn gói: {selectedBatch.packageExpiryDate})
                  </span>
                  <span className="flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-rose-500" />
                    {selectedBatch.facilityName}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={isSelectedBatchLocked || isBatchFull}
                  onClick={handleOpenAddModal}
                  title={
                    isSelectedBatchLocked
                      ? 'Đợt khám Đã Khóa — không thể thêm nhân viên'
                      : isBatchFull
                        ? 'Đã đủ số lượng nhân viên của đợt'
                        : 'Thêm nhân viên vào đợt khám'
                  }
                  className={`px-4 py-2.5 text-xs font-bold rounded-xl shadow-sm transition-all flex items-center gap-1.5 ${
                    isSelectedBatchLocked || isBatchFull
                      ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                      : 'bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer active:scale-95'
                  }`}
                >
                  {isSelectedBatchLocked ? (
                    <Lock className="w-4 h-4" />
                  ) : (
                    <UserPlus className="w-4 h-4" />
                  )}
                  <span>
                    {isSelectedBatchLocked
                      ? 'Đã Khóa Thêm NV'
                      : isBatchFull
                        ? `Đã Đủ (${batchParticipants.length}/${maxAllowedLimit})`
                        : '+ Thêm Nhân Viên'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={isSelectedBatchLocked || isBatchFull}
                  onClick={handleAssignAllMembers}
                  title="Gán toàn bộ nhân viên đang hoạt động của công ty vào đợt"
                  className={`px-3.5 py-2.5 text-xs font-bold rounded-xl border transition-all flex items-center gap-1.5 ${
                    isSelectedBatchLocked || isBatchFull
                      ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                      : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border-indigo-300 cursor-pointer'
                  }`}
                >
                  <Users className="w-4 h-4" />
                  <span>Gán Toàn Bộ NV</span>
                </button>

                <button
                  type="button"
                  disabled={isSelectedBatchLocked || isBatchFull}
                  onClick={handleOpenCsvModal}
                  title="Import danh sách nhân viên hàng loạt bằng file CSV"
                  className={`px-3.5 py-2.5 text-xs font-bold rounded-xl border transition-all flex items-center gap-1.5 ${
                    isSelectedBatchLocked || isBatchFull
                      ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                      : 'bg-blue-50 hover:bg-blue-100 text-blue-800 border-blue-300 cursor-pointer'
                  }`}
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>Import CSV</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (
                      window.confirm(
                        `Xác nhận hoàn thành đợt khám #${selectedBatch.batchCode} ("${selectedBatch.batchName}")? Đợt khám này sẽ được chuyển vào mục "Lịch Sử".`
                      )
                    ) {
                      const code = selectedBatch.batchCode;
                      setSelectedBatchCode(null);
                      onCompleteBatch(code);
                    }
                  }}
                  className="px-3.5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-sm transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckSquare className="w-4 h-4" />
                  <span>Hoàn Thành Đợt</span>
                </button>
              </div>
            </div>

            {/* 2 chỉ số: Tổng Nhân Viên & Số Lượng Nhân Viên Đã Được Add */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="p-4 bg-indigo-50/70 rounded-2xl border border-indigo-200 flex items-center justify-between">
                <div>
                  <div className="text-xs text-indigo-700 font-bold">Tổng Nhân Viên</div>
                  <div className="text-[11px] text-indigo-600 mt-0.5">
                    Nam: {selectedBatch.maleEmployees} • Nữ: {selectedBatch.femaleEmployees}
                  </div>
                </div>
                <div className="text-2xl font-black text-indigo-900">{maxAllowedLimit}</div>
              </div>

              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 flex items-center justify-between">
                <div>
                  <div className="text-xs text-slate-700 font-bold">
                    Số Lượng Nhân Viên Đã Được Add
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Còn lại: <strong>{remainingSlots}</strong> suất trống
                  </div>
                </div>
                <div className="text-2xl font-black text-slate-900">
                  {batchParticipants.length}
                  <span className="text-sm font-bold text-slate-400">/{maxAllowedLimit}</span>
                </div>
              </div>
            </div>

            {isSelectedBatchLocked && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs text-emerald-900 flex items-center gap-2">
                <Lock className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>
                  Đợt khám đang ở trạng thái <strong>Đã Khóa</strong> — Không thể chỉnh sửa thông tin, thêm mới hoặc xóa nhân viên khỏi danh sách. Hãy bấm biểu tượng ổ khóa ngoài danh sách để gửi lý do Mở Khóa tới Admin nếu cần điều chỉnh.
                </span>
              </div>
            )}

            {isBatchFull && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-900 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  Đã đủ tối đa <strong>{maxAllowedLimit}/{maxAllowedLimit}</strong> nhân viên của đợt khám này. Xóa bớt nhân viên nếu muốn thay thế người khác.
                </span>
              </div>
            )}
          </div>

          {/* Danh sách nhân viên trong đợt khám */}
          <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <h3 className="text-sm font-black text-slate-900">
                Danh Sách Nhân Viên Khám ({batchParticipants.length}/{maxAllowedLimit})
              </h3>

              <div className="flex items-center gap-2 flex-1 sm:justify-end">
                <div className="relative flex-1 max-w-xs">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                  <input
                    type="text"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="Tìm tên, SĐT, mã nhân viên..."
                    className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                  />
                </div>
              </div>
            </div>

            {filteredBatchParticipants.length === 0 ? (
              <div className="p-8 text-center bg-slate-50 rounded-2xl border border-slate-100 space-y-2 text-xs text-slate-500">
                <Users className="w-8 h-8 text-slate-400 mx-auto" />
                <div className="font-bold text-slate-700 text-sm">
                  Chưa có nhân viên nào trong danh sách khám
                </div>
                <p>
                  {isSelectedBatchLocked ? (
                    'Đợt khám đang ở trạng thái Đã Khóa nên không thể thêm nhân viên mới.'
                  ) : (
                    <>
                      Bấm nút <strong>"+ Thêm Nhân Viên"</strong> ở trên để thêm nhân viên (Tên, Tuổi, SĐT, Giới tính) hoặc chọn tài khoản đã tham gia doanh nghiệp.
                    </>
                  )}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredBatchParticipants.map((part, index) => (
                  <div
                    key={part.id}
                    className="p-3.5 rounded-2xl border border-slate-200 bg-white hover:border-indigo-200 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-start gap-3">
                      <span className="w-6 h-6 rounded-lg bg-indigo-50 text-indigo-700 font-bold flex items-center justify-center shrink-0 mt-0.5">
                        {index + 1}
                      </span>
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <strong className="text-sm text-slate-900">{part.fullName}</strong>
                          <span className="font-mono text-[10px] font-bold bg-slate-100 text-slate-700 px-2 py-0.5 rounded-md border border-slate-200">
                            {part.patientCode}
                          </span>
                        </div>

                        <div className="text-slate-600 flex flex-wrap items-center gap-3 text-[11px]">
                          <span>
                            Giới tính: <strong>{part.gender}</strong>
                          </span>
                          <span>
                            Tuổi: <strong>{part.age}</strong>
                          </span>
                          <span>
                            SĐT: <strong className="text-blue-700">{part.phone}</strong>
                          </span>
                          {part.department && (
                            <span className="text-indigo-700 font-medium">• {part.department}</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isSelectedBatchLocked}
                      onClick={() => handleRemoveParticipant(part)}
                      title={
                        isSelectedBatchLocked
                          ? 'Đợt khám Đã Khóa — không thể xóa nhân viên'
                          : 'Xóa nhân viên khỏi đợt khám'
                      }
                      className={`px-3 py-1.5 border rounded-xl text-[11px] font-bold transition-colors flex items-center gap-1 self-end sm:self-center shrink-0 ${
                        isSelectedBatchLocked
                          ? 'text-slate-400 bg-slate-100 border-slate-200 cursor-not-allowed opacity-65'
                          : 'text-rose-600 bg-rose-50 hover:bg-rose-100 border-rose-200 cursor-pointer'
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Xóa Nhân Viên</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
      </div>

      {/* MODAL CHIA ĐỢT KHÁM MỚI TỪ GÓI ĐÃ ĐĂNG KÝ CÒN THỜI HẠN */}
      {isSplitModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-white w-full max-w-xl rounded-3xl shadow-2xl border-2 border-indigo-200 overflow-hidden animate-in zoom-in-95 duration-200 max-h-[92vh] flex flex-col">
            <div className="p-5 border-b border-slate-100 flex items-start justify-between gap-3 bg-indigo-50/70 shrink-0">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider bg-indigo-600 text-white px-2.5 py-0.5 rounded-full">
                  Chia Đợt Từ Gói Khám Còn Thời Hạn
                </span>
                <h3 className="text-base font-black text-slate-900 mt-1.5">
                  Tạo Mới / Chia Đợt Khám Doanh Nghiệp
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Chọn gói khám đã đăng ký chưa quá hạn, thiết lập ngày bắt đầu – kết thúc (không quá hạn gói) và số người khám cho đợt này.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsSplitModalOpen(false)}
                className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitSplitBatch} className="p-5 space-y-4 text-xs overflow-y-auto">
              {splitError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-rose-700 font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{splitError}</span>
                </div>
              )}

              {/* Bước 1: Chọn gói khám đã đăng ký còn hạn */}
              <div className="space-y-2">
                <label className="font-bold text-slate-800 block">
                  1. Chọn Gói Khám Đã Đăng Ký Còn Thời Hạn <span className="text-rose-500">*</span>:
                </label>

                {packageSummaries.length === 0 ? (
                  <div className="p-5 bg-slate-50 rounded-2xl border border-slate-200 text-center space-y-2">
                    <div className="font-bold text-slate-700">Chưa có gói khám doanh nghiệp nào</div>
                    <button
                      type="button"
                      onClick={() => {
                        setIsSplitModalOpen(false);
                        onRegisterNewPackage();
                      }}
                      className="px-4 py-2 bg-indigo-600 text-white font-bold rounded-xl cursor-pointer"
                    >
                      + Đăng Ký Gói Khám Doanh Nghiệp
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                    {packageSummaries.map(({ pkg, totalQuota, allocatedCount, remainingQuota, isExpired }) => {
                      const isDisabled = isExpired || remainingQuota <= 0;
                      const isChosen = splitParentCode === pkg.bookingCode;
                      return (
                        <button
                          key={pkg.bookingCode}
                          type="button"
                          disabled={isDisabled}
                          onClick={() => handleSelectSplitPackage(pkg.bookingCode)}
                          className={`w-full text-left p-3 rounded-2xl border-2 transition-all space-y-1 ${
                            isDisabled
                              ? 'border-slate-200 bg-slate-50 opacity-60 cursor-not-allowed'
                              : isChosen
                                ? 'border-indigo-600 bg-indigo-50/70 shadow-xs cursor-pointer'
                                : 'border-slate-200 bg-white hover:border-indigo-300 cursor-pointer'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[11px] font-bold text-indigo-700">
                              #{pkg.bookingCode}
                            </span>
                            {isExpired ? (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">
                                Đã quá hạn ({pkg.appointmentDate})
                              </span>
                            ) : remainingQuota <= 0 ? (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">
                                Đã chia hết ({allocatedCount}/{totalQuota})
                              </span>
                            ) : (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                                Còn {remainingQuota}/{totalQuota} NV • Hạn: {pkg.appointmentDate}
                              </span>
                            )}
                          </div>
                          <div className="font-bold text-slate-900 text-xs">{pkg.packageName}</div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {selectedSplitPackageSummary && selectedSplitPackageSummary.remainingQuota > 0 && (
                <>
                  {/* Bước 2: Thông tin đợt muốn chia */}
                  <div className="space-y-3 pt-2 border-t border-slate-100">
                    <div className="font-bold text-slate-800">
                      2. Thiết Lập Thời Gian &amp; Số Người Của Đợt Này:
                    </div>

                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">
                        Tên Đợt Khám <span className="text-rose-500">*</span>:
                      </label>
                      <input
                        type="text"
                        value={splitBatchName}
                        onChange={(e) => setSplitBatchName(e.target.value)}
                        placeholder="Ví dụ: Đợt 2 - Khối Kỹ Thuật"
                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                        required
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="font-semibold text-slate-700 block mb-1">
                          Từ Ngày <span className="text-rose-500">*</span>:
                        </label>
                        <input
                          type="date"
                          value={splitStartDate}
                          min={todayStr}
                          max={selectedSplitPackageSummary.pkg.appointmentDate}
                          onChange={(e) => setSplitStartDate(e.target.value)}
                          className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                          required
                        />
                      </div>
                      <div>
                        <label className="font-semibold text-slate-700 block mb-1">
                          Đến Ngày (tối đa {selectedSplitPackageSummary.pkg.appointmentDate}){' '}
                          <span className="text-rose-500">*</span>:
                        </label>
                        <input
                          type="date"
                          value={splitEndDate}
                          min={splitStartDate || todayStr}
                          max={selectedSplitPackageSummary.pkg.appointmentDate}
                          onChange={(e) => setSplitEndDate(e.target.value)}
                          className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                          required
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="font-semibold text-slate-700 block mb-1">
                          Số Nhân Viên Nam <span className="text-rose-500">*</span>:
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={splitMaleInput}
                          onChange={(e) => setSplitMaleInput(sanitizeIntegerInput(e.target.value))}
                          placeholder="Ví dụ: 15"
                          className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                          required
                        />
                      </div>
                      <div>
                        <label className="font-semibold text-slate-700 block mb-1">
                          Số Nhân Viên Nữ <span className="text-rose-500">*</span>:
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={splitFemaleInput}
                          onChange={(e) => setSplitFemaleInput(sanitizeIntegerInput(e.target.value))}
                          placeholder="Ví dụ: 15"
                          className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                          required
                        />
                      </div>
                    </div>

                    <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-2xl flex items-center justify-between">
                      <span className="text-indigo-800 font-bold">
                        Tổng số người khám đợt này:
                      </span>
                      <span className="text-sm font-black text-indigo-900">
                        {(parseInt(splitMaleInput || '0', 10) || 0) +
                          (parseInt(splitFemaleInput || '0', 10) || 0)}{' '}
                        / {selectedSplitPackageSummary.remainingQuota} người còn lại
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => {
                        setIsSplitModalOpen(false);
                        onRegisterNewPackage();
                      }}
                      className="text-indigo-600 hover:underline font-bold cursor-pointer"
                    >
                      + Hoặc đăng ký gói mới
                    </button>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setIsSplitModalOpen(false)}
                        className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl cursor-pointer"
                      >
                        Hủy
                      </button>
                      <button
                        type="submit"
                        className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shadow-sm flex items-center gap-1.5 cursor-pointer active:scale-95"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Xác Nhận Tạo Đợt Khám</span>
                      </button>
                    </div>
                  </div>
                </>
              )}
            </form>
          </div>
        </div>
      )}

      {/* MODAL THÊM NHÂN VIÊN VÀO ĐỢT KHÁM */}
      {isAddModalOpen && selectedBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-white w-full max-w-lg rounded-3xl shadow-2xl border-2 border-indigo-200 overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-5 border-b border-slate-100 flex items-start justify-between gap-3 bg-indigo-50/70">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider bg-indigo-600 text-white px-2.5 py-0.5 rounded-full">
                    {selectedBatch.batchName} (#{selectedBatch.batchCode})
                  </span>
                  <span className="text-[11px] font-bold text-indigo-800 bg-white px-2.5 py-0.5 rounded-full border border-indigo-200">
                    Còn lại: {remainingSlots}/{maxAllowedLimit} suất
                  </span>
                </div>
                <h3 className="text-base font-black text-slate-900 mt-1.5">
                  Thêm Nhân Viên Tham Gia Đợt Khám
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Số lượng nhân viên thêm vào không được vượt quá {maxAllowedLimit} người của đợt này.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 pt-4">
              <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-2xl">
                <button
                  type="button"
                  onClick={() => {
                    setAddMode('APPROVED');
                    setAddError(null);
                  }}
                  className={`py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    addMode === 'APPROVED'
                      ? 'bg-white text-indigo-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Từ Tài Khoản Đã Duyệt ({availableMembersToAdd.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAddMode('MANUAL');
                    setAddError(null);
                  }}
                  className={`py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    addMode === 'MANUAL'
                      ? 'bg-white text-indigo-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Nhập Thông Tin Nhân Viên
                </button>
              </div>
            </div>

            {addError && (
              <div className="mx-5 mt-3 p-3 bg-rose-50 border border-rose-200 rounded-2xl text-xs text-rose-700 font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{addError}</span>
              </div>
            )}

            {addMode === 'MANUAL' ? (
              <form onSubmit={handleAddManualEmployee} className="p-5 space-y-3 text-xs">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Họ và Tên Nhân Viên <span className="text-rose-500">*</span>:
                  </label>
                  <input
                    type="text"
                    value={empName}
                    onChange={(e) => setEmpName(e.target.value)}
                    placeholder="Ví dụ: Nguyễn Văn An"
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                    required
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">
                      Độ Tuổi <span className="text-rose-500">*</span>:
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={empAgeInput}
                      onChange={(e) => setEmpAgeInput(sanitizeIntegerInput(e.target.value))}
                      placeholder="Ví dụ: 28"
                      className="w-full px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">
                      Giới Tính <span className="text-rose-500">*</span>:
                    </label>
                    <select
                      value={empGender}
                      onChange={(e) => setEmpGender(e.target.value as 'Nam' | 'Nữ')}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                    >
                      <option value="Nam">Nam</option>
                      <option value="Nữ">Nữ</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Số Điện Thoại <span className="text-rose-500">*</span>:
                  </label>
                  <input
                    type="tel"
                    value={empPhone}
                    onChange={(e) => setEmpPhone(e.target.value)}
                    placeholder="Ví dụ: 0909 123 456"
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                    required
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Phòng Ban / Bộ Phận (tùy chọn):
                  </label>
                  <input
                    type="text"
                    value={empDept}
                    onChange={(e) => setEmpDept(e.target.value)}
                    placeholder="Ví dụ: Phòng Kỹ thuật"
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                  />
                </div>

                <div className="pt-2 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsAddModalOpen(false)}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl cursor-pointer"
                  >
                    Đóng
                  </button>
                  <button
                    type="submit"
                    disabled={isBatchFull}
                    className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white font-bold rounded-xl shadow-sm cursor-pointer"
                  >
                    + Thêm Vào Đợt Khám
                  </button>
                </div>
              </form>
            ) : (
              <>
                <div className="p-5 max-h-72 overflow-y-auto space-y-2.5">
                  {approvedMembers.length === 0 ? (
                    <div className="p-6 text-center bg-slate-50 rounded-2xl border border-slate-200 space-y-2 text-xs">
                      <div className="font-bold text-slate-800">
                        Chưa có tài khoản cá nhân nào được duyệt vào doanh nghiệp
                      </div>
                      <p className="text-slate-500">
                        Bạn có thể chuyển sang tab <strong>"Nhập Thông Tin Nhân Viên"</strong> hoặc vào mục <strong>Quản Trị</strong> để phê duyệt nhân viên.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setIsAddModalOpen(false);
                          onGoToAdmin();
                        }}
                        className="px-4 py-2 bg-indigo-600 text-white font-bold rounded-xl cursor-pointer mt-1"
                      >
                        Đến Trang Quản Trị
                      </button>
                    </div>
                  ) : availableMembersToAdd.length === 0 ? (
                    <div className="p-6 text-center bg-emerald-50 rounded-2xl border border-emerald-200 text-xs text-emerald-800 font-semibold">
                      Tất cả nhân viên đã duyệt của doanh nghiệp đều đã được thêm vào đợt khám này!
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between text-xs pb-1">
                        <span className="text-slate-500">
                          Đã chọn: <strong>{selectedMemberIdsToAdd.length}</strong> / tối đa{' '}
                          <strong>{remainingSlots}</strong> suất
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setAddError(null);
                            if (selectedMemberIdsToAdd.length > 0) {
                              setSelectedMemberIdsToAdd([]);
                            } else {
                              setSelectedMemberIdsToAdd(
                                availableMembersToAdd.slice(0, remainingSlots).map((m) => m.id)
                              );
                            }
                          }}
                          className="text-indigo-600 font-bold hover:underline cursor-pointer"
                        >
                          {selectedMemberIdsToAdd.length > 0
                            ? 'Bỏ chọn tất cả'
                            : `Chọn nhanh (${Math.min(remainingSlots, availableMembersToAdd.length)})`}
                        </button>
                      </div>

                      {availableMembersToAdd.map((member) => {
                        const isChecked = selectedMemberIdsToAdd.includes(member.id);
                        return (
                          <div
                            key={member.id}
                            onClick={() => handleToggleMemberCheckbox(member.id)}
                            className={`p-3 rounded-2xl border transition-all cursor-pointer flex items-center justify-between text-xs ${
                              isChecked
                                ? 'border-indigo-600 bg-indigo-50/80 shadow-2xs'
                                : 'border-slate-200 bg-white hover:border-indigo-300'
                            }`}
                          >
                            <div className="flex items-center gap-2.5">
                              <div
                                className={`w-5 h-5 rounded-md border flex items-center justify-center transition-all shrink-0 ${
                                  isChecked
                                    ? 'bg-indigo-600 border-indigo-600 text-white'
                                    : 'bg-white border-slate-300'
                                }`}
                              >
                                {isChecked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                              </div>
                              <div>
                                <div className="font-bold text-slate-900">
                                  {member.fullName}{' '}
                                  <span className="font-mono text-[10px] text-slate-500">
                                    ({member.patientCode})
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  {member.gender}, {member.age} tuổi • SĐT: {member.phone}
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </>
                  )}
                </div>

                <div className="p-4 border-t border-slate-100 bg-slate-50 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsAddModalOpen(false)}
                    className="px-4 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold rounded-xl cursor-pointer"
                  >
                    Đóng
                  </button>
                  {availableMembersToAdd.length > 0 && (
                    <button
                      type="button"
                      disabled={selectedMemberIdsToAdd.length === 0}
                      onClick={handleConfirmAddApproved}
                      className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-xs font-bold rounded-xl shadow-sm cursor-pointer"
                    >
                      Thêm ({selectedMemberIdsToAdd.length}) Nhân Viên
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* MODAL CHỈNH SỬA SỐ LƯỢNG THÀNH VIÊN ĐỢT KHÁM GỬI ADMIN */}
      {editingHeadcountBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl border-2 border-indigo-200 overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-5 border-b border-slate-100 flex items-start justify-between gap-3 bg-indigo-50/70">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider bg-indigo-600 text-white px-2.5 py-0.5 rounded-full">
                  {editingHeadcountBatch.batchName} (#{editingHeadcountBatch.batchCode})
                </span>
                <h3 className="text-base font-black text-slate-900 mt-1.5">
                  Chỉnh Sửa Đợt Khám
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {editingHeadcountBatch.packageName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingHeadcountBatch(null)}
                className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitEditHeadcount} className="p-5 space-y-4 text-xs">
              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 flex items-center justify-between">
                <span className="text-slate-600 font-semibold">
                  Tổng nhân viên hiện tại (tối đa gói cho phép: {editModalMaxAllowed}):
                </span>
                <strong className="text-sm text-slate-900">
                  {editingHeadcountBatch.totalEmployees} NV
                </strong>
              </div>

              {editHeadcountError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-rose-700 font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{editHeadcountError}</span>
                </div>
              )}

              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  Tên đợt khám:
                </label>
                <input
                  type="text"
                  value={editBatchNameInput}
                  onChange={(e) => setEditBatchNameInput(e.target.value)}
                  placeholder="Ví dụ: Đợt 1 - Khối Văn phòng"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                  required
                />
              </div>

              <div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">
                      Từ ngày <span className="text-rose-500">*</span>:
                    </label>
                    <input
                      type="date"
                      value={editStartDate}
                      max={editingHeadcountBatch.packageExpiryDate}
                      onChange={(e) => setEditStartDate(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">
                      Đến ngày <span className="text-rose-500">*</span>:
                    </label>
                    <input
                      type="date"
                      value={editEndDate}
                      min={editStartDate || undefined}
                      max={editingHeadcountBatch.packageExpiryDate}
                      onChange={(e) => setEditEndDate(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                      required
                    />
                  </div>
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  Thời gian đợt không được vượt quá hạn gói gốc ({editingHeadcountBatch.packageExpiryDate}).
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Số nhân viên Nam <span className="text-rose-500">*</span>:
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={editMaleInput}
                    onChange={(e) => setEditMaleInput(sanitizeIntegerInput(e.target.value))}
                    placeholder="Ví dụ: 20"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                    required
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Số nhân viên Nữ <span className="text-rose-500">*</span>:
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={editFemaleInput}
                    onChange={(e) => setEditFemaleInput(sanitizeIntegerInput(e.target.value))}
                    placeholder="Ví dụ: 20"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  Lý do / Ghi chú gửi Admin (tùy chọn):
                </label>
                <input
                  type="text"
                  value={editReasonNote}
                  onChange={(e) => setEditReasonNote(e.target.value)}
                  placeholder="Ví dụ: Bổ sung thêm nhân sự mới tuyển dụng..."
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingHeadcountBatch(null)}
                  className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shadow-sm flex items-center gap-1.5 cursor-pointer active:scale-95"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Xác Nhận và Gửi Đến Admin</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL ĐIỀN LÝ DO MỞ KHÓA ĐỢT KHÁM GỬI TỚI ADMIN */}
      {unlockReasonBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl border-2 border-amber-300 overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-start justify-between gap-3 bg-amber-50/70">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider bg-amber-600 text-white px-2.5 py-0.5 rounded-full inline-flex items-center gap-1">
                  <Unlock className="w-3 h-3" />
                  <span>{unlockReasonBatch.batchName} (#{unlockReasonBatch.batchCode})</span>
                </span>
                <h3 className="text-base font-black text-slate-900 mt-1.5">
                  Yêu Cầu Mở Khóa Đợt Khám
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Đợt khám đang ở trạng thái Đã Khóa. Vui lòng nhập lý do mở khóa để gửi tới Admin.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUnlockReasonBatch(null)}
                className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const trimmed = unlockReasonInput.trim();
                if (!trimmed) {
                  setUnlockReasonError('Vui lòng nhập lý do xin mở khóa đợt khám trước khi gửi tới Admin!');
                  return;
                }
                onToggleBatchLock(unlockReasonBatch.batchCode, trimmed);
                setUnlockReasonBatch(null);
                setUnlockReasonInput('');
                setUnlockReasonError(null);
              }}
              className="p-5 space-y-4 text-xs"
            >
              {unlockReasonError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-rose-700 font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{unlockReasonError}</span>
                </div>
              )}

              <div>
                <label className="font-semibold text-slate-700 block mb-1.5">
                  Lý do mở khóa gửi tới Admin <span className="text-rose-500">*</span>:
                </label>
                <textarea
                  rows={3}
                  value={unlockReasonInput}
                  onChange={(e) => setUnlockReasonInput(e.target.value)}
                  placeholder="Ví dụ: Cần cập nhật lại ngày khám cho phù hợp lịch làm việc hoặc bổ sung nhân sự mới..."
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 outline-none focus:border-amber-500 focus:bg-white resize-none"
                  required
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setUnlockReasonBatch(null)}
                  className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl shadow-sm flex items-center gap-1.5 cursor-pointer active:scale-95"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Gửi Lý Do &amp; Mở Khóa</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL IMPORT CSV DANH SÁCH NHÂN VIÊN KÈM PREVIEW LỖI / HỢP LỆ */}
      {isCsvModalOpen && selectedBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white w-full max-w-3xl rounded-3xl shadow-2xl border-2 border-indigo-200 overflow-hidden max-h-[92vh] flex flex-col">
            <div className="p-5 border-b border-slate-100 flex items-start justify-between gap-3 bg-indigo-50/70 shrink-0">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider bg-indigo-600 text-white px-2.5 py-0.5 rounded-full">
                  {selectedBatch.batchName} (#{selectedBatch.batchCode})
                </span>
                <h3 className="text-base font-black text-slate-900 mt-1.5">
                  Import Danh Sách Nhân Viên Từ File CSV
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Hỗ trợ tải file mẫu UTF-8, kiểm tra lỗi từng dòng trước khi xác nhận nạp vào đợt (còn {remainingSlots}/{maxAllowedLimit} suất).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCsvModalOpen(false)}
                className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs overflow-y-auto flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handleDownloadSampleCsv}
                  className="px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-xl font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Tải File CSV Mẫu (sample_employees.csv)</span>
                </button>
                {csvFileName && (
                  <span className="text-[11px] font-mono text-indigo-700 bg-indigo-50 px-2.5 py-1 rounded-lg border border-indigo-200">
                    File: {csvFileName}
                  </span>
                )}
              </div>

              <label
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingCsv(true);
                }}
                onDragLeave={() => setIsDraggingCsv(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingCsv(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) handleProcessCsvFile(file);
                }}
                className={`block p-6 rounded-2xl border-2 border-dashed text-center cursor-pointer transition-all ${
                  isDraggingCsv
                    ? 'border-indigo-500 bg-indigo-50'
                    : 'border-slate-300 bg-slate-50 hover:border-indigo-400 hover:bg-indigo-50/40'
                }`}
              >
                <Upload className="w-7 h-7 text-indigo-500 mx-auto mb-2" />
                <div className="font-bold text-slate-800">
                  Kéo-thả file .csv vào đây hoặc bấm để chọn file từ máy tính
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  Cột chuẩn: full_name, phone_number, id_card_number, date_of_birth, gender, employee_code, department
                </div>
                <input
                  type="file"
                  accept=".csv"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleProcessCsvFile(file);
                  }}
                />
              </label>

              {csvHeaderError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-rose-700 font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{csvHeaderError}</span>
                </div>
              )}

              {csvPreviewRows.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-slate-800">
                      Bảng Xem Trước ({csvPreviewRows.length} dòng):
                    </div>
                    <div className="flex items-center gap-2 text-[11px] font-bold">
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                        Hợp lệ: {csvPreviewRows.filter((r) => r.isValid).length}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-800">
                        Lỗi: {csvPreviewRows.filter((r) => !r.isValid).length}
                      </span>
                    </div>
                  </div>

                  <div className="border border-slate-200 rounded-2xl overflow-x-auto max-h-64">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead className="bg-slate-100 text-slate-700 font-bold sticky top-0">
                        <tr>
                          <th className="p-2">Dòng</th>
                          <th className="p-2">Họ Tên</th>
                          <th className="p-2">SĐT</th>
                          <th className="p-2">CCCD</th>
                          <th className="p-2">Ngày Sinh</th>
                          <th className="p-2">Giới Tính</th>
                          <th className="p-2">Phòng Ban</th>
                          <th className="p-2">Trạng Thái</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {csvPreviewRows.map((row) => (
                          <tr
                            key={row.rowNumber}
                            className={row.isValid ? 'bg-emerald-50/30' : 'bg-rose-50/50'}
                          >
                            <td className="p-2 font-mono text-slate-500">#{row.rowNumber}</td>
                            <td className="p-2 font-bold text-slate-900">{row.raw.fullName || '—'}</td>
                            <td className="p-2 font-mono">{row.raw.phoneNumber || '—'}</td>
                            <td className="p-2 font-mono">{row.raw.idCardNumber || '—'}</td>
                            <td className="p-2 font-mono">{row.raw.dateOfBirth || '—'}</td>
                            <td className="p-2">{row.raw.gender}</td>
                            <td className="p-2">{row.raw.department || '—'}</td>
                            <td className="p-2">
                              {row.isValid ? (
                                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                                  Hợp lệ
                                </span>
                              ) : (
                                <span className="text-rose-700 font-semibold">
                                  ✕ {row.errors.join('; ')}
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            <div className="p-4 border-t border-slate-100 bg-slate-50 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsCsvModalOpen(false)}
                className="px-4 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold rounded-xl cursor-pointer"
              >
                Đóng
              </button>
              <button
                type="button"
                disabled={csvPreviewRows.filter((r) => r.isValid).length === 0}
                onClick={handleConfirmCsvImport}
                className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-xs font-bold rounded-xl shadow-sm cursor-pointer"
              >
                Xác Nhận Import ({Math.min(remainingSlots, csvPreviewRows.filter((r) => r.isValid).length)} NV)
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
