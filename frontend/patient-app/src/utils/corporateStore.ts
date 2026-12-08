import {
  BookingAppointment,
  CompanyInviteCode,
  CompanyMembershipRecord,
  CompanyProfileUpdateRequest,
  CorporateExamBatch,
  CorporateExamParticipant,
  PartnerCompany,
  PatientNotificationItem,
  PatientUser
} from '../types';
import { addNotificationForUserId } from './patientAccountStore';

const KEYS = {
  COMPANIES: 'smart_opd_companies_directory',
  MEMBERSHIPS: 'smart_opd_company_memberships',
  COMPANY_INVITE_CODES: 'smart_opd_company_invite_codes',
  CORP_BOOKINGS: 'smart_opd_corporate_bookings',
  CORP_BATCHES: 'smart_opd_corporate_batches',
  CORP_PARTICIPANTS: 'smart_opd_corporate_participants',
  CORP_PROFILE_REQUESTS: 'smart_opd_company_profile_requests',
  EXAM_SHARE_PREFS: 'smart_opd_patient_exam_share_prefs_v1'
};

/** Trả về chuỗi ngày hôm nay YYYY-MM-DD theo múi giờ địa phương */
export function getTodayLocalDateStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Tính tổng số lượng nhân viên tối đa của một gói khám doanh nghiệp đã đăng ký */
export function getCorporateBookingLimit(booking: BookingAppointment): number {
  if (booking.totalEmployees && booking.totalEmployees > 0) {
    return booking.totalEmployees;
  }
  const male = booking.maleEmployees || 0;
  const female = booking.femaleEmployees || 0;
  return male + female > 0 ? male + female : 50;
}

/** Danh sách doanh nghiệp đang liên kết khám sức khỏe với Bệnh viện Smart OPD */
export const defaultPartnerCompanies: PartnerCompany[] = [
  {
    id: 'comp-smartopd',
    code: 'DN-SMARTOPD',
    name: 'Công ty Cổ phần Công nghệ Smart OPD',
    taxCode: '0315678901',
    industry: 'Công nghệ thông tin & Phần mềm',
    address: 'Tầng 8, Tòa nhà Phú Mỹ Hưng, Quận 7, TP. Hồ Chí Minh',
    contactPerson: 'Nguyễn Văn Minh (Trưởng phòng HR)',
    contactPhone: '0912 345 678',
    contactEmail: 'hr@smartopd.vn',
    employeeCount: 100,
    contractStatus: 'ACTIVE',
    description: 'Đối tác khám sức khỏe định kỳ TT 32/BYT và tầm soát hội chứng văn phòng cho khối kỹ sư CNTT.'
  },
  {
    id: 'comp-techvina',
    code: 'DN-TECHVINA',
    name: 'Công ty TNHH Điện tử TechVina',
    taxCode: '0312345678',
    industry: 'Sản xuất linh kiện điện tử & Tự động hóa',
    address: 'Lô I-3B, Khu Công Nghệ Cao, TP. Thủ Đức, TP. Hồ Chí Minh',
    contactPerson: 'Trần Thị Hương (Phụ trách Phúc lợi)',
    contactPhone: '0918 222 333',
    contactEmail: 'hr@techvina.vn',
    employeeCount: 240,
    contractStatus: 'ACTIVE',
    description: 'Đơn vị sản xuất công nghệ cao, triển khai khám bệnh nghề nghiệp và khám tổng quát định kỳ hàng năm.'
  },
  {
    id: 'comp-acb',
    code: 'DN-ACB-Q7',
    name: 'Ngân hàng TMCP Á Châu - Chi nhánh Quận 7',
    taxCode: '0301452923',
    industry: 'Tài chính - Ngân hàng',
    address: 'Số 108 Nguyễn Văn Linh, Quận 7, TP. Hồ Chí Minh',
    contactPerson: 'Lê Minh Tuấn (Giám đốc Nhân sự CN)',
    contactPhone: '0903 777 888',
    contactEmail: 'nhansu.q7@acb.example.vn',
    employeeCount: 85,
    contractStatus: 'ACTIVE',
    description: 'Chương trình chăm sóc sức khỏe toàn diện và tầm soát tim mạch - mỡ máu cho cán bộ nhân viên ngân hàng.'
  },
  {
    id: 'comp-bluesea',
    code: 'DN-BLUESEA',
    name: 'Tập đoàn Logistics Vận Tải Biển Xanh',
    taxCode: '0309876543',
    industry: 'Logistics, Cảng biển & Chuỗi cung ứng',
    address: 'Số 45 Đường Nguyễn Thị Định, Cát Lái, TP. Thủ Đức',
    contactPerson: 'Phạm Hoàng Long (Trưởng phòng An toàn - Nhân sự)',
    contactPhone: '0938 444 555',
    contactEmail: 'hr@bluesealogistics.vn',
    employeeCount: 180,
    contractStatus: 'PARTNER',
    description: 'Liên kết khám sức khỏe định kỳ theo ca kíp và kiểm tra thị lực - thính lực chuyên sâu.'
  },
  {
    id: 'comp-medilab',
    code: 'DN-MEDILAB',
    name: 'Công ty Cổ phần Dược phẩm MediLab Việt Nam',
    taxCode: '0311998877',
    industry: 'Dược phẩm & Thiết bị Y tế',
    address: 'Số 210 Võ Văn Tần, Phường 5, Quận 3, TP. Hồ Chí Minh',
    contactPerson: 'Võ Ngọc Mai (Phòng Hành chính Nhân sự)',
    contactPhone: '0907 666 999',
    contactEmail: 'hr@medilab.vn',
    employeeCount: 120,
    contractStatus: 'PARTNER',
    description: 'Gói khám nâng cao tầm soát ung thư sớm và xét nghiệm sinh hóa chuyên sâu cho đội ngũ chuyên viên.'
  }
];

/**
 * Danh sách yêu cầu & thành viên mặc định.
 * Lưu ý: Tài khoản cá nhân demo chính (pat-01-hung / Lê Văn Hùng) mặc định CHƯA tham gia doanh nghiệp nào.
 */
export const defaultCompanyMemberships: CompanyMembershipRecord[] = [
  {
    id: 'mem-smart-1',
    companyId: 'comp-smartopd',
    companyName: 'Công ty Cổ phần Công nghệ Smart OPD',
    userId: 'pat-demo-khoa',
    username: 'nmkhoa',
    patientCode: 'BN-20261001',
    fullName: 'Nguyễn Minh Khoa',
    phone: '0901 234 567',
    gender: 'Nam',
    age: 29,
    department: 'Phòng Kỹ thuật Phần mềm',
    position: 'Lập trình viên Backend',
    status: 'APPROVED',
    requestedAt: '2026-10-10T08:30:00Z',
    approvedAt: '2026-10-10T09:15:00Z'
  },
  {
    id: 'mem-smart-2',
    companyId: 'comp-smartopd',
    companyName: 'Công ty Cổ phần Công nghệ Smart OPD',
    userId: 'pat-demo-ha',
    username: 'ttha',
    patientCode: 'BN-20261002',
    fullName: 'Trần Thị Thanh Hà',
    phone: '0902 345 678',
    gender: 'Nữ',
    age: 27,
    department: 'Phòng Kiểm thử & QA',
    position: 'Chuyên viên QA',
    status: 'APPROVED',
    requestedAt: '2026-10-12T10:00:00Z',
    approvedAt: '2026-10-12T11:20:00Z'
  },
  {
    id: 'mem-smart-3',
    companyId: 'comp-smartopd',
    companyName: 'Công ty Cổ phần Công nghệ Smart OPD',
    userId: 'pat-demo-bao',
    username: 'pqbao',
    patientCode: 'BN-20261003',
    fullName: 'Phạm Quốc Bảo',
    phone: '0903 456 789',
    gender: 'Nam',
    age: 34,
    department: 'Phòng Hạ tầng Cloud',
    position: 'Trưởng nhóm DevOps',
    status: 'APPROVED',
    requestedAt: '2026-10-15T14:00:00Z',
    approvedAt: '2026-10-15T15:10:00Z'
  },
  {
    id: 'mem-smart-4',
    companyId: 'comp-smartopd',
    companyName: 'Công ty Cổ phần Công nghệ Smart OPD',
    userId: 'pat-demo-linh',
    username: 'htmlinh',
    patientCode: 'BN-20261004',
    fullName: 'Hoàng Thị Mỹ Linh',
    phone: '0904 567 890',
    gender: 'Nữ',
    age: 25,
    department: 'Phòng Thiết kế UI/UX',
    position: 'Nhân viên Thiết kế',
    status: 'PENDING',
    requestedAt: '2026-11-28T09:00:00Z'
  },
  {
    id: 'mem-tech-1',
    companyId: 'comp-techvina',
    companyName: 'Công ty TNHH Điện tử TechVina',
    userId: 'pat-demo-dung',
    username: 'tvdung',
    patientCode: 'BN-20262001',
    fullName: 'Trần Văn Dũng',
    phone: '0911 223 344',
    gender: 'Nam',
    age: 32,
    department: 'Xưởng Lắp Ráp A1',
    position: 'Tổ trưởng sản xuất',
    status: 'APPROVED',
    requestedAt: '2026-10-20T08:00:00Z',
    approvedAt: '2026-10-20T09:00:00Z'
  }
];

