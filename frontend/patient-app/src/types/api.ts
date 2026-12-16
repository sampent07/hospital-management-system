export interface AuthSession {
  access_token: string;
  role: 'PATIENT' | 'COMPANY';
  username: string;
  full_name: string;
  account_id: string;
}

export interface PatientProfile {
  id: string;
  account_id: string | null;
  patient_code: string;
  full_name: string;
  date_of_birth: string;
  gender: 'MALE' | 'FEMALE' | 'OTHER';
  marital_status: 'SINGLE' | 'MARRIED' | 'DIVORCED' | null;
  phone_number: string;
  country?: string | null;
  email: string | null;
  address: string | null;
  id_card_number: string | null;
  /** Hồ sơ gốc thuộc tài khoản đang đăng nhập (chính chủ) */
  is_account_owner: boolean;
  company_id?: string | null;
  company_name?: string | null;
  company_join_status?: 'CHO_DUYET' | 'DA_THAM_GIA' | 'TU_CHOI' | 'DA_ROI' | null;
  company_joined_at?: string | null;
  rejection_reason?: string | null;
  is_health_share_consented?: boolean;
  creator_type?: 'PATIENT' | 'COMPANY';
}

export interface CompanySummary {
  id: string;
  code: string;
  name: string;
  tax_code: string;
  contact_person?: string | null;
  phone_number?: string | null;
  email?: string | null;
  address?: string | null;
  status: string;
}

export interface CompanyJoinCode {
  code: string;
  expires_at: string;
}

export interface CompanyProfileUpdateRequest {
  contact_person?: string;
  phone_number?: string;
  email?: string;
  address?: string;
}

export interface HealthSummaryItem {
  id: string;
  patient_id: string;
  patient_code: string;
  patient_name: string;
  company_id: string;
  company_name: string;
  visit_id?: string | null;
  visit_code?: string | null;
  health_classification: string;
  need_followup: boolean;
  need_specialist_exam: boolean;
  general_notes?: string | null;
  publish_status: string;
  published_at: string;
}

export interface CompanyProfileChangeRequest {
  id: string;
  company_id: string;
  company_name: string;
  contact_person?: string | null;
  phone_number?: string | null;
  email?: string | null;
  address?: string | null;
  status: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';
  submitted_at: string;
  reviewed_at?: string | null;
  rejection_reason?: string | null;
}

export interface CompanyMemberItem {
  patient_id: string;
  patient_code: string;
  employee_code?: string | null;
  department?: string | null;
  full_name: string;
  date_of_birth: string;
  gender: string;
  phone_number: string;
  email?: string | null;
  company_join_status: string;
  company_joined_at?: string | null;
  rejection_reason?: string | null;
  is_health_share_consented: boolean;
  creator_type: 'PATIENT' | 'COMPANY';
}

export interface CompanyPackageOption {
  registration_id: string;
  package_id: string;
  package_name: string;
  target_group: string;
  quantity_registered: number;
  quantity_used: number;
  quantity_reserved: number;
  quantity_available: number;
  valid_from: string;
  valid_to: string;
  status: string;
}

export interface CompanyPackageOrderRequest {
  package_id: string;
  quantity: number;
  max_quantity?: number;
  valid_from: string;
  valid_to: string;
  target_group?: string;
}

export interface CompanyPackageInvoice {
  id: string;
  invoice_code: string;
  company_id: string;
  company_name_snapshot: string;
  company_tax_code_snapshot: string;
  company_package_registration_id: string;
  package_name_snapshot: string;
  target_group: string;
  quantity: number;
  unit_price: string | number;
  total_amount: string | number;
  registered_at: string;
  valid_from: string;
  valid_to: string;
  price_is_estimated: boolean;
}

