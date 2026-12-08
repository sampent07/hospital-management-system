import React, { useState, useEffect, useRef } from 'react';
import {
  UserCircle,
  Layers,
  Sparkles,
  Activity,
  ChevronRight,
  RotateCw,
  X,
  CheckCircle2,
  LogOut,
  FileText,
  CalendarClock,
  Bell,
  BellRing,
  CheckCheck,
  AlertTriangle,
  FileCheck2,
  Stethoscope,
  Building2,
  ShieldCheck,
  CalendarCheck,
  History,
  Receipt
} from 'lucide-react';
import { PackageAdvisor } from './pages/PackageAdvisor';
import { Login } from './pages/Login';
import { RouteDecisionModal } from './components/RouteDecisionModal';
import { RegisteredPackagesView } from './components/RegisteredPackagesView';
import { PatientProfileView } from './components/PatientProfileView';
import { MedicalResultsView } from './components/MedicalResultsView';
import { FollowUpAppointmentsView, defaultFollowUpAppointments } from './components/FollowUpAppointmentsView';
import { DoctorsListView } from './components/DoctorsListView';
import { PersonalCompanyView } from './components/PersonalCompanyView';
import { CorporateProfileView } from './components/CorporateProfileView';
import { CorporateAdminView } from './components/CorporateAdminView';
import { CorporateBatchesView } from './components/CorporateBatchesView';
import { CorporateHistoryView } from './components/CorporateHistoryView';
import { CorporateInvoicesView } from './components/CorporateInvoicesView';
import { buildRouteForBooking } from './utils/routeGenerator';
import {
  addCorporateBooking,
  completeSplitCorporateBatch,
  createSplitCorporateBatch,
  deleteSplitCorporateBatch,
  getCompanyMemberships,
  getCorporateBatches,
  getCorporateBookings,
  getCorporateNotifications,
  requestSplitBatchHeadcountUpdate,
  saveCorporateNotifications,
  submitSplitBatchToAdmin,
  toggleSplitBatchLock
} from './utils/corporateStore';
import {
  releaseDoctorBookedSlot,
  reserveDoctorBookedSlot
} from './utils/doctorSchedule';
import {
  PatientUser,
  Route,
  BookingAppointment,
  CorporateExamBatch,
  PatientProfile,
  PatientNotificationItem,
  DoctorFollowUpAppointment,
  DoctorItem,
  MedicalExamRecord
} from './types';
import { allMockExamRecords, defaultPatientProfilesList } from './utils/mockImagingData';
import {
  getUserBookings,
  getUserExamRecords,
  getUserFollowUps,
  getUserNotifications,
  getUserProfiles,
  saveUserBookings,
  saveUserFollowUps,
  saveUserNotifications,
  saveUserProfiles
} from './utils/patientAccountStore';

export const pastCompletedBooking: BookingAppointment = {
  packageId: 'pkg-digestive-general',
  packageName: 'Gói Khám Tổng Quát Định Kỳ & Chuyên Sâu Tiêu Hóa',
  targetType: 'INDIVIDUAL',
  examMode: 'PACKAGE',
  totalPrice: 2450000,
  facilityId: 'CS1',
  facilityName: 'Bệnh viện Đa Khoa Smart OPD (Cơ sở 1 - Quận 5)',
  facilityAddress: 'Số 215 Hồng Bàng, Phường 11, Quận 5, TP. Hồ Chí Minh',
  appointmentDate: '2026-10-15',
  timeSlot: '07:30 - 10:30',
  contactName: 'Lê Văn Hùng',
  contactPhone: '0909 123 456',
  relationship: 'SELF',
  relationshipLabel: 'Bản thân',
  profileId: 'prof-self',
  patientAge: 38,
  patientGender: 'Nam',
  insuranceCardNumber: 'DN 4 79 20261111',
  medicalHistory: 'Tăng huyết áp; Đau dạ dày / Tiêu hóa',
  bookingCode: 'DK-20261015-88',
  status: 'COMPLETED',
  paymentStatus: 'PAID_QR',
  paymentMethod: 'VIETQR',
  paidAt: '2026-10-15T07:15:00Z',
  resultRecordCode: 'HSBA-20261015-88',
  notes: 'Đã hoàn tất 8/8 dịch vụ. Bác sĩ kết luận viêm trợt hang vị HP (+) và kê đơn thuốc 14 ngày.'
};

export const dadCompletedBooking: BookingAppointment = {
  packageId: 'pkg-senior-comprehensive',
  packageName: 'Gói Khám Chuyên Sâu Tim Mạch & Cơ Xương Khớp',
  targetType: 'INDIVIDUAL',
  examMode: 'PACKAGE',
  totalPrice: 3100000,
  facilityId: 'CS1',
  facilityName: 'Bệnh viện Đa Khoa Smart OPD (Cơ sở 1 - Quận 5)',
  facilityAddress: 'Số 215 Hồng Bàng, Phường 11, Quận 5, TP. Hồ Chí Minh',
  appointmentDate: '2026-08-10',
  timeSlot: '08:00 - 11:00',
  contactName: 'Lê Văn Ba',
  contactPhone: '0913 888 999',
  relationship: 'FATHER',
  relationshipLabel: 'Ba',
  profileId: 'prof-dad',
  patientAge: 68,
  patientGender: 'Nam',
  insuranceCardNumber: 'HT 2 79 19580810',
  medicalHistory: 'Thoái hóa khớp gối hai bên, tăng huyết áp',
  bookingCode: 'DK-20260810-12',
  status: 'COMPLETED',
  paymentStatus: 'PAID_QR',
  paymentMethod: 'VIETQR',
  paidAt: '2026-08-10T07:45:00Z',
  resultRecordCode: 'HSBA-20260810-12',
  notes: 'Đã hoàn tất 6/6 dịch vụ. Bác sĩ kê đơn thuốc khớp và hẹn tái khám.'
};

export const momCompletedBooking: BookingAppointment = {
  packageId: 'pkg-female-general',
  packageName: 'Gói Khám Tầm Soát Đái Tháo Đường & Nội Tiết',
  targetType: 'INDIVIDUAL',
  examMode: 'PACKAGE',
  totalPrice: 2200000,
  facilityId: 'CS1',
  facilityName: 'Bệnh viện Đa Khoa Smart OPD (Cơ sở 1 - Quận 5)',
  facilityAddress: 'Số 215 Hồng Bàng, Phường 11, Quận 5, TP. Hồ Chí Minh',
  appointmentDate: '2026-09-05',
  timeSlot: '07:30 - 10:00',
  contactName: 'Trần Thị Mai',
  contactPhone: '0908 654 321',
  relationship: 'MOTHER',
  relationshipLabel: 'Mẹ',
  profileId: 'prof-mom',
  patientAge: 65,
  patientGender: 'Nữ',
  insuranceCardNumber: 'HT 2 79 19610520',
  medicalHistory: 'Đái tháo đường type 2, tuyến giáp',
  bookingCode: 'DK-20260905-34',
  status: 'COMPLETED',
  paymentStatus: 'PAID_QR',
  paymentMethod: 'VIETQR',
  paidAt: '2026-09-05T07:20:00Z',
  resultRecordCode: 'HSBA-20260905-34',
  notes: 'Đã hoàn tất 7/7 dịch vụ. Đạt mục tiêu kiểm soát đường huyết.'
};

