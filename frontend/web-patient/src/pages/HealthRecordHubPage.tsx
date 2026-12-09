import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Calendar,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  CreditCard,
  FileBadge,
  Filter,
  HeartPulse,
  ImageIcon,
  Maximize2,
  Microscope,
  Pill,
  Plus,
  Stethoscope,
  User,
  UserCheck,
  X,
} from 'lucide-react';
import { patientApi } from '../services/api';
import type {
  HealthRecordTabResponse,
  ImagingPacsItemResponse,
  LabResultItemResponse,
  PatientAppointment,
  PatientMedicalHistoryResponse,
  PatientProfile,
} from '../types/api';
import type { PatientPage } from '../types/navigation';
import { AddNewProfileModal } from '../components/AddNewProfileModal';
import { ErrorState, LoadingState } from '../components/PageState';
import { formatFacilityDate, formatFacilityDateTime } from '../utils/facilityTime';

interface HealthRecordHubPageProps {
  token: string;
  facilityTimezone: string;
  onNavigate: (page: PatientPage) => void;
  onRegisterBack?: (handler: (() => boolean) | null) => void;
  initialShortcut?: 'lab_results';
}

type HubSection =
  | 'select_profile'
  | 'hub_menu'
  | 'health_records_detail'
  | 'lab_results_detail'
  | 'pacs_detail'
  | 'appointments_detail'
  | 'profile_info_detail';

type HealthRecordTab = 'outpatient' | 'inpatient' | 'health_checkup';
export type OutpatientSubTab = 'prescriptions' | 'orders' | 'certificates' | 'invoices';
export type InpatientSubTab = 'records' | 'treatments' | 'discharge' | 'invoices';
export type CheckupSubTab = 'package' | 'rating' | 'conclusion' | 'invoices';