export interface CompanyExamBatchItem {
  id: string;
  company_id: string;
  company_package_registration_id: string;
  package_name?: string | null;
  batch_code: string;
  name: string;
  start_date: string;
  end_date: string;
  max_quantity: number;
  overlap_reason?: string | null;
  general_notes?: string | null;
  status: 'CONFIRMED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  is_locked: boolean;
  approval_status: 'NOT_SUBMITTED' | 'PENDING_APPROVAL' | 'APPROVED';
  approved_at?: string | null;
  approved_by_id?: string | null;
  locked_at?: string | null;
  unlocked_at?: string | null;
  unlock_reason?: string | null;
  created_at: string;
  confirmed_at?: string | null;
  total_patients: number;
  completed_patients: number;
  absent_patients: number;
  pending_patients: number;
}

export interface CompanyBatchPatientItem {
  id: string;
  patient_id: string;
  patient_code: string;
  employee_code?: string | null;
  department?: string | null;
  full_name: string;
  phone_number: string;
  gender: string;
  date_of_birth: string;
  status: string;
  assigned_at: string;
  is_health_share_consented: boolean;
}

export interface CreateBatchRequest {
  name: string;
  company_package_registration_id: string;
  start_date: string;
  end_date: string;
  max_quantity: number;
  overlap_reason?: string;
  general_notes?: string;
}

export interface CompanyExamBatchUpdate {
  name?: string;
  start_date?: string;
  end_date?: string;
  max_quantity?: number;
  overlap_reason?: string;
  general_notes?: string;
}

export interface NotificationItem {
  id: string;
  notification_type: string;
  content: string;
  channel: string;
  status: string;
  is_read: boolean;
  created_at: string;
}

export interface PatientCompanyBatchSummary {
  assignment_id: string;
  batch_id: string;
  batch_code: string;
  batch_name: string;
  company_name: string;
  package_id: string;
  package_name: string;
  start_date: string;
  end_date: string;
  status: string;
  approval_status: 'NOT_SUBMITTED' | 'PENDING_APPROVAL' | 'APPROVED';
  assigned_at: string;
  assignment_status: string;
  appointment_id?: string | null;
  appointment_time?: string | null;
  appointment_code?: string | null;
  appointment_status?: string | null;
  qr_payload?: string | null;
}


export interface CompanyMemberProxyCreateRequest {
  full_name: string;
  date_of_birth: string;
  gender: 'MALE' | 'FEMALE' | 'OTHER';
  phone_number: string;
  id_card_number?: string | null;
  employee_code?: string | null;
  department?: string | null;
  email?: string | null;
  address?: string | null;
}

export interface CreateProfileRequest {
  full_name: string;
  date_of_birth: string;
  gender: 'MALE' | 'FEMALE' | 'OTHER';
  phone_number: string;
  id_card_number?: string | null;
  country?: string | null;
  email?: string | null;
  address?: string | null;
  marital_status?: 'SINGLE' | 'MARRIED' | 'DIVORCED' | null;
}

export interface LookupProfileRequest {
  last_name?: string;
  first_name?: string;
  full_name?: string;
  phone_number: string;
  gender?: 'MALE' | 'FEMALE' | 'OTHER';
  country?: string;
  id_card_number?: string;
}

export interface PatientProfileUpdate {
  full_name?: string;
  date_of_birth?: string;
  gender?: PatientProfile['gender'];
  marital_status?: NonNullable<PatientProfile['marital_status']>;
  phone_number?: string;
  email?: string | null;
  address?: string | null;
  id_card_number?: string | null;
}

export interface DemoRegistration {
  account_id: string;
  username: string;
  verification_required: boolean;
  demo_verification_code?: string | null;
  email?: string | null;
  expires_at: string;
}

export interface ExamServiceItem {
  id: string;
  code: string;
  name: string;
  category: string;
  has_result_waiting: boolean;
  default_service_point_id: string;
  service_point_name: string | null;
}

export interface PackageSummary {
  id: string;
  code: string;
  name: string;
  package_type: string;
  target_group: string | null;
  description: string | null;
  base_price: number;
  tier_name: string | null;
  services: ExamServiceItem[];
}

export interface PatientPackageRegistration {
  id: string;
  patient_id: string;
  package_id: string;
  package_name: string;
  price_snapshot: string;
  status: 'PENDING_APPROVAL' | 'APPROVED' | 'PAID' | 'REJECTED';
  requested_at: string;
  reviewed_by_id: string | null;
  reviewed_at: string | null;
  paid_at: string | null;
  payment_method: 'DEMO' | null;
}