export const defaultPatientNotifications: PatientNotificationItem[] = [
  {
    id: 'notif-hp-urgent',
    title: '🚨 Cảnh Báo Chỉ Số Vi Khuẩn HP (+)',
    message: 'Kết quả nội soi & xét nghiệm C14 ngày 15/10 cho thấy dương tính vi khuẩn HP dạ dày. Vui lòng tuân thủ phác đồ tiệt trừ HP 14 ngày của BSCKII Trần Hoàng Nam.',
    time: '10 phút trước',
    type: 'URGENT',
    targetTab: 'results',
    isRead: false,
    actionLabel: 'Xem Kết Quả & Đơn Thuốc'
  },
  {
    id: 'notif-followup-app',
    title: '📅 Nhắc Lịch Hẹn Tái Khám Ngày 30/10',
    message: 'Bạn có lịch tái khám chuyên khoa Tiêu Hóa vào 08:30 ngày 30/10/2026 tại Phòng 204 (Khoa Tiêu Hóa - Tầng 2). Bác sĩ phụ trách: BSCKII. Trần Hoàng Nam.',
    time: 'Hôm nay 08:00',
    type: 'APPOINTMENT',
    targetTab: 'appointments',
    isRead: false,
    actionLabel: 'Xem Chi Tiết Lịch Hẹn'
  },
  {
    id: 'notif-results-ready',
    title: '📋 Đã Cập Nhật 3 Phim Chụp Y Khoa PACS',
    message: 'Ảnh chụp X-Quang Ngực Thẳng KTS, Siêu Âm Ổ Bụng và Nội Soi Tiêu Hóa đã được đưa lên hệ thống PACS. Bác sĩ đã hoàn tất kết luận bệnh án.',
    time: 'Hôm qua 16:45',
    type: 'RESULT',
    targetTab: 'results',
    isRead: false,
    actionLabel: 'Xem Phim Chụp Y Khoa'
  },
  {
    id: 'notif-route-optimal',
    title: '⚡ Gợi Ý Lộ Trình Di Chuyển Thông Minh',
    message: 'Hệ thống AI vừa tính toán lộ trình khám giúp giảm 22% thời gian chờ tại các phòng khám đông bệnh nhân.',
    time: '2 ngày trước',
    type: 'ROUTE',
    targetTab: 'packages',
    isRead: true,
    actionLabel: 'Xem Lộ Trình Khám'
  }
];

