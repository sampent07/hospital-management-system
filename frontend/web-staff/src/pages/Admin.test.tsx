import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi as test } from 'vitest';
import { AdminLogin } from './AdminLogin';
import { AdminRecords } from './AdminRecords';
import { AdminEditor } from '../components/AdminEditor';
import { AdminDashboard } from './AdminDashboard';
import { vi } from '../utils/adminResources';
import { setAdminSession } from '../utils/adminApi';
import type { DashboardResponse } from '../types/admin-api';
import { AdminNavigationSearch } from '../components/AdminNavigationSearch';
import { AdminSettings } from './AdminSettings';
import { AdminJourneyDetail } from '../components/AdminJourneyDetail';

const emptyDashboard: DashboardResponse = { start_date: '2026-11-17', end_date: '2026-11-17', generated_at: '2026-11-17T01:00:00Z', timezone: 'Asia/Ho_Chi_Minh', total_visits: 0, completed_visits: 0, active_visits: 0, pending_profile_changes: 0, active_staff: 0, package_registrations: 0, avg_wait_minutes: null, avg_stay_minutes: null, waiting_patients: 0, serving_patients: 0, full_points: 0, completion_rate: 0, visit_statuses: [{ status: 'COMPLETED', count: 0, percentage: 0 }, { status: 'IN_PROGRESS', count: 0, percentage: 0 }, { status: 'REGISTERED', count: 0, percentage: 0 }, { status: 'CANCELLED', count: 0, percentage: 0 }], queues: [], trend: [] };

const fetchMock = test.fn<typeof fetch>();
test.mock('../hooks/useWebSocket', () => ({ useWebSocket: () => ({ isConnected: true }) }));
function json(value: unknown, status = 200) { return new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } }); }
beforeEach(() => { test.stubGlobal('fetch', (...args: Parameters<typeof fetch>) => {
  const path = String(args[0]);
  if (path.endsWith('/staffing-catalog')) return Promise.resolve(json({ rooms: [], specialties: [], degree_types: [], degree_specialties: [], room_requirements: [] }));
  if (path.endsWith('/professional-profile')) return Promise.resolve(json({ professional_title: 'DOCTOR', license_status: 'PENDING', degrees: [], practice_scopes: [], version: 0 }));
  if (path.endsWith('/doctor-eligibility')) return Promise.resolve(json([]));
  return fetchMock(...args);
}); fetchMock.mockReset(); setAdminSession(''); });

