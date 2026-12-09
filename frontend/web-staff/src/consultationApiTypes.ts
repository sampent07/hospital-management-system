// Generated from backend app.schemas.consultation Pydantic JSON schemas.
export interface ApiFollowUpDraft {
  appointment_time: string;
  appointment_type?: 'FOLLOW_UP' | 'FIRST_VISIT' | 'PERIODIC';
  package_id?: string | null;
  notes?: string | null;
}
export interface ApiPrescriptionItemCreate {
  drug_name: string;
  dosage: string;
  unit: string;
  quantity: number;
  usage_instructions: string;
}
export interface ApiConclusionResponse {
  id: string;
  visit_id: string;
  doctor_id: string;
  conclusion_text: string;
  doctor_recommendation?: string | null;
  concluded_at: string;
}
export interface ApiDiagnosisResponse {
  id: string;
  visit_id: string;
  doctor_id: string;
  icd10_code?: string | null;
  diagnosis_description: string;
  diagnosed_at: string;
}
export interface ApiPrescriptionItemResponse {
  id: string;
  prescription_id: string;
  drug_name: string;
  dosage: string;
  unit: string;
  quantity: number;
  usage_instructions: string;
}
export interface ApiPrescriptionResponse {
  id: string;
  visit_id: string;
  doctor_id: string;
  prescribed_at: string;
  doctor_advice?: string | null;
  items?: (ApiPrescriptionItemResponse)[];
}
export interface ApiTreatmentPlanResponse {
  id: string;
  visit_id: string;
  doctor_id: string;
  plan_content: string;
  started_at: string;
  estimated_duration_days?: number | null;
  status: string;
}
export interface ApiVisitSummaryResponse {
  visit_id: string;
  visit_code: string;
  check_in_at: string;
  completed_at?: string | null;
  patient_name: string;
  patient_dob: string;
  patient_gender: string;
  patient_phone: string;
  patient_address?: string | null;
  package_name?: string | null;
  doctor_name?: string | null;
  services?: (ApiVisitSummaryServiceItem)[];
  diagnoses?: (ApiDiagnosisResponse)[];
  prescriptions?: (ApiPrescriptionResponse)[];
  treatment_plans?: (ApiTreatmentPlanResponse)[];
  conclusion?: ApiConclusionResponse | null;
}
export interface ApiVisitSummaryServiceItem {
  progress_id: string;
  service_code: string;
  service_name: string;
  category: string;
  status: string;
  result_content?: string | null;
  attachment_url?: string | null;
}
export interface ApiConsultationDraft {
  request_id: string;
  progress_id: string;
  expected_version: number;
  service_ids?: (string)[];
  package_id?: string | null;
  diagnosis?: string;
  icd10_code?: string | null;
  treatment_plan?: string;
  conclusion?: string;
  advice?: string;
  drugs?: (ApiPrescriptionItemCreate)[];
  follow_up?: ApiFollowUpDraft | null;
}
export interface ApiConsultationSheet {
  summary: ApiVisitSummaryResponse;
  follow_up?: ApiFollowUpDraft | null;
  sheet_type: 'ORDER' | 'RESULT';
}
