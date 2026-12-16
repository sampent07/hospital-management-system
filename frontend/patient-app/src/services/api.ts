import type {
  ApiErrorBody,
  AuthSession,
  CreateProfileRequest,
  DemoRegistration,
  LookupProfileRequest,
  PackageSummary,
  DoctorListItem,
  DoctorDetail,
  PatientAppointment,
  PatientPackageRegistration,
  PatientProfile,
  PatientProfileUpdate,
  PatientQueueSummary,
  PatientRoute,
  PatientVisit,
  PublicConfiguration,
} from '../types/api';

const API_ROOT = '/api/v1';
const SESSION_KEY = 'smart-opd-patient-session';

function errorMessage(body: ApiErrorBody, status: number): string {
  if (typeof body.message === 'string') return body.message;
  if (typeof body.detail === 'string') return body.detail;
  if (Array.isArray(body.detail)) {
    const messages = body.detail.map((item: unknown) => {
      if (!item || typeof item !== 'object') return String(item);
      const detail = item as { loc?: unknown[]; msg?: unknown };
      const location = Array.isArray(detail.loc)
        ? detail.loc.filter((part) => part !== 'body').join('.')
        : '';
      const message = typeof detail.msg === 'string' ? detail.msg : 'Dữ liệu không hợp lệ';
      return location ? `${location}: ${message}` : message;
    });
    if (messages.length) return messages.join(' · ');
  }
  return `Lỗi ${status}: Không thể hoàn tất yêu cầu.`;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export function isTokenExpired(token: string): boolean {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return true;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const jsonStr = decodeURIComponent(
      atob(base64)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    );
    const payload = JSON.parse(jsonStr) as { exp?: number };
    if (!payload.exp) return false;
    // Hết hạn nếu exp * 1000 <= thời gian hiện tại
    return payload.exp * 1000 <= Date.now();
  } catch {
    return true;
  }
}

export function readSession(): AuthSession | null {
  const stored = sessionStorage.getItem(SESSION_KEY);
  if (!stored) return null;
  try {
    const session: AuthSession = JSON.parse(stored) as AuthSession;
    if (session.access_token && !isTokenExpired(session.access_token)) {
      return session;
    }
    // Token không hợp lệ hoặc đã hết hạn -> tự động xóa phiên cũ
    sessionStorage.removeItem(SESSION_KEY);
    return null;
  } catch {
    sessionStorage.removeItem(SESSION_KEY);
    return null;
  }
}

