import { ClipboardCheck, Stethoscope } from 'lucide-react';
import type { RecordPage } from '../types/admin-api';
import { interactionText as t, labels, vi } from '../utils/adminResources';
import { displayValue } from '../utils/adminFormat';
import { StatusBadge } from './AdminUI';

export function AdminPackageDetail({ row }: { row: RecordPage['items'][number] }) {
  const services = Array.isArray(row.services) ? row.services.filter((value): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value)) : [];
  return <div className="package-detail"><section className="package-hero"><ClipboardCheck size={34}/><div><span className="eyebrow">{t.packageContents}</span><h2>{String(row.name || vi.emptyValue)}</h2><p>{String(row.code || '')} · {displayValue('package_type', row.package_type)}</p></div>{Boolean(row.status) && <StatusBadge value={String(row.status)}/>}</section><div className="package-summary"><article><span>{t.packagePrice}</span><strong>{displayValue('base_price', row.base_price)}</strong></article><article><span>{labels.target_group}</span><strong>{String(row.target_group || vi.emptyValue)}</strong></article><article><span>{t.includedServices}</span><strong>{services.length}</strong></article></div>{Boolean(row.description) && <p className="package-description">{String(row.description)}</p>}<h3>{labels.services}</h3><ol className="package-service-list">{services.map((service, index) => <li key={index}><span className="package-service-number">{index + 1}</span><Stethoscope size={20}/><div><strong>{String(service.service_name || vi.emptyValue)}</strong><p>{String(service.department_name || vi.emptyValue)}</p></div></li>)}</ol>{!services.length && <p>{t.noServices}</p>}</div>;
}