describe('Admin authentication', () => {
  it('shows the locked-account reason on the shared login', async () => {
    fetchMock.mockResolvedValue(json({ message: 'Tài khoản đã bị khóa.' }, 403));
    const onLogin = test.fn();
    render(<AdminLogin onLogin={onLogin}/>);
    fireEvent.change(screen.getByLabelText(vi.username), { target: { value: 'doctor-test' } });
    fireEvent.change(screen.getByLabelText(vi.password), { target: { value: crypto.randomUUID() } });
    fireEvent.click(screen.getByRole('button', { name: vi.login }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Tài khoản đã bị khóa.');
    expect(onLogin).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it('toggles password visibility without submitting or clearing the password', () => {
    render(<AdminLogin onLogin={test.fn()}/>);
    const input = screen.getByLabelText(vi.password);
    const password = crypto.randomUUID();
    fireEvent.change(input, { target: { value: password } });
    expect(input).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: vi.showPassword }));
    expect(input).toHaveAttribute('type', 'text');
    expect(input).toHaveValue(password);
    fireEvent.click(screen.getByRole('button', { name: vi.hidePassword }));
    expect(input).toHaveAttribute('type', 'password');
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('passes the authenticated staff role to the shared application', async () => {
    const onLogin = test.fn(); fetchMock.mockResolvedValue(json({ role: 'DOCTOR' }));
    render(<AdminLogin onLogin={onLogin}/>);
    fireEvent.change(screen.getByLabelText(vi.username), { target: { value: 'staff-demo' } });
    fireEvent.change(screen.getByLabelText(vi.password), { target: { value: crypto.randomUUID() } });
    fireEvent.click(screen.getByRole('button', { name: vi.login }));
    await waitFor(() => expect(onLogin).toHaveBeenCalledWith({ role: 'DOCTOR' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
  it('shows connection failures instead of a success screen', async () => {
    fetchMock.mockRejectedValue(new TypeError('offline'));
    render(<AdminLogin onLogin={test.fn()}/>);
    fireEvent.submit(screen.getByRole('button', { name: vi.login }).closest('form')!);
    expect(await screen.findByRole('alert')).toHaveTextContent(vi.network);
  });
});

describe('Admin records', () => {
  it('reviews profile changes with a required note and refreshes after approval', async () => {
    const row = { id: 'request-1', account_id: 'staff-1', account_id_label: 'Nhân viên mẫu', status: 'PENDING', changes: { full_name: 'Tên mới' }, original: { full_name: 'Tên cũ' } };
    fetchMock.mockImplementation(async (_path, options) => json(options?.method === 'PUT' ? { ...row, status: 'APPROVED' } : { items: [row], total: 1 }));
    render(<AdminRecords resource="profile-requests" accountId="admin"/>);
    fireEvent.click(await screen.findByRole('button', { name: /Chi tiết/ }));
    expect(screen.getByText('Tên cũ')).toBeVisible();
    expect(screen.getByText('Tên mới')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: vi.approve }));
    expect(fetchMock.mock.calls.some(([, options]) => options?.method === 'PUT')).toBe(false);
    fireEvent.change(screen.getByRole('textbox', { name: vi.reviewReason }), { target: { value: 'Đã đối chiếu hồ sơ mẫu' } });
    fireEvent.click(screen.getByRole('button', { name: vi.approve }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const saved = fetchMock.mock.calls.find(([, options]) => options?.method === 'PUT');
    expect(saved?.[0]).toBe('/api/v1/admin/profile-requests/request-1');
    expect(JSON.parse(String(saved?.[1]?.body))).toEqual({ decision: 'APPROVED', review_note: 'Đã đối chiếu hồ sơ mẫu' });
  });
  it('separates patients and never offers patient creation', async () => {
    fetchMock.mockResolvedValue(json({ items: [{ id: 'patient', full_name: 'Bệnh nhân mẫu', public_code: 'ID3', role: 'PATIENT', status: 'ACTIVE' }], total: 1 }));
    render(<AdminRecords resource="patient-accounts" accountId="admin"/>);
    expect(await screen.findByText('ID3')).toBeVisible();
    expect(String(fetchMock.mock.calls[0][0])).toContain('/admin/patient-accounts?');
    expect(screen.queryByRole('button', { name: vi.add })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Chỉnh sửa/ })).toBeEnabled();
  });
  it('renders the actual ordered route with patient and accepting staff codes', () => {
    render(<AdminJourneyDetail decision row={{ patient_name: 'Bệnh nhân mẫu', patient_code: 'ID5', decided_by_name: 'Điều phối viên mẫu', decided_by_code: 'DPS2', decided_at: '2026-11-21T01:00:00Z', decision_type: 'ACCEPTED_NEW', is_proxy_action: true, route: { version: 1, suggestion_source: 'MANUAL', estimated_total_duration_seconds: 600, steps: [{ step_order: 1, service_name: 'Khám Nội', department_name: 'Khoa Nội', status: 'COMPLETED' }, { step_order: 2, service_name: 'Khám Mắt', department_name: 'Khoa Mắt', status: 'WAITING' }] } }}/>);
    expect(screen.getByText('ID5')).toBeVisible();
    expect(screen.getByText(/DPS2/)).toBeVisible();
    const steps = screen.getAllByRole('listitem');
    expect(steps[0]).toHaveTextContent('1Khám Nội');
    expect(steps[1]).toHaveTextContent('2Khám Mắt');
  });
  it('clears search, status and reference filters together and resets pagination', async () => {
    fetchMock.mockImplementation(async path => json(String(path).includes('service-points') ? { items: [{ id: 'point-a', name: 'Phòng mẫu' }], total: 1 } : { items: [], total: 0 }));
    render(<AdminRecords resource="accounts" accountId="admin" initialStatus="DISABLED" initialPoint="point-a"/>);
    await screen.findByRole('option', { name: 'Phòng mẫu' });
    fireEvent.change(screen.getByLabelText(vi.search), { target: { value: 'mẫu' } });
    fireEvent.click(screen.getByRole('button', { name: vi.apply }));
    await waitFor(() => expect(String(fetchMock.mock.lastCall?.[0])).toContain('search=m%E1%BA%ABu'));
    fireEvent.click(screen.getByRole('button', { name: vi.clear }));
    await waitFor(() => expect(String(fetchMock.mock.lastCall?.[0])).toContain('search=&status='));
    expect(String(fetchMock.mock.lastCall?.[0])).not.toContain('service_point_id');
    expect(String(fetchMock.mock.lastCall?.[0])).toContain('page=1');
    expect(screen.getByLabelText(vi.search)).toHaveValue('');
    expect(screen.getByLabelText('Trạng thái')).toHaveValue('');
  });
  it('ignores a stale list response after a newer filter has loaded', async () => {
    let release: (response: Response) => void = () => {};
    const stale = new Promise<Response>(resolve => { release = resolve; });
    let initial = true;
    fetchMock.mockImplementation(async path => {
      if (String(path).includes('service-points')) return json({ items: [], total: 0 });
      if (initial) { initial = false; return stale; }
      return json({ items: [{ id: 'new', full_name: 'Kết quả mới', role: 'DOCTOR', status: 'PENDING' }], total: 1 });
    });
    render(<AdminRecords resource="accounts" accountId="admin"/>);
    await waitFor(() => expect(initial).toBe(false));
    fireEvent.change(screen.getByLabelText('Trạng thái'), { target: { value: 'DISABLED' } });
    await screen.findByText('Kết quả mới');
    await act(async () => { release(json({ items: [{ id: 'old', full_name: 'Kết quả cũ', role: 'DOCTOR', status: 'ACTIVE' }], total: 1 })); });
    expect(screen.queryByText('Kết quả cũ')).not.toBeInTheDocument();
    expect(screen.getByText('Kết quả mới')).toBeVisible();
  });
  it('requests the selected page size from the backend', async () => {
    fetchMock.mockImplementation(async () => json({ items: [], total: 0 }));
    render(<AdminRecords resource="companies" accountId="admin"/>);
    await screen.findByText(vi.empty);
    fireEvent.change(screen.getByLabelText(vi.pageSize), { target: { value: '24' } });
    await waitFor(() => expect(String(fetchMock.mock.lastCall?.[0])).toContain('page_size=24'));
  });
  it('combines role and point filters and can clear them', async () => {
    fetchMock.mockImplementation(async path => json(String(path).includes('service-points') ? { items: [{ id: 'point-a', name: 'Phòng mẫu' }], total: 1 } : { items: [], total: 0 }));
    render(<AdminRecords resource="accounts" accountId="admin"/>);
    await screen.findByRole('option', { name: 'Phòng mẫu' });
    expect(screen.queryByRole('option', { name: 'Quản trị viên' })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Vai trò'), { target: { value: 'DOCTOR' } });
    fireEvent.change(screen.getByLabelText('Điểm khám'), { target: { value: 'point-a' } });
    await waitFor(() => expect(String(fetchMock.mock.lastCall?.[0])).toMatch(/role=DOCTOR/));
    expect(String(fetchMock.mock.lastCall?.[0])).toContain('service_point_id=point-a');
    fireEvent.click(screen.getByRole('button', { name: vi.clear }));
    await waitFor(() => expect(String(fetchMock.mock.lastCall?.[0])).not.toContain('role=DOCTOR'));
  });
  it('shows empty state and provides create action', async () => {
    fetchMock.mockResolvedValue(json({ items: [], total: 0, page: 1, page_size: 12 }));
    render(<AdminRecords resource="companies" accountId="admin"/>);
    expect(await screen.findByText(vi.empty)).toBeVisible();
    expect(screen.getByRole('button', { name: vi.add })).toBeEnabled();
  });
  it('protects the current admin from self-editing', async () => {
    fetchMock.mockImplementation(async () => json({ items: [{ id: 'admin', full_name: 'Admin mẫu', username: 'admin', role: 'ADMIN', status: 'ACTIVE' }], total: 1, page: 1, page_size: 12 }));
    render(<AdminRecords resource="accounts" accountId="admin"/>);
    expect(await screen.findByRole('button', { name: `${vi.edit} Admin mẫu` })).toBeDisabled();
  });
  it('sends search and filters to the backend', async () => {
    fetchMock.mockImplementation(async () => json({ items: [], total: 0, page: 1, page_size: 12 }));
    render(<AdminRecords resource="accounts" accountId="admin"/>);
    await screen.findByText(vi.empty);
    fireEvent.change(screen.getByRole('combobox', { name: 'Trạng thái' }), { target: { value: 'DISABLED' } });
    await waitFor(() => expect(String(fetchMock.mock.lastCall?.[0])).toContain('status=DISABLED'));
    fireEvent.change(screen.getByLabelText(vi.search), { target: { value: 'mẫu' } });
    fireEvent.click(screen.getByRole('button', { name: vi.apply }));
    await waitFor(() => expect(String(fetchMock.mock.lastCall?.[0])).toContain('search=m%E1%BA%ABu'));
  });
  it('does not offer edit or create for immutable logs', async () => {
    fetchMock.mockImplementation(async () => json({ items: [{ id: 'log', action_type: 'UPDATE', details: {}, actor_id_label: 'Người mẫu', actor_id_code: 'DPS1', target_record: 'LK000001' }], total: 1, page: 1, page_size: 12 }));
    render(<AdminRecords resource="logs" accountId="admin"/>);
    await screen.findByRole('button', { name: `${vi.detail} log` });
    expect(screen.queryByRole('button', { name: vi.add })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Chỉnh sửa/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: `${vi.detail} log` }));
    expect(await screen.findByText(vi.auditNoChanges, { exact: false })).toBeVisible();
    expect(screen.getByText('Mã người thực hiện')).toBeVisible();
    expect(screen.queryByText('actor_id_code')).not.toBeInTheDocument();
  });
});

describe('Admin editor', () => {
  it.each(['DOCTOR', 'COORDINATOR'])('offers only staff roles when editing %s and displays an immutable ID', async role => {
    fetchMock.mockImplementation(async () => json({ items: [], total: 0 }));
    const id = crypto.randomUUID();
    render(<AdminEditor resource="accounts" row={{ id, role, full_name: 'Nhân viên mẫu', status: 'ACTIVE' }} onClose={test.fn()} onSaved={test.fn()}/>);
    const roleInput = await screen.findByRole('textbox', { name: /Vai trò/ });
    expect(roleInput).toHaveAttribute('readonly');
    expect(screen.queryByRole('combobox', { name: /Vai trò/ })).not.toBeInTheDocument();
    expect(screen.getByLabelText(vi.accountId)).toHaveValue(id);
    expect(screen.getByLabelText(vi.accountId)).toHaveAttribute('readonly');
  });
  it('locks a patient role while allowing other edits and never sends an ID update', async () => {
    fetchMock.mockImplementation(async () => json({ items: [], total: 0 }));
    const saved = test.fn();
    render(<AdminEditor resource="accounts" row={{ id: 'patient-id', role: 'PATIENT', full_name: 'Bệnh nhân mẫu', status: 'ACTIVE' }} onClose={test.fn()} onSaved={saved}/>);
    const role = await screen.findByRole('textbox', { name: /Vai trò/ });
    expect(role).toHaveValue('Bệnh nhân');
    expect(role).toHaveAttribute('readonly');
    expect(screen.queryByRole('combobox', { name: /Vai trò/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Mã nhân viên')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Điểm phụ trách/)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Họ và tên/), { target: { value: 'Tên bệnh nhân mẫu mới' } });
    fireEvent.click(screen.getByRole('button', { name: vi.save }));
    fireEvent.click(screen.getByRole('button', { name: vi.confirm }));
    await waitFor(() => expect(saved).toHaveBeenCalledOnce());
    const payload = JSON.parse(String(fetchMock.mock.lastCall?.[1]?.body));
    expect(payload.role).toBe('PATIENT');
    expect(payload).not.toHaveProperty('id');
    expect(payload).not.toHaveProperty('employee_code');
    expect(payload).not.toHaveProperty('assigned_service_point_id');
  });
  it('preserves unsaved edits until the user explicitly discards them', async () => {
    const close = test.fn();
    render(<AdminEditor resource="companies" row={{ id: 'company', code: 'DEMO', name: 'Công ty mẫu', tax_code: '9900000081', status: 'ACTIVE' }} onClose={close} onSaved={test.fn()}/>);
    expect(screen.getByRole('button', { name: vi.save })).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/^Tên/), { target: { value: 'Tên chưa lưu' } });
    fireEvent.click(screen.getByRole('button', { name: vi.cancel }));
    expect(close).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(vi.unsavedTitle);
    fireEvent.click(screen.getByRole('button', { name: vi.keepEditing }));
    expect(screen.getByLabelText(/^Tên/)).toHaveValue('Tên chưa lưu');
    fireEvent.click(screen.getByRole('button', { name: vi.close }));
    fireEvent.click(screen.getByRole('button', { name: vi.discardChanges }));
    expect(close).toHaveBeenCalledOnce();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('closes without a discard prompt after values are restored', async () => {
    const close = test.fn();
    render(<AdminEditor resource="companies" row={{ id: 'company', code: 'DEMO', name: 'Công ty mẫu', tax_code: '9900000081', status: 'ACTIVE' }} onClose={close} onSaved={test.fn()}/>);
    expect(screen.getByRole('button', { name: vi.save })).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/^Tên/), { target: { value: 'Tạm đổi' } });
    fireEvent.change(screen.getByLabelText(/^Tên/), { target: { value: 'Công ty mẫu' } });
    fireEvent.click(screen.getByRole('button', { name: vi.cancel }));
    expect(close).toHaveBeenCalledOnce();
    expect(screen.queryByText(vi.unsavedTitle)).not.toBeInTheDocument();
  });
  it('hides the redundant employee code and never includes it in an update', async () => {
    fetchMock.mockImplementation(async () => json({ items: [], total: 0 }));
    const saved = test.fn();
    render(<AdminEditor resource="accounts" row={{ id: 'staff', employee_code: 'DEMO-FIXED', full_name: 'Nhân viên mẫu', role: 'COORDINATOR', status: 'ACTIVE' }} onClose={test.fn()} onSaved={saved}/>);
    await waitFor(() => expect(screen.getByRole('button', { name: vi.save })).toBeEnabled());
    expect(screen.queryByLabelText('Mã nhân viên')).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Quản trị viên' })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Họ và tên/), { target: { value: 'Tên mẫu mới' } });
    fireEvent.click(screen.getByRole('button', { name: vi.save }));
    fireEvent.click(screen.getByRole('button', { name: vi.confirm }));
    await waitFor(() => expect(saved).toHaveBeenCalledOnce());
    const payload = JSON.parse(String(fetchMock.mock.lastCall?.[1]?.body));
    expect(payload).not.toHaveProperty('employee_code');
    expect(payload.full_name).toBe('Tên mẫu mới');
  });
  it('creates an account only after confirmation', async () => {
    fetchMock.mockImplementation(async () => json({ items: [], total: 0 }));
    const saved = test.fn();
    render(<AdminEditor resource="accounts" onClose={test.fn()} onSaved={saved}/>);
    await waitFor(() => expect(screen.getByRole('button', { name: vi.save })).toBeEnabled());
    expect(screen.queryByRole('option', { name: 'Quản trị viên' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Mã nhân viên')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Tên đăng nhập/), { target: { value: 'sample-staff' } });
    fireEvent.change(screen.getByLabelText(/Họ và tên/), { target: { value: 'Nhân viên mẫu' } });
    fireEvent.change(screen.getByLabelText(/Mật khẩu ban đầu/), { target: { value: crypto.randomUUID() } });
    fireEvent.change(screen.getByLabelText(/Số giấy phép/), { target: { value: 'DEMO-LICENSE' } });
    fireEvent.click(screen.getByRole('button', { name: vi.save }));
    expect(fetchMock.mock.calls.some(([, options]) => options?.method === 'POST')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: vi.confirm }));
    await waitFor(() => expect(saved).toHaveBeenCalledOnce());
    expect(fetchMock.mock.lastCall?.[0]).toBe('/api/v1/admin/accounts');
    expect(JSON.parse(String(fetchMock.mock.lastCall?.[1]?.body))).toMatchObject({ username: 'sample-staff', role: 'DOCTOR', status: 'ACTIVE' });
  });
  it('requires confirmation before changing an account and keeps dialog open on API failure', async () => {
    fetchMock.mockResolvedValueOnce(json({ items: [], total: 0, page: 1, page_size: 100 }));
    const onSaved = test.fn();
    render(<AdminEditor resource="accounts" row={{ id: 'staff', full_name: 'Nhân viên mẫu', role: 'DOCTOR', status: 'ACTIVE', specialty: 'Nội khoa', license_number: 'DEMO', degree_name: 'Bằng mẫu', assigned_service_point_id: null }} onClose={test.fn()} onSaved={onSaved}/>);
    await waitFor(() => expect(screen.getByRole('button', { name: vi.save })).toBeEnabled());
    fireEvent.change(screen.getByLabelText(/Trạng thái/), { target: { value: 'DISABLED' } });
    expect(screen.getByLabelText('Lý do vô hiệu hóa / xóa mềm')).toBeRequired();
    fireEvent.change(screen.getByLabelText('Lý do vô hiệu hóa / xóa mềm'), { target: { value: 'Tạm khóa để đối chiếu hồ sơ' } });
    fireEvent.click(screen.getByRole('button', { name: vi.save }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByText(vi.confirmText)).toBeVisible();
    fetchMock.mockResolvedValueOnce(json({ message: 'Thay đổi bị từ chối.' }, 409));
    fireEvent.click(screen.getByRole('button', { name: vi.confirm }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Thay đổi bị từ chối.'));
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeVisible();
  });
  it('saves a service point with numeric values and reports success only after API completion', async () => {
    fetchMock.mockResolvedValue(json({ id: 'point' })); const onSaved = test.fn();
    render(<AdminEditor resource="service-points" row={{ id: 'point', code: 'POINT', name: 'Phòng mẫu', resource_count: 2, queue_capacity: 10, avg_service_duration_seconds: 300, result_wait_duration_seconds: 0, status: 'ACTIVE' }} onClose={test.fn()} onSaved={onSaved}/>);
    const dialog = screen.getByRole('dialog');
    await waitFor(() => expect(within(dialog).getByRole('button', { name: vi.save })).toBeEnabled());
    fireEvent.click(within(dialog).getByRole('button', { name: vi.save }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(JSON.parse(String(fetchMock.mock.lastCall?.[1]?.body))).toMatchObject({ kind: 'service-points', resource_count: 2, queue_capacity: 10 });
  });
});

describe('Admin navigation and settings', () => {
  it('searches without Vietnamese accents and navigates using the keyboard', () => {
    const navigate = test.fn(); const close = test.fn();
    render(<AdminNavigationSearch onNavigate={navigate} onClose={close} allowedResourceKeys={['logs']} includeSettings={false}/>);
    const input = screen.getByRole('combobox', { name: vi.navigationSearch });
    fireEvent.change(input, { target: { value: 'nhat ky' } });
    expect(screen.getAllByRole('option')).toHaveLength(1);
    expect(screen.getByRole('option')).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(navigate).toHaveBeenCalledWith('logs');
    expect(close).toHaveBeenCalledOnce();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('hides pending settings and keeps agreed settings editable', async () => {
    fetchMock.mockResolvedValue(json([{ key: 'AI_INFERENCE_TIMEOUT_MS', value: 500, editable: true }, { key: 'ROUTE_RECALC_COOLDOWN_SECONDS', value: 60, editable: false, pending: true }]));
    render(<AdminSettings/>);
    await screen.findByText(vi.settingsEditable);
    expect(screen.queryByText(vi.settingsLocked)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Giãn cách tính lại lộ trình/)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Giới hạn một lần suy luận AI/)).toBeEnabled();
    expect(screen.getAllByRole('button', { name: vi.save })).toHaveLength(1);
    expect(screen.queryByText(vi.settingsLockedHint)).not.toBeInTheDocument();
  });
});

describe('Admin dashboard', () => {
  it('filters the dashboard by service point and disables empty export', async () => {
    fetchMock.mockImplementation(async path => json(String(path).includes('service-points') ? { items: [{ id: 'point-a', name: 'Phòng mẫu' }], total: 1 } : emptyDashboard));
    render(<AdminDashboard navigate={test.fn()} token="sample"/>);
    await screen.findByRole('option', { name: 'Phòng mẫu' });
    fireEvent.change(screen.getByLabelText(vi.servicePoint), { target: { value: 'point-a' } });
    await waitFor(() => expect(String(fetchMock.mock.lastCall?.[0])).toContain('service_point_id=point-a'));
    expect(screen.getByRole('button', { name: vi.report })).toBeDisabled();
  });
  it('shows real chart values, current queue capacity, and links to the correct point', async () => {
    const data: DashboardResponse = { ...emptyDashboard, total_visits: 8, completed_visits: 6, completion_rate: 75, waiting_patients: 2, pending_profile_changes: 1, trend: [{ date: '2026-11-17', total: 8, completed: 6, individual: 5, enterprise: 3 }], visit_statuses: [{ status: 'COMPLETED', count: 6, percentage: 75 }, { status: 'REGISTERED', count: 2, percentage: 25 }], queues: [{ id: 'point-a', name: 'Phòng mẫu', room_number: '101', waiting_count: 2, queue_capacity: 10, occupancy_percent: 20, in_progress_count: 1, estimated_wait_seconds: 120, is_full: false }] };
    fetchMock.mockImplementation(async path => json(String(path).includes('service-points') ? { items: [], total: 0 } : data));
    const navigate = test.fn();
    render(<AdminDashboard navigate={navigate} token="sample"/>);
    expect(await screen.findByText('75%', { selector: '.distribution-completion strong' })).toBeVisible();
    const bar = screen.getByRole('button', { name: '17/11: Khám cá nhân 5, Khám doanh nghiệp 3' });
    fireEvent.focus(bar);
    expect(screen.getByText('Khám cá nhân:', { exact: false, selector: '.trend-tooltip span' })).toHaveTextContent('5');
    expect(screen.getByRole('meter')).toHaveAttribute('aria-valuenow', '2');
    expect(screen.getByRole('meter')).toHaveAttribute('aria-valuemax', '10');
    fireEvent.click(screen.getByRole('button', { name: `${vi.inspectProgress} · Phòng mẫu` }));
    expect(navigate).toHaveBeenCalledWith('visits', '', 'point-a');
    fireEvent.click(screen.getByRole('button', { name: vi.review }));
    expect(navigate).toHaveBeenCalledWith('profile-requests', 'PENDING');
    expect(screen.getByRole('button', { name: vi.report })).toBeEnabled();
    fireEvent.keyDown(bar, { key: 'Enter' });
    await waitFor(() => expect(String(fetchMock.mock.lastCall?.[0])).toContain('start_date=2026-11-17&end_date=2026-11-17'));
  });
  it('preserves the selected point when changing the reporting period', async () => {
    fetchMock.mockImplementation(async path => json(String(path).includes('service-points') ? { items: [{ id: 'point-a', name: 'Phòng mẫu' }], total: 1 } : emptyDashboard));
    render(<AdminDashboard navigate={test.fn()} token="sample"/>);
    await screen.findByRole('option', { name: 'Phòng mẫu' });
    fireEvent.change(screen.getByLabelText(vi.servicePoint), { target: { value: 'point-a' } });
    fireEvent.click(screen.getByRole('button', { name: vi.lastMonth }));
    await waitFor(() => expect(String(fetchMock.mock.lastCall?.[0])).toContain('days=30&service_point_id=point-a'));
    expect(screen.getByRole('button', { name: vi.lastMonth })).toHaveAttribute('aria-pressed', 'true');
  });
});