/** Các gói khám doanh nghiệp đã đăng ký mẫu */
export const defaultCorporateBookings: BookingAppointment[] = [
  {
    packageId: 'pkg-corp-std',
    packageName: 'Gói Khám Sức Khỏe Doanh Nghiệp Định Kỳ (Chuẩn TT 32/BYT)',
    targetType: 'CORPORATE',
    examMode: 'PACKAGE',
    totalPrice: 1250000,
    facilityId: 'CS1',
    facilityName: 'Cơ sở 1 (Quận 7) - Trung tâm Chẩn đoán Kỹ thuật cao',
    facilityAddress: '116 Nguyễn Thị Thập, P. Tân Hưng, Quận 7, TP.HCM',
    appointmentDate: '2026-12-20',
    timeSlot: '07:00 - 11:30',
    contactName: 'Nguyễn Văn Minh (Trưởng phòng HR)',
    contactPhone: '0912 345 678',
    companyId: 'comp-smartopd',
    companyName: 'Công ty Cổ phần Công nghệ Smart OPD',
    estimatedEmployees: '50 nhân sự (Nam: 30 • Nữ: 20)',
    maleEmployees: 30,
    femaleEmployees: 20,
    totalEmployees: 50,
    email: 'hr@smartopd.vn',
    notes: 'Gói khám định kỳ 50 nhân sự — hạn cuối khám 20/12/2026.',
    bookingCode: 'DK-CORP-202612-01',
    status: 'CONFIRMED',
    adminConfirmationStatus: 'UNCONFIRMED',
    validFrom: '2026-12-01',
    validTo: '2026-12-20',
    boardApprovalStatus: 'APPROVED',
    paymentStatus: 'PAID_QR',
    paymentMethod: 'VIETQR',
    paidAt: '2026-11-28T08:00:00Z',
    createdAt: '2026-11-28T08:00:00Z'
  },
  {
    packageId: 'pkg-corp-vip',
    packageName: 'Gói Khám Tầm Soát Cán Bộ Quản Lý Doanh Nghiệp',
    targetType: 'CORPORATE',
    examMode: 'PACKAGE',
    totalPrice: 3200000,
    facilityId: 'CS1',
    facilityName: 'Cơ sở 1 (Quận 7) - Trung tâm Chẩn đoán Kỹ thuật cao',
    facilityAddress: '116 Nguyễn Thị Thập, P. Tân Hưng, Quận 7, TP.HCM',
    appointmentDate: '2026-12-28',
    timeSlot: '07:30 - 11:00',
    contactName: 'Nguyễn Văn Minh (Trưởng phòng HR)',
    contactPhone: '0912 345 678',
    companyId: 'comp-smartopd',
    companyName: 'Công ty Cổ phần Công nghệ Smart OPD',
    estimatedEmployees: '20 nhân sự (Nam: 12 • Nữ: 8)',
    maleEmployees: 12,
    femaleEmployees: 8,
    totalEmployees: 20,
    email: 'hr@smartopd.vn',
    notes: 'Gói khám tầm soát chuyên sâu cấp quản lý — hạn cuối khám 28/12/2026.',
    bookingCode: 'DK-CORP-202612-02',
    status: 'CONFIRMED',
    adminConfirmationStatus: 'CONFIRMED',
    validFrom: '2026-12-01',
    validTo: '2026-12-28',
    boardApprovalStatus: 'APPROVED',
    paymentStatus: 'PAID_QR',
    paymentMethod: 'VIETQR',
    paidAt: '2026-11-29T09:30:00Z',
    createdAt: '2026-11-29T09:30:00Z'
  },
  {
    packageId: 'pkg-corp-office',
    packageName: 'Gói Khám Doanh Nghiệp Văn Phòng (Tầm Soát Cột Sống, Mắt & Mỡ Máu)',
    targetType: 'CORPORATE',
    examMode: 'PACKAGE',
    totalPrice: 1650000,
    facilityId: 'CS1',
    facilityName: 'Cơ sở 1 (Quận 7) - Trung tâm Chẩn đoán Kỹ thuật cao',
    facilityAddress: '116 Nguyễn Thị Thập, P. Tân Hưng, Quận 7, TP.HCM',
    appointmentDate: '2026-09-18',
    timeSlot: '07:00 - 11:30',
    contactName: 'Nguyễn Văn Minh (Trưởng phòng HR)',
    contactPhone: '0912 345 678',
    companyId: 'comp-smartopd',
    companyName: 'Công ty Cổ phần Công nghệ Smart OPD',
    estimatedEmployees: '45 nhân sự (Nam: 25 • Nữ: 20)',
    maleEmployees: 25,
    femaleEmployees: 20,
    totalEmployees: 45,
    email: 'hr@smartopd.vn',
    notes: 'Đợt khám tầm soát cột sống & mắt Quý 3/2026 cho nhân viên văn phòng.',
    bookingCode: 'DK-CORP-202609-01',
    status: 'COMPLETED',
    adminConfirmationStatus: 'CONFIRMED',
    validFrom: '2026-09-01',
    validTo: '2026-09-18',
    boardApprovalStatus: 'APPROVED',
    paymentStatus: 'PAID_QR',
    paymentMethod: 'VIETQR',
    paidAt: '2026-09-15T08:00:00Z',
    createdAt: '2026-09-15T08:00:00Z'
  },
  {
    packageId: 'pkg-corp-ent',
    packageName: 'Gói Khám Tầm Soát Hô Hấp & Tai Mũi Họng Tháng 11',
    targetType: 'CORPORATE',
    examMode: 'PACKAGE',
    totalPrice: 980000,
    facilityId: 'CS1',
    facilityName: 'Cơ sở 1 (Quận 7) - Trung tâm Chẩn đoán Kỹ thuật cao',
    facilityAddress: '116 Nguyễn Thị Thập, P. Tân Hưng, Quận 7, TP.HCM',
    appointmentDate: '2026-11-25',
    timeSlot: '07:00 - 11:30',
    contactName: 'Nguyễn Văn Minh (Trưởng phòng HR)',
    contactPhone: '0912 345 678',
    companyId: 'comp-smartopd',
    companyName: 'Công ty Cổ phần Công nghệ Smart OPD',
    estimatedEmployees: '30 nhân sự (Nam: 15 • Nữ: 15)',
    maleEmployees: 15,
    femaleEmployees: 15,
    totalEmployees: 30,
    email: 'hr@smartopd.vn',
    notes: 'Gói khám đã quá hạn ngày 25/11/2026 (dùng để kiểm tra bộ lọc Quá Hạn).',
    bookingCode: 'DK-CORP-202611-EXP',
    status: 'CONFIRMED',
    adminConfirmationStatus: 'CONFIRMED',
    validFrom: '2026-11-01',
    validTo: '2026-11-25',
    boardApprovalStatus: 'APPROVED',
    paymentStatus: 'PAID_QR',
    paymentMethod: 'VIETQR',
    paidAt: '2026-11-18T08:00:00Z',
    createdAt: '2026-11-18T08:00:00Z'
  }
];

/** Các đợt khám đã được chia từ gói khám doanh nghiệp đã đăng ký */
export const defaultCorporateBatches: CorporateExamBatch[] = [
  {
    id: 'batch-202612-01',
    batchCode: 'DOT-202612-01',
    companyId: 'comp-smartopd',
    parentBookingCode: 'DK-CORP-202612-01',
    packageId: 'pkg-corp-std',
    packageName: 'Gói Khám Sức Khỏe Doanh Nghiệp Định Kỳ (Chuẩn TT 32/BYT)',
    batchName: 'Đợt 1 - Khối Văn phòng',
    startDate: '2026-12-05',
    endDate: '2026-12-10',
    packageExpiryDate: '2026-12-20',
    timeSlot: '07:00 - 11:30',
    facilityName: 'Cơ sở 1 (Quận 7) - Trung tâm Chẩn đoán Kỹ thuật cao',
    maleEmployees: 12,
    femaleEmployees: 8,
    totalEmployees: 20,
    status: 'OPEN',
    adminConfirmationStatus: 'UNCONFIRMED',
    adminApprovalStatus: 'PENDING',
    createdAt: '2026-11-30T08:00:00Z'
  },
  {
    id: 'batch-202612-02',
    batchCode: 'DOT-202612-02',
    companyId: 'comp-smartopd',
    parentBookingCode: 'DK-CORP-202612-02',
    packageId: 'pkg-corp-vip',
    packageName: 'Gói Khám Tầm Soát Cán Bộ Quản Lý Doanh Nghiệp',
    batchName: 'Đợt 1 - Cán Bộ Quản Lý',
    startDate: '2026-12-15',
    endDate: '2026-12-18',
    packageExpiryDate: '2026-12-28',
    timeSlot: '07:30 - 11:00',
    facilityName: 'Cơ sở 1 (Quận 7) - Trung tâm Chẩn đoán Kỹ thuật cao',
    maleEmployees: 12,
    femaleEmployees: 8,
    totalEmployees: 20,
    status: 'OPEN',
    adminConfirmationStatus: 'CONFIRMED',
    adminApprovalStatus: 'APPROVED',
    createdAt: '2026-11-30T09:30:00Z'
  },
  {
    id: 'batch-202609-01',
    batchCode: 'DOT-202609-01',
    companyId: 'comp-smartopd',
    parentBookingCode: 'DK-CORP-202609-01',
    packageId: 'pkg-corp-office',
    packageName: 'Gói Khám Doanh Nghiệp Văn Phòng (Tầm Soát Cột Sống, Mắt & Mỡ Máu)',
    batchName: 'Đợt Khám Quý 3/2026',
    startDate: '2026-09-10',
    endDate: '2026-09-18',
    packageExpiryDate: '2026-09-18',
    timeSlot: '07:00 - 11:30',
    facilityName: 'Cơ sở 1 (Quận 7) - Trung tâm Chẩn đoán Kỹ thuật cao',
    maleEmployees: 25,
    femaleEmployees: 20,
    totalEmployees: 45,
    status: 'COMPLETED',
    adminConfirmationStatus: 'CONFIRMED',
    adminApprovalStatus: 'APPROVED',
    createdAt: '2026-09-08T08:00:00Z'
  }
];

