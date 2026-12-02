import {
  BookingAppointment,
  CompanyMembershipRecord,
  CompanyProfileUpdateRequest,
  CorporateExamParticipant,
  PartnerCompany,
  PatientNotificationItem,
  PatientUser
} from '../types';

const KEYS = {
  COMPANIES: 'smart_opd_companies_directory',
  MEMBERSHIPS: 'smart_opd_company_memberships',
  CORP_BOOKINGS: 'smart_opd_corporate_bookings',
  CORP_PARTICIPANTS: 'smart_opd_corporate_participants',
  CORP_PROFILE_REQUESTS: 'smart_opd_company_profile_requests'
};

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

/** Các đợt/gói khám doanh nghiệp đã đăng ký mẫu */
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
    appointmentDate: '2026-11-25',
    timeSlot: '07:00 - 11:30',
    contactName: 'Nguyễn Văn Minh (Trưởng phòng HR)',
    contactPhone: '0912 345 678',
    companyId: 'comp-smartopd',
    companyName: 'Công ty Cổ phần Công nghệ Smart OPD',
    estimatedEmployees: '100 nhân sự (Nam: 60 • Nữ: 40)',
    maleEmployees: 60,
    femaleEmployees: 40,
    totalEmployees: 100,
    email: 'hr@smartopd.vn',
    notes: 'Đợt khám định kỳ Quý 4/2026 cho nhân viên khối văn phòng.',
    bookingCode: 'DK-CORP-202611-01',
    status: 'CONFIRMED',
    adminConfirmationStatus: 'UNCONFIRMED',
    paymentStatus: 'PAID_QR',
    paymentMethod: 'VIETQR',
    paidAt: '2026-11-20T08:00:00Z',
    createdAt: '2026-11-20T08:00:00Z'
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
    appointmentDate: '2026-12-08',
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
    notes: 'Đợt khám tầm soát chuyên sâu cấp quản lý — Đã được Admin xác nhận chốt lịch.',
    bookingCode: 'DK-CORP-202612-02',
    status: 'CONFIRMED',
    adminConfirmationStatus: 'CONFIRMED',
    paymentStatus: 'PAID_QR',
    paymentMethod: 'VIETQR',
    paidAt: '2026-11-22T09:30:00Z',
    createdAt: '2026-11-22T09:30:00Z'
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
    paymentStatus: 'PAID_QR',
    paymentMethod: 'VIETQR',
    paidAt: '2026-09-15T08:00:00Z',
    createdAt: '2026-09-15T08:00:00Z'
  }
];

