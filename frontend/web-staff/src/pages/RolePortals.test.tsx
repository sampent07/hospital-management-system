import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi as test } from 'vitest';
import { AdminApp } from '../AdminApp';
import { vi, labels, profilePageText as p, portalText as t } from '../utils/adminResources';
import { setAdminSession } from '../utils/adminApi';

const fetchMock = test.fn<typeof fetch>();
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
test.mock('../hooks/useWebSocket', () => ({ useWebSocket: () => ({ isConnected: false }) }));
beforeEach(() => { fetchMock.mockReset(); test.stubGlobal('fetch', fetchMock); setAdminSession(''); });
function signIn() {
  fireEvent.change(screen.getByLabelText(vi.username), { target: { value: 'any-existing-account' } });
  fireEvent.change(screen.getByLabelText(vi.password), { target: { value: crypto.randomUUID() } });
  fireEvent.click(screen.getByRole('button', { name: vi.login }));
}

it.each(['DOCTOR', 'COORDINATOR'])('routes %s from one login to read-only profile, then submits changes for approval', async role => {
  let submitted: Record<string, unknown> | null = null;
  fetchMock.mockImplementation(async (url, options) => {
    if (String(url).endsWith('/login')) return json({ role, access_token: 'session', full_name: 'Tên mẫu', account_id: 'person' });
    if (String(url).endsWith('/profile')) return json({ full_name: 'Tên mẫu', username: 'any-existing-account', public_code: 'BS1', phone_number: '0900000001', specialty: null, degree_name: null, license_number: null });
    if (options?.method === 'POST') { submitted = JSON.parse(String(options.body)); return json({ id: 'request', status: 'PENDING', changes: submitted }, 201); }
    return json([]);
  });
  render(<AdminApp/>); signIn();
  await screen.findByText(/Chào mừng, Tên mẫu/);
  fireEvent.click(screen.getAllByRole('button', { name: p.information })[0]);
  expect(screen.getByText('0900000001')).toBeVisible();
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: p.edit }));
  fireEvent.change(screen.getByLabelText(labels.phone_number), { target: { value: '0900000000' } });
  fireEvent.click(screen.getByRole('button', { name: vi.submitProfile }));
  await screen.findByText(t.pending);
  expect(submitted).toEqual({ full_name: 'Tên mẫu', phone_number: '0900000000' });
  expect(screen.getByRole('button', { name: p.edit })).toBeDisabled();
  expect(screen.getByText('0900000001')).toBeVisible();
  expect(screen.getByText('0900000000')).toBeVisible();
  expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/admin/'))).toBe(false);
});

it('returns a patient to the shared login after session revocation', async () => {
  let revoked = false;
  fetchMock.mockImplementation(async url => String(url).endsWith('/login') ? json({ role: 'PATIENT', access_token: 'sample', full_name: 'Người mẫu', account_id: 'patient' }) : revoked ? json({ message: 'Phiên đã bị thu hồi.' }, 401) : String(url).includes('/enterprise-packages') || String(url).includes('/patients/me/visits') ? json({items:[],total:0,page:1,page_size:12}) : json({ public_code: 'ID1', username: 'sample.patient', full_name: 'Người mẫu', status: 'ACTIVE' }));
  render(<AdminApp/>); signIn();
  await screen.findByText('ID1'); revoked = true;
  fireEvent.click(screen.getByRole('button', { name: vi.refresh }));
  await waitFor(() => expect(screen.getByRole('button', { name: vi.login })).toBeVisible());
  expect(screen.queryByText('ID1')).not.toBeInTheDocument();
  expect(screen.getByRole('alert')).toBeVisible();
});

it.each(['DOCTOR', 'COORDINATOR', 'PATIENT'])('keeps a locked %s at the shared login', async () => {
  fetchMock.mockResolvedValue(json({ message: 'Tài khoản đã bị vô hiệu hóa.' }, 403));
  render(<AdminApp/>); signIn();
  expect(await screen.findByRole('alert')).toHaveTextContent('Tài khoản đã bị vô hiệu hóa.');
  expect(screen.queryByRole('link', { name: /Cổng/ })).not.toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
