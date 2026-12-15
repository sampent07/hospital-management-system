// Tự động sinh bởi backend/generate_admin_types.py. Không sửa tay.
export type AccountChangeWrite = {
  "current_password": string;
  "purpose": "PASSWORD" | "PHONE" | "EMAIL" | "REPRESENTATIVE" | "LINK_PATIENT";
  "value": string;
  "identity"?: string | null;
};

export type AccountCreate = {
  "professional_profile"?: ProfessionalProfileWrite | null;
  "transfer_reason"?: string | null;
  "username": string;
  "full_name": string;
  "password": string;
  "role": "DOCTOR" | "COORDINATOR" | "PATIENT" | "HOSPITAL_MANAGER";
  "status"?: "ACTIVE";
  "employee_code"?: string | null;
  "assigned_service_point_id"?: string | null;
  "date_of_birth"?: string | null;
  "gender"?: "MALE" | "FEMALE" | "OTHER" | null;
  "phone_number"?: string | null;
  "specialty"?: string | null;
  "license_number"?: string | null;
  "degree_name"?: string | null;
  "qualified_service_point_ids"?: Array<string> | null;
};

export type AccountResponse = {
  "staffing_warnings"?: Array<string>;
  "id": string;
  "username": string;
  "full_name": string;
  "role": string;
  "status": string;
  "public_code"?: string | null;
  "employee_code"?: string | null;
  "created_at": string | null;
  "last_login_at"?: string | null;
  "assigned_service_point_id"?: string | null;
};

export type AccountUpdate = {
  "disable_note"?: string | null;
  "professional_profile"?: ProfessionalProfileWrite | null;
  "transfer_reason"?: string | null;
  "role": "DOCTOR" | "COORDINATOR" | "PATIENT" | "COMPANY" | "HOSPITAL_MANAGER";
  "status": "ACTIVE" | "DISABLED" | "DELETED";
  "assigned_service_point_id"?: string | null;
  "full_name"?: string | null;
  "specialty"?: string | null;
  "license_number"?: string | null;
  "degree_name"?: string | null;
  "qualified_service_point_ids"?: Array<string> | null;
};

export type AssignWrite = {
  "patient_ids": Array<string>;
};

export type BatchWrite = {
  "registration_id": string;
  "name": string;
  "valid_from": string;
  "valid_to": string;
};

export type BookWrite = {
  "slot_id": string;
  "expected_version": number;
};

export type BusinessDay = {
  "date": string;
  "individual_value": number;
  "company_value": number;
  "individual_packages": number;
  "company_slots": number;
};

export type BusinessSummary = {
  "start_date": string;
  "end_date": string;
  "generated_at": string;
  "individual_value": number;
  "company_value": number;
  "individual_packages": number;
  "reserved_slots": number;
  "used_slots": number;
  "expired_unused_slots": number;
  "utilization_percent": number;
  "missing_price_records": number;
  "avg_stay_minutes": number | null;
  "days": Array<BusinessDay>;
  "capacity": Array<CapacityRow>;
};

export type CancelBookingWrite = {
  "expected_version": number;
};

export type CapacityRow = {
  "service_point_id": string;
  "name": string;
  "places": number;
  "scheduled_minutes": number | null;
  "estimated_slots": number | null;
  "committed_services": number;
  "requested_services": number;
  "remaining_slots": number | null;
  "occupancy_percent": number | null;
};

export type CheckinWrite = {
  "token": string;
};

export type CompanyAccountProfile = {
  "account": Record<string, JsonValue>;
  "company": Record<string, JsonValue>;
};

export type CompanyAccountWrite = {
  "username": string;
  "password": string;
  "name": string;
  "tax_code": string;
  "contact_person": string;
  "phone_number": string;
  "email": string;
  "address"?: string | null;
};

export type CompanyOnlineReceipt = {
  "id": string;
  "status": "PENDING" | "ACTIVE";
};

export type CompanyOnlineWrite = {
  "name": string;
  "tax_code": string;
  "contact_person": string;
  "phone_number": string;
  "email": string;
  "address"?: string | null;
  "package_id": string;
  "target_group": string;
  "quantity_registered": number;
  "valid_from": string;
  "valid_to": string;
};

