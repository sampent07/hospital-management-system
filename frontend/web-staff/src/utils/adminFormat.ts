import { labels, values, auditText } from './adminResources';

export const facilityTimezone = 'Asia/Ho_Chi_Minh';
export function formatAdminTime(value: string) {
  const date = new Date(/(Z|[+-]\d{2}:\d{2})$/.test(value) ? value : `${value}Z`);
  return Number.isNaN(date.valueOf()) ? value : new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: facilityTimezone }).format(date);
}
export function displayValue(key: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (key.endsWith('_at') || key.startsWith('valid_')) return formatAdminTime(String(value));
  if (key === 'base_price') return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(Number(value));
  if (Array.isArray(value)) return value.map(String).join(', ');
  if (typeof value === 'object') return JSON.stringify(value, null, 2);
  return values[String(value)] || String(value);
}
export const fieldLabel = (key: string) => labels[key] || key;

export function auditSummary(row: Record<string, unknown>): string {
  const details = row.details && typeof row.details === 'object' && !Array.isArray(row.details) ? row.details as Record<string, unknown> : {};
  const action = displayValue('operation', details.operation || row.action_type);
  const reason = details.disable_note || details.reason || details.review_note || details.transfer_reason;
  return `${action} · ${row.target_record || row.target_id || auditText.missing}. ${auditText.reason}: ${reason || auditText.missing}`;
}