/** Thành viên đã được gán vào từng đợt khám doanh nghiệp kèm trạng thái đã khám / chưa khám */
export const defaultCorporateParticipants: CorporateExamParticipant[] = [
  {
    id: 'part-1',
    bookingCode: 'DK-CORP-202611-01',
    userId: 'pat-demo-khoa',
    patientCode: 'BN-20261001',
    fullName: 'Nguyễn Minh Khoa',
    phone: '0901 234 567',
    gender: 'Nam',
    age: 29,
    department: 'Phòng Kỹ thuật Phần mềm',
    examStatus: 'EXAMINED',
    completedAt: '25/11/2026 • 09:40',
    resultSummary: 'Sức khỏe Loại I — Chỉ số bình thường'
  },
  {
    id: 'part-2',
    bookingCode: 'DK-CORP-202611-01',
    userId: 'pat-demo-ha',
    patientCode: 'BN-20261002',
    fullName: 'Trần Thị Thanh Hà',
    phone: '0902 345 678',
    gender: 'Nữ',
    age: 27,
    department: 'Phòng Kiểm thử & QA',
    examStatus: 'EXAMINED',
    completedAt: '25/11/2026 • 10:15',
    resultSummary: 'Sức khỏe Loại II — Cận thị nhẹ (-1.5D), thiếu vitamin D'
  },
  {
    id: 'part-3',
    bookingCode: 'DK-CORP-202611-01',
    userId: 'pat-demo-bao',
    patientCode: 'BN-20261003',
    fullName: 'Phạm Quốc Bảo',
    phone: '0903 456 789',
    gender: 'Nam',
    age: 34,
    department: 'Phòng Hạ tầng Cloud',
    examStatus: 'NOT_EXAMINED'
  },
  // Lịch sử đợt khám đã hoàn thành Quý 3/2026 (DK-CORP-202609-01)
  {
    id: 'part-hist-1',
    bookingCode: 'DK-CORP-202609-01',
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
    bookingCode: 'DK-CORP-202609-01',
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
    bookingCode: 'DK-CORP-202609-01',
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
    bookingCode: 'DK-CORP-202609-01',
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

export function requestJoinCompany(
  user: PatientUser,
  company: PartnerCompany,
  department?: string
): CompanyMembershipRecord[] {
  const list = getCompanyMemberships();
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
    requestedAt: new Date().toISOString()
  };

  const updated = [newRecord, ...filtered];
  saveCompanyMemberships(updated);
  return updated;
}

export function removeMembershipById(membershipId: string): CompanyMembershipRecord[] {
  const list = getCompanyMemberships();
  const updated = list.filter((m) => m.id !== membershipId);
  saveCompanyMemberships(updated);
  return updated;
}

export function approveMembershipById(membershipId: string): CompanyMembershipRecord[] {
  const list = getCompanyMemberships();
  const updated = list.map((m) =>
    m.id === membershipId
      ? { ...m, status: 'APPROVED' as const, approvedAt: new Date().toISOString() }
      : m
  );
  saveCompanyMemberships(updated);
  return updated;
}

export function getCorporateBookings(companyId?: string): BookingAppointment[] {
  let list: BookingAppointment[] = defaultCorporateBookings;
  try {
    const saved = localStorage.getItem(KEYS.CORP_BOOKINGS);
    if (saved) {
      list = JSON.parse(saved);
      // Bổ sung đợt khám lịch sử mẫu 1 lần nếu dữ liệu cũ chưa có
      if (!localStorage.getItem('smart_opd_corp_hist_seeded_v1')) {
        const histBatch = defaultCorporateBookings.find((b) => b.bookingCode === 'DK-CORP-202609-01');
        if (histBatch && !list.some((b) => b.bookingCode === histBatch.bookingCode)) {
          list = [...list, histBatch];
          localStorage.setItem(KEYS.CORP_BOOKINGS, JSON.stringify(list));
        }
        localStorage.setItem('smart_opd_corp_hist_seeded_v1', '1');
      }
      // Bổ sung đợt khám mẫu đã xác nhận (#DK-CORP-202612-02) 1 lần để phân biệt Đã Xác Nhận / Chưa Xác Nhận
      if (!localStorage.getItem('smart_opd_corp_conf_seeded_v1')) {
        const confirmedBatch = defaultCorporateBookings.find(
          (b) => b.bookingCode === 'DK-CORP-202612-02'
        );
        if (confirmedBatch && !list.some((b) => b.bookingCode === confirmedBatch.bookingCode)) {
          list = [...list, confirmedBatch];
        }
        // Đảm bảo đợt cũ chưa có trạng thái xác nhận sẽ mặc định là UNCONFIRMED
        list = list.map((b) =>
          b.adminConfirmationStatus
            ? b
            : {
                ...b,
                adminConfirmationStatus:
                  b.status === 'COMPLETED' ? ('CONFIRMED' as const) : ('UNCONFIRMED' as const)
              }
        );
        localStorage.setItem(KEYS.CORP_BOOKINGS, JSON.stringify(list));
        localStorage.setItem('smart_opd_corp_conf_seeded_v1', '1');
      }
    } else {
      localStorage.setItem(KEYS.CORP_BOOKINGS, JSON.stringify(defaultCorporateBookings));
      localStorage.setItem('smart_opd_corp_hist_seeded_v1', '1');
      localStorage.setItem('smart_opd_corp_conf_seeded_v1', '1');
    }
  } catch {
    list = defaultCorporateBookings;
  }

  // Đồng bộ tổng nhân viên khi đợt chưa xác nhận đã gửi yêu cầu điều chỉnh
  list = list.map((b) =>
    b.pendingHeadcountRequest && b.adminConfirmationStatus !== 'CONFIRMED'
      ? {
          ...b,
          maleEmployees: b.pendingHeadcountRequest.maleEmployees,
          femaleEmployees: b.pendingHeadcountRequest.femaleEmployees,
          totalEmployees: b.pendingHeadcountRequest.totalEmployees
        }
      : b
  );

  if (!companyId) return list;
  return list.filter((b) => b.companyId === companyId || (!b.companyId && companyId === 'comp-smartopd'));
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
      // Bổ sung danh sách thành viên của đợt lịch sử mẫu 1 lần nếu chưa có
      if (!localStorage.getItem('smart_opd_corp_part_hist_seeded_v1')) {
        const histParts = defaultCorporateParticipants.filter((p) => p.bookingCode === 'DK-CORP-202609-01');
        for (const hp of histParts) {
          if (!list.some((p) => p.id === hp.id)) {
            list.push(hp);
          }
        }
        localStorage.setItem(KEYS.CORP_PARTICIPANTS, JSON.stringify(list));
        localStorage.setItem('smart_opd_corp_part_hist_seeded_v1', '1');
      }
    } else {
      localStorage.setItem(KEYS.CORP_PARTICIPANTS, JSON.stringify(defaultCorporateParticipants));
      localStorage.setItem('smart_opd_corp_part_hist_seeded_v1', '1');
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

export function addMembersToCorporateBooking(
  bookingCode: string,
  members: CompanyMembershipRecord[],
  maxLimit?: number
): CorporateExamParticipant[] {
  const current = getCorporateParticipants();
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