export type CompanyWrite = {
  "change_reason"?: string | null;
  "code": string;
  "name": string;
  "kind": "companies";
  "tax_code": string;
  "contact_person"?: string | null;
  "phone_number"?: string | null;
  "email"?: string | null;
  "address"?: string | null;
  "status"?: "ACTIVE" | "DISABLED";
  "tax_correction_confirmed"?: boolean;
  "expected_tax_code"?: string | null;
};

export type ConstraintWrite = {
  "change_reason"?: string | null;
  "code": string;
  "name": string;
  "stage_level"?: number | null;
  "parallel_group"?: string | null;
  "kind": "constraints";
  "description"?: string | null;
  "constraint_level"?: "STRICT" | "WARNING";
  "scope": "PACKAGE" | "TIER" | "STEP" | "STEP_PACKAGE";
  "relation_type": "MUTEX" | "REQUIRED" | "INCLUDES" | "PRECEDES" | "ALLOWED" | "EXCLUDED";
  "source_id": string;
  "target_id": string;
  "package_tier_id"?: string | null;
  "status"?: "ACTIVE" | "DISABLED";
};

export type CsvImportWrite = {
  "content": string;
  "preview"?: boolean;
  "batch_id"?: string | null;
};

export type DashboardResponse = {
  "selected_date"?: string | null;
  "visits"?: RecordPage | null;
  "start_date": string;
  "end_date": string;
  "timezone": string;
  "generated_at": string;
  "total_visits": number;
  "completed_visits": number;
  "active_visits": number;
  "pending_profile_changes": number;
  "active_staff": number;
  "waiting_patients": number;
  "serving_patients": number;
  "full_points": number;
  "completion_rate": number;
  "visit_statuses": Array<VisitStatusSummary>;
  "package_registrations": number;
  "service_point_id"?: string | null;
  "avg_stay_minutes": number | null;
  "avg_wait_minutes": number | null;
  "trend": Array<Record<string, JsonValue>>;
  "queues": Array<Record<string, JsonValue>>;
};

export type DegreeWrite = {
  "id"?: string | null;
  "degree_type_id": string;
  "specialty_id": string;
  "diploma_number": string;
  "institution": string;
  "graduation_year": number;
  "verification_status"?: "PENDING" | "VERIFIED" | "REJECTED";
  "verification_note"?: string;
};

export type EligibilityPreview = {
  "doctor_id"?: string | null;
  "profile"?: ProfessionalProfileWrite | null;
  "license_number"?: string;
};

export type EligibilityRoom = {
  "id": string;
  "name": string;
  "room_kind": string;
  "state": "ELIGIBLE" | "LOCKED" | "PENDING";
  "reason": string;
};

export type ExamServiceWrite = {
  "change_reason"?: string | null;
  "code": string;
  "name": string;
  "kind": "exam-services";
  "stage_level"?: number | null;
  "parallel_group"?: string | null;
  "category": string;
  "description"?: string | null;
  "default_service_point_id": string;
  "has_result_waiting"?: boolean;
  "status"?: "ACTIVE" | "DISABLED";
};

export type HTTPValidationError = {
  "detail"?: Array<ValidationError>;
};

export type JsonValue = unknown;

export type LoginRequest = {
  "username": string;
  "password": string;
};

export type NotificationPage = {
  "items": Array<Record<string, JsonValue>>;
  "total": number;
  "page": number;
  "page_size": number;
  "unread_count": number;
};

export type PackageWrite = {
  "change_reason"?: string | null;
  "code": string;
  "name": string;
  "kind": "packages";
  "package_type": "INDIVIDUAL" | "ENTERPRISE";
  "target_group"?: string | null;
  "description"?: string | null;
  "base_price": number;
  "package_tier_id": string;
  "service_ids": Array<string>;
  "status"?: "ACTIVE" | "DISABLED";
};

