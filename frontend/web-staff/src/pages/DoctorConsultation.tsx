import { ApiConsultationDraft, ApiConsultationSheet } from '../consultationApiTypes';
import { flushSync } from 'react-dom';
import { ApiVisitSummaryResponse } from '../clinicalApiTypes';
import { apiFetch as fetch } from '../session';
import { useEffect, useState, useRef } from 'react';
import { ExamService, VisitSummary, Account, Package, Patient, FollowUpDraft } from '../types';
import { PrintVisitModal } from '../components/PrintVisitModal';
import { RouteSupportModal } from '../components/RouteSupportModal';
import { vi } from '../i18n/vi';

interface DoctorConsultationProps {
  availableServices: ExamService[];
  onOrderServices: (visitId: string, serviceIds: string[]) => Promise<void>;
  currentAccount?: Account;
  currentVisitId?: string;
  currentVersion?: number;
  followUp?: FollowUpDraft;
  onPrintingChange: (printing: boolean) => void;
  onPrinted: () => Promise<void>;
  onSheetSaved: (sheet: { summary: VisitSummary; sheetType: 'ORDER' | 'RESULT'; followUp?: FollowUpDraft }) => void;
  currentProgressId?: string;
  consultationError?: string;
  packages: Package[];
  onRefresh: () => Promise<void>;
  onEndConsultation: () => Promise<void>;
}

function normalizeVisitSummary(data: ApiVisitSummaryResponse): VisitSummary {
  return {
    visitId: data.visit_id, visitCode: data.visit_code, checkInAt: data.check_in_at,
    completedAt: data.completed_at || undefined, patientName: data.patient_name,
    patientDob: data.patient_dob, patientGender: data.patient_gender, patientPhone: data.patient_phone,
    patientAddress: data.patient_address || undefined, packageName: data.package_name || undefined,
    doctorName: data.doctor_name || undefined,
    services: (data.services || []).map(s => ({ progressId: s.progress_id, serviceCode: s.service_code,
      serviceName: s.service_name, category: s.category, status: s.status,
      resultContent: s.result_content || undefined, attachmentUrl: s.attachment_url || undefined })),
    diagnoses: (data.diagnoses || []).map(d => ({ id: d.id, visitId: d.visit_id, doctorId: d.doctor_id,
      icd10Code: d.icd10_code || undefined, diagnosisDescription: d.diagnosis_description, diagnosedAt: d.diagnosed_at })),
    prescriptions: (data.prescriptions || []).map(p => ({ id: p.id, visitId: p.visit_id, doctorId: p.doctor_id,
      prescribedAt: p.prescribed_at, doctorAdvice: p.doctor_advice || undefined,
      items: (p.items || []).map(it => ({ id: it.id, drugName: it.drug_name, dosage: it.dosage,
        unit: it.unit, quantity: it.quantity, usageInstructions: it.usage_instructions })) })),
    treatmentPlans: (data.treatment_plans || []).map(t => ({ id: t.id, visitId: t.visit_id, doctorId: t.doctor_id,
      planContent: t.plan_content, startedAt: t.started_at, estimatedDurationDays: t.estimated_duration_days || undefined, status: t.status })),
    conclusion: data.conclusion ? { id: data.conclusion.id, visitId: data.conclusion.visit_id,
      doctorId: data.conclusion.doctor_id, conclusionText: data.conclusion.conclusion_text,
      doctorRecommendation: data.conclusion.doctor_recommendation || undefined, concludedAt: data.conclusion.concluded_at } : undefined,
  };
}