/** Thành viên đã được gán vào từng đợt khám doanh nghiệp kèm trạng thái đã khám / chưa khám */
export const defaultCorporateParticipants: CorporateExamParticipant[] = [
  {
    id: 'part-1',
    bookingCode: 'DOT-202612-01',
    userId: 'pat-demo-khoa',
    patientCode: 'BN-20261001',
    fullName: 'Nguyễn Minh Khoa',
    phone: '0901 234 567',
    gender: 'Nam',
    age: 29,
    department: 'Phòng Kỹ thuật Phần mềm',
    examStatus: 'EXAMINED',
    completedAt: '05/12/2026 • 09:40',
    resultSummary: 'Sức khỏe Loại I — Chỉ số bình thường'
  },
  {
    id: 'part-2',
    bookingCode: 'DOT-202612-01',
    userId: 'pat-demo-ha',
    patientCode: 'BN-20261002',
    fullName: 'Trần Thị Thanh Hà',
    phone: '0902 345 678',
    gender: 'Nữ',
    age: 27,
    department: 'Phòng Kiểm thử & QA',
    examStatus: 'EXAMINED',
    completedAt: '05/12/2026 • 10:15',
    resultSummary: 'Sức khỏe Loại II — Cận thị nhẹ (-1.5D), thiếu vitamin D'
  },
  {
    id: 'part-3',
    bookingCode: 'DOT-202612-01',
    userId: 'pat-demo-bao',
    patientCode: 'BN-20261003',
    fullName: 'Phạm Quốc Bảo',
    phone: '0903 456 789',
    gender: 'Nam',
    age: 34,
    department: 'Phòng Hạ tầng Cloud',
    examStatus: 'NOT_EXAMINED'
  },
  // Lịch sử đợt khám đã hoàn thành Quý 3/2026 (DOT-202609-01)
  {
    id: 'part-hist-1',
    bookingCode: 'DOT-202609-01',
    userId: 'pat-demo-khoa',
    patientCode: 'BN-20261001',
    fullName: 'Nguyễn Minh Khoa',
    phone: '0901 234 567',
    gender: 'Nam',
    age: 29,
    department: 'Phòng Kỹ thuật Phần mềm',
    examStatus: 'EXAMINED',
    completedAt: '18/09/2026 • 09:20',
    resultSummary: 'Sức khỏe Loại I — Mắt bình thường, cột sống ổn định'
  },
  {
    id: 'part-hist-2',
    bookingCode: 'DOT-202609-01',
    userId: 'pat-demo-ha',
    patientCode: 'BN-20261002',
    fullName: 'Trần Thị Thanh Hà',
    phone: '0902 345 678',
    gender: 'Nữ',
    age: 27,
    department: 'Phòng Kiểm thử & QA',
    examStatus: 'EXAMINED',
    completedAt: '18/09/2026 • 10:05',
    resultSummary: 'Sức khỏe Loại II — Mỏi vai gáy nhẹ, khuyến nghị tập giãn cơ'
  },
  {
    id: 'part-hist-3',
    bookingCode: 'DOT-202609-01',
    userId: 'pat-demo-bao',
    patientCode: 'BN-20261003',
    fullName: 'Phạm Quốc Bảo',
    phone: '0903 456 789',
    gender: 'Nam',
    age: 34,
    department: 'Phòng Hạ tầng Cloud',
    examStatus: 'NOT_EXAMINED'
  },
  {
    id: 'part-hist-4',
    bookingCode: 'DOT-202609-01',
    userId: 'pat-manual-vy',
    patientCode: 'NV-20260904',
    fullName: 'Đỗ Ngọc Thảo Vy',
    phone: '0908 776 554',
    gender: 'Nữ',
    age: 26,
    department: 'Phòng Nhân Sự',
    examStatus: 'NOT_EXAMINED'
  }
];

export function getPartnerCompanies(): PartnerCompany[] {
  try {
    const saved = localStorage.getItem(KEYS.COMPANIES);
    if (saved) {
      const parsed: PartnerCompany[] = JSON.parse(saved);
      const merged = [...parsed];
      for (const def of defaultPartnerCompanies) {
        if (!merged.some((c) => c.id === def.id)) {
          merged.push(def);
        }
      }
      return merged;
    }
  } catch {
    // ignore
  }
  return defaultPartnerCompanies;
}

export function registerPartnerCompany(company: PartnerCompany): PartnerCompany[] {
  const list = getPartnerCompanies();
  const updated = [company, ...list.filter((c) => c.id !== company.id)];
  try {
    localStorage.setItem(KEYS.COMPANIES, JSON.stringify(updated));
  } catch {
    // ignore
  }
  return updated;
}

export function getCompanyMemberships(): CompanyMembershipRecord[] {
  try {
    const saved = localStorage.getItem(KEYS.MEMBERSHIPS);
    if (saved) return JSON.parse(saved);
  } catch {
    // ignore
  }
  try {
    localStorage.setItem(KEYS.MEMBERSHIPS, JSON.stringify(defaultCompanyMemberships));
  } catch {
    // ignore
  }
  return defaultCompanyMemberships;
}

export function saveCompanyMemberships(list: CompanyMembershipRecord[]): void {
  try {
    localStorage.setItem(KEYS.MEMBERSHIPS, JSON.stringify(list));
  } catch {
    // ignore
  }
}

export function getMembershipForUser(user: PatientUser): CompanyMembershipRecord | null {
  const list = getCompanyMemberships();
  return (
    list.find(
      (m) =>
        (m.userId === user.id || m.patientCode === user.patientCode) &&
        (m.status === 'APPROVED' || m.status === 'PENDING')
    ) || null
  );
}

/** Thời hạn hiệu lực mặc định của mỗi mã mời thành viên doanh nghiệp: 1 tiếng (3.600.000 ms) */
const INVITE_CODE_TTL_MS = 60 * 60 * 1000;

export function getCompanyInviteCodes(companyId?: string): CompanyInviteCode[] {
  let list: CompanyInviteCode[] = [];
  try {
    const saved = localStorage.getItem(KEYS.COMPANY_INVITE_CODES);
    if (saved) list = JSON.parse(saved);
  } catch {
    list = [];
  }
  if (!companyId) return list;
  return list.filter((c) => c.companyId === companyId);
}

export function saveCompanyInviteCodes(list: CompanyInviteCode[]): void {
  try {
    localStorage.setItem(KEYS.COMPANY_INVITE_CODES, JSON.stringify(list));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('smart-opd-notifications-updated'));
    }
  } catch {
    // ignore
  }
}

/** Tạo mã mời thành viên mới: dùng 1 lần, hạn 1 tiếng, có thể bấm tạo liên tục nhiều mã */
export function createCompanyInviteCode(
  companyId: string,
  companyName: string,
  createdBy: string
): { invite: CompanyInviteCode; codes: CompanyInviteCode[] } {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += alphabet.charAt(Math.floor(Math.random() * alphabet.length));
  }

  const now = new Date();
  const invite: CompanyInviteCode = {
    id: `inv-${now.getTime()}-${suffix}`,
    code: `INV-${suffix}`,
    companyId,
    companyName,
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + INVITE_CODE_TTL_MS).toISOString(),
    createdBy
  };

  const all = getCompanyInviteCodes();
  const updated = [invite, ...all];
  saveCompanyInviteCodes(updated);
  return { invite, codes: updated.filter((c) => c.companyId === companyId) };
}

export function deleteCompanyInviteCode(codeId: string, companyId?: string): CompanyInviteCode[] {
  const updated = getCompanyInviteCodes().filter((c) => c.id !== codeId);
  saveCompanyInviteCodes(updated);
  return companyId ? updated.filter((c) => c.companyId === companyId) : updated;
}

export function requestJoinCompany(
  user: PatientUser,
  company: PartnerCompany,
  inviteCode: string,
  department?: string
): { memberships: CompanyMembershipRecord[]; error?: string } {
  const list = getCompanyMemberships();
  const normalizedCode = inviteCode.trim().toUpperCase();

  if (!normalizedCode) {
    return {
      memberships: list,
      error: 'Vui lòng nhập Mã mời do Quản trị viên doanh nghiệp cấp!'
    };
  }

  const allCodes = getCompanyInviteCodes();
  const matchedInvite = allCodes.find(
    (c) => c.code.toUpperCase() === normalizedCode && c.companyId === company.id
  );

  if (!matchedInvite) {
    return {
      memberships: list,
      error: `Mã mời "${normalizedCode}" không hợp lệ hoặc không thuộc doanh nghiệp ${company.name}.`
    };
  }

  if (matchedInvite.usedAt) {
    return {
      memberships: list,
      error: `Mã mời "${normalizedCode}" đã được sử dụng (mỗi mã chỉ dùng 1 lần). Vui lòng xin HR mã mời mới!`
    };
  }

  if (new Date(matchedInvite.expiresAt).getTime() <= Date.now()) {
    return {
      memberships: list,
      error: `Mã mời "${normalizedCode}" đã hết hạn (hạn 1 tiếng kể từ lúc tạo). Vui lòng liên hệ HR tạo mã mới!`
    };
  }

  // Đánh dấu mã mời đã sử dụng (chỉ dùng 1 lần)
  const nowIso = new Date().toISOString();
  const updatedCodes = allCodes.map((c) =>
    c.id === matchedInvite.id
      ? {
          ...c,
          usedAt: nowIso,
          usedByUserId: user.id,
          usedByName: user.fullName
        }
      : c
  );
  saveCompanyInviteCodes(updatedCodes);

  // Loại bỏ yêu cầu cũ của user nếu đã bị từ chối hoặc đang chờ
  const filtered = list.filter((m) => m.userId !== user.id && m.patientCode !== user.patientCode);

  const newRecord: CompanyMembershipRecord = {
    id: `mem-${Date.now()}`,
    companyId: company.id,
    companyName: company.name,
    userId: user.id,
    username: user.username,
    patientCode: user.patientCode,
    fullName: user.fullName,
    phone: user.phone || '0909 123 456',
    gender: user.gender || 'Nam',
    age: user.age || 30,
    department: department?.trim() || 'Nhân viên chính thức',
    status: 'PENDING',
    requestedAt: nowIso
  };

  const updated = [newRecord, ...filtered];
  saveCompanyMemberships(updated);

  // Thông báo cho Doanh nghiệp biết có tài khoản cá nhân xin tham gia bằng mã mời
  addCorporateNotification(company.id, {
    id: `corp-notif-join-${newRecord.id}`,
    title: `👤 ${user.fullName} Xin Tham Gia Doanh Nghiệp`,
    message: `Tài khoản ${user.fullName} (${user.patientCode}${newRecord.department ? ` • ${newRecord.department}` : ''}) đã dùng mã mời ${matchedInvite.code} để xin tham gia ${company.name}. Vui lòng phê duyệt hoặc từ chối.`,
    time: 'Vừa xong',
    type: 'SYSTEM',
    targetTab: 'corp-admin',
    isRead: false,
    actionLabel: 'Phê Duyệt Ngay'
  });

  // Thông báo xác nhận cho người cá nhân đã gửi yêu cầu
  addNotificationForUserId(user.id, {
    id: `pat-notif-join-req-${newRecord.id}`,
    title: `📩 Đã Gửi Yêu Cầu Tham Gia ${company.name}`,
    message: `Yêu cầu xin tham gia doanh nghiệp "${company.name}" (mã mời ${matchedInvite.code}) của bạn đã được gửi tới bộ phận HR chờ phê duyệt.`,
    time: 'Vừa xong',
    type: 'SYSTEM',
    targetTab: 'company',
    isRead: false,
    actionLabel: 'Xem Trạng Thái'
  });

  return { memberships: updated };
}

