import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi as test } from 'vitest';
import { AdminDashboard } from './AdminDashboard';
import { AdminRecords } from './AdminRecords';
import { AdminLogin } from './AdminLogin';
import { AdminNotifications } from '../components/AdminNotifications';
import { AdminPackageDetail } from '../components/AdminPackageDetail';
import { AdminJourneyDetail } from '../components/AdminJourneyDetail';
import type { DashboardResponse } from '../types/admin-api';
import { interactionText as t, vi } from '../utils/adminResources';
import { setAdminSession } from '../utils/adminApi';

const fetchMock = test.fn<typeof fetch>();
const json = (data: unknown) => new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' } });
const days = ['2026-11-25', '2026-11-26', '2026-11-27'];
function dashboard(day = '', page = 1): DashboardResponse {
  const total = day === days[2] ? 0 : day ? 1 : 13;
  return { start_date: days[0], end_date: days[2], selected_date: day || null, timezone: 'Asia/Ho_Chi_Minh', generated_at: '2026-11-27T01:00:00Z', total_visits: total, completed_visits: total, active_visits: 0, pending_profile_changes: 0, active_staff: 2, waiting_patients: 0, serving_patients: 0, full_points: 0, completion_rate: total ? 100 : 0, package_registrations: total, avg_stay_minutes: null, avg_wait_minutes: null, trend: days.map((date, i) => ({ date, individual: i === 2 ? 0 : 1, enterprise: i === 0 ? 11 : 0, total: i === 2 ? 0 : i === 0 ? 12 : 1, completed: i === 2 ? 0 : i === 0 ? 12 : 1 })), visit_statuses: [{ status: 'COMPLETED', count: total, percentage: total ? 100 : 0 }], queues: [], visits: { items: total ? [{ id: `row-${day || 'all'}-${page}`, visit_code: `VISIT-${day || 'all'}-${page}`, status: 'COMPLETED' }] : [], total, page, page_size: 12 } };
}
beforeEach(() => {
  setAdminSession(''); fetchMock.mockReset(); test.stubGlobal('fetch', fetchMock);
  fetchMock.mockImplementation(async input => {
    const url = new URL(String(input), 'http://localhost');
    if (url.pathname.endsWith('/service-points')) return json({ items: [{ id: 'room', name: 'Phòng Nội' }], total: 1 });
    return json(dashboard(url.searchParams.get('selected_date') || '', Number(url.searchParams.get('page') || 1)));
  });
});

it('cross-filters both bars, keeps all dates and other filters, resets pagination, and restores the range', async () => {
  const { container } = render(<AdminDashboard navigate={test.fn()}/>);
  await screen.findByText('VISIT-all-1');
  fireEvent.change(screen.getByLabelText(vi.servicePoint), { target: { value: 'room' } });
  fireEvent.change(screen.getByLabelText(t.visitStatus), { target: { value: 'COMPLETED' } });
  await screen.findByText('VISIT-all-1');
  fireEvent.click(screen.getByRole('button', { name: vi.next }));
  await screen.findByText('VISIT-all-2');
  const bars = container.querySelectorAll('.trend-day');
  fireEvent.click(bars[0].querySelectorAll('rect')[1]);
  await screen.findByText('VISIT-2026-11-25-1');
  expect(container.querySelector('.overview-metrics strong')).toHaveTextContent('1');
  expect(container.querySelectorAll('.trend-day')).toHaveLength(3);
  expect(container.querySelector('.trend-day')).toHaveAttribute('aria-pressed', 'true');
  let query = new URL(String(fetchMock.mock.lastCall?.[0]), 'http://localhost').searchParams;
  expect(query.get('service_point_id')).toBe('room'); expect(query.get('status')).toBe('COMPLETED'); expect(query.get('page')).toBe('1');
  fireEvent.click(container.querySelectorAll('.trend-day')[1].querySelectorAll('rect')[2]);
  await screen.findByText('VISIT-2026-11-26-1');
  expect(screen.getByText(`${t.selectedDay} 26/11/2026`)).toBeVisible();
  fireEvent.click(container.querySelectorAll('.trend-day')[1]);
  await screen.findByText('VISIT-all-1');
  query = new URL(String(fetchMock.mock.lastCall?.[0]), 'http://localhost').searchParams;
  expect(query.get('selected_date')).toBeNull(); expect(query.get('start_date')).toBe(days[0]); expect(query.get('end_date')).toBe(days[2]);
  fireEvent.keyDown(container.querySelectorAll('.trend-day')[2], { key: 'Enter' });
  await screen.findByText(t.emptyDay);
  expect(container.querySelector('.overview-metrics strong')).toHaveTextContent('0');
  expect(container.querySelector('.donut-wrap')).not.toBeInTheDocument();
  expect(container.textContent).not.toMatch(/NaN|Infinity|VISIT-/);
  fireEvent.click(screen.getByRole('button', { name: t.clearDay }));
  await screen.findByText('VISIT-all-1');
});