export interface DoctorScheduleSlot {
  id: string;
  doctor_id: string;
  doctor_name: string;
  specialty: string;
  service_point_id: string;
  room_number: string | null;
  room_name: string | null;
  work_date: string;
  start_time: string;
  end_time: string;
  max_slots: number;
  current_booked: number;
  remaining_slots: number;
  status: 'AVAILABLE' | 'FULL' | 'OFF' | 'CANCELLED';
}

export interface DayAvailability {
  date: string; // YYYY-MM-DD
  status: 'AVAILABLE' | 'FULL' | 'UNAVAILABLE';
  total_slots: number;
  remaining_slots: number;
  slots: DoctorScheduleSlot[];
}

export interface PackageAvailableSchedules {
  package_id: string;
  package_name: string;
  month: string; // YYYY-MM
  days: DayAvailability[];
}

export interface PatientAppointment {
  id: string;
  patient_id: string;
  patient_name?: string | null;
  package_id: string | null;
  package_name?: string | null;
  doctor_id?: string | null;
  doctor_name?: string | null;
  specialty?: string | null;
  room_number?: string | null;
  room_name?: string | null;
  package_registration_id: string | null;
  doctor_schedule_id?: string | null;
  appointment_time: string;
  appointment_type: string;
  appointment_code: string;
  qr_payload: string;
  status: 'SCHEDULED' | 'CONFIRMED' | 'CHECKED_IN' | 'EXPIRED' | 'CANCELLED';
}

export interface VisitProgress {
  id: string;
  visit_id: string;
  exam_service_id: string;
  service_name: string | null;
  service_point_id: string;
  service_point_name: string | null;
  service_source: 'PACKAGE' | 'DOCTOR_ORDER';
  status: 'NOT_STARTED' | 'WAITING' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  assigned_at: string;
  queued_at: string | null;
  patient_arrived_at: string | null;
  started_at: string | null;
  completed_at: string | null;
  version: number;
}

export interface PatientVisit {
  id: string;
  visit_code: string;
  patient_id: string;
  patient_name: string | null;
  package_id: string | null;
  package_name: string | null;
  visit_type: string;
  reception_channel: string;
  is_priority: boolean;
  queue_number: number;
  status: string;
  check_in_at: string;
  completed_at: string | null;
  progress_items: VisitProgress[];
}

export interface PatientRouteStep {
  id: string;
  visit_progress_id: string;
  step_order: number;
  service_id: string;
  service_name: string;
  service_point_id: string;
  service_point_name: string;
  room_number: string | null;
  status: VisitProgress['status'];
  estimated_wait_seconds: number;
  estimated_service_seconds: number;
}

export interface PatientRoute {
  id: string;
  visit_id: string;
  version: number;
  creation_reason: string;
  status: string;
  suggestion_source: string;
  confidence: number | null;
  latency_ms: number | null;
  estimated_total_duration_seconds: number;
  created_at: string;
  steps: PatientRouteStep[];
  is_better: boolean;
  improvement_minutes: number;
  message: string | null;
}

export interface PatientQueueSummary {
  service_point_id: string;
  service_point_code: string;
  service_point_name: string;
  room_number: string | null;
  waiting_count: number;
  in_progress_count: number;
  estimated_wait_seconds: number;
  is_full: boolean;
}

export interface ApiErrorBody {
  code?: string;
  message?: string;
  detail?: unknown;
  details?: Record<string, unknown>;
}

export interface PublicConfiguration {
  facility_timezone: string;
}

export interface DoctorScheduleSlotItem {
  id: string;
  work_date: string;
  start_time: string;
  end_time: string;
  max_slots: number;
  current_booked: number;
  remaining_slots: number;
  status: 'AVAILABLE' | 'FULL' | 'OFF' | 'CANCELLED';
  service_point_id: string;
  room_number: string | null;
  room_name: string | null;
}

export interface DoctorListItem {
  id: string;
  full_name: string;
  academic_title: string;
  specialty: string;
  avatar_url: string | null;
  license_number: string;
  schedule_summary: string | null;
  service_point_id: string | null;
  room_number: string | null;
  room_name: string | null;
  available_days: string[];
}