export type ProfessionalProfileWrite = {
  "professional_title"?: "DOCTOR" | "OTHER";
  "license_status"?: "PENDING" | "VERIFIED" | "REJECTED";
  "verification_note"?: string;
  "version"?: number;
  "degrees"?: Array<DegreeWrite>;
  "practice_scopes"?: Array<ScopeWrite>;
};

export type ProfileChangeWrite = {
  "full_name": string;
  "phone_number"?: string | null;
  "email"?: string | null;
  "specialty"?: string | null;
  "license_number"?: string | null;
  "degree_name"?: string | null;
};

export type ProfileReview = {
  "decision": "APPROVED" | "REJECTED";
  "review_note": string;
};

export type RecordPage = {
  "items": Array<Record<string, JsonValue>>;
  "total": number;
  "page": number;
  "page_size": number;
};

export type RegisterPatientRequest = {
  "username": string;
  "password": string;
  "full_name": string;
  "date_of_birth": string;
  "gender": "MALE" | "FEMALE" | "OTHER";
  "phone_number": string;
};

export type RegisterStaffRequest = {
  "username": string;
  "password": string;
  "full_name": string;
  "employee_code": string;
  "staff_type": string;
  "specialty"?: string | null;
  "license_number"?: string | null;
  "phone_number"?: string | null;
  "email"?: string | null;
};

export type RegistrationWrite = {
  "change_reason"?: string | null;
  "kind": "registrations";
  "company_id": string;
  "package_id": string;
  "target_group": string;
  "quantity_registered": number;
  "valid_from": string;
  "valid_to": string;
  "status"?: "ACTIVE" | "DISABLED";
};

export type ResendWrite = {
  "username": string;
  "password": string;
};

export type ReviewReason = {
  "reason": string;
};

export type RoomCoverage = {
  "service_point_id": string;
  "required_doctors": number;
  "active_doctors": number;
  "qualified_doctors": number;
  "missing_doctors": number;
  "staffing_warning"?: string | null;
  "staffing_configured": boolean;
  "resource_count": number;
};

export type ScheduleStatusWrite = {
  "status": "COMPLETED" | "CANCELLED";
};

export type ScheduleWrite = {
  "service_point_id": string;
  "starts_at": string;
  "ends_at": string;
};

export type ScopeWrite = {
  "service_point_id": string;
  "verification_status"?: "PENDING" | "VERIFIED" | "REJECTED";
  "technical_verified"?: boolean;
  "verification_note"?: string;
};

export type ServicePointWrite = {
  "change_reason"?: string | null;
  "code": string;
  "name": string;
  "kind": "service-points";
  "room_number"?: string | null;
  "resource_count": number;
  "queue_capacity": number;
  "avg_service_duration_seconds"?: number | null;
  "result_wait_duration_seconds"?: number;
  "status"?: "ACTIVE" | "DISABLED";
};

export type SettingWrite = {
  "value": number;
};

export type SlotWrite = {
  "starts_at": string;
  "ends_at": string;
  "capacity": number;
};

export type TierWrite = {
  "change_reason"?: string | null;
  "code": string;
  "name": string;
  "kind": "package-tiers";
  "description"?: string | null;
  "tier_order": number;
  "max_services"?: number | null;
  "required_service_ids"?: Array<string>;
  "excluded_service_ids"?: Array<string>;
};

export type TokenResponse = {
  "access_token": string;
  "token_type"?: string;
  "role": string;
  "username": string;
  "full_name": string;
  "account_id": string;
};

export type ValidationError = {
  "loc": Array<string | number>;
  "msg": string;
  "type": string;
  "input"?: unknown;
  "ctx"?: Record<string, unknown>;
};

export type ValidationResponse = {
  "valid": boolean;
  "issues": Array<string>;
};

export type VerificationReceipt = {
  "id": string;
  "status"?: "UNVERIFIED";
  "expires_at": string;
  "demo_code"?: string | null;
};

export type VerifyWrite = {
  "challenge_id": string;
  "code": string;
};

export type VisitStatusSummary = {
  "status": "COMPLETED" | "IN_PROGRESS" | "REGISTERED" | "CANCELLED";
  "count": number;
  "percentage": number;
};

