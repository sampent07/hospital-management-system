import { ArrowRight, CheckCircle2, Stethoscope, UserRound } from 'lucide-react';
import type { RecordPage } from '../types/admin-api';
import { vi, labels, values, interactionText as t, companyText as c } from '../utils/adminResources';
import { formatAdminTime } from '../utils/adminFormat';
import { StatusBadge } from './AdminUI';

type Row = RecordPage['items'][number];
function object(value: unknown): Row { return value && typeof value === 'object' && !Array.isArray(value) ? value as Row : {}; }
function rows(value: unknown): Row[] { return Array.isArray(value) ? value.map(object) : []; }
function text(value: unknown): string { return value === null || value === undefined || value === '' ? vi.emptyValue : String(value); }

export function AdminJourneyDetail({ row, decision }: { row: Row; decision: boolean }) {
  const visit = decision ? row : object(row.visit);
  const routes = decision ? [object(row.route)] : rows(row.routes);
  return <div className="journey-detail">
    <section className="journey-person"><UserRound/><div><strong>{text(visit.patient_name)}</strong><p>{labels.patient_code}: <b>{text(visit.patient_code)}</b>{Boolean(visit.visit_code) && <> · {labels.visit_code}: {text(visit.display_code || visit.visit_code)}</>}</p></div></section>
    {!decision && <p className="notice"><StatusBadge value={String(visit.status)}/>{!visit.company_name && t.individual}</p>}{visit.status === 'CANCELLED' && <p className="form-hint">{c.cancelledNote}</p>}
    {Boolean(visit.company_name) && <p className="notice">{t.enterprise} · <strong>{text(visit.company_name)}</strong></p>}
    {decision && <section className="journey-acceptance"><CheckCircle2/><div><strong>{labels.decided_by_name}: {text(row.decided_by_name)}</strong><p>{labels.decided_by_code}: {text(row.decided_by_code)} · {formatAdminTime(String(row.decided_at))}</p><p>{values[String(row.decision_type)]} · {labels.is_proxy_action}: {values[String(row.is_proxy_action)]}</p></div></section>}
    {!decision && <section><h3>{vi.progress}</h3><div className="journey-progress">{!rows(row.progress).length && <p>{c.noProgress}</p>}{rows(row.progress).map((part, index) => <article key={String(part.id || index)}><div><Stethoscope size={18}/><strong>{text(part.service_name)}</strong><StatusBadge value={String(part.status)}/></div><p>{labels.department_name}: {text(part.department_name)}</p><p>{part.doctor_name ? <>{text(part.doctor_name)} · <b>{text(part.doctor_code)}</b></> : vi.noDoctor}</p><small>{t.started}: {part.started_at ? formatAdminTime(String(part.started_at)) : vi.emptyValue}</small><small>{t.completed}: {part.completed_at ? formatAdminTime(String(part.completed_at)) : t.notCompleted}</small></article>)}</div></section>}
    <section><h3>{vi.routes}</h3>{!routes.length && <p>{c.noRoutes}</p>}{routes.map((route, index) => <article className="journey-route" key={String(route.id || index)}><p><strong>{labels.version} {text(route.version)}</strong> · {values[String(route.suggestion_source)]} · {labels.estimated_total_duration_seconds}: {text(route.estimated_total_duration_seconds)}</p><ol className="journey-steps">{rows(route.steps).map((step, stepIndex, all) => <li key={stepIndex}><span className="journey-step-number">{text(step.step_order)}</span><div><strong>{text(step.service_name)}</strong><p>{text(step.department_name)}</p><StatusBadge value={String(step.status)}/><dl className="journey-times"><div><dt>{t.queued}</dt><dd>{step.queued_at ? formatAdminTime(String(step.queued_at)) : vi.emptyValue}</dd></div><div><dt>{t.started}</dt><dd>{step.started_at ? formatAdminTime(String(step.started_at)) : vi.emptyValue}</dd></div><div><dt>{t.completed}</dt><dd>{step.completed_at ? formatAdminTime(String(step.completed_at)) : t.notCompleted}</dd></div></dl></div>{stepIndex < all.length - 1 && <ArrowRight className="journey-arrow" size={18}/>}</li>)}</ol></article>)}</section>
  </div>;
}
