import { beforeEach, expect, it, vi } from 'vitest';
import { api, downloadReport, clearOptionCache, loadOptions, setAdminSession } from './adminApi';

const fetchMock = vi.fn<typeof fetch>();
const result = () => new Response(JSON.stringify({ items: [{ id: 'room', name: 'Phòng mẫu' }], total: 1 }), { status: 200 });
beforeEach(() => { setAdminSession('test-session'); fetchMock.mockReset(); fetchMock.mockImplementation(async () => result()); vi.stubGlobal('fetch', fetchMock); });

it('reuses reference data across screens and reloads after a successful change', async () => {
  await Promise.all([loadOptions('service-points'), loadOptions('service-points')]);
  await loadOptions('service-points'); expect(fetchMock).toHaveBeenCalledTimes(1);
  await api('/admin/service-points/room', { method: 'PUT' });
  await loadOptions('service-points'); expect(fetchMock).toHaveBeenCalledTimes(3);
});

it('invalidates reference data on session changes and explicit refresh events', async () => {
  await loadOptions('companies'); clearOptionCache(); await loadOptions('companies');
  setAdminSession('other-session'); await loadOptions('companies');
  expect(fetchMock).toHaveBeenCalledTimes(3);
});

it('does not cache a response that finishes after invalidation', async () => {
  let resolve!: (response: Response) => void;
  fetchMock.mockImplementationOnce(() => new Promise(done => { resolve = done; }));
  const old = loadOptions('companies'); clearOptionCache(); resolve(result()); await old;
  await loadOptions('companies'); expect(fetchMock).toHaveBeenCalledTimes(2);
});


it('exports Excel CSV with a dated filename and removes empty date parameters', async () => {
  vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-27T02:03:04Z'));
  const create = vi.fn(() => 'blob:report'); const release = vi.fn();
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: create, revokeObjectURL: release }));
  let filename = '';
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { filename = this.download; });
  fetchMock.mockResolvedValue(new Response('\ufeffsep=,\r\nHọ tên,Trạng thái\r\nAn Bình,Hoàn thành', { headers: { 'Content-Type': 'text/csv; charset=utf-8' } }));
  try {
    await downloadReport('company_id=company&start_date=&end_date=&status=', 'company-visits.csv');
    expect(String(fetchMock.mock.calls[0][0])).toBe('/api/v1/admin/company-visits.csv?company_id=company');
    expect(filename).toBe('smart-opd-doanh-nghiep_2026-11-27_09-03-04.csv');
    expect(release).not.toHaveBeenCalled();
    vi.runAllTimers(); expect(release).toHaveBeenCalledWith('blob:report');
  } finally { click.mockRestore(); vi.useRealTimers(); }
});

it('shows the server export error and expires an invalid session', async () => {
  const expired = vi.fn(); setAdminSession('old', expired);
  fetchMock.mockResolvedValue(new Response(JSON.stringify({ message: 'Phiên đăng nhập đã hết hạn.' }), { status: 401 }));
  await expect(downloadReport('days=7')).rejects.toThrow('Phiên đăng nhập đã hết hạn.');
  expect(expired).toHaveBeenCalledOnce();
});
