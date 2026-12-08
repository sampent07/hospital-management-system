// Generated from backend Pydantic VisitSummaryResponse.model_json_schema().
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
export interface ApiVisitSummaryServiceItem {
  progress_id: string;
  service_code: string;
  service_name: string;
  category: string;
  status: string;
  result_content?: string | null;
  attachment_url?: string | null;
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