export function removeMembershipById(
  membershipId: string,
  options?: { reason?: 'REJECTED' | 'REMOVED_BY_CORP' | 'CANCELLED_BY_USER' | 'LEFT_BY_USER' }
): CompanyMembershipRecord[] {
  const list = getCompanyMemberships();
  const target = list.find((m) => m.id === membershipId);
  const updated = list.filter((m) => m.id !== membershipId);
  saveCompanyMemberships(updated);

  if (target && options?.reason) {
    if (options.reason === 'REJECTED') {
      addNotificationForUserId(target.userId, {
        id: `pat-notif-reject-${membershipId}-${Date.now()}`,
        title: `❌ Yêu Cầu Tham Gia ${target.companyName} Bị Từ Chối`,
        message: `Rất tiếc, yêu cầu xin tham gia doanh nghiệp "${target.companyName}" của bạn đã bị bộ phận HR từ chối.`,
        time: 'Vừa xong',
        type: 'URGENT',
        targetTab: 'company',
        isRead: false,
        actionLabel: 'Xem Doanh Nghiệp'
      });
    } else if (options.reason === 'REMOVED_BY_CORP') {
      addNotificationForUserId(target.userId, {
        id: `pat-notif-removed-${membershipId}-${Date.now()}`,
        title: `⚠️ Đã Bị Gỡ Khỏi ${target.companyName}`,
        message: `Bộ phận HR của "${target.companyName}" đã xóa tài khoản của bạn khỏi danh sách nhân viên doanh nghiệp.`,
        time: 'Vừa xong',
        type: 'URGENT',
        targetTab: 'company',
        isRead: false,
        actionLabel: 'Kiểm Tra Ngay'
      });
    } else if (options.reason === 'CANCELLED_BY_USER') {
      addCorporateNotification(target.companyId, {
        id: `corp-notif-cancel-${membershipId}-${Date.now()}`,
        title: `↩️ ${target.fullName} Đã Hủy Yêu Cầu Tham Gia`,
        message: `Tài khoản ${target.fullName} (${target.patientCode}) đã rút lại yêu cầu xin tham gia doanh nghiệp.`,
        time: 'Vừa xong',
        type: 'SYSTEM',
        targetTab: 'corp-admin',
        isRead: false,
        actionLabel: 'Xem Quản Trị'
      });
    } else if (options.reason === 'LEFT_BY_USER') {
      addCorporateNotification(target.companyId, {
        id: `corp-notif-left-${membershipId}-${Date.now()}`,
        title: `🚪 ${target.fullName} Đã Rời Doanh Nghiệp`,
        message: `Nhân viên ${target.fullName} (${target.patientCode}) đã rời khỏi danh sách thành viên của ${target.companyName}.`,
        time: 'Vừa xong',
        type: 'SYSTEM',
        targetTab: 'corp-admin',
        isRead: false,
        actionLabel: 'Xem Quản Trị'
      });
    }
  }

  return updated;
}

export function approveMembershipById(membershipId: string): CompanyMembershipRecord[] {
  const list = getCompanyMemberships();
  const target = list.find((m) => m.id === membershipId);
  const updated = list.map((m) =>
    m.id === membershipId
      ? { ...m, status: 'APPROVED' as const, approvedAt: new Date().toISOString() }
      : m
  );
  saveCompanyMemberships(updated);

  // Thông báo cho người cá nhân biết đã được Doanh nghiệp phê duyệt tham gia
  if (target) {
    addNotificationForUserId(target.userId, {
      id: `pat-notif-approved-${membershipId}-${Date.now()}`,
      title: `✅ Đã Được Duyệt Tham Gia ${target.companyName}`,
      message: `Chúc mừng! Bộ phận HR của "${target.companyName}" đã phê duyệt yêu cầu tham gia của bạn. Bạn đã chính thức là thành viên doanh nghiệp.`,
      time: 'Vừa xong',
      type: 'ROUTE',
      targetTab: 'company',
      isRead: false,
      actionLabel: 'Xem Doanh Nghiệp'
    });
  }

  return updated;
}

export function getCorporateBookings(companyId?: string): BookingAppointment[] {
  let list: BookingAppointment[] = defaultCorporateBookings;
  try {
    const saved = localStorage.getItem(KEYS.CORP_BOOKINGS);
    if (saved) {
      list = JSON.parse(saved);
      // Đồng bộ gói mẫu còn hạn sang v2 một lần để đảm bảo test chia đợt từ gói còn thời hạn
      if (!localStorage.getItem('smart_opd_corp_bookings_v2')) {
        const hasV2 = list.some((b) => b.bookingCode === 'DK-CORP-202612-01');
        if (!hasV2) {
          const newDefault = defaultCorporateBookings.find(
            (b) => b.bookingCode === 'DK-CORP-202612-01'
          );
          const customOnes = list.filter(
            (b) =>
              b.bookingCode !== 'DK-CORP-202611-01' &&
              b.bookingCode !== 'DK-CORP-202612-02' &&
              b.bookingCode !== 'DK-CORP-202609-01'
          );
          list = [...customOnes, ...defaultCorporateBookings];
          if (newDefault && !list.some((b) => b.bookingCode === newDefault.bookingCode)) {
            list.push(newDefault);
          }
          localStorage.setItem(KEYS.CORP_BOOKINGS, JSON.stringify(list));
        }
        localStorage.setItem('smart_opd_corp_bookings_v2', '1');
      }
      if (!localStorage.getItem('smart_opd_corp_exp_pkg_v1')) {
        const expPkg = defaultCorporateBookings.find((b) => b.bookingCode === 'DK-CORP-202611-EXP');
        if (expPkg && !list.some((b) => b.bookingCode === expPkg.bookingCode)) {
          list = [...list, expPkg];
          localStorage.setItem(KEYS.CORP_BOOKINGS, JSON.stringify(list));
        }
        localStorage.setItem('smart_opd_corp_exp_pkg_v1', '1');
      }
    } else {
      localStorage.setItem(KEYS.CORP_BOOKINGS, JSON.stringify(defaultCorporateBookings));
      localStorage.setItem('smart_opd_corp_bookings_v2', '1');
      localStorage.setItem('smart_opd_corp_exp_pkg_v1', '1');
    }
  } catch {
    list = defaultCorporateBookings;
  }

  if (!companyId) return list;
  return list.filter((b) => b.companyId === companyId || (!b.companyId && companyId === 'comp-smartopd'));
}

/** Lấy danh sách các đợt khám đã chia từ gói khám doanh nghiệp */
export function getCorporateBatches(companyId?: string): CorporateExamBatch[] {
  let list: CorporateExamBatch[] = defaultCorporateBatches;
  try {
    const saved = localStorage.getItem(KEYS.CORP_BATCHES);
    if (saved && localStorage.getItem('smart_opd_corp_batches_seeded_v2')) {
      list = JSON.parse(saved);
    } else {
      localStorage.setItem(KEYS.CORP_BATCHES, JSON.stringify(defaultCorporateBatches));
      localStorage.setItem('smart_opd_corp_batches_seeded_v2', '1');
      list = defaultCorporateBatches;
    }
  } catch {
    list = defaultCorporateBatches;
  }

  if (!companyId) return list;
  return list.filter((b) => b.companyId === companyId || (!b.companyId && companyId === 'comp-smartopd'));
}

export function saveCorporateBatches(list: CorporateExamBatch[]): void {
  try {
    localStorage.setItem(KEYS.CORP_BATCHES, JSON.stringify(list));
  } catch {
    // ignore
  }
}

/** Tính thống kê phân bổ nhân sự của một gói khám đã đăng ký (còn hạn hay không, đã chia bao nhiêu đợt/người, còn lại bao nhiêu) */
export function getPackageAllocationSummary(
  booking: BookingAppointment,
  allBatches: CorporateExamBatch[]
): {
  totalQuota: number;
  allocatedCount: number;
  remainingQuota: number;
  isExpired: boolean;
} {
  const totalQuota = getCorporateBookingLimit(booking);
  const allocatedCount = allBatches
    .filter((b) => b.parentBookingCode === booking.bookingCode)
    .reduce((sum, b) => sum + (b.totalEmployees || 0), 0);
  const remainingQuota = Math.max(0, totalQuota - allocatedCount);
  const todayStr = getTodayLocalDateStr();
  const isExpired = Boolean(booking.appointmentDate && booking.appointmentDate < todayStr);
  return { totalQuota, allocatedCount, remainingQuota, isExpired };
}

