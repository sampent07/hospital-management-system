import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi as test } from 'vitest';
import { RoomAssignment } from './RoomAssignment';
import { AdminLogin } from '../pages/AdminLogin';
import { setAdminSession } from '../utils/adminApi';
import { adminRevisionText as t, staffingText, vi } from '../utils/adminResources';

const fetchMock = test.fn<typeof fetch>();
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
beforeEach(() => { setAdminSession(''); fetchMock.mockReset(); test.stubGlobal('fetch', fetchMock); });

it('assigns a coordinator from the room and refreshes the current roster', async () => {
  let assigned = false;
  const staff = { id: 'coordinator', role: 'COORDINATOR', status: 'ACTIVE', public_code: 'DPS1', full_name: 'An Bình' };
  fetchMock.mockImplementation(async (path, init) => {
    const url = String(path);
    if (init?.method === 'PUT') { assigned = true; return json(staff); }
    if (url.endsWith('/coverage')) return json({service_point_id:'room',resource_count:2,required_doctors:2,qualified_doctors:1,active_doctors:1,missing_doctors:1,staffing_configured:true,staffing_warning:'Phòng Nội thiếu 1 bác sĩ. Yêu cầu bổ sung bác sĩ.'});
    if (url.includes('/staff')) return url.includes('/staff-accounts') ? json({ items: [staff], total: 1, page: 1, page_size: 12 }) : json(assigned ? [staff] : []);
    if (url.includes('/eligible-doctors')) return json({ items: [], total: 0, page: 1, page_size: 12 });
    return json({ items: [{ id: 'room', name: 'Phòng Nội', status: 'ACTIVE' }], total: 1 });
  });
  const changed = test.fn();
  render(<RoomAssignment pointId="room" onChanged={changed}/>);
  fireEvent.click(screen.getByRole('button', { name: t.coordinator }));
  await screen.findByText('DPS1 · An Bình');
  expect(screen.getByRole('alert')).toHaveTextContent('thiếu 1 bác sĩ');
  fireEvent.click(screen.getByRole('button', { name: t.assign }));
  fireEvent.change(screen.getByLabelText(staffingText.reason), { target: { value: 'Bổ sung nhân sự phòng Nội' } });
  fireEvent.click(screen.getByRole('button', { name: vi.confirm }));
  await waitFor(() => expect(changed).toHaveBeenCalledOnce());
  expect(await screen.findByRole('status')).toHaveTextContent(t.assignmentSaved);
  const call = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT');
  expect(JSON.parse(String(call?.[1]?.body))).toMatchObject({ role: 'COORDINATOR', assigned_service_point_id: 'room', transfer_reason: 'Bổ sung nhân sự phòng Nội' });
  await waitFor(() => expect(document.querySelector('.assignment-roster')).toHaveTextContent('DPS1 · An Bình'));
});

it('shows the reason a locked test account cannot log in', async () => {
  fetchMock.mockResolvedValue(json({ message: 'Không đăng nhập được: tài khoản đã bị vô hiệu hóa.' }, 403));
  render(<AdminLogin onLogin={test.fn()}/>);
  fireEvent.change(screen.getByLabelText(vi.username), { target: { value: 'test-account' } });
  fireEvent.change(screen.getByLabelText(vi.password), { target: { value: crypto.randomUUID() } });
  fireEvent.click(screen.getByRole('button', { name: vi.login }));
  expect(await screen.findByRole('alert')).toBeVisible();
  expect(screen.getByText('Không đăng nhập được: tài khoản đã bị vô hiệu hóa.')).toBeVisible();
  expect(screen.queryByRole('button', { name: vi.logout })).not.toBeInTheDocument();
});