it('ignores old responses when days are clicked rapidly and the previous request finishes last', async () => {
  const { container } = render(<AdminDashboard navigate={test.fn()}/>);
  await screen.findByText('VISIT-all-1');
  let finishOld!: (value: Response) => void;
  fetchMock.mockImplementation(input => {
    const day = new URL(String(input), 'http://localhost').searchParams.get('selected_date') || '';
    return day === days[0] ? new Promise(resolve => { finishOld = resolve; }) : Promise.resolve(json(dashboard(day)));
  });
  fireEvent.click(container.querySelectorAll('.trend-day')[0]);
  await waitFor(() => expect(finishOld).toBeTypeOf('function'));
  fireEvent.click(container.querySelectorAll('.trend-day')[1]);
  await screen.findByText('VISIT-2026-11-26-1');
  await act(async () => { finishOld(json(dashboard(days[0]))); });
  expect(screen.getByText('VISIT-2026-11-26-1')).toBeVisible();
  expect(screen.queryByText('VISIT-2026-11-25-1')).not.toBeInTheDocument();
});

it('shows a real notification count, marks it read and opens profile reviews', async () => {
  let read = false;
  fetchMock.mockImplementation(async (_input, options) => {
    if (options?.method === 'PUT') { read = true; return json({ is_read: true }); }
    return json({ items: [{ id: 'notice', content: 'BS1 gửi yêu cầu sửa hồ sơ', is_read: read, notification_type: 'PROFILE_REQUEST', created_at: '2026-11-26T01:00:00Z' }], unread_count: read ? 0 : 1, total: 1, page: 1, page_size: 10 });
  });
  const review = test.fn(); render(<AdminNotifications revision={0} onReview={review}/>);
  fireEvent.click(await screen.findByRole('button', { name: 'Thông báo: 1 chưa đọc' }));
  expect(screen.queryByRole('button', { name: t.markRead })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: t.openReview })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: vi.next })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'BS1 gửi yêu cầu sửa hồ sơ' }));
  expect(review).toHaveBeenCalledOnce();
  await waitFor(() => expect(screen.getByRole('button', { name: t.notifications })).toHaveAttribute('aria-expanded', 'false'));
  expect(read).toBe(true);
});

it('hides internal UUID and employee code in patient account details', async () => {
  fetchMock.mockResolvedValue(json({ items: [{ id: 'internal-uuid', public_code: 'ID1', full_name: 'Bệnh nhân thử', role: 'PATIENT', status: 'ACTIVE', employee_code: 'not-for-patient' }], total: 1, page: 1, page_size: 12 }));
  render(<AdminRecords resource="patient-accounts" accountId="admin"/>);
  fireEvent.click(await screen.findByRole('button', { name: `${vi.detail} Bệnh nhân thử` }));
  expect(screen.queryByText('internal-uuid')).not.toBeInTheDocument();
  expect(screen.queryByText('Mã nhân viên')).not.toBeInTheDocument();
  expect(screen.queryByText('not-for-patient')).not.toBeInTheDocument();
});

it('shows only package services and actual completion timestamps in the journey', () => {
  const view = render(<AdminPackageDetail row={{ name: 'Gói tổng quát', base_price: 100000, services: [{ service_name: 'Khám Nội', department_name: 'Phòng Nội' }] }}/>);
  expect(screen.getByText('Khám Nội')).toBeVisible();
  expect(screen.getByText('100.000 ₫')).toBeVisible();
  view.unmount();
  render(<AdminJourneyDetail decision row={{ patient_name: 'Mẫu', patient_code: 'ID1', decided_at: '2026-11-26T01:00:00Z', route: { steps: [{ step_order: 1, service_name: 'Khám Nội', status: 'COMPLETED', completed_at: '2026-11-26T02:15:00Z' }] } }}/>);
  expect(screen.getByText(/09:15/)).toBeVisible();
});