/** Chia một đợt khám mới từ gói khám doanh nghiệp đã đăng ký còn thời hạn */
export function createSplitCorporateBatch(payload: {
  parentBookingCode: string;
  batchName: string;
  startDate: string;
  endDate: string;
  maleEmployees: number;
  femaleEmployees: number;
  companyId?: string;
}): { batches: CorporateExamBatch[]; createdBatch?: CorporateExamBatch; error?: string } {
  const bookings = getCorporateBookings();
  const parentPkg = bookings.find((b) => b.bookingCode === payload.parentBookingCode);
  const allBatches = getCorporateBatches();

  if (!parentPkg) {
    return { batches: allBatches, error: 'Không tìm thấy gói khám đã đăng ký được chọn.' };
  }

  if (parentPkg.status === 'COMPLETED' || parentPkg.status === 'CANCELLED') {
    return { batches: allBatches, error: 'Gói khám này đã hoàn thành hoặc đã hủy, không thể chia thêm đợt.' };
  }

  const todayStr = getTodayLocalDateStr();
  if (parentPkg.appointmentDate < todayStr) {
    return {
      batches: allBatches,
      error: `Gói khám #${parentPkg.bookingCode} đã quá hạn khám (${parentPkg.appointmentDate}), không thể chia đợt mới!`
    };
  }

  if (!payload.startDate || !payload.endDate) {
    return { batches: allBatches, error: 'Vui lòng chọn đầy đủ ngày bắt đầu và ngày kết thúc của đợt khám.' };
  }

  if (payload.startDate > payload.endDate) {
    return { batches: allBatches, error: 'Ngày bắt đầu đợt khám không được lớn hơn ngày kết thúc!' };
  }

  if (payload.endDate > parentPkg.appointmentDate) {
    return {
      batches: allBatches,
      error: `Ngày kết thúc đợt (${payload.endDate}) không được vượt quá hạn ngày khám của gói (${parentPkg.appointmentDate})!`
    };
  }

  const { remainingQuota, totalQuota } = getPackageAllocationSummary(parentPkg, allBatches);
  const totalNew = payload.maleEmployees + payload.femaleEmployees;

  if (totalNew <= 0) {
    return { batches: allBatches, error: 'Tổng số người khám của đợt phải lớn hơn 0.' };
  }

  if (totalNew > remainingQuota) {
    return {
      batches: allBatches,
      error: `Số người chia vào đợt (${totalNew}) vượt quá số lượng còn lại chưa chia (${remainingQuota}/${totalQuota} người) của gói!`
    };
  }

  const rand = Math.floor(100 + Math.random() * 900);
  const ym = payload.startDate.slice(0, 7).replace('-', '');
  const batchCode = `DOT-${ym}-${rand}`;
  const existingForPkg = allBatches.filter((b) => b.parentBookingCode === parentPkg.bookingCode).length;

  const createdBatch: CorporateExamBatch = {
    id: `batch-${Date.now()}`,
    batchCode,
    companyId: payload.companyId || parentPkg.companyId || 'comp-smartopd',
    parentBookingCode: parentPkg.bookingCode,
    packageId: parentPkg.packageId || 'pkg-corp-std',
    packageName: parentPkg.packageName,
    batchName: payload.batchName.trim() || `Đợt ${existingForPkg + 1}`,
    startDate: payload.startDate,
    endDate: payload.endDate,
    packageExpiryDate: parentPkg.appointmentDate,
    timeSlot: parentPkg.timeSlot || '07:00 - 11:30',
    facilityName: parentPkg.facilityName || 'Cơ sở 1 (Quận 7) - Trung tâm Chẩn đoán Kỹ thuật cao',
    maleEmployees: payload.maleEmployees,
    femaleEmployees: payload.femaleEmployees,
    totalEmployees: totalNew,
    status: 'OPEN',
    adminConfirmationStatus: 'UNCONFIRMED',
    adminApprovalStatus: 'PENDING',
    createdAt: new Date().toISOString()
  };

  const updated = [createdBatch, ...allBatches];
  saveCorporateBatches(updated);

  addCorporateNotification(createdBatch.companyId, {
    id: `corp-notif-split-${batchCode}`,
    title: `📅 Đã Chia Đợt Khám Mới #${batchCode}`,
    message: `${createdBatch.batchName} (${totalNew} NV • ${payload.startDate} → ${payload.endDate}) từ gói #${parentPkg.bookingCode} đã được tạo ở trạng thái Mở Khóa • Chờ Duyệt.`,
    time: 'Vừa xong',
    type: 'APPOINTMENT',
    targetTab: 'corp-batches',
    isRead: false,
    actionLabel: 'Thêm Nhân Viên'
  });

  return { batches: updated, createdBatch };
}

/** Đánh dấu một đợt khám đã chia là hoàn thành -> chuyển sang Lịch Sử */
export function completeSplitCorporateBatch(batchCode: string): CorporateExamBatch[] {
  const list = getCorporateBatches();
  const updated = list.map((b) =>
    b.batchCode === batchCode ? { ...b, status: 'COMPLETED' as const } : b
  );
  saveCorporateBatches(updated);
  return updated;
}

/** Xóa một đợt khám đã chia (giải phóng lại số suất chưa dùng cho gói gốc và xóa danh sách nhân viên trong đợt) */
export function deleteSplitCorporateBatch(batchCode: string): CorporateExamBatch[] {
  const list = getCorporateBatches();
  const updated = list.filter((b) => b.batchCode !== batchCode);
  saveCorporateBatches(updated);

  const participants = getCorporateParticipants();
  const remainingParticipants = participants.filter((p) => p.bookingCode !== batchCode);
  saveCorporateParticipants(remainingParticipants);

  return updated;
}

/** Gửi yêu cầu chỉnh sửa thông tin đợt khám (tên đợt, thời gian, số lượng thành viên) khi đang mở khóa */
export function requestSplitBatchHeadcountUpdate(
  batchCode: string,
  payload: {
    batchName?: string;
    startDate?: string;
    endDate?: string;
    maleEmployees: number;
    femaleEmployees: number;
    reasonNote?: string;
    requestedBy: string;
  }
): { batches: CorporateExamBatch[]; error?: string } {
  const allBatches = getCorporateBatches();
  const target = allBatches.find((b) => b.batchCode === batchCode);

  if (!target) {
    return { batches: allBatches, error: 'Không tìm thấy đợt khám cần chỉnh sửa.' };
  }

  if (target.adminConfirmationStatus === 'CONFIRMED') {
    return {
      batches: allBatches,
      error: 'Đợt khám đang ở trạng thái Đã Khóa nên không thể chỉnh sửa.'
    };
  }

  const parentPkg = getCorporateBookings().find((p) => p.bookingCode === target.parentBookingCode);
  const maxPackageExpiry = parentPkg?.appointmentDate || target.packageExpiryDate;
  const nextStartDate = payload.startDate?.trim() || target.startDate;
  const nextEndDate = payload.endDate?.trim() || target.endDate;
  const nextBatchName = payload.batchName?.trim() || target.batchName;

  if (!nextStartDate || !nextEndDate) {
    return { batches: allBatches, error: 'Vui lòng chọn đầy đủ Từ ngày và Đến ngày cho đợt khám.' };
  }

  if (nextStartDate > nextEndDate) {
    return {
      batches: allBatches,
      error: 'Ngày bắt đầu đợt không được lớn hơn ngày kết thúc!'
    };
  }

  if (nextEndDate > maxPackageExpiry) {
    return {
      batches: allBatches,
      error: `Ngày kết thúc đợt (${nextEndDate}) không được quá hạn ngày khám của gói (${maxPackageExpiry})!`
    };
  }

  const totalNew = payload.maleEmployees + payload.femaleEmployees;

  if (parentPkg) {
    const otherBatchesTotal = allBatches
      .filter((b) => b.parentBookingCode === parentPkg.bookingCode && b.batchCode !== batchCode)
      .reduce((sum, b) => sum + (b.totalEmployees || 0), 0);
    const parentLimit = getCorporateBookingLimit(parentPkg);
    const maxAllowedForThisBatch = Math.max(0, parentLimit - otherBatchesTotal);

    if (totalNew > maxAllowedForThisBatch) {
      return {
        batches: allBatches,
        error: `Số lượng mới (${totalNew}) vượt quá tổng nhân viên còn khả dụng của gói #${parentPkg.bookingCode} (tối đa ${maxAllowedForThisBatch}/${parentLimit} người)!`
      };
    }
  }

  const updated = allBatches.map((b) =>
    b.batchCode === batchCode
      ? {
          ...b,
          batchName: nextBatchName,
          startDate: nextStartDate,
          endDate: nextEndDate,
          maleEmployees: payload.maleEmployees,
          femaleEmployees: payload.femaleEmployees,
          totalEmployees: totalNew,
          adminConfirmationStatus: 'UNCONFIRMED' as const,
          pendingHeadcountRequest: {
            batchName: nextBatchName,
            startDate: nextStartDate,
            endDate: nextEndDate,
            maleEmployees: payload.maleEmployees,
            femaleEmployees: payload.femaleEmployees,
            totalEmployees: totalNew,
            reasonNote: payload.reasonNote?.trim() || undefined,
            requestedAt: new Date().toISOString(),
            requestedBy: payload.requestedBy
          }
        }
      : b
  );
  saveCorporateBatches(updated);

  addCorporateNotification(target.companyId, {
    id: `corp-notif-headcount-${batchCode}-${Date.now()}`,
    title: `📩 Đã Cập Nhật Đợt #${batchCode}`,
    message: `Thông tin "${nextBatchName}" đã được cập nhật: thời gian ${nextStartDate} → ${nextEndDate}, ${totalNew} người (Nam: ${payload.maleEmployees}, Nữ: ${payload.femaleEmployees}).`,
    time: 'Vừa xong',
    type: 'SYSTEM',
    targetTab: 'corp-batches',
    isRead: false,
    actionLabel: 'Xem Đợt Khám'
  });

  return { batches: updated };
}