export function saveSession(session: AuthSession): void {
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearSession(): void {
  sessionStorage.removeItem(SESSION_KEY);
}

async function request<T>(path: string, options: RequestInit = {}, token?: string): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch(`${API_ROOT}${path}`, { ...options, headers });
  if (!response.ok) {
    let body: ApiErrorBody = {};
    try {
      body = (await response.json()) as ApiErrorBody;
    } catch {
      body = {};
    }
    // Log để debug
    console.error(`[API] ${options.method ?? 'GET'} ${path} → ${response.status}`, body);
    const msg = errorMessage(body, response.status);

    // Khi nhận mã 401 Unauthorized -> Tự động xóa token lỗi và thông báo đăng nhập lại
    if (response.status === 401) {
      clearSession();
      window.dispatchEvent(new CustomEvent('auth:unauthorized', { detail: { message: msg } }));
    }

    throw new ApiError(msg, response.status, body.code, body.details);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export const patientApi = {
  login: (username: string, password: string) =>
    request<AuthSession>('/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) }),
  register: (input: Record<string, string>) =>
    request<DemoRegistration>('/auth/register-patient', { method: 'POST', body: JSON.stringify(input) }),
  registerCompany: (input: Record<string, string>) =>
    request<{
      account_id: string;
      username: string;
      company_name: string;
      verification_required: boolean;
      demo_verification_code?: string | null;
      email?: string | null;
      expires_at: string;
      status: string;
      message: string;
    }>('/auth/register-company', { method: 'POST', body: JSON.stringify(input) }),
  verify: (username: string, code: string) =>
    request<AuthSession>('/auth/verify-patient', { method: 'POST', body: JSON.stringify({ username, code }) }),
  verifyCompany: (username: string, code: string) =>
    request<AuthSession>('/auth/verify-company', { method: 'POST', body: JSON.stringify({ username, code }) }),
  profile: (token: string) => request<PatientProfile>('/patients/me', {}, token),
  profiles: (token: string) => request<PatientProfile[]>('/patients/me/profiles', {}, token),
  createProfile: (token: string, input: CreateProfileRequest) =>
    request<PatientProfile>('/patients/me/profiles', { method: 'POST', body: JSON.stringify(input) }, token),
  linkByCode: (token: string, patientCode: string) =>
    request<PatientProfile>('/patients/me/link-by-code', {
      method: 'POST',
      body: JSON.stringify({ patient_code: patientCode }),
    }, token),
  lookupProfiles: (token: string, input: LookupProfileRequest) =>
    request<PatientProfile[]>('/patients/me/lookup', {
      method: 'POST',
      body: JSON.stringify(input),
    }, token),
  updateProfile: (token: string, input: PatientProfileUpdate) =>
    request<PatientProfile>('/patients/me', { method: 'PATCH', body: JSON.stringify(input) }, token),
  updateRelativeProfile: (token: string, patientId: string, input: PatientProfileUpdate) =>
    request<PatientProfile>(`/patients/me/profiles/${patientId}`, { method: 'PATCH', body: JSON.stringify(input) }, token),
  deleteRelativeProfile: (token: string, patientId: string) =>
    request<void>(`/patients/me/profiles/${patientId}`, { method: 'DELETE' }, token),
  packages: () => request<PackageSummary[]>('/packages'),
  packageSchedules: (packageId: string, month?: string) =>
    request<import('../types/api').PackageAvailableSchedules>(`/packages/${packageId}/available-schedules${month ? `?month=${month}` : ''}`),
  registrations: (token: string) => request<PatientPackageRegistration[]>('/patients/me/package-registrations', {}, token),
  registerPackage: (token: string, packageId: string) =>
    request<PatientPackageRegistration>('/patients/me/package-registrations', {
      method: 'POST', body: JSON.stringify({ package_id: packageId }),
    }, token),
  payDemo: (token: string, registrationId: string) =>
    request<PatientPackageRegistration>(`/patients/me/package-registrations/${registrationId}/pay-demo`, {
      method: 'POST',
    }, token),
  appointments: (token: string) => request<PatientAppointment[]>('/patients/me/appointments', {}, token),
  createAppointment: (
    token: string,
    payloadOrRegId: string | { package_registration_id?: string; patient_id?: string; package_id?: string; doctor_schedule_id?: string; appointment_time: string; notes?: string },
    appointmentTime?: string,
  ) => {
    const body = typeof payloadOrRegId === 'string'
      ? { package_registration_id: payloadOrRegId, appointment_time: appointmentTime }
      : payloadOrRegId;
    return request<PatientAppointment>('/patients/me/appointments', {
      method: 'POST',
      body: JSON.stringify(body),
    }, token);
  },
  checkIn: (token: string, code: string) =>
    request<PatientVisit>('/patients/me/appointments/check-in', {
      method: 'POST', body: JSON.stringify({ appointment_code: code }),
    }, token),
  visits: (token: string) => request<PatientVisit[]>('/patients/me/visits', {}, token),
  confirmArrival: (
    token: string, visitId: string, progressId: string,
    proof: { room_code: string } | { qr_payload: string },
  ) => request(`/patients/me/visits/${visitId}/progress/${progressId}/confirm-arrival`, {
    method: 'POST', body: JSON.stringify(proof),
  }, token),
  route: (token: string, visitId: string) =>
    request<PatientRoute>(`/patients/me/visits/${visitId}/active-route`, {}, token),
  startRoute: (token: string, visitId: string) =>
    request<PatientRoute>(`/patients/me/visits/${visitId}/start-route`, { method: 'POST' }, token),
  recalculateRoute: (token: string, visitId: string) =>
    request<PatientRoute>(`/routes/visits/${visitId}/recalculate`, {
      method: 'POST', body: JSON.stringify({ is_proxy_action: false }),
    }, token),
  decideRoute: (token: string, routeId: string, decision: 'ACCEPTED_NEW' | 'KEPT_EXISTING') =>
    request<{ success: boolean; message: string }>(`/routes/${routeId}/decision`, {
      method: 'POST', body: JSON.stringify({ decision_type: decision, is_proxy_action: false }),
    }, token),
  confirmProgressArrival: (token: string, visitId: string, progressId: string, qrPayload: string) =>
    request<{ progress_id: string; status: string; patient_arrived_at: string }>(
      `/patients/me/visits/${visitId}/progress/${progressId}/confirm-arrival`,
      { method: 'POST', body: JSON.stringify({ qr_payload: qrPayload }) }, token,
    ),
  queues: (token: string) => request<PatientQueueSummary[]>('/patients/me/queues', {}, token),
  publicConfig: () => request<PublicConfiguration>('/config/public'),
  doctors: (params?: { specialty?: string; day_of_week?: string; q?: string }) => {
    const searchParams = new URLSearchParams();
    if (params?.specialty) searchParams.set('specialty', params.specialty);
    if (params?.day_of_week) searchParams.set('day_of_week', params.day_of_week);
    if (params?.q) searchParams.set('q', params.q);
    const qs = searchParams.toString();
    return request<DoctorListItem[]>(`/doctors${qs ? `?${qs}` : ''}`);
  },
  specialties: () => request<string[]>('/doctors/specialties'),
  doctor: (doctorId: string) => request<DoctorDetail>(`/doctors/${doctorId}`),
  healthRecords: (
    token: string,
    params?: { patient_id?: string; tab?: string; from_date?: string; to_date?: string },
  ) => {
    const sp = new URLSearchParams();
    if (params?.patient_id) sp.set('patient_id', params.patient_id);
    if (params?.tab) sp.set('tab', params.tab);
    if (params?.from_date) sp.set('from_date', params.from_date);
    if (params?.to_date) sp.set('to_date', params.to_date);
    const qs = sp.toString();
    return request<import('../types/api').HealthRecordTabResponse>(
      `/patients/me/health-records${qs ? `?${qs}` : ''}`,
      {},
      token,
    );
  },
  labResults: (token: string, patientId?: string) =>
    request<import('../types/api').LabResultItemResponse[]>(
      `/patients/me/lab-results${patientId ? `?patient_id=${patientId}` : ''}`,
      {},
      token,
    ),
  imagingPacs: (token: string, patientId?: string) =>
    request<import('../types/api').ImagingPacsItemResponse[]>(
      `/patients/me/imaging-pacs${patientId ? `?patient_id=${patientId}` : ''}`,
      {},
      token,
    ),
  medicalHistory: (token: string, patientId?: string) =>
    request<import('../types/api').PatientMedicalHistoryResponse>(
      `/patients/me/medical-history${patientId ? `?patient_id=${patientId}` : ''}`,
      {},
      token,
    ),
  companies: (search?: string) => {
    const sp = new URLSearchParams();
    if (search) sp.set('search', search);
    const qs = sp.toString();
    return request<import('../types/api').CompanySummary[]>(`/companies${qs ? `?${qs}` : ''}`);
  },
  joinCompany: (
    token: string,
    companyId: string,
    inviteCode: string,
    consentShareHealth: boolean,
    patientId?: string,
  ) =>
    request<import('../types/api').PatientProfile>(
      `/patients/me/company/join${patientId ? `?patient_id=${patientId}` : ''}`,
      {
        method: 'POST',
        body: JSON.stringify({
          company_id: companyId,
          invite_code: inviteCode,
          consent_share_health: consentShareHealth,
        }),
      },
      token,
    ),
  createCompanyJoinCode: (token: string, companyId: string) =>
    request<import('../types/api').CompanyJoinCode>(`/companies/${companyId}/join-codes`, { method: 'POST' }, token),
  updateCompanyConsent: (token: string, isConsented: boolean, patientId?: string) =>
    request<import('../types/api').PatientProfile>(
      `/patients/me/company/consent${patientId ? `?patient_id=${patientId}` : ''}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ is_health_share_consented: isConsented }),
      },
      token,
    ),
  leaveCompany: (token: string, patientId?: string) =>
    request<import('../types/api').PatientProfile>(
      `/patients/me/company/leave${patientId ? `?patient_id=${patientId}` : ''}`,
      {
        method: 'POST',
      },
      token,
    ),
  managedCompany: (token: string) =>
    request<import('../types/api').CompanySummary | null>('/patients/me/managed-company', {}, token),
  companyMembers: (token: string, companyId: string, status?: string) => {
    const sp = new URLSearchParams();
    if (status) sp.set('status', status);
    const qs = sp.toString();
    return request<import('../types/api').CompanyMemberItem[]>(
      `/companies/${companyId}/members${qs ? `?${qs}` : ''}`,
      {},
      token,
    );
  },
  approveCompanyMember: (token: string, companyId: string, patientId: string) =>
    request<{ message: string }>(
      `/companies/${companyId}/members/${patientId}/approve`,
      { method: 'POST' },
      token,
    ),
  rejectCompanyMember: (token: string, companyId: string, patientId: string, reason?: string) =>
    request<{ message: string }>(
      `/companies/${companyId}/members/${patientId}/reject`,
      {
        method: 'POST',
        body: reason ? JSON.stringify({ rejection_reason: reason }) : undefined,
      },
      token,
    ),
  createProxyCompanyMember: (
    token: string,
    companyId: string,
    data: import('../types/api').CompanyMemberProxyCreateRequest,
  ) =>
    request<import('../types/api').PatientProfile>(
      `/companies/${companyId}/members/proxy`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      },
      token,
    ),
  updateCompanyProfile: (
    token: string,
    companyId: string,
    data: import('../types/api').CompanyProfileUpdateRequest,
    otpCode: string,
  ) =>
    request<import('../types/api').CompanySummary>(
      `/companies/${companyId}/profile`,
      {
        method: 'PATCH',
        body: JSON.stringify({ ...data, otp_code: otpCode }),
      },
      token,
    ),
  requestCompanyProfileOtp: (token: string, companyId: string) =>
    request<{ company_id: string; demo_verification_code?: string | null; email?: string | null; expires_at: string }>(
      `/companies/${companyId}/profile-verification`, { method: 'POST' }, token,
    ),
  removeCompanyMember: (token: string, companyId: string, patientId: string) =>
    request<{ message: string }>(
      `/companies/${companyId}/members/${patientId}`,
      { method: 'DELETE' },
      token,
    ),
  companyHealthSummaries: (token: string, companyId: string) =>
    request<import('../types/api').HealthSummaryItem[]>(
      `/companies/${companyId}/health-summaries`,
      {},
      token,
    ),
  companyPackages: (token: string, companyId: string) =>
    request<import('../types/api').CompanyPackageOption[]>(
      `/companies/${companyId}/packages`,
      {},
      token,
    ),
  companyPackageInvoices: (token: string, companyId: string) =>
    request<import('../types/api').CompanyPackageInvoice[]>(
      `/companies/${companyId}/invoices`,
      {},
      token,
    ),
  orderCompanyPackage: (
    token: string,
    companyId: string,
    data: import('../types/api').CompanyPackageOrderRequest,
  ) =>
    request<{ id: string; status: string }>(
      `/companies/${companyId}/packages`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      },
      token,
    ),
  companyPackageRequests: (token: string, companyId: string) =>
    request<{ id: string; package_id: string; quantity_registered: number; valid_from: string; valid_to: string; status: string; review_note: string | null }[]>(
      `/companies/${companyId}/package-requests`, {}, token,
    ),
  companyBatches: (token: string, companyId: string) =>
    request<import('../types/api').CompanyExamBatchItem[]>(
      `/companies/${companyId}/batches`,
      {},
      token,
    ),
  createCompanyBatch: (
    token: string,
    companyId: string,
    data: import('../types/api').CreateBatchRequest,
  ) =>
    request<import('../types/api').CompanyExamBatchItem>(
      `/companies/${companyId}/batches`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      },
      token,
    ),
  updateCompanyBatch: (
    token: string,
    companyId: string,
    batchId: string,
    data: import('../types/api').CompanyExamBatchUpdate,
  ) =>
    request<import('../types/api').CompanyExamBatchItem>(
      `/companies/${companyId}/batches/${batchId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(data),
      },
      token,
    ),
  cancelCompanyBatch: (token: string, companyId: string, batchId: string) =>
    request<import('../types/api').CompanyExamBatchItem>(
      `/companies/${companyId}/batches/${batchId}/cancel`,
      { method: 'POST' },
      token,
    ),
  assignBatchPatients: (
    token: string,
    companyId: string,
    batchId: string,
    patientIds: string[],
  ) =>
    request<import('../types/api').CompanyBatchPatientItem[]>(
      `/companies/${companyId}/batches/${batchId}/assign`,
      {
        method: 'POST',
        body: JSON.stringify({ patient_ids: patientIds }),
      },
      token,
    ),
  assignAllBatchPatients: (token: string, companyId: string, batchId: string) =>
    request<import('../types/api').CompanyBatchPatientItem[]>(
      `/companies/${companyId}/batches/${batchId}/assign-all`, { method: 'POST' }, token,
    ),
  importCompanyMembersCsv: (token: string, companyId: string, batchId: string, csv: string) =>
    request<import('../types/api').CompanyBatchPatientItem[]>(
      `/companies/${companyId}/members/import-csv`,
      { method: 'POST', body: JSON.stringify({ batch_id: batchId, csv }) }, token,
    ),
  batchPatients: (token: string, companyId: string, batchId: string) =>
    request<import('../types/api').CompanyBatchPatientItem[]>(
      `/companies/${companyId}/batches/${batchId}/patients`,
      {},
      token,
    ),
  removeBatchPatient: (token: string, companyId: string, batchId: string, patientId: string) =>
    request<{ message: string }>(
      `/companies/${companyId}/batches/${batchId}/patients/${patientId}`,
      { method: 'DELETE' },
      token,
    ),
  lockCompanyBatch: (token: string, companyId: string, batchId: string) =>
    request<import('../types/api').CompanyExamBatchItem>(
      `/companies/${companyId}/batches/${batchId}/lock`,
      { method: 'POST' },
      token,
    ),
  unlockCompanyBatch: (token: string, companyId: string, batchId: string, reason: string) =>
    request<import('../types/api').CompanyExamBatchItem>(
      `/companies/${companyId}/batches/${batchId}/unlock`,
      {
        method: 'POST',
        body: JSON.stringify({ unlock_reason: reason }),
      },
      token,
    ),
  myNotifications: (token: string) =>
    request<import('../types/api').NotificationItem[]>(
      '/patients/me/notifications',
      {},
      token,
    ),
  markNotificationRead: (token: string, notificationId: string) =>
    request<{ message: string }>(
      `/patients/me/notifications/${notificationId}/read`,
      { method: 'POST' },
      token,
    ),
  markAllNotificationsRead: (token: string) =>
    request<{ message: string; updated_count: number }>(
      '/patients/me/notifications/read-all',
      { method: 'POST' },
      token,
    ),
  myCompanyBatches: (token: string) =>
    request<import('../types/api').PatientCompanyBatchSummary[]>(
      '/patients/me/company-batches',
      {},
      token,
    ),
  enterprisePackageSchedules: (token: string, assignmentId: string, month: string) =>
    request<import('../types/api').PackageAvailableSchedules>(
      `/patients/me/enterprise-packages/${assignmentId}/available-schedules?month=${encodeURIComponent(month)}`, {}, token,
    ),
  bookEnterprisePackage: (token: string, assignmentId: string, doctorScheduleId: string, appointmentTime: string, reschedule = false) =>
    request<PatientAppointment>(`/patients/me/enterprise-packages/${assignmentId}/${reschedule ? 'reschedule' : 'book'}`, {
      method: reschedule ? 'PATCH' : 'POST',
      body: JSON.stringify({ doctor_schedule_id: doctorScheduleId, appointment_time: appointmentTime }),
    }, token),
  cancelEnterprisePackageBooking: (token: string, assignmentId: string) =>
    request<{ message: string }>(`/patients/me/enterprise-packages/${assignmentId}/cancel-booking`, { method: 'POST' }, token),
  bookCompanyBatchAppointment: (
    token: string,
    assignmentId: string,
    doctorScheduleId: string,
    appointmentTime: string,
  ) =>
    request<PatientAppointment>(
      `/patients/me/company-batches/${assignmentId}/appointments`,
      {
        method: 'POST',
        body: JSON.stringify({ doctor_schedule_id: doctorScheduleId, appointment_time: appointmentTime }),
      },
      token,
    ),
  cancelCompanyBatchAppointment: (token: string, assignmentId: string) =>
    request<{ message: string }>(
      `/patients/me/company-batches/${assignmentId}/appointments`,
      { method: 'DELETE' },
      token,
    ),
};