export interface DoctorDetail {
  id: string;
  full_name: string;
  academic_title: string;
  specialty: string;
  avatar_url: string | null;
  license_number: string;
  schedule_summary: string | null;
  education: string | null;
  experience: string | null;
  memberships: string | null;
  service_point_id: string | null;
  room_number: string | null;
  room_name: string | null;
  schedules: DoctorScheduleSlotItem[];
}

// ==========================================
// CÁC TYPE CHO HỒ SƠ SỨC KHỎE (HEALTH RECORDS)
// ==========================================

export interface PrescriptionItemDetail {
  id: string;
  drug_name: string;
  dosage: string;
  unit: string;
  quantity: number;
  usage_instructions: string;
}

export interface PrescriptionDetail {
  id: string;
  prescribed_at: string;
  doctor_name: string | null;
  doctor_advice: string | null;
  items: PrescriptionItemDetail[];
}

export interface ServiceOrderItemDetail {
  id: string;
  service_code: string;
  service_name: string;
  category: string;
  service_point_name: string | null;
  room_number: string | null;
  status: string;
  completed_at: string | null;
}

export interface MedicalCertificateDetail {
  id: string;
  certificate_type: string | null;
  conclusion_text: string;
  doctor_name: string | null;
  doctor_recommendation: string | null;
  health_rating: string | null;
  concluded_at: string;
}

export interface InvoiceDetail {
  id: string;
  invoice_code: string;
  payer_name: string;
  payer_phone: string | null;
  total_amount: number;
  payment_status: string;
  payment_method: string | null;
  issued_at: string;
  description: string | null;
}

export interface HealthRecordOutpatientItem {
  visit_id: string;
  visit_code: string;
  visit_date: string;
  doctor_name: string | null;
  department_name: string | null;
  diagnosis: string | null;
  icd10_code: string | null;
  prescription: PrescriptionDetail | null;
  service_orders: ServiceOrderItemDetail[];
  certificate: MedicalCertificateDetail | null;
  invoice: InvoiceDetail | null;
}

export interface HealthRecordInpatientItem {
  visit_id: string;
  visit_code: string;
  department_name: string;
  admission_date: string;
  discharge_date: string | null;
  admission_days: number;
  admission_reason: string | null;
  diagnosis_admission: string | null;
  diagnosis_discharge: string | null;
  treatment_summary: string | null;
  lab_results_count: number;
  discharge_certificate: MedicalCertificateDetail | null;
  invoice: InvoiceDetail | null;
}

export interface HealthRecordCheckupItem {
  visit_id: string;
  visit_code: string;
  checkup_date: string;
  package_name: string;
  company_name: string | null;
  health_rating: string | null;
  conclusion: string | null;
  doctor_recommendations: string | null;
  services: ServiceOrderItemDetail[];
  certificate: MedicalCertificateDetail | null;
  invoice: InvoiceDetail | null;
}

export interface HealthRecordTabResponse {
  patient: PatientProfile;
  tab: string;
  from_date: string | null;
  to_date: string | null;
  total_count: number;
  outpatient_records: HealthRecordOutpatientItem[];
  inpatient_records: HealthRecordInpatientItem[];
  checkup_records: HealthRecordCheckupItem[];
}

export interface LabResultItemResponse {
  id: string;
  visit_code: string;
  test_name: string;
  category: string;
  test_value: string | null;
  reference_range: string | null;
  unit: string | null;
  is_abnormal: boolean;
  recorded_at: string;
  result_content: string | null;
  attachment_url: string | null;
  service_point_name: string | null;
}

export interface ImagingPacsItemResponse {
  id: string;
  visit_code: string;
  service_name: string;
  modality: string;
  body_part: string;
  recorded_at: string;
  result_content: string;
  image_urls: string[];
  doctor_name: string | null;
}

export interface PatientMedicalHistoryResponse {
  profile: PatientProfile;
  medical_history: string;
  family_history: string;
  allergies: string;
  blood_type: string;
  insurance_number: string;
}

