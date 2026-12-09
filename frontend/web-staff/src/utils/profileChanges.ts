import type { RecordPage } from '../types/admin-api';

export function profileChanges(form: FormData, fields: string[], profile: RecordPage['items'][number]) {
  const changes: Record<string, string | null> = { full_name: String(form.get('full_name') || '').trim() };
  for (const key of fields) {
    const value = String(form.get(key) || '').trim() || null;
    if (value !== (profile[key] || null)) changes[key] = value;
  }
  return changes;
}
