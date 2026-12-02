import {
  BookingAppointment,
  DoctorFollowUpAppointment,
  MedicalExamRecord,
  PatientNotificationItem,
  PatientProfile,
  PatientUser
} from '../types';

export const DEMO_HUNG_USER_ID = 'pat-01-hung';

const REGISTERED_USERS_KEY = 'smart_opd_registered_individual_users';

interface StoredIndividualAccount {
  user: PatientUser;
  password: string;
}

/** Kiểm tra có phải tài khoản demo mặc định có sẵn dữ liệu mẫu (Lê Văn Hùng) hay không */
export function isDemoHungUser(user: PatientUser | null): boolean {
  return Boolean(user && user.id === DEMO_HUNG_USER_ID);
}

/** Tạo hồ sơ bản thân mặc định sạch từ thông tin cơ bản của tài khoản đăng nhập */
export function buildInitialProfileForUser(user: PatientUser): PatientProfile {
  return {
    id: `prof-self-${user.id}`,
    relationship: 'SELF',
    relationshipLabel: 'Bản thân',
    isDefault: true,
    fullName: user.fullName,
    phone: user.phone || '',
    age: user.age || 28,
    gender: user.gender === 'Nữ' ? 'FEMALE' : 'MALE',
    insuranceCard: '',
    idCardNumber: '',
    selectedDiseases: [],
    medicalHistoryDetail: '',
    maritalStatus: 'SINGLE',
    address: '',
    personalNotes: ''
  };
}

/** Lấy danh sách hồ sơ bệnh nhân riêng theo từng tài khoản */
export function getUserProfiles(
  user: PatientUser | null,
  defaultsForHung: PatientProfile[]
): PatientProfile[] {
  if (!user || user.accountType === 'CORPORATE') return [];

  const key = `smart_opd_patient_profiles_list_${user.id}`;
  try {
    const saved = localStorage.getItem(key);
    if (saved) {
      const parsed: PatientProfile[] = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore
  }

  if (isDemoHungUser(user)) {
    saveUserProfiles(user, defaultsForHung);
    return defaultsForHung;
  }

  // Tài khoản khác Hùng (như Phạm Thị Lan hoặc tài khoản mới): chỉ có hồ sơ bản thân trống ban đầu
  const initial = [buildInitialProfileForUser(user)];
  saveUserProfiles(user, initial);
  return initial;
}

export function saveUserProfiles(user: PatientUser | null, list: PatientProfile[]): void {
  if (!user || user.accountType === 'CORPORATE') return;
  try {
    localStorage.setItem(`smart_opd_patient_profiles_list_${user.id}`, JSON.stringify(list));
  } catch {
    // ignore
  }
}

/** Lấy danh sách gói khám đã đăng ký riêng theo từng tài khoản */
export function getUserBookings(
  user: PatientUser | null,
  defaultsForHung: BookingAppointment[]
): BookingAppointment[] {
  if (!user || user.accountType === 'CORPORATE') return [];

  const key = `smart_opd_patient_bookings_${user.id}`;
  try {
    const saved = localStorage.getItem(key);
    if (saved) {
      return JSON.parse(saved);
    }
  } catch {
    // ignore
  }

  if (isDemoHungUser(user)) {
    const normalized = defaultsForHung.map((b) => {
      if (!b.profileId) {
        if (b.contactName === 'Lê Văn Ba') {
          return { ...b, profileId: 'prof-dad', relationship: 'FATHER' as const, relationshipLabel: 'Ba' };
        }
        if (b.contactName === 'Trần Thị Mai') {
          return { ...b, profileId: 'prof-mom', relationship: 'MOTHER' as const, relationshipLabel: 'Mẹ' };
        }
        return { ...b, profileId: 'prof-self', relationship: 'SELF' as const, relationshipLabel: 'Bản thân' };
      }
      return b;
    });
    saveUserBookings(user, normalized);
    return normalized;
  }

  // Tài khoản khác Hùng mặc định ban đầu chưa có gói khám nào
  return [];
}

export function saveUserBookings(user: PatientUser | null, list: BookingAppointment[]): void {
  if (!user || user.accountType === 'CORPORATE') return;
  try {
    localStorage.setItem(`smart_opd_patient_bookings_${user.id}`, JSON.stringify(list));
  } catch {
    // ignore
  }
}

/** Phát sự kiện đồng bộ thông báo trong cùng tab trình duyệt */
function notifyUpdated(): void {
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('smart-opd-notifications-updated'));
    }
  } catch {
    // ignore
  }
}

