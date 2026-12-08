import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, LockKeyhole, Plus, Trash2 } from 'lucide-react';
import type { DegreeWrite, EligibilityRoom, ProfessionalProfileWrite, RecordPage } from '../types/admin-api';
import { api } from '../utils/adminApi';
import { staffingText as t, degreeHelp as help } from '../utils/adminResources';
import { ErrorPanel, Loading } from './AdminUI';

type Row = RecordPage['items'][number];
type Catalog = Record<string, Row[]>;
const emptyProfile = (): ProfessionalProfileWrite => ({ professional_title: 'DOCTOR', license_status: 'PENDING', verification_note: '', version: 0, degrees: [], practice_scopes: [] });

export function DoctorCredentialsEditor({ doctorId, licenseNumber, currentPoint, legacyDegree, onChange, onRooms, onLoading }: {
  doctorId?: string; licenseNumber: string; currentPoint?: string; legacyDegree?: string;
  onChange: (profile: ProfessionalProfileWrite, dirty: boolean) => void;
  onRooms: (rooms: EligibilityRoom[]) => void; onLoading: (loading: boolean) => void;
}) {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [profile, setProfile] = useState<ProfessionalProfileWrite>(emptyProfile);
  const [rooms, setRooms] = useState<EligibilityRoom[]>([]);
  const [error, setError] = useState(''); const [previewError, setPreviewError] = useState('');
  const [previewing, setPreviewing] = useState(false);
  const callbacks = useRef({ onChange, onRooms, onLoading }); callbacks.current = { onChange, onRooms, onLoading };
  useEffect(() => {
    let active = true; callbacks.current.onLoading(true);
    Promise.all([api<Catalog>('/admin/staffing-catalog'), doctorId ? api<ProfessionalProfileWrite>(`/admin/doctors/${doctorId}/professional-profile`) : Promise.resolve(emptyProfile())])
      .then(([data, saved]) => { if (active) { setCatalog(data); setProfile(saved); callbacks.current.onChange(saved, false); } })
      .catch(err => { if (active) setError(err instanceof Error ? err.message : t.error); })
      .finally(() => { if (active) callbacks.current.onLoading(false); });
    return () => { active = false; };
  }, [doctorId]);
  useEffect(() => {
    if (!catalog) return;
    let active = true; const controller = new AbortController(); setPreviewing(true); setPreviewError(''); callbacks.current.onRooms([]);
    const complete = (profile.degrees || []).every(d => d.degree_type_id && d.specialty_id && d.diploma_number && d.institution && d.graduation_year && (d.verification_status !== 'VERIFIED' || d.verification_note))
      && (profile.license_status !== 'VERIFIED' || profile.verification_note)
      && (profile.practice_scopes || []).every(s => (s.verification_status !== 'VERIFIED' && !s.technical_verified) || s.verification_note);
    if (!complete) { setRooms([]); setPreviewError(t.completeDraft); setPreviewing(false); return; }
    api<EligibilityRoom[]>('/admin/doctor-eligibility', { method: 'POST', signal: controller.signal, body: JSON.stringify({ doctor_id: doctorId || null, profile, license_number: licenseNumber }) })
      .then(result => { if (active) { setRooms(result); callbacks.current.onRooms(result); } })
      .catch(err => { if (active) { setRooms([]); setPreviewError(err instanceof Error ? err.message : t.error); } })
      .finally(() => { if (active) setPreviewing(false); });
    return () => { active = false; controller.abort(); };
  }, [catalog, profile, doctorId, licenseNumber]);
  function update(next: ProfessionalProfileWrite) { setProfile(next); callbacks.current.onChange(next, true); }
  if (error) return <ErrorPanel message={error}/>;
  if (!catalog) return <Loading/>;
  const degrees = profile.degrees || []; const scopes = profile.practice_scopes || [];
  const current = rooms.find(room => room.id === currentPoint);
  return <section className="doctor-credentials wide">
    <h3>{t.title}</h3><p className="form-hint">{t.help}</p>
    {legacyDegree && <p className="legacy-qualification"><strong>{t.legacy}:</strong> {legacyDegree}</p>}
    <div className="form-grid">
      <label className="form-field">{t.professionalTitle}<select value={profile.professional_title} onChange={e => update({ ...profile, professional_title: e.target.value as ProfessionalProfileWrite['professional_title'] })}><option value="DOCTOR">{t.doctorTitle}</option><option value="OTHER">{t.otherTitle}</option></select></label>
      <label className="form-field">{t.licenseStatus}<VerificationSelect value={profile.license_status || 'PENDING'} onChange={value => update({ ...profile, license_status: value })}/></label>
      <label className="form-field wide">{t.licenseEvidence}<textarea maxLength={1000} required={profile.license_status === 'VERIFIED'} value={profile.verification_note || ''} onChange={e => update({ ...profile, verification_note: e.target.value })}/></label>
    </div>
    {degrees.map((degree, index) => <DegreeFields key={degree.id || index} degree={degree} index={index} catalog={catalog} onChange={next => update({ ...profile, degrees: degrees.map((d, i) => i === index ? next : d) })} onRemove={() => update({ ...profile, degrees: degrees.filter((_, i) => i !== index) })}/>)}
    <button type="button" className="secondary-button" onClick={() => update({ ...profile, degrees: [...degrees, { degree_type_id: '', specialty_id: '', diploma_number: '', institution: '', graduation_year: new Date().getFullYear(), verification_status: 'PENDING', verification_note: '' }] })}><Plus size={16}/>{t.addDegree}</button>
    <details className="practice-scopes"><summary>{t.scopes}</summary><p>{t.scopeHelp}</p>{catalog.rooms?.filter(room => room.status === 'ACTIVE').map(room => {
      const scope = scopes.find(s => s.service_point_id === room.id);
      const requirement = catalog.room_requirements?.find(r => r.service_point_id === room.id);
      if (requirement?.required_title !== 'DOCTOR') return null;
      const currentScope = scope || { service_point_id: String(room.id), verification_status: 'PENDING' as const, technical_verified: false, verification_note: '' };
      const change = (next: typeof currentScope) => update({ ...profile, practice_scopes: [...scopes.filter(s => s.service_point_id !== room.id), next] });
      return <fieldset key={String(room.id)} className="scope-row"><legend>{String(room.name)}</legend><label>{t.scopeStatus}<VerificationSelect value={currentScope.verification_status || 'PENDING'} onChange={verification_status => change({ ...currentScope, verification_status })}/></label><label>{t.evidence}<input maxLength={1000} required={currentScope.verification_status === 'VERIFIED' || currentScope.technical_verified} value={currentScope.verification_note || ''} onChange={e => change({ ...currentScope, verification_note: e.target.value })}/></label>{Boolean(requirement.requires_technical_verification) && <label className="scope-check"><input type="checkbox" checked={currentScope.technical_verified || false} onChange={e => change({ ...currentScope, technical_verified: e.target.checked })}/>{t.technical}</label>}</fieldset>;
    })}</details>
    <h3>{t.eligibleRooms}</h3>{previewing && <p role="status">{t.calculating}</p>}{previewError && <p role="status" className="form-hint">{previewError}</p>}
    {current && current.state !== 'ELIGIBLE' && <p className="credential-warning" role="alert">{t.currentWarning} {current.reason}</p>}
    <div className="eligibility-grid">{rooms.map(room => <div key={room.id} className={`eligibility-room ${room.state.toLowerCase()}`} title={room.reason} tabIndex={0} aria-disabled={room.state !== 'ELIGIBLE'}>{room.state === 'ELIGIBLE' ? <CheckCircle2 size={18}/> : <LockKeyhole size={18}/>}<div><strong>{room.name}</strong><small>{room.reason}</small></div></div>)}</div>
  </section>;
}