export function DoctorConsultation({ availableServices, currentAccount, currentVisitId, currentProgressId,
  consultationError, packages, onRefresh, currentVersion, followUp, onPrintingChange, onPrinted, onSheetSaved }: DoctorConsultationProps) {
  const [patient, setPatient] = useState<Patient | null>(null);
  const [summary, setSummary] = useState<VisitSummary | null>(null);
  const [loading, setLoading] = useState(Boolean(currentVisitId));
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [selectedServices, setSelectedServices] = useState<string[]>([]);
  const [packageId, setPackageId] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [icdCode, setIcdCode] = useState('');
  const [plan, setPlan] = useState('');
  const [conclusion, setConclusion] = useState('');
  const [advice, setAdvice] = useState('');
  const [drugs, setDrugs] = useState<{ drug_name: string; dosage: string; unit: string; quantity: number; usage_instructions: string }[]>([]);
  const [showPrint, setShowPrint] = useState(false);
  const [showRoute, setShowRoute] = useState(false);
  const [requestId] = useState(() => crypto.randomUUID());
  const [sheet, setSheet] = useState<{ summary: VisitSummary; sheetType: 'ORDER' | 'RESULT'; followUp?: FollowUpDraft } | null>(null);
  const saved = useRef(false);
  const makeDraft = (): ApiConsultationDraft => ({ request_id: requestId, progress_id: currentProgressId || '', expected_version: currentVersion || 0,
    service_ids: selectedServices, package_id: packageId || null, diagnosis, icd10_code: icdCode || null,
    treatment_plan: plan, conclusion, advice, drugs, follow_up: followUp || null });
  const reviewedDraft = useRef<ReturnType<typeof makeDraft> | null>(null);
  const displaySheet = (data: ApiConsultationSheet) => ({
    summary: normalizeVisitSummary(data.summary), sheetType: data.sheet_type,
    followUp: data.follow_up ? { appointment_time: data.follow_up.appointment_time,
      appointment_type: data.follow_up.appointment_type || 'FOLLOW_UP' as const,
      package_id: data.follow_up.package_id || null, notes: data.follow_up.notes || '' } : undefined,
  });
  async function preview() {
    const draft = makeDraft();
    const data = await post(`/api/v1/clinical/visits/${currentVisitId}/consultation/preview`, draft);
    reviewedDraft.current = draft; setSheet(displaySheet(data)); setShowPrint(true);
  }
  async function saveForPrint() {
    if (saved.current) return;
    onPrintingChange(true);
    try {
      const data = await post(`/api/v1/clinical/visits/${currentVisitId}/consultation/print`, reviewedDraft.current || makeDraft());
      saved.current = true;
      const savedSheet = displaySheet(data);
      flushSync(() => { setSheet(savedSheet); onSheetSaved(savedSheet); });
    } catch (error) { onPrintingChange(false); throw error; }
  }

  async function loadSummary() {
    const response = await fetch(`/api/v1/clinical/visits/${currentVisitId}/summary`);
    if (!response.ok) throw new Error('Không thể tải kết quả của bệnh nhân.');
    const data = normalizeVisitSummary(await response.json());
    setSummary(data);
    return data;
  }
  useEffect(() => {
    let cancelled = false;
    if (!currentVisitId) return;
    async function load() {
      try {
        const visitResponse = await fetch(`/api/v1/visits/${currentVisitId}`);
        if (!visitResponse.ok) throw new Error('Không thể tải lượt khám hiện tại.');
        const visit = await visitResponse.json();
        const response = await fetch(`/api/v1/patients/${visit.patient_id}`);
        if (!response.ok) throw new Error('Không thể tải hồ sơ bệnh nhân.');
        const p = await response.json();
        const summaryResponse = await fetch(`/api/v1/clinical/visits/${currentVisitId}/summary`);
        if (!summaryResponse.ok) throw new Error('Không thể tải kết quả khám.');
        const nextSummary = normalizeVisitSummary(await summaryResponse.json());
        if (!cancelled) {
          setPatient({ id: p.id, fullName: p.full_name, dateOfBirth: p.date_of_birth,
            gender: p.gender, phoneNumber: p.phone_number, address: p.address, createdAt: p.created_at,
            medicalRecords: (p.medical_records || []).map((m: { id: string; patient_id: string; medical_history?: string; allergies?: string; created_at: string }) => ({
              id: m.id, patientId: m.patient_id, medicalHistory: m.medical_history, allergies: m.allergies, createdAt: m.created_at })) });
          setSummary(nextSummary);
        }
      } catch (e) { if (!cancelled) setError(e instanceof Error ? e.message : 'Lỗi tải hồ sơ.'); }
      finally { if (!cancelled) setLoading(false); }
    }
    void load();
    return () => { cancelled = true; };
  }, [currentVisitId]);

  async function post(url: string, body: object) {
    const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!response.ok) { const data = await response.json(); throw new Error(data.message || 'Không thể lưu.'); }
    return response.json();
  }
  async function act(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try { await task(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Thao tác thất bại.'); }
    finally { setBusy(false); }
  }
  if (!currentVisitId || !currentProgressId) return <div className="p-8 space-y-3">
    <h2 className="text-xl font-bold">Khám & Chỉ định</h2>
    <p role={consultationError ? 'alert' : undefined}>{consultationError || 'Chưa có bệnh nhân đang khám. Vào Điểm dịch vụ của tôi và bấm Bắt đầu khám.'}</p>
    <button onClick={onRefresh}>Tải lại ca khám</button>
  </div>;
  if (loading) return <p className="p-8">Đang tải hồ sơ bệnh nhân…</p>;
  const selectedPackage = packages.find(p => p.id === packageId);
  const canOrder = currentAccount?.role === 'DOCTOR';
  return <main className="p-6 max-w-5xl mx-auto space-y-5">
    <h2 className="text-2xl font-bold">Khám & Chỉ định — {summary?.visitCode}</h2>
    <button disabled={busy} onClick={() => void onRefresh()}>Đồng bộ ca đang khám</button>
    <button type="button" className="secondary-button" onClick={() => setShowRoute(true)}>
      {vi.consultation.viewRoute}
    </button>
    {showRoute && <RouteSupportModal isOpen visitId={currentVisitId}
      onClose={() => setShowRoute(false)} patientName={summary?.patientName ?? ''}
      services={availableServices} />}
    <p>Hồ sơ được cố định theo bệnh nhân đang khám. Kết thúc ca trước khi nhận bệnh nhân tiếp theo.</p>
    {error && <p role="alert" className="p-3 bg-red-50 text-red-800">{error}</p>}
    {notice && <p role="status" className="p-3 bg-green-50 text-green-800">{notice}</p>}
    <section className="bg-white rounded-xl border p-5 space-y-2">
      <h3 className="font-bold">{patient?.fullName}</h3>
      <p>Ngày sinh: {patient?.dateOfBirth} — Giới tính: {patient?.gender === 'FEMALE' ? 'Nữ' : patient?.gender === 'MALE' ? 'Nam' : 'Khác'}</p>
      <p>Điện thoại: {patient?.phoneNumber} — Địa chỉ: {patient?.address || 'Chưa ghi nhận'}</p>
      <p>Tiền sử: {patient?.medicalRecords?.map(m => m.medicalHistory).filter(Boolean).join('; ') || 'Chưa ghi nhận'}</p>
      <p className="text-red-800">Dị ứng: {patient?.medicalRecords?.map(m => m.allergies).filter(Boolean).join('; ') || 'Chưa ghi nhận'}</p>
    </section>
    <fieldset disabled={busy || !patient || Boolean(summary?.completedAt)} className="space-y-5 disabled:opacity-70">
      {canOrder && <section className="bg-white rounded-xl border p-5 space-y-3">
        <h3 className="font-bold">Chỉ định gói khám và dịch vụ lẻ</h3>
        <label className="block">Gói khám<select className="block w-full border rounded p-2" value={packageId} onChange={e => setPackageId(e.target.value)}>
          <option value="">Không chọn gói</option>{packages.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select></label>
        {selectedPackage && <ul>{selectedPackage.services.map(s => <li key={s.id}>• {s.name}</li>)}</ul>}
        {[1, 2, 3].map(level => {
          const services = availableServices.filter(service => (service.stageLevel || 2) === level);
          if (!services.length) return null;
          const title = level === 1 ? 'Mức 1 — Đầu vào & nhịn ăn' : level === 2 ? 'Mức 2 — Cận lâm sàng & chuyên khoa' : 'Mức 3 — Tổng hợp & kết luận';
          return <section key={level} className="space-y-2"><h4 className="font-semibold">{title}</h4><div className="grid sm:grid-cols-2 gap-2">{services.map(service => <label key={service.id} className="border rounded p-3 flex gap-2">
            <input type="checkbox" checked={selectedServices.includes(service.id)} onChange={event => setSelectedServices(previous => event.target.checked ? [...previous, service.id] : previous.filter(id => id !== service.id))} /><span>{service.name}{service.parallelGroup && <small className="block text-xs text-slate-500">Nhóm có thể hoán đổi: {service.parallelGroup}</small>}</span>
          </label>)}</div></section>;
        })}
        <p className="text-sm text-slate-600">Dịch vụ trong cùng nhóm có thể được điều phối linh hoạt. Ràng buộc gói và thứ tự được backend kiểm tra từ dữ liệu hiện hành; nếu không hợp lệ, nội dung mô tả ràng buộc sẽ hiện cùng lỗi.</p>

      </section>}
      <section className="bg-white rounded-xl border p-5 space-y-3">
        <h3 className="font-bold">Kết quả dịch vụ đã ghi nhận</h3>
        <button onClick={() => act(async () => { await loadSummary(); })}>Tải lại kết quả</button>
        {summary?.services.map(s => <article key={s.progressId} className="border rounded p-3">
          <strong>{s.serviceName}</strong><p>{s.resultContent || 'Chưa có kết quả'}</p>
        </article>)}
      </section>
      <section className="bg-white rounded-xl border p-5 space-y-3">
        <h3 className="font-bold">Nội dung bác sĩ ghi nhận</h3>
        {summary?.diagnoses.map(d => <p key={d.id}>Đã ghi nhận: {d.diagnosisDescription}</p>)}
        <label className="block">Mã ICD-10<input className="block w-full border rounded p-2" value={icdCode} onChange={e => setIcdCode(e.target.value)} /></label>
        <label className="block">Chẩn đoán / nhận định của bác sĩ<textarea className="block w-full border rounded p-2" value={diagnosis} onChange={e => setDiagnosis(e.target.value)} /></label>

        <label className="block">Kế hoạch điều trị<textarea className="block w-full border rounded p-2" value={plan} onChange={e => setPlan(e.target.value)} /></label>

        <h4 className="font-semibold">Đơn thuốc</h4>
        {drugs.map((drug, index) => <div key={index} className="grid sm:grid-cols-3 gap-2 border p-3 rounded">
          {(['drug_name', 'dosage', 'unit', 'usage_instructions'] as const).map(field => <label key={field}>{({ drug_name: 'Tên thuốc', dosage: 'Hàm lượng', unit: 'Đơn vị', usage_instructions: 'Cách dùng' })[field]}
            <input required className="block w-full border p-2" value={drug[field]} onChange={e => setDrugs(previous => previous.map((d, i) => i === index ? { ...d, [field]: e.target.value } : d))} /></label>)}
          <label>Số lượng<input type="number" min="1" className="block w-full border p-2" value={drug.quantity} onChange={e => setDrugs(previous => previous.map((d, i) => i === index ? { ...d, quantity: Number(e.target.value) } : d))} /></label>
          <button onClick={() => setDrugs(previous => previous.filter((_, i) => i !== index))}>Xóa dòng</button>
        </div>)}
        <button onClick={() => setDrugs(previous => [...previous, { drug_name: '', dosage: '', unit: '', quantity: 1, usage_instructions: '' }])}>Thêm thuốc</button>

        <label className="block">Lời dặn<textarea className="block w-full border rounded p-2" value={advice} onChange={e => setAdvice(e.target.value)} /></label>
        <label className="block">Kết luận cuối cùng<textarea className="block w-full border rounded p-2" value={conclusion} onChange={e => setConclusion(e.target.value)} /></label>

      </section>
      <div className="flex flex-wrap gap-4">
        <button onClick={() => act(preview)} className="bg-blue-700 text-white rounded p-3">Xem phiếu</button>

      </div>
    </fieldset>
    <PrintVisitModal isOpen={showPrint} onClose={() => {
      setShowPrint(false);
      if (saved.current) void onPrinted();
    }} summary={sheet?.summary || null} sheetType={sheet?.sheetType} followUp={sheet?.followUp}
      followUpPackageName={packages.find(p => p.id === sheet?.followUp?.package_id)?.name}
      onPrint={saveForPrint} onAfterPrint={() => { setShowPrint(false); void onPrinted(); }} />
  </main>;
}