/** Lấy danh sách thông báo riêng theo từng tài khoản */
export function getUserNotifications(
  user: PatientUser | null,
  defaultsForHung: PatientNotificationItem[]
): PatientNotificationItem[] {
  if (!user || user.accountType === 'CORPORATE') return [];

  const key = `smart_opd_patient_notifications_${user.id}`;
  let existing: PatientNotificationItem[] | null = null;
  try {
    const saved = localStorage.getItem(key);
    if (saved) existing = JSON.parse(saved);
  } catch {
    // ignore
  }

  if (isDemoHungUser(user)) {
    if (!localStorage.getItem('smart_opd_hung_notifs_seeded_v1')) {
      const merged = [
        ...(existing || []),
        ...defaultsForHung.filter((d) => !(existing || []).some((e) => e.id === d.id))
      ];
      try {
        localStorage.setItem(key, JSON.stringify(merged));
        localStorage.setItem('smart_opd_hung_notifs_seeded_v1', '1');
      } catch {
        // ignore
      }
      return merged;
    }
    return existing || [];
  }

  return existing || [];
}

export function saveUserNotifications(
  user: PatientUser | null,
  list: PatientNotificationItem[]
): void {
  if (!user || user.accountType === 'CORPORATE') return;
  try {
    localStorage.setItem(`smart_opd_patient_notifications_${user.id}`, JSON.stringify(list));
    notifyUpdated();
  } catch {
    // ignore
  }
}

/** Đẩy một thông báo mới tới tài khoản cá nhân cụ thể theo userId (ví dụ từ Doanh nghiệp duyệt / từ chối) */
export function addNotificationForUserId(
  userId: string,
  notif: PatientNotificationItem
): void {
  if (!userId) return;
  const key = `smart_opd_patient_notifications_${userId}`;
  try {
    const saved = localStorage.getItem(key);
    const list: PatientNotificationItem[] = saved ? JSON.parse(saved) : [];
    const updated = [notif, ...list.filter((n) => n.id !== notif.id)];
    localStorage.setItem(key, JSON.stringify(updated));
    notifyUpdated();
  } catch {
    // ignore
  }
}

/** Lấy danh sách lịch hẹn tái khám riêng theo từng tài khoản */
export function getUserFollowUps(
  user: PatientUser | null,
  defaultsForHung: DoctorFollowUpAppointment[]
): DoctorFollowUpAppointment[] {
  if (!user || user.accountType === 'CORPORATE') return [];

  const key = `smart_opd_patient_followups_${user.id}`;
  try {
    const saved = localStorage.getItem(key);
    if (saved) return JSON.parse(saved);
  } catch {
    // ignore
  }

  if (isDemoHungUser(user)) {
    saveUserFollowUps(user, defaultsForHung);
    return defaultsForHung;
  }

  return [];
}

export function saveUserFollowUps(
  user: PatientUser | null,
  list: DoctorFollowUpAppointment[]
): void {
  if (!user || user.accountType === 'CORPORATE') return;
  try {
    localStorage.setItem(`smart_opd_patient_followups_${user.id}`, JSON.stringify(list));
  } catch {
    // ignore
  }
}

/** Lấy danh sách kết quả / lịch sử khám bệnh riêng theo từng tài khoản */
export function getUserExamRecords(
  user: PatientUser | null,
  defaultsForHung: MedicalExamRecord[]
): MedicalExamRecord[] {
  if (!user || user.accountType === 'CORPORATE') return [];

  const key = `smart_opd_patient_exam_records_${user.id}`;
  try {
    const saved = localStorage.getItem(key);
    if (saved) return JSON.parse(saved);
  } catch {
    // ignore
  }

  if (isDemoHungUser(user)) {
    return defaultsForHung;
  }

  // Tài khoản khác Hùng mặc định ban đầu chưa có lịch sử kết quả khám nào
  return [];
}

/** Lưu tài khoản cá nhân vừa đăng ký mới để có thể đăng nhập lại đúng dữ liệu riêng */
export function saveRegisteredIndividualAccount(user: PatientUser, password: string): void {
  try {
    const saved = localStorage.getItem(REGISTERED_USERS_KEY);
    const list: StoredIndividualAccount[] = saved ? JSON.parse(saved) : [];
    const filtered = list.filter(
      (item) => item.user.username.toLowerCase() !== user.username.toLowerCase()
    );
    localStorage.setItem(
      REGISTERED_USERS_KEY,
      JSON.stringify([{ user, password }, ...filtered])
    );
  } catch {
    // ignore
  }
}

export function findRegisteredIndividualAccount(
  usernameOrPhone: string,
  password: string
): PatientUser | null {
  try {
    const saved = localStorage.getItem(REGISTERED_USERS_KEY);
    if (!saved) return null;
    const list: StoredIndividualAccount[] = JSON.parse(saved);
    const clean = usernameOrPhone.trim().toLowerCase();
    const matched = list.find(
      (item) =>
        (item.user.username.toLowerCase() === clean ||
          item.user.phone?.toLowerCase() === clean ||
          item.user.fullName.toLowerCase() === clean) &&
        item.password === password
    );
    return matched?.user || null;
  } catch {
    return null;
  }
}

