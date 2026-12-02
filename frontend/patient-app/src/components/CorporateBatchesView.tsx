import React, { useState, useMemo } from 'react';
import {
  CalendarCheck,
  Users,
  UserPlus,
  Clock,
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
  CheckCircle2
} from 'lucide-react';
import {
  BookingAppointment,
  CompanyMembershipRecord,
  CorporateExamParticipant,
  PatientUser
} from '../types';
import {
  addManualParticipantToBooking,
  addMembersToCorporateBooking,
  getCompanyMemberships,
  getCorporateParticipants,
  removeParticipantFromBooking
} from '../utils/corporateStore';

interface CorporateBatchesViewProps {
  currentUser: PatientUser;
  bookings: BookingAppointment[];
  onCreateNewBatch: () => void;
  onCompleteBatch: (bookingCode: string) => void;
  onDeleteBatch: (bookingCode: string) => void;
  onUpdateBatchHeadcount: (
    bookingCode: string,
    payload: { maleEmployees: number; femaleEmployees: number; reasonNote?: string }
  ) => void;
  onGoToAdmin: () => void;
  onNotify?: (message: string, title?: string) => void;
}

/** Định dạng thời gian tạo UTC (ISO 8601) sang giờ địa phương để hiển thị cho người dùng */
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

/** Tính tổng số lượng nhân viên tối đa đã đăng ký ở đợt khám */
function getRegisteredLimit(booking: BookingAppointment): number {
  if (booking.totalEmployees && booking.totalEmployees > 0) {
    return booking.totalEmployees;
  }
  const male = booking.maleEmployees || 0;
  const female = booking.femaleEmployees || 0;
  return male + female > 0 ? male + female : 100;
}

/** Chuẩn hóa ô nhập số nguyên: loại bỏ ký tự không phải số và số 0 đứng đầu (không cho 0020), giữ rỗng nếu xóa hết */
function sanitizeIntegerInput(raw: string): string {
  const digitsOnly = raw.replace(/\D/g, '');
  if (digitsOnly === '') return '';
  return digitsOnly.replace(/^0+(?=\d)/, '');
}