/** Chuyển trạng thái khóa (Đã Khóa / Mở Khóa) của một đợt khám đã chia; khi mở khóa từ trạng thái Đã Khóa cần kèm lý do gửi Admin */
export function toggleSplitBatchLock(
  batchCode: string,
  unlockReason?: string
): {
  batches: CorporateExamBatch[];
  nextLocked?: boolean;
  error?: string;
} {
  const allBatches = getCorporateBatches();
  const target = allBatches.find((b) => b.batchCode === batchCode);
  if (!target) {
    return { batches: allBatches, error: 'Không tìm thấy đợt khám cần cập nhật trạng thái khóa.' };
  }

  const isCurrentlyLocked = target.adminConfirmationStatus === 'CONFIRMED';
  const nextLocked = !isCurrentlyLocked;
  const trimmedReason = unlockReason?.trim() || '';

  if (!nextLocked && !trimmedReason) {
    return {
      batches: allBatches,
      error: 'Vui lòng nhập lý do xin mở khóa đợt khám để gửi tới Admin!'
    };
  }

  const nowIso = new Date().toISOString();
  const updated = allBatches.map((b) => {
    if (b.batchCode !== batchCode) return b;
    return {
      ...b,
      adminConfirmationStatus: nextLocked ? ('CONFIRMED' as const) : ('UNCONFIRMED' as const),
      adminApprovalStatus: nextLocked ? b.adminApprovalStatus || ('PENDING' as const) : ('PENDING' as const),
      unlockRequestReason: !nextLocked ? trimmedReason : undefined,
      unlockRequestedAt: !nextLocked ? nowIso : undefined
    };
  });
  saveCorporateBatches(updated);

  if (!nextLocked) {
    addCorporateNotification(target.companyId, {
      id: `corp-notif-unlock-${batchCode}-${Date.now()}`,
      title: `🔓 Đã Gửi Lý Do Mở Khóa Đợt #${batchCode}`,
      message: `Đã gửi lý do mở khóa "${target.batchName}" tới Admin: "${trimmedReason}". Đợt khám đã chuyển sang Mở Khóa & Chờ Duyệt.`,
      time: 'Vừa xong',
      type: 'SYSTEM',
      targetTab: 'corp-batches',
      isRead: false,
      actionLabel: 'Xem Đợt Khám'
    });
  }

  return { batches: updated, nextLocked };
}

/** Gửi hồ sơ đợt khám hiện tại tới Admin bệnh viện để chờ phê duyệt */
export function submitSplitBatchToAdmin(
  batchCode: string,
  submittedBy: string
): { batches: CorporateExamBatch[]; batch?: CorporateExamBatch; error?: string } {
  const allBatches = getCorporateBatches();
  const target = allBatches.find((b) => b.batchCode === batchCode);
  if (!target) {
    return { batches: allBatches, error: 'Không tìm thấy đợt khám cần gửi Admin.' };
  }

  const nowIso = new Date().toISOString();
  let updatedBatch: CorporateExamBatch | undefined;
  const updated = allBatches.map((b) => {
    if (b.batchCode !== batchCode) return b;
    updatedBatch = {
      ...b,
      adminApprovalStatus: 'PENDING',
      sentToAdminAt: nowIso
    };
    return updatedBatch;
  });
  saveCorporateBatches(updated);

  const participantCount = getCorporateParticipants().filter(
    (p) => p.bookingCode === batchCode
  ).length;

  addCorporateNotification(target.companyId, {
    id: `corp-notif-send-admin-${batchCode}-${Date.now()}`,
    title: `📤 Đã Gửi Đợt #${batchCode} Tới Admin`,
    message: `${submittedBy} đã gửi hồ sơ đợt "${target.batchName}" (${participantCount}/${target.totalEmployees} NV, từ ${target.startDate} → ${target.endDate}) tới Admin chờ duyệt.`,
    time: 'Vừa xong',
    type: 'SYSTEM',
    targetTab: 'corp-batches',
    isRead: false,
    actionLabel: 'Xem Đợt Khám'
  });

  return { batches: updated, batch: updatedBatch };
}

export function saveCorporateBookings(list: BookingAppointment[]): void {
  try {
    localStorage.setItem(KEYS.CORP_BOOKINGS, JSON.stringify(list));
  } catch {
    // ignore
  }
}

export function addCorporateBooking(booking: BookingAppointment): BookingAppointment[] {
  const list = getCorporateBookings();
  const updated = [booking, ...list.filter((b) => b.bookingCode !== booking.bookingCode)];
  saveCorporateBookings(updated);
  return updated;
}

export function completeCorporateBooking(bookingCode: string): BookingAppointment[] {
  const list = getCorporateBookings();
  const updated = list.map((b) =>
    b.bookingCode === bookingCode ? { ...b, status: 'COMPLETED' as const } : b
  );
  saveCorporateBookings(updated);
  return updated;
}

/** Xóa một đợt khám doanh nghiệp (đang mở hoặc đã hoàn thành trong lịch sử) cùng danh sách nhân viên gắn với đợt đó */
export function deleteCorporateBooking(bookingCode: string): BookingAppointment[] {
  const list = getCorporateBookings();
  const updated = list.filter((b) => b.bookingCode !== bookingCode);
  saveCorporateBookings(updated);

  const participants = getCorporateParticipants();
  const remainingParticipants = participants.filter((p) => p.bookingCode !== bookingCode);
  saveCorporateParticipants(remainingParticipants);

  return updated;
}

/** Gửi yêu cầu chỉnh sửa số lượng thành viên đã đăng ký của một đợt khám chưa xác nhận tới Admin */
export function requestCorporateBatchHeadcountUpdate(
  bookingCode: string,
  payload: {
    maleEmployees: number;
    femaleEmployees: number;
    reasonNote?: string;
    requestedBy: string;
  }
): { bookings: BookingAppointment[]; error?: string } {
  const list = getCorporateBookings();
  const target = list.find((b) => b.bookingCode === bookingCode);

  if (!target) {
    return { bookings: list, error: 'Không tìm thấy đợt khám cần chỉnh sửa.' };
  }

  if (target.adminConfirmationStatus === 'CONFIRMED') {
    return {
      bookings: list,
      error: 'Đợt khám đã được Admin xác nhận nên không thể chỉnh sửa số lượng thành viên đã đăng ký.'
    };
  }

  const totalEmployees = payload.maleEmployees + payload.femaleEmployees;
  const updated = list.map((b) =>
    b.bookingCode === bookingCode
      ? {
          ...b,
          maleEmployees: payload.maleEmployees,
          femaleEmployees: payload.femaleEmployees,
          totalEmployees,
          estimatedEmployees: `${totalEmployees} nhân sự (Nam: ${payload.maleEmployees} • Nữ: ${payload.femaleEmployees})`,
          adminConfirmationStatus: 'UNCONFIRMED' as const,
          pendingHeadcountRequest: {
            maleEmployees: payload.maleEmployees,
            femaleEmployees: payload.femaleEmployees,
            totalEmployees,
            reasonNote: payload.reasonNote?.trim() || undefined,
            requestedAt: new Date().toISOString(),
            requestedBy: payload.requestedBy
          }
        }
      : b
  );
  saveCorporateBookings(updated);

  const compId = target.companyId || 'comp-smartopd';
  addCorporateNotification(compId, {
    id: `corp-notif-headcount-${bookingCode}-${Date.now()}`,
    title: `📩 Đã Gửi YC Điều Chỉnh Đợt #${bookingCode}`,
    message: `Yêu cầu điều chỉnh số lượng thành viên lên ${totalEmployees} người (Nam: ${payload.maleEmployees}, Nữ: ${payload.femaleEmployees}) đã được gửi tới Admin bệnh viện chờ xác nhận.`,
    time: 'Vừa xong',
    type: 'SYSTEM',
    targetTab: 'corp-batches',
    isRead: false,
    actionLabel: 'Xem Đợt Khám'
  });

  return { bookings: updated };
}

/** Danh sách thông báo mặc định cho cổng Doanh nghiệp */
function getDefaultCorporateNotifications(companyId: string): PatientNotificationItem[] {
  if (companyId === 'comp-smartopd') {
    return [
      {
        id: 'corp-notif-pending-member',
        title: '👤 Yêu Cầu Gia Nhập Doanh Nghiệp Mới',
        message: 'Nhân viên Hoàng Thị Mỹ Linh (BN-20261004) đã gửi yêu cầu tham gia Công ty Smart OPD. Vui lòng xem xét phê duyệt.',
        time: '15 phút trước',
        type: 'SYSTEM',
        targetTab: 'corp-admin',
        isRead: false,
        actionLabel: 'Đến Trang Quản Trị'
      },
      {
        id: 'corp-notif-batch-unconfirmed',
        title: '⏳ Đợt Khám #DK-CORP-202611-01 Chờ Xác Nhận',
        message: 'Đợt khám định kỳ TT 32/BYT (100 NV) đang ở trạng thái Chưa Xác Nhận. Bạn vẫn có thể điều chỉnh số lượng trước khi Admin chốt.',
        time: '1 giờ trước',
        type: 'APPOINTMENT',
        targetTab: 'corp-batches',
        isRead: false,
        actionLabel: 'Quản Lý Đợt Khám'
      },
      {
        id: 'corp-notif-batch-confirmed',
        title: '✅ Admin Đã Xác Nhận Đợt #DK-CORP-202612-02',
        message: 'Gói Khám Tầm Soát Cán Bộ Quản Lý (20 NV) đã được Admin xác nhận lịch khám chính thức.',
        time: 'Hôm qua 14:20',
        type: 'RESULT',
        targetTab: 'corp-batches',
        isRead: true,
        actionLabel: 'Xem Chi Tiết Đợt'
      }
    ];
  }

  return [
    {
      id: `corp-notif-welcome-${companyId}`,
      title: '🏢 Cổng Doanh Nghiệp Sẵn Sàng Hoạt Động',
      message: 'Bạn có thể tạo mới đợt khám doanh nghiệp, thêm nhân viên tham gia và theo dõi thông báo xác nhận từ Admin tại đây.',
      time: 'Hôm nay',
      type: 'SYSTEM',
      targetTab: 'corp-batches',
      isRead: false,
      actionLabel: 'Mở Đợt Khám'
    }
  ];
}

