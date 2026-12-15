import type { RecordPage, TokenResponse } from '../types/admin-api';
import { vi } from './adminResources';

const REPORT_URL_RELEASE_DELAY_MS = 1000;
let accessToken = '';
let accountRole = 'SYSTEM_ADMIN';
export function getAccountRole() { return accountRole; }
export function canOpenPage(page: string) { return page === 'dashboard' || (accountRole === 'HOSPITAL_MANAGER' ? ['packages', 'package-tiers', 'registrations', 'company-requests', 'constraints', 'visits', 'decisions'] : ['accounts','patient-accounts','profile-requests','companies','company-account-requests','service-points','exam-services','constraints','logs','settings']).includes(page); }
let onExpired: (() => void) | undefined;
export class ApiError extends Error {
  constructor(message: string, public fields: Record<string, string> = {}) { super(message); }
}
const pendingOptions = new Map<string, Promise<RecordPage['items']>>();
const optionCache = new Map<string, RecordPage['items']>();
export function clearOptionCache() { pendingOptions.clear(); optionCache.clear(); }
export function setAdminSession(token: string, expired?: () => void, role?: string) { clearOptionCache(); accountRole = role || accountRole; accessToken = token; onExpired = expired; }
export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, { ...options, headers: { 'Content-Type': 'application/json', ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}), ...options.headers } });
  } catch (err) { if (err instanceof DOMException && err.name === 'AbortError') throw err; throw new Error(vi.network); }
  if (!response.ok) {
    if (response.status === 401 && accessToken) { const expired = onExpired; setAdminSession(''); expired?.(); }
    const body: unknown = await response.json().catch(() => null);
    if (body && typeof body === 'object') {
      const error = body as { message?: string; detail?: unknown; details?: { issues?: string[]; fields?: Record<string, string> } };
      const detail = typeof error.detail === 'string' ? error.detail : undefined;
      const fields = { ...error.details?.fields };
      if (Array.isArray(error.detail)) for (const item of error.detail as { loc?: string[]; msg?: string }[]) {
        const key = item.loc?.[item.loc.length - 1]; if (key) fields[key] = item.msg || vi.invalid;
      }
      throw new ApiError(error.details?.issues?.join('\n') || error.message || detail || vi.invalid, fields);
    }
    throw new Error(vi.error);
  }
  if (options.method && !['GET', 'HEAD'].includes(options.method.toUpperCase()) && path !== '/admin/doctor-eligibility') clearOptionCache();
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}
export async function login(username: string, password: string) {
  const session = await api<TokenResponse>('/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) });
  if (!['SYSTEM_ADMIN', 'HOSPITAL_MANAGER', 'DOCTOR', 'COORDINATOR', 'PATIENT', 'COMPANY'].includes(session.role)) throw new Error(vi.adminOnly);
  return session;
}
export async function loadOptions(resource: string) {
  const cached = optionCache.get(resource);
  if (cached) return cached;
  const existing = pendingOptions.get(resource);
  if (existing) return existing;
  const request = fetchOptions(resource);
  pendingOptions.set(resource, request);
  try { const rows = await request; if (pendingOptions.get(resource) === request) optionCache.set(resource, rows); return rows; }
  finally { if (pendingOptions.get(resource) === request) pendingOptions.delete(resource); }
}
async function fetchOptions(resource: string) {
  const rows: RecordPage['items'] = [];
  let page = 1;
  while (true) {
    const result = await api<RecordPage>(`/admin/${resource}?page=${page}&page_size=100`);
    rows.push(...result.items);
    if (rows.length >= result.total) return rows;
    page += 1;
  }
}
export async function downloadReport(query: string, endpoint: 'reports.csv' | 'company-visits.csv' = 'reports.csv') {
  const parameters = new URLSearchParams(query);
  for (const [key, value] of [...parameters]) if (!value.trim()) parameters.delete(key);
  let response: Response;
  try { response = await fetch(`/api/v1/admin/${endpoint}?${parameters}`, { headers: { Authorization: `Bearer ${accessToken}` } }); }
  catch { throw new Error(vi.network); }
  if (!response.ok) {
    if (response.status === 401) { const expired = onExpired; setAdminSession(''); expired?.(); }
    const body = await response.json().catch(() => null) as { message?: string; detail?: unknown } | null;
    throw new Error(body?.message || (typeof body?.detail === 'string' ? body.detail : response.status === 401 ? vi.expired : vi.error));
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a'); anchor.href = url;
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  const part = (name: string) => parts.find(p => p.type === name)?.value || '';
  const stamp = `${part('year')}-${part('month')}-${part('day')}_${part('hour')}-${part('minute')}-${part('second')}`;
  anchor.download = `${endpoint === 'company-visits.csv' ? 'smart-opd-doanh-nghiep' : 'smart-opd-dashboard'}_${stamp}.csv`;
  document.body.append(anchor); anchor.click(); anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), REPORT_URL_RELEASE_DELAY_MS);
}