export const CorporateBatchesView: React.FC<CorporateBatchesViewProps> = ({
  currentUser,
  bookings,
  onCreateNewBatch,
  onCompleteBatch,
  onDeleteBatch,
  onUpdateBatchHeadcount,
  onGoToAdmin,
  onNotify
}) => {
  const companyId = currentUser.companyId || 'comp-smartopd';

  // Chỉ hiển thị các đợt khám đang mở / chưa hoàn thành
  const activeBookings = useMemo(
    () => bookings.filter((b) => b.status !== 'COMPLETED'),
    [bookings]
  );

  // Mặc định chỉ hiện danh sách các đợt khám; chỉ mở chi tiết khi người dùng nhấn vào đợt cụ thể
  const [selectedBookingCode, setSelectedBookingCode] = useState<string | null>(null);

  const [participants, setParticipants] = useState<CorporateExamParticipant[]>(() =>
    getCorporateParticipants()
  );
  const [memberSearch, setMemberSearch] = useState<string>('');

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

  // Modal Chỉnh sửa số lượng thành viên đã đăng ký (gửi yêu cầu tới Admin)
  const [editingHeadcountBatch, setEditingHeadcountBatch] = useState<BookingAppointment | null>(null);
  const [editMaleInput, setEditMaleInput] = useState<string>('0');
  const [editFemaleInput, setEditFemaleInput] = useState<string>('0');
  const [editReasonNote, setEditReasonNote] = useState<string>('');
  const [editHeadcountError, setEditHeadcountError] = useState<string | null>(null);

  const handleOpenEditHeadcountModal = (batch: BookingAppointment) => {
    if (batch.adminConfirmationStatus === 'CONFIRMED') return;
    const baseMale = batch.pendingHeadcountRequest?.maleEmployees ?? batch.maleEmployees ?? 0;
    const baseFemale = batch.pendingHeadcountRequest?.femaleEmployees ?? batch.femaleEmployees ?? 0;
    if (baseMale + baseFemale === 0) {
      const total = getRegisteredLimit(batch);
      setEditMaleInput(String(Math.ceil(total / 2)));
      setEditFemaleInput(String(Math.floor(total / 2)));
    } else {
      setEditMaleInput(String(baseMale));
      setEditFemaleInput(String(baseFemale));
    }
    setEditReasonNote(batch.pendingHeadcountRequest?.reasonNote || '');
    setEditHeadcountError(null);
    setEditingHeadcountBatch(batch);
  };

  const handleSubmitEditHeadcount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingHeadcountBatch) return;
    setEditHeadcountError(null);

    if (editingHeadcountBatch.adminConfirmationStatus === 'CONFIRMED') {
      setEditHeadcountError('Đợt khám đã được Admin xác nhận, không thể chỉnh sửa.');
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
      (p) => p.bookingCode === editingHeadcountBatch.bookingCode
    ).length;

    if (Number.isNaN(maleCount) || Number.isNaN(femaleCount) || maleCount < 0 || femaleCount < 0 || totalNew <= 0) {
      setEditHeadcountError('Tổng số lượng thành viên phải lớn hơn 0.');
      return;
    }

    if (totalNew < currentAdded) {
      setEditHeadcountError(
        `Tổng nhân viên mới (${totalNew}) không được nhỏ hơn số nhân viên đã add vào đợt (${currentAdded} người)!`
      );
      return;
    }

    onUpdateBatchHeadcount(editingHeadcountBatch.bookingCode, {
      maleEmployees: maleCount,
      femaleEmployees: femaleCount,
      reasonNote: editReasonNote
    });
    setEditingHeadcountBatch(null);
  };

  const selectedBooking = useMemo(() => {
    if (!selectedBookingCode) return null;
    return activeBookings.find((b) => b.bookingCode === selectedBookingCode) || null;
  }, [activeBookings, selectedBookingCode]);

  const maxAllowedLimit = useMemo(
    () => (selectedBooking ? getRegisteredLimit(selectedBooking) : 0),
    [selectedBooking]
  );

  const batchParticipants = useMemo(() => {
    if (!selectedBooking) return [];
    return participants.filter((p) => p.bookingCode === selectedBooking.bookingCode);
  }, [participants, selectedBooking]);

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

  const handleOpenBatchDetail = (bookingCode: string) => {
    setSelectedBookingCode(bookingCode);
    setMemberSearch('');
  };

  const handleOpenAddModal = () => {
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

  // Add từ danh sách đã duyệt (ràng buộc không vượt quá số lượng đăng ký)
  const handleConfirmAddApproved = () => {
    if (!selectedBooking) return;
    setAddError(null);

    if (selectedMemberIdsToAdd.length === 0) {
      setAddError('Vui lòng chọn ít nhất 1 nhân viên để thêm vào đợt khám!');
      return;
    }

    if (selectedMemberIdsToAdd.length > remainingSlots) {
      setAddError(
        `Số lượng nhân viên chọn (${selectedMemberIdsToAdd.length}) vượt quá số suất còn lại (${remainingSlots}/${maxAllowedLimit}) đã đăng ký!`
      );
      return;
    }

    const toAdd = approvedMembers.filter((m) => selectedMemberIdsToAdd.includes(m.id));
    const updated = addMembersToCorporateBooking(
      selectedBooking.bookingCode,
      toAdd,
      maxAllowedLimit
    );
    setParticipants(updated);
    setIsAddModalOpen(false);
    onNotify?.(
      `Đã thêm ${toAdd.length} nhân viên vào đợt khám #${selectedBooking.bookingCode}.`,
      'Thêm Nhân Viên Thành Công'
    );
  };

  // Add nhập tay (Tên, Tuổi, SĐT, Giới tính) với ràng buộc không vượt quá số lượng đăng ký
  const handleAddManualEmployee = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBooking) return;
    setAddError(null);

    if (isBatchFull) {
      setAddError(
        `Đã đạt đủ số lượng tối đa ${maxAllowedLimit} nhân viên đăng ký cho đợt khám này!`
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
      selectedBooking.bookingCode,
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
      `Đã thêm nhân viên "${empName.trim()}" (${empGender}, ${parsedAge} tuổi) vào đợt khám #${selectedBooking.bookingCode}.`,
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
        `Không thể chọn thêm! Đợt khám chỉ đăng ký tối đa ${maxAllowedLimit} nhân viên (hiện còn ${remainingSlots} suất trống).`
      );
      return;
    }

    setSelectedMemberIdsToAdd((prev) => [...prev, memberId]);
  };

  const handleRemoveParticipant = (participant: CorporateExamParticipant) => {
    const updated = removeParticipantFromBooking(participant.id);
    setParticipants(updated);
    onNotify?.(
      `Đã xóa "${participant.fullName}" khỏi danh sách đợt khám.`,
      'Đã Xóa Nhân Viên'
    );
  };

  return (
    <div className="space-y-6 font-sans animate-in fade-in duration-200">
      {/* Header Trang Đợt Khám */}
      <div className="bg-white p-5 md:p-6 rounded-3xl border-2 border-indigo-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-indigo-50 text-indigo-700 text-xs font-bold rounded-xl border border-indigo-200 mb-2">
            <CalendarCheck className="w-3.5 h-3.5" />
            <span>Quản Lý Đợt Khám Doanh Nghiệp</span>
          </div>
          <h1 className="text-xl md:text-2xl font-black text-slate-900 tracking-tight">
            Đợt Khám Doanh Nghiệp
          </h1>
          <p className="text-xs md:text-sm text-slate-500 mt-1">
            {selectedBooking
              ? `Chi tiết danh sách nhân viên đợt #${selectedBooking.bookingCode}`
              : 'Chọn một đợt khám bên dưới để xem thông tin chi tiết và thêm/xóa nhân viên tham gia.'}
          </p>
        </div>

        <button
          type="button"
          onClick={onCreateNewBatch}
          className="px-4 py-2.5 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white text-xs font-bold rounded-2xl shadow-md shadow-indigo-500/20 transition-all flex items-center justify-center gap-1.5 cursor-pointer shrink-0 active:scale-95"
        >
          <PlusCircle className="w-4 h-4" />
          <span>+ Tạo Mới Đợt Khám</span>
        </button>
      </div>

      {/* TRẠNG THÁI RỖNG */}
      {activeBookings.length === 0 ? (
        <div className="bg-white p-10 rounded-3xl border-2 border-dashed border-slate-300 text-center space-y-3">
          <CalendarCheck className="w-10 h-10 text-slate-400 mx-auto" />
          <h3 className="text-base font-bold text-slate-800">
            Hiện chưa có đợt khám nào đang mở
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Bấm nút <strong>"+ Tạo Mới Đợt Khám"</strong> để đăng ký gói khám sức khỏe mới cho doanh nghiệp. Các đợt đã hoàn thành sẽ lưu ở mục <strong>Lịch Sử</strong>.
          </p>
          <button
            type="button"
            onClick={onCreateNewBatch}
            className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl cursor-pointer inline-flex items-center gap-1.5"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Tạo Mới Đợt Khám Ngay</span>
          </button>
        </div>
      ) : !selectedBooking ? (
        /* MÀN HÌNH 1: DANH SÁCH CÁC ĐỢT KHÁM (CHƯA BẤM VÀO ĐỢT CỤ THỂ) */
        <div className="space-y-3">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-500 px-1">
            Danh Sách Đợt Khám Đang Mở ({activeBookings.length})
          </div>

          <div className="space-y-3">
            {activeBookings.map((b) => {
              const addedCount = participants.filter((p) => p.bookingCode === b.bookingCode).length;
              const limit = getRegisteredLimit(b);
              const createdStr = formatCreatedTime(b.createdAt || b.paidAt);
              const isConfirmed = b.adminConfirmationStatus === 'CONFIRMED';

              return (
                <div
                  key={b.bookingCode}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleOpenBatchDetail(b.bookingCode)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleOpenBatchDetail(b.bookingCode);
                    }
                  }}
                  className="w-full text-left p-5 rounded-3xl border-2 border-slate-200 bg-white hover:border-indigo-500 hover:shadow-md transition-all cursor-pointer space-y-3 group"
                >
                  {/* Hàng trên cùng: Mã đợt, Đang Mở, Đã/Chưa Xác Nhận & Cây bút + Thùng rác góc phải */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold text-indigo-700 bg-indigo-50 px-2.5 py-1 rounded-lg border border-indigo-200">
                        #{b.bookingCode}
                      </span>
                      <span className="text-[11px] font-bold text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-200">
                        Đang Mở
                      </span>
                      {isConfirmed ? (
                        <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200 inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Đã Xác Nhận</span>
                        </span>
                      ) : (
                        <span className="text-[11px] font-bold text-amber-800 bg-amber-50 px-2.5 py-0.5 rounded-full border border-amber-200 inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          <span>Chưa Xác Nhận</span>
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isConfirmed}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenEditHeadcountModal(b);
                        }}
                        title={
                          isConfirmed
                            ? 'Đợt khám đã được Admin xác nhận, không thể chỉnh sửa số lượng'
                            : 'Chỉnh sửa số lượng thành viên đã đăng ký'
                        }
                        className={`p-2 rounded-xl border transition-colors shrink-0 ${
                          isConfirmed
                            ? 'text-slate-400 bg-slate-100 border-slate-300 cursor-not-allowed opacity-60'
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
                              `Bạn có chắc muốn xóa đợt khám #${b.bookingCode} ("${b.packageName}") khỏi danh sách hiển thị?`
                            )
                          ) {
                            onDeleteBatch(b.bookingCode);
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
                        {b.packageName}
                      </h3>

                      <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-5 gap-y-1.5">
                        <span className="flex items-center gap-1.5">
                          <CalendarPlus className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                          <span>
                            Thời gian tạo: <strong className="text-slate-800">{createdStr}</strong>
                          </span>
                        </span>
                        <span className="flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                          <span>
                            Ngày khám: <strong className="text-slate-800">{b.appointmentDate}</strong> ({b.timeSlot})
                          </span>
                        </span>
                        <span className="flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                          <span>{b.facilityName}</span>
                        </span>
                      </div>

                      {b.pendingHeadcountRequest && !isConfirmed && (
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

                    {/* Dàn ngang bên phải: Tổng nhân viên, đã add và nút Chi tiết */}
                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 shrink-0 pt-3 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                      <div className="px-3.5 py-2 rounded-2xl bg-slate-50 border border-slate-200 text-center min-w-[104px]">
                        <div className="text-[10px] font-semibold text-slate-500">Tổng Nhân Viên</div>
                        <div className="text-base font-black text-slate-900">{limit} NV</div>
                      </div>

                      <div className="px-3.5 py-2 rounded-2xl bg-indigo-50 border border-indigo-200 text-center min-w-[104px]">
                        <div className="text-[10px] font-semibold text-indigo-700">Đã Add</div>
                        <div className="text-base font-black text-indigo-900">
                          {addedCount}/{limit}
                        </div>
                      </div>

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
        </div>
      ) : (
        /* MÀN HÌNH 2: CHI TIẾT ĐỢT KHÁM CỤ THỂ KHI NGƯỜI DÙNG NHẤN VÀO */
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => setSelectedBookingCode(null)}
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
                    #{selectedBooking.bookingCode}
                  </span>
                  <span className="text-[11px] font-bold text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-200">
                    Đang Mở
                  </span>
                  {selectedBooking.adminConfirmationStatus === 'CONFIRMED' ? (
                    <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200 inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Đã Xác Nhận</span>
                    </span>
                  ) : (
                    <span className="text-[11px] font-bold text-amber-800 bg-amber-50 px-2.5 py-0.5 rounded-full border border-amber-200 inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      <span>Chưa Xác Nhận</span>
                    </span>
                  )}
                </div>
                <h2 className="text-lg font-black text-slate-900">
                  {selectedBooking.packageName}
                </h2>
                <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-0.5">
                  <span className="flex items-center gap-1.5">
                    <CalendarPlus className="w-3.5 h-3.5 text-indigo-500" />
                    Thời gian tạo:{' '}
                    <strong className="text-slate-800">
                      {formatCreatedTime(selectedBooking.createdAt || selectedBooking.paidAt)}
                    </strong>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-blue-600" />
                    Ngày khám: <strong className="text-slate-800">{selectedBooking.appointmentDate}</strong> •{' '}
                    {selectedBooking.timeSlot}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-rose-500" />
                    {selectedBooking.facilityName}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={isBatchFull}
                  onClick={handleOpenAddModal}
                  className={`px-4 py-2.5 text-xs font-bold rounded-xl shadow-sm transition-all flex items-center gap-1.5 ${
                    isBatchFull
                      ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                      : 'bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer active:scale-95'
                  }`}
                >
                  <UserPlus className="w-4 h-4" />
                  <span>
                    {isBatchFull
                      ? `Đã Đủ (${batchParticipants.length}/${maxAllowedLimit})`
                      : '+ Thêm Nhân Viên'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (
                      window.confirm(
                        `Xác nhận hoàn thành đợt khám #${selectedBooking.bookingCode}? Đợt khám này sẽ được chuyển vào mục "Lịch Sử".`
                      )
                    ) {
                      const code = selectedBooking.bookingCode;
                      setSelectedBookingCode(null);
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

            {/* Chỉ hiển thị 2 chỉ số: Số lượng thành viên đăng ký (lúc đăng ký) & Số lượng nhân viên đã được add */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="p-4 bg-indigo-50/70 rounded-2xl border border-indigo-200 flex items-center justify-between">
                <div>
                  <div className="text-xs text-indigo-700 font-bold">
                    Tổng Nhân Viên
                  </div>
                  {(selectedBooking.maleEmployees !== undefined ||
                    selectedBooking.femaleEmployees !== undefined) && (
                    <div className="text-[11px] text-indigo-600 mt-0.5">
                      Nam: {selectedBooking.maleEmployees ?? 0} • Nữ: {selectedBooking.femaleEmployees ?? 0}
                    </div>
                  )}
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

            {isBatchFull && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-900 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  Đã đủ tối đa <strong>{maxAllowedLimit}/{maxAllowedLimit}</strong> nhân viên theo số lượng đã đăng ký. Xóa bớt nhân viên nếu muốn thay thế người khác.
                </span>
              </div>
            )}
          </div>

          {/* Danh sách nhân viên trong đợt khám (thêm / xóa) */}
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
                  Bấm nút <strong>"+ Thêm Nhân Viên"</strong> ở trên để thêm nhân viên (Tên, Tuổi, SĐT, Giới tính) hoặc chọn tài khoản đã tham gia doanh nghiệp.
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
                      onClick={() => handleRemoveParticipant(part)}
                      className="px-3 py-1.5 text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-xl text-[11px] font-bold transition-colors flex items-center gap-1 self-end sm:self-center shrink-0 cursor-pointer"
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

      {/* MODAL THÊM NHÂN VIÊN VÀO ĐỢT KHÁM */}
      {isAddModalOpen && selectedBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-white w-full max-w-lg rounded-3xl shadow-2xl border-2 border-indigo-200 overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-5 border-b border-slate-100 flex items-start justify-between gap-3 bg-indigo-50/70">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider bg-indigo-600 text-white px-2.5 py-0.5 rounded-full">
                    Đợt Khám #{selectedBooking.bookingCode}
                  </span>
                  <span className="text-[11px] font-bold text-indigo-800 bg-white px-2.5 py-0.5 rounded-full border border-indigo-200">
                    Còn lại: {remainingSlots}/{maxAllowedLimit} suất
                  </span>
                </div>
                <h3 className="text-base font-black text-slate-900 mt-1.5">
                  Thêm Nhân Viên Tham Gia Đợt Khám
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Số lượng nhân viên thêm vào không được vượt quá {maxAllowedLimit} người đã đăng ký.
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

            {/* Chuyển Tab trong Modal */}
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
      {/* MODAL CHỈNH SỬA SỐ LƯỢNG THÀNH VIÊN ĐÃ ĐĂNG KÝ GỬI ADMIN */}
      {editingHeadcountBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl border-2 border-indigo-200 overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-5 border-b border-slate-100 flex items-start justify-between gap-3 bg-indigo-50/70">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider bg-indigo-600 text-white px-2.5 py-0.5 rounded-full">
                  Đợt Khám #{editingHeadcountBatch.bookingCode}
                </span>
                <h3 className="text-base font-black text-slate-900 mt-1.5">
                  Chỉnh Sửa Số Lượng Thành Viên Đăng Ký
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
                <span className="text-slate-600 font-semibold">Tổng nhân viên hiện tại:</span>
                <strong className="text-sm text-slate-900">
                  {getRegisteredLimit(editingHeadcountBatch)} NV
                </strong>
              </div>

              {editHeadcountError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-rose-700 font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{editHeadcountError}</span>
                </div>
              )}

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

              <div className="p-3 bg-indigo-50/80 border border-indigo-200 rounded-2xl flex items-center justify-between">
                <span className="text-indigo-800 font-bold">Tổng nhân viên mới:</span>
                <span className="text-base font-black text-indigo-900">
                  {(parseInt(editMaleInput || '0', 10) || 0) + (parseInt(editFemaleInput || '0', 10) || 0)} người
                </span>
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
    </div>
  );
};