export function getCorporateNotifications(companyId?: string): PatientNotificationItem[] {
  const cid = companyId || 'comp-smartopd';
  const key = `smart_opd_corp_notifications_${cid}`;
  try {
    const saved = localStorage.getItem(key);
    if (saved) return JSON.parse(saved);
  } catch {
    // ignore
  }
  const defaults = getDefaultCorporateNotifications(cid);
  saveCorporateNotifications(cid, defaults);
  return defaults;
}

export function saveCorporateNotifications(
  companyId: string | undefined,
  list: PatientNotificationItem[]
): void {
  const cid = companyId || 'comp-smartopd';
  try {
    localStorage.setItem(`smart_opd_corp_notifications_${cid}`, JSON.stringify(list));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('smart-opd-notifications-updated'));
    }
  } catch {
    // ignore
  }
}

export function addCorporateNotification(
  companyId: string | undefined,
  notif: PatientNotificationItem
): PatientNotificationItem[] {
  const cid = companyId || 'comp-smartopd';
  const current = getCorporateNotifications(cid);
  const updated = [notif, ...current];
  saveCorporateNotifications(cid, updated);
  return updated;
}

export function getCorporateParticipants(bookingCode?: string): CorporateExamParticipant[] {
  let list: CorporateExamParticipant[] = defaultCorporateParticipants;
  try {
    const saved = localStorage.getItem(KEYS.CORP_PARTICIPANTS);
    if (saved) {
      list = JSON.parse(saved);
      // Di chuyển mã đợt mẫu cũ sang mã đợt đã chia (DOT-...) 1 lần
      if (!localStorage.getItem('smart_opd_corp_part_migrated_v2')) {
        list = list.map((p) => {
          if (p.bookingCode === 'DK-CORP-202611-01') return { ...p, bookingCode: 'DOT-202612-01' };
          if (p.bookingCode === 'DK-CORP-202609-01') return { ...p, bookingCode: 'DOT-202609-01' };
          return p;
        });
        for (const hp of defaultCorporateParticipants) {
          if (!list.some((p) => p.id === hp.id)) {
            list.push(hp);
          }
        }
        localStorage.setItem(KEYS.CORP_PARTICIPANTS, JSON.stringify(list));
        localStorage.setItem('smart_opd_corp_part_migrated_v2', '1');
      }
    } else {
      localStorage.setItem(KEYS.CORP_PARTICIPANTS, JSON.stringify(defaultCorporateParticipants));
      localStorage.setItem('smart_opd_corp_part_migrated_v2', '1');
    }
  } catch {
    list = defaultCorporateParticipants;
  }

  if (!bookingCode) return list;
  return list.filter((p) => p.bookingCode === bookingCode);
}

export function saveCorporateParticipants(list: CorporateExamParticipant[]): void {
  try {
    localStorage.setItem(KEYS.CORP_PARTICIPANTS, JSON.stringify(list));
  } catch {
    // ignore
  }
}

function isSplitBatchLocked(bookingCode: string): boolean {
  return getCorporateBatches().some(
    (b) => b.batchCode === bookingCode && b.adminConfirmationStatus === 'CONFIRMED'
  );
}

export function addMembersToCorporateBooking(
  bookingCode: string,
  members: CompanyMembershipRecord[],
  maxLimit?: number
): CorporateExamParticipant[] {
  const current = getCorporateParticipants();
  if (isSplitBatchLocked(bookingCode)) {
    return current;
  }
  const inBatch = current.filter((p) => p.bookingCode === bookingCode);
  const existingKeys = new Set(inBatch.map((p) => p.userId));

  const remaining = maxLimit !== undefined ? Math.max(0, maxLimit - inBatch.length) : members.length;

  const additions: CorporateExamParticipant[] = members
    .filter((m) => !existingKeys.has(m.userId))
    .slice(0, remaining)
    .map((m) => ({
      id: `part-${bookingCode}-${m.userId}-${Date.now()}`,
      bookingCode,
      userId: m.userId,
      patientCode: m.patientCode,
      fullName: m.fullName,
      phone: m.phone,
      gender: m.gender,
      age: m.age,
      department: m.department,
      examStatus: 'NOT_EXAMINED' as const
    }));

  const updated = [...current, ...additions];
  saveCorporateParticipants(updated);

  // Thông báo cho từng thành viên cá nhân khi được doanh nghiệp add vào đợt khám
  if (additions.length > 0) {
    const splitBatch = getCorporateBatches().find((b) => b.batchCode === bookingCode);
    const parentBooking = getCorporateBookings().find((b) => b.bookingCode === bookingCode);
    const pkgName = splitBatch?.packageName || parentBooking?.packageName || 'Khám sức khỏe đoàn';
    const dateRangeText = splitBatch
      ? `từ ${splitBatch.startDate} đến ${splitBatch.endDate}`
      : parentBooking
        ? `ngày ${parentBooking.appointmentDate}`
        : '';

    for (const part of additions) {
      addNotificationForUserId(part.userId, {
        id: `pat-notif-batch-${bookingCode}-${part.userId}-${Date.now()}`,
        title: `📅 Được Thêm Vào Đợt Khám #${bookingCode}`,
        message: `Doanh nghiệp đã thêm bạn vào ${splitBatch ? `${splitBatch.batchName} — ` : ''}"${pkgName}"${dateRangeText ? ` (${dateRangeText})` : ''}.`,
        time: 'Vừa xong',
        type: 'APPOINTMENT',
        targetTab: 'company',
        isRead: false,
        actionLabel: 'Xem Lịch Khám DN'
      });
    }
  }

  return updated;
}

export function addManualParticipantToBooking(
  bookingCode: string,
  info: {
    fullName: string;
    age: number;
    phone: string;
    gender: 'Nam' | 'Nữ';
    department?: string;
  },
  maxLimit?: number
): { participants: CorporateExamParticipant[]; error?: string } {
  const current = getCorporateParticipants();
  if (isSplitBatchLocked(bookingCode)) {
    return {
      participants: current,
      error: 'Đợt khám đang ở trạng thái Đã Khóa nên không thể thêm nhân viên mới!'
    };
  }
  const inBatch = current.filter((p) => p.bookingCode === bookingCode);

  if (maxLimit !== undefined && inBatch.length >= maxLimit) {
    return {
      participants: current,
      error: `Số lượng nhân viên đã đạt tối đa (${maxLimit} người theo gói đăng ký)! Không thể thêm vượt quá.`
    };
  }

  const ts = Date.now();
  const newParticipant: CorporateExamParticipant = {
    id: `part-manual-${bookingCode}-${ts}`,
    bookingCode,
    userId: `manual-${ts}`,
    patientCode: `NV-${ts.toString().slice(-6)}`,
    fullName: info.fullName.trim(),
    phone: info.phone.trim(),
    gender: info.gender,
    age: info.age,
    department: info.department?.trim() || 'Nhân viên công ty',
    examStatus: 'NOT_EXAMINED'
  };

  const updated = [...current, newParticipant];
  saveCorporateParticipants(updated);
  return { participants: updated };
}

export function toggleParticipantExamStatus(participantId: string): CorporateExamParticipant[] {
  const list = getCorporateParticipants();
  const nowStr = new Date().toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });

  const updated = list.map((p) => {
    if (p.id !== participantId) return p;
    const isNowExamined = p.examStatus === 'NOT_EXAMINED';
    return {
      ...p,
      examStatus: isNowExamined ? ('EXAMINED' as const) : ('NOT_EXAMINED' as const),
      completedAt: isNowExamined ? nowStr : undefined,
      resultSummary: isNowExamined ? 'Đã hoàn tất khám theo gói doanh nghiệp' : undefined
    };
  });

  saveCorporateParticipants(updated);
  return updated;
}

export function removeParticipantFromBooking(participantId: string): CorporateExamParticipant[] {
  const list = getCorporateParticipants();
  const target = list.find((p) => p.id === participantId);
  if (target && isSplitBatchLocked(target.bookingCode)) {
    return list;
  }
  const updated = list.filter((p) => p.id !== participantId);
  saveCorporateParticipants(updated);
  return updated;
}

/** Lấy toàn bộ yêu cầu chỉnh sửa hồ sơ doanh nghiệp gửi tới Admin */
export function getCompanyProfileUpdateRequests(): CompanyProfileUpdateRequest[] {
  try {
    const saved = localStorage.getItem(KEYS.CORP_PROFILE_REQUESTS);
    if (saved) return JSON.parse(saved);
  } catch {
    // ignore
  }
  return [];
}

/** Lấy yêu cầu chỉnh sửa gần nhất đang chờ Admin duyệt của một doanh nghiệp */
export function getPendingCompanyProfileRequest(
  companyId: string
): CompanyProfileUpdateRequest | null {
  const list = getCompanyProfileUpdateRequests();
  return (
    list.find((r) => r.companyId === companyId && r.status === 'PENDING_ADMIN') || null
  );
}