function getTodayStr(): string {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function HealthRecordHubPage({ token, facilityTimezone, onNavigate, onRegisterBack, initialShortcut }: HealthRecordHubPageProps) {
  // Trạng thái hồ sơ
  const [profiles, setProfiles] = useState<PatientProfile[]>([]);
  const [selectedProfile, setSelectedProfile] = useState<PatientProfile | null>(null);
  const [loadingProfiles, setLoadingProfiles] = useState(true);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [showAddProfileModal, setShowAddProfileModal] = useState(false);

  // Điều hướng nội bộ Hub
  const [activeSection, setActiveSection] = useState<HubSection>('select_profile');

  // Dữ liệu chi tiết từng phần
  const [healthRecordTab, setHealthRecordTab] = useState<HealthRecordTab>('outpatient');
  const [outpatientSubTab, setOutpatientSubTab] = useState<OutpatientSubTab>('prescriptions');
  const [inpatientSubTab, setInpatientSubTab] = useState<InpatientSubTab>('records');
  const [checkupSubTab, setCheckupSubTab] = useState<CheckupSubTab>('package');

  // Mặc định ban đầu lọc trong ngày hôm nay
  const [fromDate, setFromDate] = useState<string>(() => getTodayStr());
  const [toDate, setToDate] = useState<string>(() => getTodayStr());
  const [healthRecordData, setHealthRecordData] = useState<HealthRecordTabResponse | null>(null);
  const [loadingHealthRecords, setLoadingHealthRecords] = useState(false);

  const [labResults, setLabResults] = useState<LabResultItemResponse[]>([]);
  const [loadingLab, setLoadingLab] = useState(false);

  const [pacsList, setPacsList] = useState<ImagingPacsItemResponse[]>([]);
  const [loadingPacs, setLoadingPacs] = useState(false);
  const [previewImage, setPreviewImage] = useState<string | null>(null);

  const [appointments, setAppointments] = useState<PatientAppointment[]>([]);
  const [loadingAppts, setLoadingAppts] = useState(false);

  const [medHistory, setMedHistory] = useState<PatientMedicalHistoryResponse | null>(null);
  const [loadingMedHistory, setLoadingMedHistory] = useState(false);

  // Đăng ký bộ xử lý nút Back:
  // - Nếu đang mở modal zoom ảnh PACS -> đóng modal
  // - Nếu đang ở chi tiết (health_records_detail, lab_results_detail, pacs_detail, appointments_detail, profile_info_detail) ->
  //   + Nếu đi từ lối tắt trực tiếp (initialShortcut) -> lùi về select_profile
  //   + Nếu đi từ Hub bình thường -> lùi về hub_menu
  // - Nếu đang ở hub_menu -> lùi về select_profile
  // - Nếu đang ở select_profile -> để App tự lùi về trang trước đó (ví dụ Trang chủ hoặc Tính năng)
  useEffect(() => {
    if (!onRegisterBack) return;
    if (previewImage) {
      onRegisterBack(() => {
        setPreviewImage(null);
        return true;
      });
    } else if (activeSection !== 'select_profile' && activeSection !== 'hub_menu') {
      onRegisterBack(() => {
        if (initialShortcut) {
          setActiveSection('select_profile');
        } else {
          setActiveSection('hub_menu');
        }
        return true;
      });
    } else if (activeSection === 'hub_menu') {
      onRegisterBack(() => {
        setActiveSection('select_profile');
        return true;
      });
    } else {
      onRegisterBack(null);
    }
    return () => onRegisterBack(null);
  }, [previewImage, activeSection, onRegisterBack, initialShortcut]);

  // 1. Tải danh sách hồ sơ của tài khoản
  const loadProfiles = useCallback(async () => {
    setLoadingProfiles(true);
    setProfileError(null);
    try {
      const list = await patientApi.profiles(token);
      setProfiles(list);
      // Nếu đã có hồ sơ trước đó mà chưa chọn, chọn hồ sơ đầu tiên
      if (list.length > 0 && !selectedProfile) {
        // Mặc định vẫn ở màn hình chọn hồ sơ để người dùng chủ động chọn
      }
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Không thể tải danh sách hồ sơ');
    } finally {
      setLoadingProfiles(false);
    }
  }, [token, selectedProfile]);

  useEffect(() => {
    void loadProfiles();
  }, [loadProfiles]);

  // 2. Tải dữ liệu Hồ sơ sức khỏe (3 tab) khi đổi tab hoặc bộ lọc
  const loadHealthRecords = useCallback(async () => {
    if (!selectedProfile) return;
    setLoadingHealthRecords(true);
    try {
      const res = await patientApi.healthRecords(token, {
        patient_id: selectedProfile.id,
        tab: healthRecordTab,
        from_date: fromDate || undefined,
        to_date: toDate || undefined,
      });
      setHealthRecordData(res);
    } catch {
      setHealthRecordData(null);
    } finally {
      setLoadingHealthRecords(false);
    }
  }, [token, selectedProfile, healthRecordTab, fromDate, toDate]);

  useEffect(() => {
    if (activeSection === 'health_records_detail' && selectedProfile) {
      void loadHealthRecords();
    }
  }, [activeSection, selectedProfile, healthRecordTab, loadHealthRecords]);

  // 3. Tải Kết quả cận lâm sàng
  const loadLabResults = useCallback(async () => {
    if (!selectedProfile) return;
    setLoadingLab(true);
    try {
      const res = await patientApi.labResults(token, selectedProfile.id);
      setLabResults(res);
    } catch {
      setLabResults([]);
    } finally {
      setLoadingLab(false);
    }
  }, [token, selectedProfile]);

  // 4. Tải Hình ảnh PACS
  const loadPacs = useCallback(async () => {
    if (!selectedProfile) return;
    setLoadingPacs(true);
    try {
      const res = await patientApi.imagingPacs(token, selectedProfile.id);
      setPacsList(res);
    } catch {
      setPacsList([]);
    } finally {
      setLoadingPacs(false);
    }
  }, [token, selectedProfile]);

  // 5. Tải Phiếu đăng ký khám
  const loadAppointments = useCallback(async () => {
    if (!selectedProfile) return;
    setLoadingAppts(true);
    try {
      const res = await patientApi.appointments(token);
      // Lọc các lịch hẹn của riêng hồ sơ này
      const filtered = res.filter((a) => a.patient_id === selectedProfile.id);
      setAppointments(filtered);
    } catch {
      setAppointments([]);
    } finally {
      setLoadingAppts(false);
    }
  }, [token, selectedProfile]);

  // 6. Tải Thông tin hồ sơ & Tiền sử
  const loadMedHistory = useCallback(async () => {
    if (!selectedProfile) return;
    setLoadingMedHistory(true);
    try {
      const res = await patientApi.medicalHistory(token, selectedProfile.id);
      setMedHistory(res);
    } catch {
      setMedHistory(null);
    } finally {
      setLoadingMedHistory(false);
    }
  }, [token, selectedProfile]);

  // Chọn 1 hồ sơ bệnh nhân
  const handleSelectProfile = (profile: PatientProfile) => {
    setSelectedProfile(profile);
    if (initialShortcut === 'lab_results') {
      setActiveSection('lab_results_detail');
      void loadLabResults();
    } else {
      setActiveSection('hub_menu');
    }
  };

  // Mở mục chi tiết
  const handleOpenSection = (section: HubSection) => {
    setActiveSection(section);
    if (section === 'lab_results_detail') void loadLabResults();
    if (section === 'pacs_detail') void loadPacs();
    if (section === 'appointments_detail') void loadAppointments();
    if (section === 'profile_info_detail') void loadMedHistory();
  };

  // =========================================================================
  // GIAO DIỆN TẦNG 1: CHỌN HỒ SƠ NGƯỜI BỆNH (Đồng bộ chuẩn UI với BookingPage)
  // =========================================================================
  if (activeSection === 'select_profile' || !selectedProfile) {
    return (
      <section className="space-y-4 pb-12">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">
              {initialShortcut === 'lab_results' ? 'Chọn hồ sơ xem kết quả' : 'Hồ sơ người bệnh'}
            </h2>
            <p className="text-xs text-slate-500">
              {initialShortcut === 'lab_results'
                ? 'Chọn hồ sơ người bệnh để xem kết quả khám cận lâm sàng'
                : 'Chọn hồ sơ để tra cứu hoặc quản lý thông tin y tế'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddProfileModal(true)}
            className="flex items-center gap-1 rounded-xl bg-blue-50 px-3 py-2 text-xs font-bold text-blue-700 hover:bg-blue-100 transition-colors"
          >
            <Plus size={16} />
            <span>Thêm hồ sơ</span>
          </button>
        </div>

        {loadingProfiles && <LoadingState />}
        {profileError && <ErrorState message={profileError} onRetry={() => void loadProfiles()} />}

        {!loadingProfiles && profiles.length === 0 && (
          <div className="surface-card p-6 text-center space-y-3">
            <User size={36} className="mx-auto text-slate-400" />
            <p className="text-sm font-semibold text-slate-700">Chưa có hồ sơ người bệnh nào</p>
            <p className="text-xs text-slate-500">
              Bạn có thể tạo hồ sơ cho bản thân hoặc người thân để bắt đầu theo dõi sức khỏe.
            </p>
            <button
              type="button"
              onClick={() => setShowAddProfileModal(true)}
              className="primary-button mx-auto"
            >
              <Plus size={17} />
              <span>Tạo hồ sơ ngay</span>
            </button>
          </div>
        )}

        {!loadingProfiles && profiles.length > 0 && (
          <div className="space-y-3">
            {profiles.map((p) => {
              const isSelected = selectedProfile?.id === p.id;
              // Chỉ hiện badge "Chính chủ" cho hồ sơ gốc của tài khoản
              const isMain = p.is_account_owner === true;
              return (
                <div
                  key={p.id}
                  onClick={() => handleSelectProfile(p)}
                  className={`cursor-pointer rounded-2xl border-2 p-4 transition ${
                    isSelected
                      ? 'border-blue-600 bg-blue-50/50 shadow-sm'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
                          isSelected ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        <User size={22} />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="font-bold text-slate-900">{p.full_name}</h3>
                          {isMain && (
                            <span className="rounded-md bg-emerald-50 px-1.5 py-0.2 text-[10px] font-bold text-emerald-700 border border-emerald-200">
                              Chính chủ
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-mono font-bold text-blue-700">
                          {p.patient_code}
                        </p>
                        <p className="text-xs text-slate-500">
                          {p.phone_number} · {p.gender === 'MALE' ? 'Nam' : p.gender === 'FEMALE' ? 'Nữ' : 'Khác'} · {p.date_of_birth}
                        </p>
                      </div>
                    </div>
                    <div
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 ${
                        isSelected ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300'
                      }`}
                    >
                      {isSelected && <CheckCircle2 size={16} />}
                    </div>
                  </div>
                </div>
              );
            })}

            {selectedProfile && (
              <button
                type="button"
                onClick={() => {
                  if (initialShortcut === 'lab_results') {
                    setActiveSection('lab_results_detail');
                    void loadLabResults();
                  } else {
                    setActiveSection('hub_menu');
                  }
                }}
                className="primary-button mt-4 w-full"
              >
                <span>{initialShortcut === 'lab_results' ? 'Xem kết quả cận lâm sàng' : 'Xem thông tin hồ sơ'}</span>
                <ChevronRight size={18} />
              </button>
            )}
          </div>
        )}

        {/* Modal Thêm hồ sơ người bệnh */}
        {showAddProfileModal && (
          <AddNewProfileModal
            token={token}
            onClose={() => setShowAddProfileModal(false)}
            onProfileAdded={(newP) => {
              setShowAddProfileModal(false);
              setProfiles((prev) => [newP, ...prev]);
              handleSelectProfile(newP);
            }}
          />
        )}
      </section>
    );
  }

  // Header thông tin hồ sơ đang chọn (Đồng bộ với card Hồ sơ người bệnh ở Bước 3 BookingPage)
  const ProfileSummaryHeader = () => (
    <div className="rounded-2xl bg-blue-50/70 p-3.5 border border-blue-200 shadow-sm">
      <div className="flex items-center justify-between text-xs">
        <div className="flex items-center gap-2 font-bold text-blue-900">
          <User size={16} className="text-blue-700" />
          <span>Hồ sơ người bệnh</span>
        </div>
        <button
          type="button"
          onClick={() => setActiveSection('select_profile')}
          className="text-[11px] font-bold text-blue-700 hover:text-blue-900 hover:underline flex items-center gap-1"
        >
          <span>Đổi hồ sơ</span>
          <ChevronRight size={13} />
        </button>
      </div>
      <div className="mt-2 flex items-center justify-between text-xs">
        <strong className="text-sm font-black text-slate-900">{selectedProfile.full_name}</strong>
        <span className="font-mono text-blue-800 font-bold bg-white px-2 py-0.5 rounded border border-blue-100">
          {selectedProfile.patient_code}
        </span>
      </div>
      <p className="mt-0.5 text-[11px] text-slate-500 flex items-center gap-1.5">
        <span>{selectedProfile.phone_number}</span>
        <span>·</span>
        <span>{selectedProfile.gender === 'MALE' ? 'Nam' : selectedProfile.gender === 'FEMALE' ? 'Nữ' : 'Khác'}</span>
        <span>·</span>
        <span>{selectedProfile.date_of_birth}</span>
      </p>
    </div>
  );

  // =========================================================================
  // GIAO DIỆN TẦNG 2: HUB TRUNG TÂM TIỆN ÍCH HỒ SƠ
  // =========================================================================
  if (activeSection === 'hub_menu') {
    const hubCards = [
      {
        id: 'health_records_detail' as HubSection,
        title: 'Hồ sơ sức khỏe',
        subtitle: 'Khám bệnh, Nhập viện, Khám sức khỏe',
        badge: '3 chuyên mục',
        icon: HeartPulse,
        gradient: 'from-blue-600 to-indigo-600',
        lightBg: 'bg-blue-50 text-blue-700',
      },
      {
        id: 'lab_results_detail' as HubSection,
        title: 'Kết quả cận lâm sàng',
        subtitle: 'Xét nghiệm máu, nước tiểu, vi sinh...',
        badge: 'Xét nghiệm',
        icon: Microscope,
        gradient: 'from-emerald-600 to-teal-600',
        lightBg: 'bg-emerald-50 text-emerald-700',
      },
      {
        id: 'pacs_detail' as HubSection,
        title: 'Hình chụp (PACS)',
        subtitle: 'Phim X-Quang, Siêu âm, CT Scanner, MRI',
        badge: 'Xem phim',
        icon: ImageIcon,
        gradient: 'from-purple-600 to-violet-600',
        lightBg: 'bg-purple-50 text-purple-700',
      },
      {
        id: 'appointments_detail' as HubSection,
        title: 'Phiếu đăng ký khám',
        subtitle: 'Lịch hẹn, số thứ tự khám tại viện',
        badge: 'Lịch hẹn',
        icon: ClipboardList,
        gradient: 'from-amber-500 to-orange-600',
        lightBg: 'bg-amber-50 text-amber-700',
      },
      {
        id: 'profile_info_detail' as HubSection,
        title: 'Thông tin hồ sơ',
        subtitle: 'Thẻ BHYT, CCCD, Tiền sử bệnh án & Dị ứng',
        badge: 'Hành chính',
        icon: UserCheck,
        gradient: 'from-cyan-600 to-blue-600',
        lightBg: 'bg-cyan-50 text-cyan-700',
      },
    ];

    return (
      <section className="space-y-4 pb-12">
        <ProfileSummaryHeader />

        <div className="pt-2">
          <h2 className="text-sm font-extrabold text-slate-900 uppercase tracking-wider">
            Danh mục Tiện ích Y tế
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Chọn một mục bên dưới để tra cứu hồ sơ và dữ liệu khám bệnh
          </p>
        </div>

        <div className="grid gap-3 pt-1">
          {hubCards.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => handleOpenSection(card.id)}
                className="group flex w-full items-center justify-between gap-3.5 rounded-3xl border border-slate-200/90 bg-white p-4 shadow-sm hover:border-blue-500 hover:shadow-md transition-all duration-200 text-left"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div
                    className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${card.gradient} text-white shadow-md shadow-blue-500/10`}
                  >
                    <Icon size={24} strokeWidth={2} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="font-extrabold text-slate-900 group-hover:text-blue-700 transition-colors text-sm sm:text-base">
                        {card.title}
                      </h3>
                      <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${card.lightBg}`}>
                        {card.badge}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 truncate">{card.subtitle}</p>
                  </div>
                </div>

                <div className="shrink-0 text-slate-400 group-hover:text-blue-600 transition-colors">
                  <ChevronRight size={19} />
                </div>
              </button>
            );
          })}
        </div>
      </section>
    );
  }

  // =========================================================================
  // GIAO DIỆN TẦNG 3 - MỤC 1: HỒ SƠ SỨC KHỎE (3 TAB + LỌC NGÀY)
  // =========================================================================
  if (activeSection === 'health_records_detail') {
    return (
      <section className="space-y-4 pb-12">
        {/* Header tên hồ sơ bệnh nhân */}
        <div className="flex items-center justify-between">
          <h2 className="text-base font-black text-slate-900">Hồ sơ khám chữa bệnh</h2>
          <span className="text-xs font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-lg">
            {selectedProfile.full_name}
          </span>
        </div>

        {/* 3 Tab chính */}
        <div className="flex rounded-2xl bg-white p-1.5 shadow-sm border border-slate-200">
          {[
            { key: 'outpatient' as HealthRecordTab, label: 'Khám bệnh', icon: Stethoscope },
            { key: 'inpatient' as HealthRecordTab, label: 'Nhập viện', icon: Activity },
            { key: 'health_checkup' as HealthRecordTab, label: 'Khám sức khỏe', icon: HeartPulse },
          ].map((t) => {
            const Icon = t.icon;
            const active = healthRecordTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setHealthRecordTab(t.key)}
                className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl text-xs sm:text-sm font-bold transition-all duration-200 ${
                  active
                    ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-md shadow-blue-500/20'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                <Icon size={16} />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Bộ lọc thời gian: Từ ngày -> Đến ngày (Mặc định hôm nay) */}
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
              <Filter size={14} className="text-blue-600" />
              <span>Lọc theo thời gian</span>
            </div>
            {(fromDate || toDate) && (
              <button
                type="button"
                onClick={() => {
                  setFromDate('');
                  setToDate('');
                }}
                className="text-[11px] font-bold text-blue-600 hover:underline"
              >
                Xem tất cả
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Từ ngày</label>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 focus:bg-white focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Đến ngày</label>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 focus:bg-white focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* =========================================================================
            CÁC SUB-TABS TRƯỢT NGANG KÉO QUA LẠI NẰM DƯỚI BỘ LỌC THỜI GIAN
            (Đã ẩn hoàn toàn thanh cuộn đen khi kéo)
           ========================================================================= */}
        {healthRecordTab === 'outpatient' && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-0.5 no-scrollbar scroll-smooth [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
            {[
              {
                id: 'prescriptions' as OutpatientSubTab,
                label: 'Đơn thuốc',
                icon: Pill,
                count: (healthRecordData?.outpatient_records || []).filter((i) => i.prescription !== null).length,
              },
              {
                id: 'orders' as OutpatientSubTab,
                label: 'Phiếu chỉ định',
                icon: Activity,
                count: (healthRecordData?.outpatient_records || []).filter((i) => i.service_orders.length > 0).length,
              },
              {
                id: 'certificates' as OutpatientSubTab,
                label: 'Chứng nhận',
                icon: FileBadge,
                count: (healthRecordData?.outpatient_records || []).filter((i) => i.certificate !== null).length,
              },
              {
                id: 'invoices' as OutpatientSubTab,
                label: 'Biên lai viện phí',
                icon: CreditCard,
                count: (healthRecordData?.outpatient_records || []).filter((i) => i.invoice !== null).length,
              },
            ].map((sub) => {
              const Icon = sub.icon;
              const active = outpatientSubTab === sub.id;
              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setOutpatientSubTab(sub.id)}
                  className={`flex shrink-0 items-center gap-1.5 px-3.5 py-2 rounded-2xl text-xs font-bold transition-all ${
                    active
                      ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Icon size={14} className={active ? 'text-white' : 'text-blue-600'} />
                  <span>{sub.label}</span>
                  <span
                    className={`ml-0.5 rounded-full px-1.5 py-0.2 text-[10px] font-black ${
                      active ? 'bg-white/25 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {sub.count}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {healthRecordTab === 'inpatient' && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-0.5 no-scrollbar scroll-smooth [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
            {[
              {
                id: 'records' as InpatientSubTab,
                label: 'Diễn tiến bệnh',
                icon: Activity,
                count: (healthRecordData?.inpatient_records || []).filter((i) => i.admission_reason || i.treatment_summary).length,
              },
              {
                id: 'treatments' as InpatientSubTab,
                label: 'Kết quả điều trị',
                icon: CheckCircle2,
                count: (healthRecordData?.inpatient_records || []).filter((i) => i.diagnosis_discharge).length,
              },
              {
                id: 'discharge' as InpatientSubTab,
                label: 'Giấy ra viện',
                icon: FileBadge,
                count: (healthRecordData?.inpatient_records || []).filter((i) => i.discharge_certificate !== null).length,
              },
              {
                id: 'invoices' as InpatientSubTab,
                label: 'Quyết toán viện phí',
                icon: CreditCard,
                count: (healthRecordData?.inpatient_records || []).filter((i) => i.invoice !== null).length,
              },
            ].map((sub) => {
              const Icon = sub.icon;
              const active = inpatientSubTab === sub.id;
              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setInpatientSubTab(sub.id)}
                  className={`flex shrink-0 items-center gap-1.5 px-3.5 py-2 rounded-2xl text-xs font-bold transition-all ${
                    active
                      ? 'bg-purple-600 text-white shadow-md shadow-purple-500/20'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Icon size={14} className={active ? 'text-white' : 'text-purple-600'} />
                  <span>{sub.label}</span>
                  <span
                    className={`ml-0.5 rounded-full px-1.5 py-0.2 text-[10px] font-black ${
                      active ? 'bg-white/25 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {sub.count}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {healthRecordTab === 'health_checkup' && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-0.5 no-scrollbar scroll-smooth [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
            {[
              {
                id: 'package' as CheckupSubTab,
                label: 'Dịch vụ chuyên khoa',
                icon: Activity,
                count: (healthRecordData?.checkup_records || []).filter((c) => c.services.length > 0).length,
              },
              {
                id: 'rating' as CheckupSubTab,
                label: 'Xếp loại sức khỏe',
                icon: HeartPulse,
                count: (healthRecordData?.checkup_records || []).filter((c) => c.health_rating !== null).length,
              },
              {
                id: 'conclusion' as CheckupSubTab,
                label: 'Kết luận bác sĩ',
                icon: FileBadge,
                count: (healthRecordData?.checkup_records || []).filter((c) => Boolean(c.conclusion)).length,
              },
              {
                id: 'invoices' as CheckupSubTab,
                label: 'Biên lai',
                icon: CreditCard,
                count: (healthRecordData?.checkup_records || []).filter((c) => c.invoice !== null).length,
              },
            ].map((sub) => {
              const Icon = sub.icon;
              const active = checkupSubTab === sub.id;
              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setCheckupSubTab(sub.id)}
                  className={`flex shrink-0 items-center gap-1.5 px-3.5 py-2 rounded-2xl text-xs font-bold transition-all ${
                    active
                      ? 'bg-emerald-600 text-white shadow-md shadow-emerald-500/20'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Icon size={14} className={active ? 'text-white' : 'text-emerald-600'} />
                  <span>{sub.label}</span>
                  <span
                    className={`ml-0.5 rounded-full px-1.5 py-0.2 text-[10px] font-black ${
                      active ? 'bg-white/25 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {sub.count}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {loadingHealthRecords && <LoadingState />}

        {/* NỘI DUNG TAB 1: KHÁM BỆNH */}
        {!loadingHealthRecords && healthRecordTab === 'outpatient' && (() => {
          // Sắp xếp giảm dần theo thời gian: từ gần nhất đến xa nhất
          const sorted = [...(healthRecordData?.outpatient_records || [])].sort((a, b) => {
            const tA = a.visit_date ? new Date(a.visit_date).getTime() : 0;
            const tB = b.visit_date ? new Date(b.visit_date).getTime() : 0;
            return tB - tA;
          });

          // Lọc theo sub-tab người dùng đang chọn
          const filtered = sorted.filter((item) => {
            if (outpatientSubTab === 'prescriptions') return item.prescription !== null;
            if (outpatientSubTab === 'orders') return item.service_orders.length > 0;
            if (outpatientSubTab === 'certificates') return item.certificate !== null;
            if (outpatientSubTab === 'invoices') return item.invoice !== null;
            return true;
          });

          if (filtered.length === 0) {
            return (
              <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-7 text-center space-y-3">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
                  <Calendar size={24} />
                </div>
                <div>
                  <h4 className="font-extrabold text-slate-800 text-sm">
                    {`Chưa có ${
                      outpatientSubTab === 'prescriptions'
                        ? 'đơn thuốc'
                        : outpatientSubTab === 'orders'
                        ? 'phiếu chỉ định'
                        : outpatientSubTab === 'certificates'
                        ? 'giấy chứng nhận'
                        : 'biên lai viện phí'
                    } trong khoảng thời gian này`}
                  </h4>
                  <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                    Bạn có thể chọn &quot;Xem tất cả&quot; ở bộ lọc thời gian để xem các lần khám trước đó.
                  </p>
                </div>
                {(fromDate || toDate) && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setFromDate('');
                        setToDate('');
                      }}
                      className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-bold text-white shadow-sm"
                    >
                      Xem tất cả thời gian
                    </button>
                  </div>
                )}
              </div>
            );
          }

          return (
            <div className="space-y-4">
              {filtered.map((item) => (
                <div
                  key={item.visit_id}
                  className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
                >
                  {/* Tiêu đề đợt khám */}
                  <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-black text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md">
                          {item.visit_code}
                        </span>
                        <span className="text-xs font-semibold text-slate-500">
                          {formatFacilityDateTime(item.visit_date, facilityTimezone)}
                        </span>
                      </div>
                      <h4 className="mt-1 font-extrabold text-slate-900 text-sm">
                        {item.department_name}
                      </h4>
                      {item.doctor_name && (
                        <p className="text-xs text-slate-500 mt-0.5">Bác sĩ: {item.doctor_name}</p>
                      )}
                    </div>
                    {item.icd10_code && (
                      <span className="rounded-lg bg-emerald-50 px-2 py-1 text-[11px] font-bold text-emerald-700 border border-emerald-200">
                        ICD: {item.icd10_code}
                      </span>
                    )}
                  </div>

                  {/* Chẩn đoán */}
                  {item.diagnosis && (
                    <div className="rounded-2xl bg-slate-50 p-3 text-xs">
                      <span className="font-bold text-slate-700">Chẩn đoán: </span>
                      <span className="text-slate-900">{item.diagnosis}</span>
                    </div>
                  )}

                  {/* CÁC MỤC CHI TIẾT THEO SUB-TAB ĐANG CHỌN */}
                  <div className="space-y-3 pt-1">
                    {/* 1. ĐƠN THUỐC */}
                    {outpatientSubTab === 'prescriptions' && item.prescription && (
                      <div className="rounded-2xl border border-blue-100 bg-blue-50/40 p-3.5 space-y-2">
                        <div className="flex items-center gap-2 text-xs font-extrabold text-blue-900">
                          <Pill size={16} className="text-blue-600" />
                          <span>Đơn thuốc ({item.prescription.items.length} loại)</span>
                        </div>
                        <div className="divide-y divide-blue-100/80">
                          {item.prescription.items.map((med, idx) => (
                            <div key={med.id} className="py-2 first:pt-1 last:pb-0 text-xs">
                              <div className="flex items-center justify-between font-bold text-slate-900">
                                <span>
                                  {idx + 1}. {med.drug_name} ({med.dosage})
                                </span>
                                <span className="text-blue-700">
                                  {med.quantity} {med.unit}
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-600 mt-0.5 italic">
                                Cách dùng: {med.usage_instructions}
                              </p>
                            </div>
                          ))}
                        </div>
                        {item.prescription.doctor_advice && (
                          <p className="text-[11px] text-blue-800 pt-1 border-t border-blue-100 font-medium">
                            Lời dặn: {item.prescription.doctor_advice}
                          </p>
                        )}
                      </div>
                    )}

                    {/* 2. PHIẾU CHỈ ĐỊNH CẬN LÂM SÀNG */}
                    {outpatientSubTab === 'orders' && item.service_orders.length > 0 && (
                      <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-2">
                        <div className="flex items-center gap-2 text-xs font-extrabold text-slate-900">
                          <ClipboardList size={16} className="text-slate-700" />
                          <span>Phiếu chỉ định cận lâm sàng ({item.service_orders.length})</span>
                        </div>
                        <div className="grid gap-1.5">
                          {item.service_orders.map((so) => (
                            <div
                              key={so.id}
                              className="flex items-center justify-between rounded-xl bg-white p-2 text-xs border border-slate-200/60"
                            >
                              <div className="min-w-0">
                                <p className="font-semibold text-slate-800">{so.service_name}</p>
                                <p className="text-[11px] text-slate-500">
                                  {so.service_point_name} {so.room_number ? `(${so.room_number})` : ''}
                                </p>
                              </div>
                              <span
                                className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold ${
                                  so.status === 'COMPLETED'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-amber-50 text-amber-700'
                                }`}
                              >
                                {so.status === 'COMPLETED' ? 'Đã có kết quả' : 'Đang xử lý'}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* 3. CHỨNG NHẬN / KẾT LUẬN */}
                    {outpatientSubTab === 'certificates' && item.certificate && (
                      <div className="rounded-2xl border border-indigo-100 bg-indigo-50/40 p-3.5 space-y-1.5 text-xs">
                        <div className="flex items-center gap-2 font-extrabold text-indigo-900">
                          <FileBadge size={16} className="text-indigo-600" />
                          <span>Giấy chứng nhận / Kết luận khám</span>
                        </div>
                        <p className="text-slate-800">
                          <span className="font-semibold">Kết luận: </span>
                          {item.certificate.conclusion_text}
                        </p>
                        {item.certificate.doctor_recommendation && (
                          <p className="text-slate-600 italic">
                            <span className="font-semibold">Khuyến nghị: </span>
                            {item.certificate.doctor_recommendation}
                          </p>
                        )}
                        <span className="inline-block text-[10px] font-bold text-indigo-700 bg-indigo-100 px-2 py-0.5 rounded">
                          Loại: {item.certificate.certificate_type || 'Chứng nhận khám bệnh'}
                        </span>
                      </div>
                    )}

                    {/* 4. BIÊN LAI VIỆN PHÍ */}
                    {outpatientSubTab === 'invoices' && item.invoice && (
                      <div className="flex items-center justify-between rounded-2xl border border-emerald-100 bg-emerald-50/50 p-3.5 text-xs">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white font-bold">
                            <CreditCard size={18} />
                          </div>
                          <div>
                            <p className="font-bold text-slate-900">Biên lai: {item.invoice.invoice_code}</p>
                            <p className="text-[11px] text-slate-500">
                              Hình thức: {item.invoice.payment_method || 'VNPAY'}
                            </p>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="font-black text-emerald-700 text-sm">
                            {Number(item.invoice.total_amount).toLocaleString('vi-VN')} đ
                          </p>
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                            Đã thanh toán
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          );
        })()}

        {/* NỘI DUNG TAB 2: NHẬP VIỆN */}
        {!loadingHealthRecords && healthRecordTab === 'inpatient' && (() => {
          // Sắp xếp giảm dần theo ngày nhập viện: mới nhất trước
          const sorted = [...(healthRecordData?.inpatient_records || [])].sort((a, b) => {
            const tA = a.admission_date ? new Date(a.admission_date).getTime() : 0;
            const tB = b.admission_date ? new Date(b.admission_date).getTime() : 0;
            return tB - tA;
          });

          const filtered = sorted.filter((inp) => {
            if (inpatientSubTab === 'records') return Boolean(inp.admission_reason || inp.treatment_summary);
            if (inpatientSubTab === 'treatments') return Boolean(inp.diagnosis_discharge);
            if (inpatientSubTab === 'discharge') return inp.discharge_certificate !== null;
            if (inpatientSubTab === 'invoices') return inp.invoice !== null;
            return true;
          });

          if (filtered.length === 0) {
            return (
              <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-7 text-center space-y-3">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-purple-50 text-purple-600">
                  <Activity size={24} />
                </div>
                <div>
                  <h4 className="font-extrabold text-slate-800 text-sm">
                    {`Chưa có ${
                      inpatientSubTab === 'records'
                        ? 'hồ sơ diễn tiến'
                        : inpatientSubTab === 'treatments'
                        ? 'kết quả điều trị'
                        : inpatientSubTab === 'discharge'
                        ? 'giấy ra viện'
                        : 'quyết toán viện phí'
                    } trong khoảng thời gian này`}
                  </h4>
                </div>
                {(fromDate || toDate) && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setFromDate('');
                        setToDate('');
                      }}
                      className="px-3.5 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-xs font-bold text-white shadow-sm"
                    >
                      Xem tất cả thời gian
                    </button>
                  </div>
                )}
              </div>
            );
          }

          return (
            <div className="space-y-4">
              {filtered.map((inp) => (
                <div
                  key={inp.visit_id}
                  className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
                >
                  <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-black text-purple-700 bg-purple-50 px-2 py-0.5 rounded-md">
                          {inp.visit_code}
                        </span>
                        <span className="rounded-full bg-purple-100 px-2 py-0.5 text-[10px] font-bold text-purple-800">
                          Nội trú ({inp.admission_days} ngày)
                        </span>
                      </div>
                      <h4 className="mt-1 font-extrabold text-slate-900 text-sm">
                        {inp.department_name}
                      </h4>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Nhập viện: {formatFacilityDateTime(inp.admission_date, facilityTimezone)}
                        {inp.discharge_date && (
                          <> · Ra viện: {formatFacilityDateTime(inp.discharge_date, facilityTimezone)}</>
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2 text-xs">
                    {inpatientSubTab === 'records' && (
                      <>
                        <div className="rounded-2xl bg-slate-50 p-3">
                          <p className="font-bold text-slate-700">Lý do nhập viện:</p>
                          <p className="text-slate-900 mt-0.5">{inp.admission_reason}</p>
                        </div>
                        <div className="rounded-2xl bg-purple-50/50 p-3 border border-purple-100">
                          <p className="font-bold text-purple-900">Diễn tiến & Điều trị:</p>
                          <p className="text-slate-800 mt-0.5">{inp.treatment_summary}</p>
                        </div>
                      </>
                    )}

                    {inpatientSubTab === 'treatments' && inp.diagnosis_discharge && (
                      <div className="rounded-2xl bg-emerald-50/50 p-3 border border-emerald-100">
                        <p className="font-bold text-emerald-900">Chẩn đoán xuất viện & Kết quả:</p>
                        <p className="text-slate-800 mt-0.5">{inp.diagnosis_discharge}</p>
                      </div>
                    )}

                    {inpatientSubTab === 'discharge' && inp.discharge_certificate && (
                      <div className="rounded-2xl border border-slate-200 p-3 text-xs space-y-1">
                        <div className="flex items-center gap-2 font-bold text-slate-900">
                          <FileBadge size={15} className="text-purple-600" />
                          <span>Giấy ra viện</span>
                        </div>
                        <p className="text-slate-700">{inp.discharge_certificate.conclusion_text}</p>
                        {inp.discharge_certificate.doctor_recommendation && (
                          <p className="text-slate-500 italic">
                            Dặn dò: {inp.discharge_certificate.doctor_recommendation}
                          </p>
                        )}
                      </div>
                    )}

                    {inpatientSubTab === 'invoices' && inp.invoice && (
                      <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
                        <div>
                          <p className="font-bold text-slate-900">Quyết toán viện phí nội trú</p>
                          <p className="text-[11px] text-slate-500">Mã: {inp.invoice.invoice_code}</p>
                        </div>
                        <div className="text-right">
                          <p className="font-black text-slate-900 text-sm">
                            {Number(inp.invoice.total_amount).toLocaleString('vi-VN')} đ
                          </p>
                          <span className="text-[10px] font-bold text-emerald-700">Đã thanh toán</span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          );
        })()}

        {/* NỘI DUNG TAB 3: KHÁM SỨC KHỎE */}
        {!loadingHealthRecords && healthRecordTab === 'health_checkup' && (() => {
          // Sắp xếp giảm dần theo ngày khám: mới nhất trước
          const sorted = [...(healthRecordData?.checkup_records || [])].sort((a, b) => {
            const tA = a.checkup_date ? new Date(a.checkup_date).getTime() : 0;
            const tB = b.checkup_date ? new Date(b.checkup_date).getTime() : 0;
            return tB - tA;
          });

          const filtered = sorted.filter((chk) => {
            if (checkupSubTab === 'package') return chk.services.length > 0;
            if (checkupSubTab === 'rating') return chk.health_rating !== null;
            if (checkupSubTab === 'conclusion') return Boolean(chk.conclusion || chk.doctor_recommendations);
            if (checkupSubTab === 'invoices') return chk.invoice !== null;
            return true;
          });

          if (filtered.length === 0) {
            return (
              <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-7 text-center space-y-3">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
                  <HeartPulse size={24} />
                </div>
                <div>
                  <h4 className="font-extrabold text-slate-800 text-sm">
                    {`Chưa có ${
                      checkupSubTab === 'package'
                        ? 'dịch vụ chuyên khoa'
                        : checkupSubTab === 'rating'
                        ? 'kết quả xếp loại'
                        : checkupSubTab === 'conclusion'
                        ? 'kết luận bác sĩ'
                        : 'biên lai thanh toán'
                    } trong khoảng thời gian này`}
                  </h4>
                </div>
                {(fromDate || toDate) && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setFromDate('');
                        setToDate('');
                      }}
                      className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-xs font-bold text-white shadow-sm"
                    >
                      Xem tất cả thời gian
                    </button>
                  </div>
                )}
              </div>
            );
          }

          return (
            <div className="space-y-4">
              {filtered.map((chk) => (
                <div
                  key={chk.visit_id}
                  className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
                >
                  <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-black text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md">
                          {chk.visit_code}
                        </span>
                        <span className="text-xs font-semibold text-slate-500">
                          {formatFacilityDate(chk.checkup_date, facilityTimezone)}
                        </span>
                      </div>
                      <h4 className="mt-1 font-extrabold text-slate-900 text-sm">
                        {chk.package_name}
                      </h4>
                    </div>

                    {/* Huy hiệu xếp loại sức khỏe */}
                    {checkupSubTab === 'rating' && chk.health_rating && (
                      <div className="rounded-2xl bg-emerald-500 px-3 py-1.5 text-white text-center shadow-md shadow-emerald-500/20">
                        <p className="text-[9px] font-bold uppercase tracking-wider">Xếp loại</p>
                        <p className="font-black text-xs">
                          {chk.health_rating.replace('LOAI_', 'Loại ')}
                        </p>
                      </div>
                    )}
                  </div>

                  {checkupSubTab === 'conclusion' && (
                    <div className="rounded-2xl bg-slate-50 p-3 text-xs space-y-1">
                      <p className="font-bold text-slate-900">Kết luận bác sĩ trưởng đoàn:</p>
                      <p className="text-slate-800">{chk.conclusion}</p>
                      {chk.doctor_recommendations && (
                        <p className="text-slate-600 italic pt-1 border-t border-slate-200/60">
                          Tư vấn sức khỏe: {chk.doctor_recommendations}
                        </p>
                      )}
                    </div>
                  )}

                  {checkupSubTab === 'package' && chk.services.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-xs font-bold text-slate-700">Các chuyên khoa đã khám:</p>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        {chk.services.map((s) => (
                          <div
                            key={s.id}
                            className="flex items-center gap-1.5 rounded-xl bg-slate-50 p-2 border border-slate-100"
                          >
                            <CheckCircle2 size={13} className="text-emerald-600 shrink-0" />
                            <span className="truncate text-slate-800 font-medium">{s.service_name}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {checkupSubTab === 'invoices' && chk.invoice && (
                    <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 p-3 text-xs">
                      <span className="font-semibold text-slate-600">Biên lai thanh toán gói:</span>
                      <span className="font-bold text-slate-900">
                        {Number(chk.invoice.total_amount).toLocaleString('vi-VN')} đ
                      </span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          );
        })()}
      </section>
    );
  }

  // =========================================================================
  // GIAO DIỆN TẦNG 3 - MỤC 2: KẾT QUẢ CẬN LÂM SÀNG (LAB RESULTS)
  // =========================================================================
  if (activeSection === 'lab_results_detail') {
    return (
      <section className="space-y-4 pb-12">
        <ProfileSummaryHeader />

        <div>
          <h2 className="text-base font-extrabold text-slate-900">Kết quả Xét nghiệm</h2>
          <p className="text-xs text-slate-500">Bảng theo dõi các chỉ số sinh hóa, huyết học, nước tiểu</p>
        </div>

        {loadingLab && <LoadingState />}

        {!loadingLab && labResults.length === 0 && (
          <div className="surface-card p-6 text-center space-y-2">
            <Microscope size={36} className="mx-auto text-slate-300" />
            <p className="text-sm font-semibold text-slate-700">Chưa có kết quả xét nghiệm</p>
            <p className="text-xs text-slate-500">Chưa ghi nhận kết quả cận lâm sàng nào cho hồ sơ này.</p>
          </div>
        )}

        {!loadingLab && labResults.length > 0 && (
          <div className="space-y-3">
            {labResults.map((item) => (
              <div
                key={item.id}
                className="surface-card p-4 space-y-3 transition hover:border-slate-300 hover:shadow-sm"
              >
                {/* Header xét nghiệm */}
                <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700 border border-emerald-100">
                      <Microscope size={20} />
                    </div>
                    <div className="min-w-0">
                      <h4 className="font-bold text-slate-900 text-sm truncate">{item.test_name}</h4>
                      <p className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5">
                        <span className="font-mono font-semibold text-blue-700">{item.visit_code}</span>
                        <span>·</span>
                        <span>{formatFacilityDateTime(item.recorded_at, facilityTimezone)}</span>
                      </p>
                    </div>
                  </div>

                  <div>
                    {item.is_abnormal ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700 border border-rose-200">
                        Bất thường
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 border border-emerald-200">
                        Bình thường
                      </span>
                    )}
                  </div>
                </div>

                {/* Khung chỉ số và khoảng tham chiếu */}
                {item.test_value && (
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-2xl bg-slate-50 p-2.5 border border-slate-100">
                      <p className="text-[10px] font-bold text-slate-400 uppercase">Chỉ số đo được</p>
                      <p className={`mt-0.5 text-base font-black ${item.is_abnormal ? 'text-rose-600' : 'text-emerald-700'}`}>
                        {item.test_value} <span className="text-xs font-normal text-slate-600">{item.unit}</span>
                      </p>
                    </div>

                    <div className="rounded-2xl bg-slate-50 p-2.5 border border-slate-100">
                      <p className="text-[10px] font-bold text-slate-400 uppercase">Khoảng chuẩn (Ref)</p>
                      <p className="mt-0.5 text-xs font-bold text-slate-800">
                        {item.reference_range || 'Bình thường'}
                      </p>
                    </div>
                  </div>
                )}

                {item.result_content && (
                  <div className="rounded-2xl bg-blue-50/50 p-3 text-xs border border-blue-100/60 text-slate-700">
                    <span className="font-bold text-blue-950">Ghi chú & Đánh giá: </span>
                    <span>{item.result_content}</span>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    );
  }

  // =========================================================================
  // GIAO DIỆN TẦNG 3 - MỤC 3: HÌNH CHỤP PACS
  // =========================================================================
  if (activeSection === 'pacs_detail') {
    return (
      <section className="space-y-4 pb-12">
        <ProfileSummaryHeader />

        <div>
          <h2 className="text-base font-extrabold text-slate-900">Hình ảnh Chụp (PACS)</h2>
          <p className="text-xs text-slate-500">Phim X-Quang, Siêu âm, CT Scanner, MRI chẩn đoán hình ảnh</p>
        </div>

        {loadingPacs && <LoadingState />}

        {!loadingPacs && pacsList.length === 0 && (
          <div className="surface-card p-6 text-center space-y-2">
            <ImageIcon size={36} className="mx-auto text-slate-300" />
            <p className="text-sm font-semibold text-slate-700">Chưa có hình chụp PACS</p>
            <p className="text-xs text-slate-500">Chưa có kết quả chẩn đoán hình ảnh nào được lưu trữ.</p>
          </div>
        )}

        {!loadingPacs && pacsList.length > 0 && (
          <div className="space-y-3">
            {pacsList.map((item) => (
              <div
                key={item.id}
                className="surface-card p-4 space-y-3 transition hover:border-slate-300 hover:shadow-sm"
              >
                {/* Header hình chụp */}
                <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-purple-50 text-purple-700 border border-purple-100">
                      <ImageIcon size={20} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="rounded-md bg-purple-100 px-1.5 py-0.5 text-[10px] font-bold text-purple-800">
                          {item.modality}
                        </span>
                        <h4 className="font-bold text-slate-900 text-sm truncate">{item.service_name}</h4>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Vị trí: <strong className="text-slate-700">{item.body_part}</strong> · {formatFacilityDateTime(item.recorded_at, facilityTimezone)}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Danh sách ảnh chụp theo phong cách gallery */}
                {item.image_urls.length > 0 && (
                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    {item.image_urls.map((url, idx) => (
                      <div
                        key={idx}
                        onClick={() => setPreviewImage(url)}
                        className="group relative cursor-pointer overflow-hidden rounded-2xl border-2 border-slate-200 bg-black aspect-[4/3] flex items-center justify-center shadow-inner hover:border-blue-600 transition"
                      >
                        <img
                          src={url}
                          alt={item.service_name}
                          className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300 opacity-90 group-hover:opacity-100"
                        />
                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center text-white gap-1">
                          <Maximize2 size={22} />
                          <span className="text-[10px] font-bold">Xem phim to</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Kết luận hình ảnh */}
                <div className="rounded-2xl bg-purple-50/50 p-3 text-xs border border-purple-100/60">
                  <span className="font-bold text-purple-950">Mô tả & Kết luận hình ảnh: </span>
                  <span className="text-slate-800">{item.result_content}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Modal Phóng to xem ảnh PACS */}
        {previewImage && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 backdrop-blur-sm animate-fade-in"
            onClick={() => setPreviewImage(null)}
          >
            <div className="relative max-w-2xl max-h-[85vh] w-full flex items-center justify-center">
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                className="absolute -top-10 right-0 text-white hover:text-slate-300 transition"
                aria-label="Đóng"
              >
                <X size={26} />
              </button>
              <img
                src={previewImage}
                alt="Phóng to ảnh chụp PACS"
                className="max-h-[80vh] w-auto max-w-full rounded-2xl object-contain shadow-2xl border border-white/10"
              />
            </div>
          </div>
        )}
      </section>
    );
  }

  // =========================================================================
  // GIAO DIỆN TẦNG 3 - MỤC 4: PHIẾU ĐĂNG KÝ KHÁM
  // =========================================================================
  if (activeSection === 'appointments_detail') {
    return (
      <section className="space-y-4 pb-12">
        <ProfileSummaryHeader />

        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">Phiếu Đăng ký Khám</h2>
            <p className="text-xs text-slate-500">Các lịch hẹn khám và phiếu đăng ký của hồ sơ này</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('booking')}
            className="flex items-center gap-1 rounded-xl bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-100 transition-colors"
          >
            <Plus size={15} />
            <span>Đăng ký mới</span>
          </button>
        </div>

        {loadingAppts && <LoadingState />}

        {!loadingAppts && appointments.length === 0 && (
          <div className="surface-card p-6 text-center space-y-3">
            <ClipboardList size={36} className="mx-auto text-slate-300" />
            <p className="text-sm font-semibold text-slate-700">Chưa có phiếu khám nào</p>
            <p className="text-xs text-slate-500">Bạn chưa đăng ký lịch khám bệnh nào cho hồ sơ này.</p>
            <button
              type="button"
              onClick={() => onNavigate('booking')}
              className="primary-button mx-auto"
            >
              <Plus size={16} />
              <span>Đặt lịch khám ngay</span>
            </button>
          </div>
        )}

        {!loadingAppts && appointments.length > 0 && (
          <div className="space-y-3">
            {appointments.map((a) => {
              const isUsed = a.status === 'CHECKED_IN';
              const isExpired = a.status === 'EXPIRED';
              const isPending = a.status === 'CONFIRMED' || a.status === 'SCHEDULED';

              return (
                <div
                  key={a.id}
                  className="surface-card p-4 space-y-3 transition hover:border-slate-300 hover:shadow-sm"
                >
                  {/* Header phiếu: Mã phiếu & Trạng thái */}
                  <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-blue-700 border border-blue-100">
                        <Stethoscope size={20} />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-black text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-100">
                            {a.appointment_code}
                          </span>
                        </div>
                        <h4 className="mt-1 font-bold text-slate-900 text-sm truncate">
                          {a.package_name || 'Khám chuyên khoa theo yêu cầu'}
                        </h4>
                      </div>
                    </div>

                    <div>
                      {isUsed && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-black text-emerald-800 border border-emerald-200">
                          <CheckCircle2 size={13} />
                          Đã sử dụng
                        </span>
                      )}
                      {isExpired && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600 border border-slate-200">
                          <X size={13} />
                          Hết hạn
                        </span>
                      )}
                      {isPending && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2.5 py-1 text-[11px] font-bold text-blue-900 border border-blue-200">
                          Chờ khám
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Chi tiết Bác sĩ, Phòng khám, Giờ hẹn */}
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-2xl bg-slate-50 p-2.5 border border-slate-100">
                      <p className="text-[10px] font-bold text-slate-400 uppercase">Bác sĩ phụ trách</p>
                      <p className="mt-0.5 font-bold text-slate-800 truncate flex items-center gap-1">
                        <Stethoscope size={13} className="text-blue-600 shrink-0" />
                        <span>{a.doctor_name || 'Bác sĩ chuyên khoa'}</span>
                      </p>
                      {a.room_name && (
                        <p className="text-[10px] text-slate-500 mt-0.5 truncate">
                          Phòng: {a.room_name} ({a.room_number})
                        </p>
                      )}
                    </div>

                    <div className="rounded-2xl bg-slate-50 p-2.5 border border-slate-100">
                      <p className="text-[10px] font-bold text-slate-400 uppercase">Thời gian hẹn</p>
                      <p className="mt-0.5 font-bold text-slate-800 truncate flex items-center gap-1">
                        <Calendar size={13} className="text-blue-600 shrink-0" />
                        <span>{formatFacilityDateTime(a.appointment_time, facilityTimezone)}</span>
                      </p>
                      <p className="text-[10px] text-slate-500 mt-0.5 truncate">
                        Người khám: {selectedProfile.full_name}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    );
  }

  // =========================================================================
  // GIAO DIỆN TẦNG 3 - MỤC 5: THÔNG TIN HỒ SƠ & TIỀN SỬ BỆNH LÝ
  // =========================================================================
  if (activeSection === 'profile_info_detail') {
    return (
      <section className="space-y-4 pb-12">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-black text-slate-900">Thông tin hồ sơ & Tiền sử bệnh</h2>
          <span className="text-xs font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-lg">
            {selectedProfile.full_name}
          </span>
        </div>

        {loadingMedHistory && <LoadingState />}

        {!loadingMedHistory && (
          <div className="space-y-4">
            {/* Thẻ hành chính & BHYT */}
            <div className="rounded-3xl border border-blue-200 bg-gradient-to-br from-blue-700 via-indigo-700 to-indigo-900 p-5 text-white shadow-lg space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs uppercase font-extrabold tracking-wider text-blue-200">
                  Thẻ Bệnh Nhân Điện Tử
                </span>
                <span className="font-mono text-xs font-black bg-white/20 px-2 py-0.5 rounded">
                  {selectedProfile.patient_code}
                </span>
              </div>
              <div>
                <h3 className="text-lg font-black">{selectedProfile.full_name}</h3>
                <p className="text-xs text-blue-100 mt-0.5">
                  Ngày sinh: {selectedProfile.date_of_birth} · {selectedProfile.gender === 'MALE' ? 'Nam' : 'Nữ'}
                </p>
              </div>
              <div className="pt-2 border-t border-white/15 flex items-center justify-between text-xs">
                <div>
                  <p className="text-[10px] text-blue-200">Số BHYT</p>
                  <p className="font-mono font-bold">
                    {medHistory?.insurance_number || 'DN479012345678'}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[10px] text-blue-200">Nhóm máu</p>
                  <p className="font-bold">{medHistory?.blood_type || 'O+'}</p>
                </div>
              </div>
            </div>

            {/* Chi tiết thông tin cá nhân */}
            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm space-y-3 text-xs">
              <h4 className="font-black text-slate-900 text-sm border-b border-slate-100 pb-2">
                Thông tin hành chính
              </h4>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-slate-400">Số điện thoại</p>
                  <p className="font-bold text-slate-800 mt-0.5">{selectedProfile.phone_number}</p>
                </div>
                <div>
                  <p className="text-slate-400">Số CCCD / Định danh</p>
                  <p className="font-bold text-slate-800 mt-0.5">
                    {selectedProfile.id_card_number || 'Chưa cập nhật'}
                  </p>
                </div>
                <div>
                  <p className="text-slate-400">Quốc tịch</p>
                  <p className="font-bold text-slate-800 mt-0.5">
                    {selectedProfile.country || 'Việt Nam'}
                  </p>
                </div>
                <div>
                  <p className="text-slate-400">Email</p>
                  <p className="font-bold text-slate-800 mt-0.5">
                    {selectedProfile.email || 'Chưa cập nhật'}
                  </p>
                </div>
              </div>
              <div>
                <p className="text-slate-400">Địa chỉ</p>
                <p className="font-bold text-slate-800 mt-0.5">
                  {selectedProfile.address || 'Chưa cập nhật'}
                </p>
              </div>
            </div>

            {/* Tiền sử bệnh án (HOSOBENHAN) */}
            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm space-y-3 text-xs">
              <h4 className="font-black text-slate-900 text-sm border-b border-slate-100 pb-2">
                Tiền sử Bệnh án & Dị ứng
              </h4>
              <div className="space-y-2.5">
                <div className="rounded-2xl bg-slate-50 p-3">
                  <p className="font-bold text-slate-700">Tiền sử bệnh bản thân:</p>
                  <p className="text-slate-800 mt-0.5">
                    {medHistory?.medical_history || 'Chưa ghi nhận'}
                  </p>
                </div>

                <div className="rounded-2xl bg-slate-50 p-3">
                  <p className="font-bold text-slate-700">Tiền sử bệnh gia đình:</p>
                  <p className="text-slate-800 mt-0.5">
                    {medHistory?.family_history || 'Chưa ghi nhận'}
                  </p>
                </div>

                <div className="rounded-2xl bg-rose-50/60 p-3 border border-rose-100">
                  <p className="font-bold text-rose-800">Dị ứng thuốc & Thực phẩm:</p>
                  <p className="text-rose-900 mt-0.5 font-medium">
                    {medHistory?.allergies || 'Chưa phát hiện dị ứng'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>
    );
  }

  return null;
}