function VerificationSelect({ value, onChange }: { value: NonNullable<DegreeWrite['verification_status']>; onChange: (value: NonNullable<DegreeWrite['verification_status']>) => void }) {
  return <select value={value} onChange={e => onChange(e.target.value as typeof value)}><option value="PENDING">{t.pending}</option><option value="VERIFIED">{t.verified}</option><option value="REJECTED">{t.rejected}</option></select>;
}

function DegreeFields({ degree, index, catalog, onChange, onRemove }: { degree: DegreeWrite; index: number; catalog: Catalog; onChange: (degree: DegreeWrite) => void; onRemove: () => void }) {
  const [search, setSearch] = useState('');
  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().trim();
  const matches = catalog.specialties?.filter(s => normalize(`${s.code} ${s.name}`).includes(normalize(search))) || [];
  function selectSpecialty(id: string) { onChange({ ...degree, specialty_id: id, degree_type_id: '', verification_status: 'PENDING' }); setSearch(''); }
  const allowed = catalog.degree_specialties?.filter(row => row.specialty_id === degree.specialty_id).map(row => row.degree_type_id) || [];
  return <fieldset className="degree-card"><legend>{t.degree} {index + 1}</legend><div className="form-grid">
    <div className="form-field specialty-search"><label>{t.searchSpecialty}<input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder={t.searchSpecialty}/></label>{search.trim() && <div className="specialty-suggestions" role="group" aria-label={help.suggestions}>{matches.map(s => <button type="button" key={String(s.id)} onClick={() => selectSpecialty(String(s.id))}>{String(s.code)} · {String(s.name)}</button>)}{!matches.length && <small role="status">{help.noMatches}</small>}</div>}</div>
    <label className="form-field">{t.specialty}<select required value={degree.specialty_id} onChange={e => selectSpecialty(e.target.value)}><option value="">{t.choose}</option>{catalog.specialties?.filter(s => s.id === degree.specialty_id || matches.includes(s)).map(s => <option key={String(s.id)} value={String(s.id)}>{String(s.code)} · {String(s.name)}</option>)}</select></label>
    <label className="form-field">{t.degreeType}<select required disabled={!degree.specialty_id} title={!degree.specialty_id ? help.chooseSpecialty : undefined} value={degree.degree_type_id} onChange={e => onChange({ ...degree, degree_type_id: e.target.value, verification_status: 'PENDING' })}><option value="">{t.choose}</option>{catalog.degree_types?.filter(d => allowed.includes(d.id)).map(d => <option key={String(d.id)} value={String(d.id)}>{String(d.name)}</option>)}</select></label>
    <label className="form-field">{t.diplomaNumber}<input required placeholder={help.diploma} maxLength={100} value={degree.diploma_number} onChange={e => onChange({ ...degree, diploma_number: e.target.value, verification_status: 'PENDING' })}/></label>
    <label className="form-field">{t.institution}<input required placeholder={help.institution} maxLength={200} value={degree.institution} onChange={e => onChange({ ...degree, institution: e.target.value, verification_status: 'PENDING' })}/></label>
    <label className="form-field">{t.graduationYear}<input required type="number" min={1900} max={new Date().getFullYear()} value={degree.graduation_year} onChange={e => onChange({ ...degree, graduation_year: Number(e.target.value), verification_status: 'PENDING' })}/></label>
    <label className="form-field">{t.verification}<VerificationSelect value={degree.verification_status || 'PENDING'} onChange={verification_status => onChange({ ...degree, verification_status })}/></label>
    <label className="form-field">{t.evidence}<input placeholder={help.evidence} required={degree.verification_status === 'VERIFIED'} maxLength={1000} value={degree.verification_note || ''} onChange={e => onChange({ ...degree, verification_note: e.target.value })}/></label>
  </div><button type="button" className="danger-button" onClick={onRemove}><Trash2 size={15}/>{t.removeDegree}</button></fieldset>;
}