/** Gửi yêu cầu chỉnh sửa thông tin doanh nghiệp tới Admin bệnh viện */
export function submitCompanyProfileUpdateRequest(
  payload: Omit<CompanyProfileUpdateRequest, 'id' | 'status' | 'submittedAt'>
): CompanyProfileUpdateRequest {
  const list = getCompanyProfileUpdateRequests();
  const newReq: CompanyProfileUpdateRequest = {
    ...payload,
    id: `req-corp-prof-${Date.now()}`,
    status: 'PENDING_ADMIN',
    submittedAt: new Date().toISOString()
  };

  // Thay thế yêu cầu PENDING_ADMIN trước đó của cùng doanh nghiệp (nếu có) bằng bản mới nhất
  const filtered = list.filter(
    (r) => !(r.companyId === payload.companyId && r.status === 'PENDING_ADMIN')
  );
  const updated = [newReq, ...filtered];
  try {
    localStorage.setItem(KEYS.CORP_PROFILE_REQUESTS, JSON.stringify(updated));
  } catch {
    // ignore
  }
  addCorporateNotification(payload.companyId, {
    id: `corp-notif-prof-${Date.now()}`,
    title: '🏢 Đã Gửi YC Cập Nhật Hồ Sơ Tới Admin',
    message: `Yêu cầu chỉnh sửa thông tin doanh nghiệp "${payload.companyName}" đã được gửi tới Admin bệnh viện chờ duyệt.`,
    time: 'Vừa xong',
    type: 'SYSTEM',
    targetTab: 'corp-profile',
    isRead: false,
    actionLabel: 'Xem Hồ Sơ'
  });
  return newReq;
}

/** Hủy yêu cầu chỉnh sửa thông tin doanh nghiệp đang chờ duyệt */
export function cancelCompanyProfileUpdateRequest(companyId: string): void {
  const list = getCompanyProfileUpdateRequests();
  const updated = list.filter(
    (r) => !(r.companyId === companyId && r.status === 'PENDING_ADMIN')
  );
  try {
    localStorage.setItem(KEYS.CORP_PROFILE_REQUESTS, JSON.stringify(updated));
  } catch {
    // ignore
  }
}

function getExamSharePrefsMap(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(KEYS.EXAM_SHARE_PREFS);
    if (raw) return JSON.parse(raw) as Record<string, boolean>;
  } catch {
    // ignore
  }
  return {};
}

/** Kiểm tra bệnh nhân cá nhân có cho phép doanh nghiệp xem chi tiết kết quả khám không (mặc định: false để bảo mật) */
export function getUserExamResultSharePreference(identity: {
  id?: string;
  patientCode?: string;
}): boolean {
  const map = getExamSharePrefsMap();
  if (identity.id && typeof map[identity.id] === 'boolean') {
    return map[identity.id];
  }
  if (identity.patientCode && typeof map[identity.patientCode] === 'boolean') {
    return map[identity.patientCode];
  }
  return false;
}

export interface CsvImportEmployeeRow {
  fullName: string;
  phoneNumber: string;
  idCardNumber: string;
  dateOfBirth: string;
  gender: 'Nam' | 'Nữ';
  employeeCode: string;
  department: string;
}

/** Gán toàn bộ nhân viên đang hoạt động (APPROVED) của công ty vào một đợt khám chưa khóa */
export function assignAllApprovedMembersToBatch(
  batchCode: string,
  companyId: string,
  maxLimit: number
): { participants: CorporateExamParticipant[]; addedCount: number; error?: string } {
  const current = getCorporateParticipants();
  if (isSplitBatchLocked(batchCode)) {
    return {
      participants: current,
      addedCount: 0,
      error: 'Đợt khám đang ở trạng thái Đã Khóa nên không thể gán thêm nhân viên!'
    };
  }

  const approvedMembers = getCompanyMemberships().filter(
    (m) => m.companyId === companyId && m.status === 'APPROVED'
  );
  const inBatch = current.filter((p) => p.bookingCode === batchCode);
  const existingKeys = new Set(inBatch.map((p) => p.userId));
  const candidates = approvedMembers.filter((m) => !existingKeys.has(m.userId));
  const remaining = Math.max(0, maxLimit - inBatch.length);

  if (remaining <= 0) {
    return {
      participants: current,
      addedCount: 0,
      error: `Đợt khám đã đủ tối đa (${maxLimit}/${maxLimit}) nhân viên.`
    };
  }

  if (candidates.length === 0) {
    return {
      participants: current,
      addedCount: 0,
      error: 'Tất cả nhân viên đang hoạt động của công ty đã được gán vào đợt này.'
    };
  }

  const toAssign = candidates.slice(0, remaining);
  const updated = addMembersToCorporateBooking(batchCode, toAssign, maxLimit);
  return { participants: updated, addedCount: toAssign.length };
}

/** Import danh sách nhân viên hợp lệ từ file CSV vào đợt khám */
export function importCsvParticipantsToBatch(
  batchCode: string,
  rows: CsvImportEmployeeRow[],
  maxLimit: number
): { participants: CorporateExamParticipant[]; addedCount: number; error?: string } {
  const current = getCorporateParticipants();
  if (isSplitBatchLocked(batchCode)) {
    return {
      participants: current,
      addedCount: 0,
      error: 'Đợt khám đang ở trạng thái Đã Khóa nên không thể import nhân viên!'
    };
  }

  const inBatch = current.filter((p) => p.bookingCode === batchCode);
  const remaining = Math.max(0, maxLimit - inBatch.length);
  if (remaining <= 0) {
    return {
      participants: current,
      addedCount: 0,
      error: `Đợt khám đã đủ tối đa ${maxLimit} nhân viên.`
    };
  }

  const nowYear = new Date().getFullYear();
  const batchSlice = rows.slice(0, remaining);
  const tsBase = Date.now();
  const additions: CorporateExamParticipant[] = batchSlice.map((row, idx) => {
    const birthYear = parseInt(row.dateOfBirth.slice(0, 4), 10);
    const computedAge =
      !Number.isNaN(birthYear) && birthYear > 1920 && birthYear <= nowYear
        ? nowYear - birthYear
        : 28;
    return {
      id: `part-csv-${batchCode}-${tsBase}-${idx}`,
      bookingCode: batchCode,
      userId: `csv-${row.employeeCode || tsBase}-${idx}`,
      patientCode: row.employeeCode || `NV-${String(tsBase + idx).slice(-6)}`,
      fullName: row.fullName,
      phone: row.phoneNumber,
      gender: row.gender,
      age: computedAge,
      department: row.department || 'Nhân viên công ty',
      idCardNumber: row.idCardNumber,
      dateOfBirth: row.dateOfBirth,
      employeeCode: row.employeeCode,
      progressStatus: 'NOT_SCHEDULED',
      examStatus: 'NOT_EXAMINED'
    };
  });

  const updated = [...current, ...additions];
  saveCorporateParticipants(updated);
  return { participants: updated, addedCount: additions.length };
}

/** Xác định trạng thái tiến độ 4 mức của nhân viên trong đợt khám: Chưa đặt lịch / Đã đặt lịch / Đã khám / Hết hạn */
export function getParticipantProgressStatus(
  part: CorporateExamParticipant,
  batchEndDate: string,
  todayStr: string
): 'NOT_SCHEDULED' | 'SCHEDULED' | 'EXAMINED' | 'EXPIRED' {
  if (part.examStatus === 'EXAMINED' || part.progressStatus === 'EXAMINED') {
    return 'EXAMINED';
  }
  if (batchEndDate && batchEndDate < todayStr) {
    return 'EXPIRED';
  }
  if (part.progressStatus === 'SCHEDULED' || Boolean(part.scheduledDate)) {
    return 'SCHEDULED';
  }
  return 'NOT_SCHEDULED';
}

/** Bệnh nhân cá nhân đặt lịch hoặc đổi lịch khám trong khoảng hiệu lực của suất gói doanh nghiệp */
export function scheduleParticipantBatchSlot(
  participantId: string,
  scheduledDate: string
): CorporateExamParticipant[] {
  const list = getCorporateParticipants();
  const updated = list.map((p) =>
    p.id === participantId
      ? {
          ...p,
          scheduledDate,
          progressStatus: 'SCHEDULED' as const
        }
      : p
  );
  saveCorporateParticipants(updated);
  try {
    window.dispatchEvent(new CustomEvent('smart-opd-notifications-updated'));
  } catch {
    // ignore
  }
  return updated;
}

/** Bệnh nhân cá nhân thu hồi lịch đã đặt (chưa check-in & chưa hết hạn) -> quay về Khả dụng */
export function cancelParticipantBatchSchedule(
  participantId: string
): CorporateExamParticipant[] {
  const list = getCorporateParticipants();
  const updated = list.map((p) =>
    p.id === participantId
      ? {
          ...p,
          scheduledDate: undefined,
          progressStatus: 'NOT_SCHEDULED' as const
        }
      : p
  );
  saveCorporateParticipants(updated);
  try {
    window.dispatchEvent(new CustomEvent('smart-opd-notifications-updated'));
  } catch {
    // ignore
  }
  return updated;
}

/** Cập nhật quyền chia sẻ chi tiết kết quả khám cho doanh nghiệp và đồng bộ giữa các tab */
export function setUserExamResultSharePreference(
  user: PatientUser,
  allowShare: boolean
): boolean {
  const map = getExamSharePrefsMap();
  if (user.id) map[user.id] = allowShare;
  if (user.patientCode) map[user.patientCode] = allowShare;
  try {
    localStorage.setItem(KEYS.EXAM_SHARE_PREFS, JSON.stringify(map));
    window.dispatchEvent(new CustomEvent('smart-opd-notifications-updated'));
  } catch {
    // ignore
  }
  return allowShare;
}
