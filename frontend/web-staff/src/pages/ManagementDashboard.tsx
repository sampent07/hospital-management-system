import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, Building2, CalendarDays, FileClock, Network, Settings2, ShieldCheck, Users } from 'lucide-react';
import type { BusinessSummary } from '../types/admin-api';
import { ErrorPanel, Loading } from '../components/AdminUI';
import { AdminDashboard } from './AdminDashboard';
import { api } from '../utils/adminApi';
import { managementText as t, resources, vi } from '../utils/adminResources';

const currency = new Intl.NumberFormat('vi-VN', {
  style: 'currency',
  currency: 'VND',
  maximumFractionDigits: 0,
});
const number = new Intl.NumberFormat('vi-VN');

export function ManagementDashboard({ revision }: { revision: number }) {
  const [query, setQuery] = useState('');
  const [data, setData] = useState<BusinessSummary>();
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setData(undefined);
    setError('');
    const suffix = query ? `?${query}` : '';
    api<BusinessSummary>(`/management/business-summary${suffix}`, {
      signal: controller.signal,
    })
      .then(setData)
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) {
          setError(reason instanceof Error ? reason.message : vi.error);
        }
      });
    return () => controller.abort();
  }, [query, revision]);

  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const params = new URLSearchParams({
      start_date: String(form.get('start_date')),
      end_date: String(form.get('end_date')),
    });
    setQuery(params.toString());
  }

  return (
    <div className="management-dashboard">
      <header className="page-heading">
        <div>
          <span className="eyebrow">{t.eyebrow}</span>
          <h1>{t.title}</h1>
          <p>{t.description}</p>
        </div>
      </header>
      <form key={data?.start_date ?? 'loading'} className="record-filters management-date-filter" onSubmit={filter}>
        <label>{t.from}<input name="start_date" type="date" required defaultValue={data?.start_date} /></label>
        <label>{t.to}<input name="end_date" type="date" required defaultValue={data?.end_date} /></label>
        <button className="primary-button" type="submit"><CalendarDays size={16}/>{t.apply}</button>
      </form>
      {error ? <ErrorPanel message={error}/> : !data ? <Loading/> : <>
        <div className="management-kpis">
          <article className="panel"><span>{t.individualPaid}</span><strong>{currency.format(data.individual_paid_value)}</strong><small>{number.format(data.individual_package_count)} {t.packages}</small></article>
          <article className="panel"><span>{t.companyValue}</span><strong>{currency.format(data.company_contract_value)}</strong><small>{number.format(data.company_registration_count)} {t.registrations}</small></article>
          <article className="panel"><span>{t.contractSeats}</span><strong>{number.format(data.company_registered_seats)}</strong><small>{t.contractSeatNote}</small></article>
          <article className="panel"><span>{t.usedSeats}</span><strong>{number.format(data.company_used_seats)}</strong><small>{data.company_utilization_percent}% {t.utilization}</small></article>
          <article className="panel"><span>{t.expiredSeats}</span><strong>{number.format(data.company_expired_unused_seats)}</strong><small>{t.expiredNote}</small></article>
          <article className="panel"><span>{t.averageVisit}</span><strong>{data.average_visit_minutes === null ? '—' : `${number.format(data.average_visit_minutes)} ${t.minutes}`}</strong><small>{t.averageVisitNote}</small></article>
        </div>
        {(data.estimated_company_contract_value > 0 || data.missing_company_invoice_count > 0) && (
          <p className="management-disclaimer" role="note">
            {t.invoiceDisclaimer} {data.estimated_company_contract_value > 0 && `${t.estimatedValue}: ${currency.format(data.estimated_company_contract_value)}. `}
            {data.missing_company_invoice_count > 0 && `${t.missingInvoice}: ${number.format(data.missing_company_invoice_count)}.`}
          </p>
        )}
        <section className="panel management-capacity">
          <div className="panel-heading"><div><h2>{t.capacityTitle}</h2><p>{t.capacityDescription}</p></div></div>
          <div className="table-scroll"><table><thead><tr><th>{t.servicePoint}</th><th>{t.scheduled}</th><th>{t.booked}</th><th>{t.remaining}</th><th>{t.occupancy}</th></tr></thead>
            <tbody>{data.capacity.map(row => <tr key={row.service_point_id}><td>{row.name}<small>{row.code}</small></td><td>{number.format(row.scheduled_slots)}</td><td>{number.format(row.booked_slots)}</td><td>{number.format(row.remaining_slots)}</td><td>{row.occupancy_percent}%</td></tr>)}</tbody>
          </table>{data.capacity.length === 0 && <p className="management-empty">{t.noSchedules}</p>}</div>
        </section>
        <section className="panel management-trend">
          <div className="panel-heading"><div><h2>{t.trendTitle}</h2><p>{t.trendDescription}</p></div></div>
          <div className="management-day-list">{data.days.map(day => <div key={day.date} className="management-day">
            <time dateTime={day.date}>{day.date.slice(8)}/{day.date.slice(5, 7)}</time>
            <span>{t.individualShort}: {currency.format(day.individual_paid_value)} · {number.format(day.individual_package_count)}</span>
            <span>{t.companyShort}: {currency.format(day.company_contract_value)} · {number.format(day.company_registration_count)}</span>
          </div>)}</div>
        </section>
      </>}
    </div>
  );
}

export function ManagementOverview({
  revision,
  isConnected,
  navigate,
}: {
  revision: number;
  isConnected: boolean;
  navigate: (page: string, filter?: string, point?: string) => void;
}) {
  const [operational, setOperational] = useState(false);
  return <>
    <div className="period-switch management-view-switch" role="group" aria-label={t.viewSwitcher}>
      <button type="button" aria-pressed={!operational} onClick={() => setOperational(false)}>{t.businessView}</button>
      <button type="button" aria-pressed={operational} onClick={() => setOperational(true)}>{t.operationalView}</button>
    </div>
    {operational
      ? <AdminDashboard revision={revision} isConnected={isConnected} navigate={navigate}/>
      : <ManagementDashboard revision={revision}/>}
  </>;
}

export function SystemWorkspace({ onNavigate }: { onNavigate: (page: string) => void }) {
  const keys = ['patient-accounts', 'system-constraints', 'companies', 'logs', 'decisions'];
  const icons = {
    'patient-accounts': Users,
    'system-constraints': Network,
    companies: Building2,
    logs: FileClock,
    decisions: ShieldCheck,
  } as const;
  return <div className="system-workspace">
    <header className="page-heading"><div><span className="eyebrow">{t.systemEyebrow}</span><h1>{t.systemTitle}</h1><p>{t.systemDescription}</p></div></header>
    <div className="system-shortcuts">
      {keys.map(key => {
        const Icon = icons[key as keyof typeof icons];
        return <button className="panel system-shortcut" type="button" key={key} onClick={() => onNavigate(key)}>
        <span className="system-shortcut-icon"><Icon size={20}/></span>
        <span className="system-shortcut-copy"><strong>{resources[key].title}</strong><span>{resources[key].description}</span></span>
        <ArrowRight className="system-shortcut-arrow" size={17}/>
      </button>;
      })}
      <button className="panel system-shortcut" type="button" onClick={() => onNavigate('settings')}>
        <span className="system-shortcut-icon"><Settings2 size={20}/></span>
        <span className="system-shortcut-copy"><strong>{vi.settings}</strong><span>{t.systemSettings}</span></span>
        <ArrowRight className="system-shortcut-arrow" size={17}/>
      </button>
    </div>
    <aside className="system-scope"><Building2 size={18}/><span>{t.systemScope}</span></aside>
  </div>;
}