export const App: React.FC = () => {
  const [currentUser, setCurrentUser] = useState<PatientUser | null>(() => {
    try {
      const saved = localStorage.getItem('smart_opd_patient_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  // Danh sách các hồ sơ bệnh nhân trong tài khoản (tách riêng hoàn toàn theo từng tài khoản)
  const [patientProfiles, setPatientProfiles] = useState<PatientProfile[]>(() =>
    getUserProfiles(currentUser, defaultPatientProfilesList)
  );

  // Hồ sơ bệnh nhân đang được chọn để xem kết quả khám
  const [selectedProfileIdForResults, setSelectedProfileIdForResults] = useState<string>(() => {
    const initial = getUserProfiles(currentUser, defaultPatientProfilesList);
    return (initial.find((p) => p.isDefault) || initial[0])?.id || 'prof-self';
  });

  // Hồ sơ bệnh nhân được chọn sẵn khi chuyển qua trang Đăng Ký Khám
  const [selectedProfileForAdvisor, setSelectedProfileForAdvisor] = useState<PatientProfile | null>(null);

  // Bác sĩ được chọn sẵn khi bệnh nhân bấm "Đặt Khám Bác Sĩ Này" hoặc chọn trong form đăng ký
  const [selectedDoctorForAdvisor, setSelectedDoctorForAdvisor] = useState<DoctorItem | null>(null);

  // Hồ sơ mặc định hiện tại
  const patientProfile = patientProfiles.find((p) => p.isDefault) || patientProfiles[0] || defaultPatientProfilesList[0];

  // Tab đang hoạt động cho Cá nhân & Doanh nghiệp
  const [activeTab, setActiveTab] = useState<
    | 'profile'
    | 'packages'
    | 'advisor'
    | 'doctors'
    | 'results'
    | 'appointments'
    | 'company'
    | 'corp-profile'
    | 'corp-batches'
    | 'corp-history'
    | 'corp-advisor'
    | 'corp-admin'
    | 'corp-invoices'
  >(() => (currentUser?.accountType === 'CORPORATE' ? 'corp-batches' : 'packages'));

  const isCorporateAccount = currentUser?.accountType === 'CORPORATE';

  const [membershipRefreshTick, setMembershipRefreshTick] = useState<number>(0);
  const [corporateBookings, setCorporateBookings] = useState<BookingAppointment[]>(() =>
    getCorporateBookings(currentUser?.companyId)
  );
  const [corporateBatches, setCorporateBatches] = useState<CorporateExamBatch[]>(() =>
    getCorporateBatches(currentUser?.companyId)
  );
  const [autoOpenSplitForBookingCode, setAutoOpenSplitForBookingCode] = useState<string | null>(null);
  const [corporateNotifications, setCorporateNotifications] = useState<PatientNotificationItem[]>(() =>
    getCorporateNotifications(currentUser?.companyId)
  );

  // Đồng bộ danh sách gói, đợt khám & thông báo doanh nghiệp khi đổi tài khoản doanh nghiệp
  useEffect(() => {
    if (currentUser?.accountType === 'CORPORATE') {
      setCorporateBookings(getCorporateBookings(currentUser.companyId));
      setCorporateBatches(getCorporateBatches(currentUser.companyId));
      setCorporateNotifications(getCorporateNotifications(currentUser.companyId));
    }
  }, [currentUser]);

  // Đồng bộ thông báo liên kết giữa Cá nhân <-> Doanh nghiệp (cùng tab và giữa nhiều tab trình duyệt)
  useEffect(() => {
    if (!currentUser) return;

    const syncNotifications = () => {
      if (currentUser.accountType === 'CORPORATE') {
        setCorporateNotifications(getCorporateNotifications(currentUser.companyId));
        setMembershipRefreshTick((t) => t + 1);
      } else {
        setNotifications(getUserNotifications(currentUser, defaultPatientNotifications));
      }
    };

    window.addEventListener('smart-opd-notifications-updated', syncNotifications);
    window.addEventListener('storage', syncNotifications);
    return () => {
      window.removeEventListener('smart-opd-notifications-updated', syncNotifications);
      window.removeEventListener('storage', syncNotifications);
    };
  }, [currentUser]);

  // Danh sách các gói khám / dịch vụ lẻ đã đăng ký thành công (tách riêng theo từng tài khoản)
  const [registeredBookings, setRegisteredBookings] = useState<BookingAppointment[]>(() =>
    getUserBookings(currentUser, [pastCompletedBooking, dadCompletedBooking, momCompletedBooking])
  );

  // Danh sách kết quả / lịch sử khám bệnh (chỉ tài khoản mẫu Lê Văn Hùng có sẵn dữ liệu demo, tài khoản khác trống ban đầu)
  const [examRecords, setExamRecords] = useState<MedicalExamRecord[]>(() =>
    getUserExamRecords(currentUser, allMockExamRecords)
  );

  // Gói khám đã chọn để xem chi tiết lộ trình di chuyển (null thì xem danh sách các gói)
  const [selectedBooking, setSelectedBooking] = useState<BookingAppointment | null>(null);

  // Lộ trình hiện tại tương ứng với gói đã đăng ký
  const [currentRoute, setCurrentRoute] = useState<Route | null>(null);
  const [proposedRoute, setProposedRoute] = useState<Route | null>(null);
  const [isRecalculating, setIsRecalculating] = useState<boolean>(false);
  const [toastNotice, setToastNotice] = useState<{ title: string; message: string } | null>(null);
  const [isSubmittingDecision, setIsSubmittingDecision] = useState<boolean>(false);

  // Danh sách thông báo cho bệnh nhân (tách riêng theo từng tài khoản)
  const [notifications, setNotifications] = useState<PatientNotificationItem[]>(() =>
    getUserNotifications(currentUser, defaultPatientNotifications)
  );

  const [isNotifDropdownOpen, setIsNotifDropdownOpen] = useState<boolean>(false);
  const notifDropdownRef = useRef<HTMLDivElement>(null);

  // Danh sách các lịch hẹn tái khám của bệnh nhân (tách riêng theo từng tài khoản)
  const [followUpAppointments, setFollowUpAppointments] = useState<DoctorFollowUpAppointment[]>(() =>
    getUserFollowUps(currentUser, defaultFollowUpAppointments)
  );

  // Đếm số lượng lịch hẹn tái khám sắp tới (status: 'UPCOMING')
  const upcomingFollowUpCount = followUpAppointments.filter((a) => a.status === 'UPCOMING').length;

  // Xử lý khi bệnh nhân hoặc nhân viên ghi nhận đã hoàn thành khám tái khám
  const handleCompleteAppointment = (appointmentId: string) => {
    const updated = followUpAppointments.map((apt) =>
      apt.id === appointmentId ? { ...apt, status: 'COMPLETED' as const } : apt
    );
    setFollowUpAppointments(updated);
    saveUserFollowUps(currentUser, updated);
    showToast('Đã ghi nhận khám xong lượt tái khám. Số lượng lịch hẹn sắp tới giảm đi 1.', 'Đã Hoàn Tất Khám');
  };

  // Xử lý mô phỏng khi Bác sĩ kê thêm 1 lịch tái khám mới
  const handleAddAppointment = () => {
    const newApt: DoctorFollowUpAppointment = {
      id: `apt-${Date.now()}`,
      appointmentCode: `TH-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`,
      appointmentDate: '28/11/2026',
      appointmentTime: '09:15',
      dayOfWeek: 'Thứ Năm',
      doctorName: 'BSCKI. Lê Thanh Hải',
      doctorTitle: 'Bác sĩ chuyên khoa Tim Mạch & Lồng Ngực',
      department: 'Khoa Nội Tim Mạch & Thăm Dò Chức Năng',
      roomNumber: 'Phòng 205 - Tầng 2',
      facilityName: 'Bệnh viện Đa Khoa Smart OPD (Cơ sở 1)',
      facilityAddress: 'Số 215 Hồng Bàng, Phường 11, Quận 5, TP. Hồ Chí Minh',
      purpose: 'Tái khám theo dõi huyết áp & đo điện tim gắng sức sau đợt điều trị mới.',
      originalExamDate: '20/11/2026',
      originalRecordCode: 'HSBA-20261120-09',
      preparationInstructions: [
        'Nghỉ ngơi yên tĩnh 15 phút trước khi vào phòng khám.',
        'Mang theo hồ sơ đơn thuốc trước đó và kết quả đo huyết áp tại nhà.'
      ],
      status: 'UPCOMING',
      isDoctorAssignedOnly: true,
      notes: 'Bác sĩ chỉ định thêm lịch tái khám mới.'
    };

    const updated = [newApt, ...followUpAppointments];
    setFollowUpAppointments(updated);
    saveUserFollowUps(currentUser, updated);
    showToast('Bác sĩ đã chỉ định thêm 1 lịch hẹn tái khám mới. Số lượng lịch hẹn tăng thêm 1.', 'Kê Thêm Lịch Hẹn');
  };

  // Xử lý khi muốn hoàn tác / khôi phục một lịch hẹn đã hoàn thành về trạng thái UPCOMING
  const handleReopenAppointment = (appointmentId: string) => {
    const updated = followUpAppointments.map((apt) =>
      apt.id === appointmentId ? { ...apt, status: 'UPCOMING' as const } : apt
    );
    setFollowUpAppointments(updated);
    saveUserFollowUps(currentUser, updated);
    showToast('Đã khôi phục lịch hẹn về trạng thái Chưa Khám. Số lượng lịch hẹn tăng thêm 1.', 'Khôi Phục Lịch Hẹn');
  };

  // Danh sách thông báo hiển thị theo loại tài khoản (Cá nhân hoặc Doanh nghiệp)
  const activeNotifications = isCorporateAccount ? corporateNotifications : notifications;
  const unreadNotifCount = activeNotifications.filter((n) => !n.isRead).length;

  // Lắng nghe click bên ngoài để đóng dropdown thông báo
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (notifDropdownRef.current && !notifDropdownRef.current.contains(event.target as Node)) {
        setIsNotifDropdownOpen(false);
      }
    };
    if (isNotifDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isNotifDropdownOpen]);

  // Đánh dấu 1 thông báo là đã đọc và chuyển trực tiếp đến tab tương ứng
  const handleNotificationClick = (notif: PatientNotificationItem) => {
    if (isCorporateAccount) {
      const updated = corporateNotifications.map((n) =>
        n.id === notif.id ? { ...n, isRead: true } : n
      );
      setCorporateNotifications(updated);
      saveCorporateNotifications(currentUser?.companyId, updated);
    } else {
      const updated = notifications.map((n) => (n.id === notif.id ? { ...n, isRead: true } : n));
      setNotifications(updated);
      saveUserNotifications(currentUser, updated);
    }
    setIsNotifDropdownOpen(false);
    setActiveTab(notif.targetTab);
    showToast(`Đã chuyển đến: ${notif.title}`, 'Thông Báo');
  };

  // Đánh dấu tất cả thông báo là đã đọc
  const handleMarkAllNotificationsAsRead = () => {
    if (isCorporateAccount) {
      const updated = corporateNotifications.map((n) => ({ ...n, isRead: true }));
      setCorporateNotifications(updated);
      saveCorporateNotifications(currentUser?.companyId, updated);
    } else {
      const updated = notifications.map((n) => ({ ...n, isRead: true }));
      setNotifications(updated);
      saveUserNotifications(currentUser, updated);
    }
    showToast('Đã đánh dấu tất cả thông báo là đã đọc.', 'Thông Báo');
  };

  const showToast = (message: string, title: string = 'Thông Báo') => {
    setToastNotice({ title, message });
    if (isCorporateAccount) {
      setCorporateNotifications(getCorporateNotifications(currentUser?.companyId));
    }
  };

  const handleLoginSuccess = (user: PatientUser) => {
    setCurrentUser(user);
    setActiveTab(user.accountType === 'CORPORATE' ? 'corp-batches' : 'packages');
    setSelectedBooking(null);
    setCurrentRoute(null);
    setProposedRoute(null);
    setSelectedProfileForAdvisor(null);
    setSelectedDoctorForAdvisor(null);

    if (user.accountType === 'CORPORATE') {
      setCorporateBookings(getCorporateBookings(user.companyId));
      setCorporateBatches(getCorporateBatches(user.companyId));
      setAutoOpenSplitForBookingCode(null);
      setCorporateNotifications(getCorporateNotifications(user.companyId));
      setPatientProfiles([]);
      setRegisteredBookings([]);
      setNotifications([]);
      setFollowUpAppointments([]);
      setExamRecords([]);
    } else {
      const nextProfiles = getUserProfiles(user, defaultPatientProfilesList);
      setPatientProfiles(nextProfiles);
      setSelectedProfileIdForResults(
        (nextProfiles.find((p) => p.isDefault) || nextProfiles[0])?.id || `prof-self-${user.id}`
      );
      setRegisteredBookings(
        getUserBookings(user, [pastCompletedBooking, dadCompletedBooking, momCompletedBooking])
      );
      setNotifications(getUserNotifications(user, defaultPatientNotifications));
      setFollowUpAppointments(getUserFollowUps(user, defaultFollowUpAppointments));
      setExamRecords(getUserExamRecords(user, allMockExamRecords));
    }

    try {
      localStorage.setItem('smart_opd_patient_user', JSON.stringify(user));
    } catch {
      // ignore
    }
  };

  const handleLogout = () => {
    setCurrentUser(null);
    setSelectedBooking(null);
    setCurrentRoute(null);
    setProposedRoute(null);
    setSelectedProfileForAdvisor(null);
    setSelectedDoctorForAdvisor(null);
    try {
      localStorage.removeItem('smart_opd_patient_user');
    } catch {
      // ignore
    }
  };

  // Mẫu lượt khám của bệnh nhân đăng nhập
  const visitId = currentUser?.visitId || 'VK-20261111-001';

  // Tự động đóng thông báo sau 3.5 giây
  useEffect(() => {
    if (toastNotice) {
      const timer = setTimeout(() => {
        setToastNotice(null);
      }, 3500);
      return () => clearTimeout(timer);
    }
  }, [toastNotice]);

  // Cập nhật và lưu danh sách hồ sơ người thân riêng theo tài khoản
  const handleUpdateProfiles = (newList: PatientProfile[]) => {
    setPatientProfiles(newList);
    saveUserProfiles(currentUser, newList);

    const defaultP = newList.find((p) => p.isDefault) || newList[0];
    if (defaultP && currentUser) {
      const updatedUser: PatientUser = {
        ...currentUser,
        fullName: defaultP.fullName,
        age: defaultP.age,
        gender: defaultP.gender === 'FEMALE' ? 'Nữ' : 'Nam'
      };
      setCurrentUser(updatedUser);
      try {
        localStorage.setItem('smart_opd_patient_user', JSON.stringify(updatedUser));
      } catch {
        // ignore
      }
    }
  };

  const handleGoToAdvisorWithProfile = (profile: PatientProfile) => {
    setSelectedProfileForAdvisor(profile);
    setActiveTab('advisor');
  };

  const handleGoToResultsWithProfile = (profileId: string) => {
    setSelectedProfileIdForResults(profileId);
    setActiveTab('results');
  };

  // Xử lý khi Doanh nghiệp đăng ký thành công gói khám đoàn mới -> chuyển sang tab Đợt Khám để chia đợt
  const handleCorporateRegisterSuccess = (booking: BookingAppointment) => {
    const nowIso = new Date().toISOString();
    const corpBooking: BookingAppointment = {
      ...booking,
      companyId: booking.companyId || currentUser?.companyId || 'comp-smartopd',
      createdAt: booking.createdAt || booking.paidAt || nowIso,
      boardApprovalStatus: booking.boardApprovalStatus || 'PENDING',
      adminConfirmationStatus: 'UNCONFIRMED'
    };
    addCorporateBooking(corpBooking);
    setCorporateBookings(getCorporateBookings(currentUser?.companyId));
    setAutoOpenSplitForBookingCode(corpBooking.bookingCode);
    setActiveTab('corp-batches');
    showToast(
      `Đã gửi đăng ký gói "${corpBooking.packageName}" (#${corpBooking.bookingCode}) tới Ban Điều Hành bệnh viện chờ duyệt.`,
      'Đã Gửi Ban Điều Hành Duyệt'
    );
  };

  // Xử lý khi HR chia 1 đợt khám mới từ gói đã đăng ký còn thời hạn
  const handleSplitCorporateBatch = (payload: {
    parentBookingCode: string;
    batchName: string;
    startDate: string;
    endDate: string;
    maleEmployees: number;
    femaleEmployees: number;
  }): { error?: string } => {
    const res = createSplitCorporateBatch({
      ...payload,
      companyId: currentUser?.companyId
    });
    if (res.error) {
      return { error: res.error };
    }
    setCorporateBatches(getCorporateBatches(currentUser?.companyId));
    setCorporateNotifications(getCorporateNotifications(currentUser?.companyId));
    if (res.createdBatch) {
      showToast(
        `Đã chia "${res.createdBatch.batchName}" (#${res.createdBatch.batchCode}) gồm ${res.createdBatch.totalEmployees} NV từ ${res.createdBatch.startDate} đến ${res.createdBatch.endDate}.`,
        'Chia Đợt Khám Thành Công'
      );
    }
    return {};
  };

  // Xử lý khi HR chỉnh sửa thông tin đợt khám (tên, thời gian, số lượng thành viên)
  const handleUpdateCorporateBatchHeadcount = (
    batchCode: string,
    payload: {
      batchName?: string;
      startDate?: string;
      endDate?: string;
      maleEmployees: number;
      femaleEmployees: number;
      reasonNote?: string;
    }
  ) => {
    const res = requestSplitBatchHeadcountUpdate(batchCode, {
      ...payload,
      requestedBy: currentUser?.fullName || 'HR Doanh Nghiệp'
    });
    if (res.error) {
      showToast(res.error, 'Không Thể Chỉnh Sửa');
      return;
    }
    setCorporateBatches(getCorporateBatches(currentUser?.companyId));
    setCorporateNotifications(getCorporateNotifications(currentUser?.companyId));
    const total = payload.maleEmployees + payload.femaleEmployees;
    const dateNote =
      payload.startDate && payload.endDate ? ` (${payload.startDate} → ${payload.endDate})` : '';
    showToast(
      `Đã cập nhật đợt #${batchCode}: ${total} người${dateNote}.`,
      'Đã Cập Nhật Đợt Khám'
    );
  };

  // Xử lý khi HR đánh dấu hoàn thành một đợt khám -> chuyển sang tab Lịch Sử
  const handleCompleteCorporateBatch = (batchCode: string) => {
    completeSplitCorporateBatch(batchCode);
    setCorporateBatches(getCorporateBatches(currentUser?.companyId));
    showToast(
      `Đợt khám #${batchCode} đã được chuyển vào mục Lịch Sử Khám để theo dõi nhân viên đã khám / chưa khám.`,
      'Đã Hoàn Thành Đợt Khám'
    );
  };

  // Xử lý khi HR xóa đợt khám khỏi danh sách Đợt Khám hoặc Lịch Sử
  const handleDeleteCorporateBatch = (batchCode: string) => {
    deleteSplitCorporateBatch(batchCode);
    setCorporateBatches(getCorporateBatches(currentUser?.companyId));
    showToast(`Đã xóa đợt khám #${batchCode} khỏi danh sách hiển thị.`, 'Đã Xóa Đợt Khám');
  };

  // Xử lý bật/tắt trạng thái Đã Khóa / Mở Khóa của đợt khám (khi mở khóa phải gửi lý do tới Admin)
  const handleToggleCorporateBatchLock = (batchCode: string, unlockReason?: string) => {
    const res = toggleSplitBatchLock(batchCode, unlockReason);
    if (res.error) {
      showToast(res.error, 'Không Thể Mở Khóa');
      return;
    }
    setCorporateBatches(getCorporateBatches(currentUser?.companyId));
    setCorporateNotifications(getCorporateNotifications(currentUser?.companyId));
    showToast(
      res.nextLocked
        ? `Đợt khám #${batchCode} đã chuyển sang trạng thái Đã Khóa (không thể chỉnh sửa).`
        : `Đã gửi lý do mở khóa tới Admin và mở khóa đợt #${batchCode} để chỉnh sửa.`,
      res.nextLocked ? 'Đã Khóa Đợt Khám' : 'Đã Mở Khóa & Gửi Admin'
    );
  };

  // Xử lý khi HR bấm nút Gửi Admin ngay cạnh nút Chi Tiết của đợt khám
  const handleSendCorporateBatchToAdmin = (batchCode: string) => {
    const res = submitSplitBatchToAdmin(
      batchCode,
      currentUser?.fullName || 'HR Doanh Nghiệp'
    );
    if (res.error) {
      showToast(res.error, 'Không Thể Gửi Admin');
      return;
    }
    setCorporateBatches(getCorporateBatches(currentUser?.companyId));
    setCorporateNotifications(getCorporateNotifications(currentUser?.companyId));
    showToast(
      `Đã gửi thông tin đợt khám #${batchCode} tới Admin bệnh viện chờ phê duyệt.`,
      'Đã Gửi Tới Admin'
    );
  };

  // Xử lý khi bệnh nhân đăng ký thành công một gói khám hoặc khám lẻ mới
  const handleRegisterSuccess = (booking: BookingAppointment) => {
    reserveDoctorBookedSlot(booking);
    const updated = [booking, ...registeredBookings.filter((b) => b.bookingCode !== booking.bookingCode)];
    setRegisteredBookings(updated);
    saveUserBookings(currentUser, updated);

    // Tự động chọn gói vừa đăng ký và sinh lộ trình tương ứng
    setSelectedBooking(booking);
    const newRoute = buildRouteForBooking(booking, visitId);
    setCurrentRoute(newRoute);
    setSelectedDoctorForAdvisor(null);
    setActiveTab('packages');

    showToast(
      `Đã đăng ký thành công "${booking.packageName}" (#${booking.bookingCode}) vào ${booking.timeSlot}, ngày ${booking.appointmentDate}. Lộ trình khám đã được khởi tạo!`,
      'Đăng Ký Thành Công'
    );
  };

  // Khi nhấn vào một gói khám trong danh sách đã đăng ký -> Mở lộ trình tương ứng
  const handleSelectBooking = (booking: BookingAppointment) => {
    setSelectedBooking(booking);
    const route = buildRouteForBooking(booking, visitId);
    setCurrentRoute(route);
  };

  // Hủy / xóa một gói đã đăng ký
  const handleDeleteBooking = (bookingCode: string) => {
    releaseDoctorBookedSlot(bookingCode);
    const updated = registeredBookings.filter((b) => b.bookingCode !== bookingCode);
    setRegisteredBookings(updated);
    saveUserBookings(currentUser, updated);

    if (selectedBooking?.bookingCode === bookingCode) {
      setSelectedBooking(null);
      setCurrentRoute(null);
    }
    showToast(`Đã xóa gói khám #${bookingCode}.`, 'Thông Báo');
  };

  // Yêu cầu tính lại lộ trình tối ưu hơn
  const handleRecalculate = async () => {
    setActiveTab('packages');

    let activeBooking = selectedBooking;
    if (!activeBooking) {
      if (registeredBookings.length > 0) {
        activeBooking = registeredBookings[0];
        setSelectedBooking(activeBooking);
        const r = buildRouteForBooking(activeBooking, visitId);
        setCurrentRoute(r);
      } else {
        showToast('Bạn chưa có gói khám nào đã đăng ký để tìm phương án tối ưu.', 'Lộ Trình Tối Ưu Hơn');
        return;
      }
    }

    setIsRecalculating(true);
    setToastNotice(null);

    try {
      const res = await fetch(`/api/v1/routes/visits/${visitId}/recalculate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer mock-token`
        },
        body: JSON.stringify({ is_proxy_action: false })
      });

      if (res.ok) {
        const data: Route = await res.json();
        if (data.isBetter && data.steps.length > 0) {
          setProposedRoute(data);
        } else {
          showToast(data.message || 'Lộ trình hiện tại đã tối ưu, bạn không cần thay đổi.');
        }
      } else {
        // Mô phỏng thuật toán AI điều phối tối ưu lại thứ tự phòng khám thực tế
        setTimeout(() => {
          if (currentRoute && currentRoute.steps.length > 0) {
            const reorderedSteps = [...currentRoute.steps];
            if (reorderedSteps.length >= 3) {
              const temp = reorderedSteps[1];
              reorderedSteps[1] = {
                ...reorderedSteps[2],
                stepOrder: 2,
                estimatedWaitSeconds: Math.max(120, Math.floor(reorderedSteps[2].estimatedWaitSeconds * 0.55))
              };
              reorderedSteps[2] = {
                ...temp,
                stepOrder: 3,
                estimatedWaitSeconds: Math.max(180, Math.floor(temp.estimatedWaitSeconds * 0.7))
              };
            }
            const improvedRoute: Route = {
              ...currentRoute,
              id: `route-recalc-${Date.now()}`,
              version: (currentRoute.version || 1) + 1,
              creationReason: 'RECALC_REQUEST',
              suggestionSource: 'AI_RL',
              estimatedTotalDurationSeconds: Math.floor(currentRoute.estimatedTotalDurationSeconds * 0.78),
              steps: reorderedSteps
            };
            setProposedRoute(improvedRoute);
          }
          setIsRecalculating(false);
        }, 1100);
      }
    } catch {
      setIsRecalculating(false);
    }
  };

  // Bệnh nhân chấp nhận lộ trình mới
  const handleAcceptRoute = async (routeId: string) => {
    setIsSubmittingDecision(true);
    try {
      await fetch(`/api/v1/routes/${routeId}/decision`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer mock-token`
        },
        body: JSON.stringify({ decision_type: 'ACCEPTED_NEW', is_proxy_action: false })
      });
    } catch {
      // ignore
    } finally {
      if (proposedRoute) {
        setCurrentRoute(proposedRoute);
      }
      setProposedRoute(null);
      setIsSubmittingDecision(false);
      showToast('Đã áp dụng lộ trình mới thành công! Chúc bạn có trải nghiệm khám thuận tiện.');
    }
  };

  // Bệnh nhân từ chối, giữ lộ trình cũ
  const handleRejectRoute = async (routeId: string) => {
    setIsSubmittingDecision(true);
    try {
      await fetch(`/api/v1/routes/${routeId}/decision`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer mock-token`
        },
        body: JSON.stringify({ decision_type: 'KEPT_EXISTING', is_proxy_action: false })
      });
    } catch {
      // ignore
    } finally {
      setProposedRoute(null);
      setIsSubmittingDecision(false);
      showToast('Đã giữ nguyên lộ trình hiện tại của bạn.');
    }
  };

  const pendingCorpRequestsCount = React.useMemo(() => {
    if (!isCorporateAccount) return 0;
    const companyId = currentUser?.companyId || 'comp-smartopd';
    return getCompanyMemberships().filter(
      (m) => m.companyId === companyId && m.status === 'PENDING'
    ).length;
  }, [isCorporateAccount, currentUser, membershipRefreshTick, activeTab]);

  // CÁC MỤC CHÍNH Ở SIDEBAR (TÁCH RIÊNG CÁ NHÂN VÀ DOANH NGHIỆP)
  const personalNavItems = [
    {
      id: 'profile' as const,
      name: 'Hồ Sơ Cá Nhân',
      desc: 'Thông tin cá nhân & tiền sử bệnh',
      icon: UserCircle
    },
    {
      id: 'packages' as const,
      name: 'Các Gói Khám Đã Đăng Ký',
      desc: 'Danh sách gói & xem lộ trình',
      icon: Layers
    },
    {
      id: 'advisor' as const,
      name: 'Đăng Ký Gói Khám',
      desc: 'Khám theo gói & khám lẻ cá nhân',
      icon: Sparkles
    },
    {
      id: 'doctors' as const,
      name: 'Danh Sách Bác Sĩ',
      desc: 'Bác sĩ tiêu biểu theo ngày',
      icon: Stethoscope
    },
    {
      id: 'results' as const,
      name: 'Kết Quả Khám',
      desc: 'Ghi ngày tháng & kết quả đợt khám',
      icon: FileText
    },
    {
      id: 'appointments' as const,
      name: 'Hẹn Tái Khám',
      desc: 'Lịch hẹn do bác sĩ chỉ định',
      icon: CalendarClock,
      count: upcomingFollowUpCount
    },
    {
      id: 'company' as const,
      name: 'Doanh Nghiệp Liên Kết',
      desc: 'Tham gia công ty liên kết',
      icon: Building2
    }
  ];

  const corpNavItems = [
    {
      id: 'corp-profile' as const,
      name: 'Thông Tin Doanh Nghiệp',
      desc: 'Hồ sơ pháp lý & thống kê',
      icon: Building2
    },
    {
      id: 'corp-batches' as const,
      name: 'Đợt Khám',
      desc: 'Tạo đợt mới & add nhân viên',
      icon: CalendarCheck
    },
    {
      id: 'corp-history' as const,
      name: 'Lịch Sử',
      desc: 'Đợt đã hoàn thành & đã/chưa khám',
      icon: History
    },
    {
      id: 'corp-advisor' as const,
      name: 'Đăng Ký Khám Doanh Nghiệp',
      desc: 'Các gói khám chuẩn đoàn công ty',
      icon: Sparkles
    },
    {
      id: 'corp-admin' as const,
      name: 'Quản Trị',
      desc: 'Phê duyệt & xóa thành viên',
      icon: ShieldCheck,
      count: pendingCorpRequestsCount
    },
    {
      id: 'corp-invoices' as const,
      name: 'Hóa Đơn',
      desc: 'Xuất hóa đơn chi phí kế toán',
      icon: Receipt
    }
  ];

  const navItems: Array<{
    id: typeof activeTab;
    name: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }> = isCorporateAccount ? corpNavItems : personalNavItems;

  if (!currentUser) {
    return <Login onLoginSuccess={handleLoginSuccess} />;
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans">
      {/* Top Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30 px-4 md:px-8 py-3.5 flex items-center justify-between shadow-sm">
        <div className="flex items-center gap-3">
          <div
            className={`w-10 h-10 rounded-2xl text-white flex items-center justify-center shadow-md ${isCorporateAccount
                ? 'bg-gradient-to-tr from-indigo-700 to-blue-600'
                : 'bg-gradient-to-tr from-blue-700 to-indigo-600'
              }`}
          >
            {isCorporateAccount ? <Building2 className="w-6 h-6" /> : <Activity className="w-6 h-6" />}
          </div>
          <div>
            <h1 className="text-base font-extrabold text-slate-900 tracking-tight">
              {isCorporateAccount ? 'Cổng Doanh Nghiệp Smart OPD' : 'Cổng Bệnh Nhân Smart OPD'}
            </h1>
            <p className="text-xs text-slate-500 hidden sm:block">
              {isCorporateAccount
                ? 'Quản lý nhân sự, đăng ký gói khám đoàn & theo dõi lịch sử khám'
                : 'Điều phối khám ngoại trú & tối ưu thời gian chờ'}
            </p>
          </div>
        </div>

        {/* Thông tin nhanh tài khoản trên Header & Đăng Xuất */}
        <div className="flex items-center gap-3">
          {/* NÚT CHUÔNG THÔNG BÁO (hiển thị cho cả Cá nhân và Doanh nghiệp) */}
          <div className="relative" ref={notifDropdownRef}>
            <button
              type="button"
              onClick={() => setIsNotifDropdownOpen((prev) => !prev)}
              className={`relative p-2 rounded-2xl transition-all cursor-pointer flex items-center justify-center ${
                isNotifDropdownOpen
                  ? 'bg-blue-100 text-blue-700 ring-2 ring-blue-400'
                  : 'bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-slate-200 hover:border-blue-300'
              }`}
              title={
                isCorporateAccount
                  ? 'Thông báo đợt khám & phê duyệt từ Admin'
                  : 'Thông báo lịch hẹn & cảnh báo y tế'
              }
            >
              {unreadNotifCount > 0 ? (
                <BellRing className="w-5 h-5 text-blue-600 animate-pulse" />
              ) : (
                <Bell className="w-5 h-5" />
              )}

              {/* Huy hiệu đánh số trên chuông thông báo */}
              {unreadNotifCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 bg-rose-600 text-white text-[10px] font-black rounded-full flex items-center justify-center shadow-md shadow-rose-600/30 ring-2 ring-white">
                  {unreadNotifCount > 9 ? '9+' : unreadNotifCount}
                </span>
              )}
            </button>

            {/* Menu Popover Thông Báo Khi Nhấn Vào Chuông */}
            {isNotifDropdownOpen && (
              <div className="absolute right-0 sm:right-auto sm:left-1/2 sm:-translate-x-1/2 mt-2 w-80 sm:w-96 bg-white rounded-3xl border-2 border-blue-200 shadow-2xl z-50 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
                {/* Header Menu */}
                <div className="p-3.5 bg-gradient-to-r from-blue-50/90 to-indigo-50/90 border-b border-blue-100 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="p-1.5 bg-blue-600 text-white rounded-xl">
                      <Bell className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <h4 className="text-xs font-extrabold text-slate-900">
                        {isCorporateAccount ? 'Thông Báo Doanh Nghiệp' : 'Thông Báo Của Bạn'}
                      </h4>
                      <p className="text-[10px] text-slate-500">
                        {unreadNotifCount > 0
                          ? `${unreadNotifCount} thông báo chưa đọc`
                          : 'Đã đọc tất cả thông báo'}
                      </p>
                    </div>
                  </div>

                  {unreadNotifCount > 0 && (
                    <button
                      type="button"
                      onClick={handleMarkAllNotificationsAsRead}
                      className="text-[11px] font-semibold text-blue-600 hover:text-blue-800 flex items-center gap-1 hover:underline cursor-pointer"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      <span>Đọc tất cả</span>
                    </button>
                  )}
                </div>

                {/* Danh sách thông báo */}
                <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                  {activeNotifications.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400">
                      Hiện tại bạn không có thông báo nào.
                    </div>
                  ) : (
                    activeNotifications.map((notif) => {
                      const isUnread = !notif.isRead;
                      return (
                        <div
                          key={notif.id}
                          onClick={() => handleNotificationClick(notif)}
                          className={`p-3.5 transition-colors cursor-pointer flex items-start gap-3 ${
                            isUnread ? 'bg-blue-50/60 hover:bg-blue-100/70' : 'bg-white hover:bg-slate-50'
                          }`}
                        >
                          {/* Icon theo loại thông báo */}
                          <div className="shrink-0 mt-0.5">
                            {notif.type === 'URGENT' && (
                              <div className="p-1.5 bg-rose-100 text-rose-700 rounded-xl">
                                <AlertTriangle className="w-4 h-4" />
                              </div>
                            )}
                            {notif.type === 'APPOINTMENT' && (
                              <div className="p-1.5 bg-blue-100 text-blue-700 rounded-xl">
                                <CalendarClock className="w-4 h-4" />
                              </div>
                            )}
                            {notif.type === 'RESULT' && (
                              <div className="p-1.5 bg-purple-100 text-purple-700 rounded-xl">
                                <FileCheck2 className="w-4 h-4" />
                              </div>
                            )}
                            {notif.type === 'ROUTE' && (
                              <div className="p-1.5 bg-emerald-100 text-emerald-700 rounded-xl">
                                <Sparkles className="w-4 h-4" />
                              </div>
                            )}
                            {notif.type === 'SYSTEM' && (
                              <div className="p-1.5 bg-slate-100 text-slate-700 rounded-xl">
                                <Bell className="w-4 h-4" />
                              </div>
                            )}
                          </div>

                          {/* Nội dung thông báo */}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-1 mb-0.5">
                              <h5
                                className={`text-xs leading-snug line-clamp-1 ${
                                  isUnread ? 'font-bold text-slate-900' : 'font-semibold text-slate-700'
                                }`}
                              >
                                {notif.title}
                              </h5>
                              {isUnread && (
                                <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0" title="Chưa đọc" />
                              )}
                            </div>
                            <p className="text-[11px] text-slate-600 leading-snug line-clamp-2">
                              {notif.message}
                            </p>
                            <div className="flex items-center justify-between mt-1.5 pt-1 border-t border-slate-100/60 text-[10px]">
                              <span className="text-slate-400 font-medium">{notif.time}</span>
                              <span className="font-bold text-blue-600 flex items-center gap-0.5 hover:underline">
                                {notif.actionLabel || 'Xem chi tiết'} →
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Footer Popover */}
                <div className="p-2.5 bg-slate-50 border-t border-slate-100 text-center text-[10px] text-slate-500">
                  Nhấn vào thông báo để chuyển trực tiếp đến mục liên quan
                </div>
              </div>
            )}
          </div>

          {isCorporateAccount ? (
            <>
              <div className="text-right hidden sm:block">
                <div className="text-xs font-bold text-slate-900">
                  {currentUser.companyName || 'Doanh Nghiệp Đối Tác'}
                </div>
                <div className="text-[11px] text-slate-500">
                  HR: {currentUser.fullName}
                </div>
              </div>
              <div className="flex items-center gap-1.5 bg-indigo-50 border border-indigo-200 rounded-2xl px-3 py-1.5 shadow-sm">
                <span className="text-[11px] font-semibold text-indigo-700">Tài Khoản DN:</span>
                <span className="text-xs font-black text-indigo-900 font-mono">{currentUser.patientCode}</span>
              </div>
            </>
          ) : (
            <div className="text-right hidden sm:block">
              <div className="text-xs font-bold text-slate-800">{currentUser.fullName}</div>
              <div className="text-[11px] text-slate-500 font-mono">
                Mã BN: {currentUser.patientCode} • {currentUser.gender}, {currentUser.age} tuổi
              </div>
            </div>
          )}
          <button
            onClick={handleLogout}
            title="Đăng xuất tài khoản"
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-rose-600 bg-slate-100 hover:bg-rose-50 border border-slate-200 hover:border-rose-200 rounded-2xl transition-all cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Đăng Xuất</span>
          </button>
        </div>
      </header>

      {/* Main Container: Bố cục 2 Cột (Sidebar Trái Xếp Dọc + Nội Dung Phải Rộng Rãi) */}
      <div className="flex-1 max-w-7xl w-full mx-auto p-4 md:p-6 lg:p-8 flex flex-col md:flex-row gap-6">
        {/* Sidebar Bên Trái: Menu Điều Hướng (Đã bỏ hoàn toàn ô hồ sơ bệnh nhân rườm rà phía dưới) */}
        <aside className="w-full md:w-72 lg:w-80 shrink-0 space-y-5">
          <div className="bg-white p-3 rounded-3xl border-2 border-blue-200 shadow-sm space-y-1.5">
            <div className="px-3 pt-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {isCorporateAccount ? 'Chức Năng Doanh Nghiệp' : 'Chức Năng Chính'}
            </div>

            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;

              return (
                <button
                  key={item.id}
                  onClick={() => {
                    if (item.id === 'packages' && activeTab === 'packages') {
                      setSelectedBooking(null); // Click lại vào nút để quay về danh sách nếu đang xem lộ trình
                    }
                    setActiveTab(item.id);
                  }}
                  className={`w-full flex items-center justify-between p-3 rounded-2xl text-left transition-all cursor-pointer ${isActive
                      ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20 font-bold'
                      : 'hover:bg-slate-100 text-slate-700'
                    }`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                        }`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-sm leading-tight">{item.name}</div>
                      <div className={`text-[11px] leading-tight mt-0.5 ${isActive ? 'text-blue-100' : 'text-slate-400'}`}>
                        {item.desc}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {item.count !== undefined && item.count > 0 && (
                      <span
                        className={`min-w-[20px] h-5 px-1.5 text-[11px] font-black rounded-full flex items-center justify-center shrink-0 transition-all ${isActive
                            ? 'bg-white text-blue-700 shadow-xs'
                            : 'bg-rose-500 text-white shadow-sm shadow-rose-500/30'
                          }`}
                        title={`${item.count} lịch hẹn tái khám chưa khám`}
                      >
                        {item.count}
                      </span>
                    )}
                    <ChevronRight className={`w-4 h-4 ${isActive ? 'text-white' : 'text-slate-300'}`} />
                  </div>
                </button>
              );
            })}

            {/* Mục Tối Ưu Lộ Trình (chỉ hiển thị cho tài khoản cá nhân) */}
            {!isCorporateAccount && (
              <div className="pt-2 border-t border-slate-100">
                <button
                  onClick={handleRecalculate}
                  disabled={isRecalculating}
                  className="w-full flex items-center justify-between p-3 rounded-2xl text-left transition-all hover:bg-slate-100 text-slate-700 group cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 bg-slate-100 text-slate-600 ${isRecalculating ? 'animate-spin text-blue-600' : ''
                        }`}
                    >
                      <RotateCw className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-sm font-bold leading-tight text-slate-800">Lộ Trình Tối Ưu Hơn</div>
                      <div className="text-[11px] leading-tight mt-0.5 text-slate-400">
                        {isRecalculating ? 'Đang phân tích lưu lượng...' : 'Tìm phương án nhanh hơn'}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center">
                    <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-slate-500 group-hover:translate-x-0.5 transition-all" />
                  </div>
                </button>
              </div>
            )}
          </div>
        </aside>

        {/* Cột Phải: Nội Dung Chính (key theo user.id để tách trạng thái UI sạch khi đổi tài khoản) */}
        <main key={currentUser.id} className="flex-1 min-w-0">
          {isCorporateAccount ? (
            <>
              {activeTab === 'corp-profile' && (
                <CorporateProfileView
                  currentUser={currentUser}
                  onNotify={showToast}
                />
              )}

              {activeTab === 'corp-batches' && (
                <CorporateBatchesView
                  currentUser={currentUser}
                  bookings={corporateBookings}
                  batches={corporateBatches}
                  autoOpenSplitForBookingCode={autoOpenSplitForBookingCode}
                  onClearAutoOpenSplit={() => setAutoOpenSplitForBookingCode(null)}
                  onRegisterNewPackage={() => setActiveTab('corp-advisor')}
                  onSplitBatch={handleSplitCorporateBatch}
                  onCompleteBatch={handleCompleteCorporateBatch}
                  onDeleteBatch={handleDeleteCorporateBatch}
                  onToggleBatchLock={handleToggleCorporateBatchLock}
                  onSendBatchToAdmin={handleSendCorporateBatchToAdmin}
                  onUpdateBatchHeadcount={handleUpdateCorporateBatchHeadcount}
                  onGoToAdmin={() => setActiveTab('corp-admin')}
                  onNotify={showToast}
                />
              )}

              {activeTab === 'corp-history' && (
                <CorporateHistoryView
                  batches={corporateBatches}
                  onDeleteBatch={handleDeleteCorporateBatch}
                />
              )}

              {activeTab === 'corp-advisor' && (
                <PackageAdvisor
                  currentUser={currentUser}
                  lockedTargetType="CORPORATE"
                  onRegisterSuccess={handleCorporateRegisterSuccess}
                />
              )}

              {activeTab === 'corp-admin' && (
                <CorporateAdminView
                  currentUser={currentUser}
                  onMembershipChange={() => setMembershipRefreshTick((t) => t + 1)}
                  onNotify={showToast}
                />
              )}

              {activeTab === 'corp-invoices' && (
                <CorporateInvoicesView
                  currentUser={currentUser}
                  bookings={corporateBookings}
                  batches={corporateBatches}
                  onNotify={showToast}
                />
              )}
            </>
          ) : (
            <>
              {activeTab === 'profile' && (
                <PatientProfileView
                  profiles={patientProfiles}
                  onUpdateProfiles={handleUpdateProfiles}
                  onGoToAdvisorWithProfile={handleGoToAdvisorWithProfile}
                  onGoToResultsWithProfile={handleGoToResultsWithProfile}
                />
              )}

              {activeTab === 'packages' && (
                <RegisteredPackagesView
                  registeredBookings={registeredBookings}
                  selectedBooking={selectedBooking}
                  onSelectBooking={handleSelectBooking}
                  onBackToList={() => setSelectedBooking(null)}
                  onGoToAdvisor={() => setActiveTab('advisor')}
                  onGoToAdvisorWithProfile={handleGoToAdvisorWithProfile}
                  onGoToResults={() => setActiveTab('results')}
                  onDeleteBooking={handleDeleteBooking}
                  currentRoute={currentRoute}
                  queueNumber={currentUser.queueNumber}
                  profiles={patientProfiles}
                />
              )}

              {activeTab === 'advisor' && (
                <PackageAdvisor
                  currentUser={currentUser}
                  patientProfile={patientProfile}
                  patientProfiles={patientProfiles}
                  initialSelectedProfile={selectedProfileForAdvisor}
                  selectedDoctor={selectedDoctorForAdvisor}
                  onSelectDoctor={setSelectedDoctorForAdvisor}
                  lockedTargetType="INDIVIDUAL"
                  onRegisterSuccess={handleRegisterSuccess}
                />
              )}

              {activeTab === 'doctors' && (
                <DoctorsListView
                  onBookDoctor={(doc) => {
                    setSelectedDoctorForAdvisor(doc);
                    setActiveTab('advisor');
                    showToast(
                      `Đã chọn ${doc.fullName} (${doc.specialty}). Chỉ các gói và dịch vụ thuộc chuyên khoa này sẽ được hiển thị.`,
                      'Đặt Khám Bác Sĩ'
                    );
                  }}
                />
              )}

              {activeTab === 'results' && (
                <MedicalResultsView
                  profiles={patientProfiles}
                  examRecords={examRecords}
                  selectedProfileId={selectedProfileIdForResults}
                  onSelectProfile={(profId) => setSelectedProfileIdForResults(profId)}
                  onGoToProfileView={() => setActiveTab('profile')}
                />
              )}

              {activeTab === 'appointments' && (
                <FollowUpAppointmentsView
                  appointments={followUpAppointments}
                  onCompleteAppointment={handleCompleteAppointment}
                  onAddAppointment={handleAddAppointment}
                  onReopenAppointment={handleReopenAppointment}
                />
              )}

              {activeTab === 'company' && (
                <PersonalCompanyView currentUser={currentUser} onNotify={showToast} />
              )}
            </>
          )}
        </main>
      </div>

      {/* Cửa Sổ Nhỏ Thông Báo Nổi (Toast Notification) */}
      {toastNotice && (
        <div className="fixed top-20 right-4 sm:right-8 z-50 max-w-sm w-full bg-white border-2 border-emerald-300 rounded-3xl shadow-2xl p-4 flex items-start gap-3 animate-in fade-in slide-in-from-top-4 duration-300">
          <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0 mt-0.5 shadow-sm">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-xs font-bold text-slate-900">
              {toastNotice.title}
            </div>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">{toastNotice.message}</p>
          </div>
          <button
            onClick={() => setToastNotice(null)}
            className="p-1 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors shrink-0"
            title="Đóng thông báo"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Popup Bắt Buộc: Bệnh Nhân Quyết Định Chấp Nhận Hoặc Giữ Cũ */}
      {proposedRoute && (
        <RouteDecisionModal
          proposedRoute={proposedRoute}
          currentRoute={currentRoute}
          onAccept={handleAcceptRoute}
          onReject={handleRejectRoute}
          isSubmitting={isSubmittingDecision}
        />
      )}
    </div>
  );
};