it('keeps a disabled patient on the shared login page and shows the API rejection', async () => {
  fetchMock.mockResolvedValue(new Response(JSON.stringify({ message: 'Tài khoản đã bị vô hiệu hóa.' }), { status: 403 }));
  render(<AdminLogin onLogin={test.fn()}/>);
  fireEvent.change(screen.getByLabelText(vi.username), { target: { value: 'patient-lock-test' } });
  fireEvent.change(screen.getByLabelText(vi.password), { target: { value: crypto.randomUUID() } });
  fireEvent.click(screen.getByRole('button', { name: vi.login }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Tài khoản đã bị vô hiệu hóa.');
  expect(screen.queryByRole('button', { name: vi.logout })).not.toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('clears the company when switching to individual visits and keeps other filters', async () => {
  fetchMock.mockImplementation(async input => {
    const url = new URL(String(input), 'http://localhost');
    if (url.pathname.endsWith('/service-points')) return json({ items: [{ id: 'point', name: 'Phòng Nội' }], total: 1 });
    if (url.pathname.endsWith('/companies')) return json({ items: [{ id: 'company', name: 'Công ty mẫu' }], total: 1 });
    const kind = url.searchParams.get('visit_kind') || 'ALL';
    return json({ items: [{ id: 'visit', visit_code: `VISIT-${kind}`, status: 'IN_PROGRESS' }], total: 30, page: Number(url.searchParams.get('page')), page_size: 12 });
  });
  render(<AdminRecords resource="visits" accountId="admin" initialStatus="IN_PROGRESS" initialPoint="point"/>);
  await screen.findByText('Công ty mẫu');
  fireEvent.change(screen.getByLabelText(t.company), { target: { value: 'company' } });
  await screen.findByText('VISIT-ENTERPRISE');
  fireEvent.click(screen.getByRole('button', { name: vi.next }));
  await waitFor(() => expect(String(fetchMock.mock.lastCall?.[0])).toContain('page=2'));
  fireEvent.change(screen.getByLabelText(t.kind), { target: { value: 'INDIVIDUAL' } });
  await screen.findByText('VISIT-INDIVIDUAL');
  expect(screen.getByLabelText(t.company)).toHaveValue('');
  expect(screen.getByLabelText(t.company)).toBeDisabled();
  expect(screen.getByRole('button', { name: t.companyReport })).toBeDisabled();
  const query = new URL(String(fetchMock.mock.lastCall?.[0]), 'http://localhost').searchParams;
  expect(query.has('company_id')).toBe(false); expect(query.get('service_point_id')).toBe('point');
  expect(query.get('status')).toBe('IN_PROGRESS'); expect(query.get('page')).toBe('1');
  fireEvent.change(screen.getByLabelText(t.kind), { target: { value: 'ENTERPRISE' } });
  expect(screen.getByLabelText(t.company)).toBeEnabled();
});

it('hides the reviewer identity and the explanatory profile note in the review page', async () => {
  fetchMock.mockResolvedValue(json({ items: [{ id: 'request', account_id: 'staff', account_id_label: 'Bác sĩ mẫu', status: 'PENDING', reviewed_by_id: 'admin', reviewed_by_id_label: 'Admin mẫu', reviewed_by_id_code: 'ADMIN1', changes: { full_name: 'Tên mới' } }], total: 1, page: 1, page_size: 12 }));
  render(<AdminRecords resource="profile-requests" accountId="admin"/>);
  fireEvent.click(await screen.findByRole('button', { name: `${vi.detail} request` }));
  expect(screen.queryByText('Người duyệt')).not.toBeInTheDocument();
  expect(screen.queryByText('Admin mẫu')).not.toBeInTheDocument();
  expect(screen.queryByText('ADMIN1')).not.toBeInTheDocument();
  expect(screen.queryByText(vi.profileHint)).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: vi.approve })).toBeVisible();
});
