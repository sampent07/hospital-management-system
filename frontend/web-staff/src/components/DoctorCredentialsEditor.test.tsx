import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi as test } from 'vitest';
import { AdminEditor } from './AdminEditor';
import { DoctorCredentialsEditor } from './DoctorCredentialsEditor';
import { staffingText as t, vi } from '../utils/adminResources';
import { setAdminSession } from '../utils/adminApi';
import type { ProfessionalProfileWrite } from '../types/admin-api';

const fetchMock = test.fn<typeof fetch>();
const profile: ProfessionalProfileWrite = {
  professional_title: 'DOCTOR', license_status: 'VERIFIED', verification_note: 'Hồ sơ mẫu đã đối chiếu', version: 1,
  degrees: [{ id: 'degree-1', degree_type_id: 'bs', specialty_id: 'noi', diploma_number: 'TEST-NOI', institution: 'Đào tạo mẫu', graduation_year: 2020, verification_status: 'VERIFIED', verification_note: 'Đã đối chiếu mẫu' }],
  practice_scopes: [{ service_point_id: 'internal', verification_status: 'VERIFIED', verification_note: 'Phạm vi mẫu' }],
};
const catalog = {
  rooms: [{ id: 'internal', name: 'Khám Nội', status: 'ACTIVE' }, { id: 'dental', name: 'Khám Răng', status: 'ACTIVE' }],
  degree_types: [{ id: 'bs', name: 'Bác sĩ' }, { id: 'ck2', name: 'Bác sĩ chuyên khoa II' }],
  specialties: [{ id: 'noi', code: 'NOI', name: 'Nội khoa' }, { id: 'rhm', code: 'RHM', name: 'Răng Hàm Mặt' }],
  degree_specialties: [{ degree_type_id: 'bs', specialty_id: 'noi' }, { degree_type_id: 'ck2', specialty_id: 'rhm' }],
  room_requirements: [{ service_point_id: 'internal', required_title: 'DOCTOR' }, { service_point_id: 'dental', required_title: 'DOCTOR' }],
};
function json(value: unknown) { return new Response(JSON.stringify(value), { status: 200, headers: { 'Content-Type': 'application/json' } }); }
beforeEach(() => {
  setAdminSession(''); fetchMock.mockReset(); test.stubGlobal('fetch', fetchMock);
  fetchMock.mockImplementation(async (path, options) => {
    if (String(path).endsWith('/staffing-catalog')) return json(catalog);
    if (String(path).endsWith('/professional-profile')) return json(profile);
    if (String(path).includes('/service-points')) return json({ items: catalog.rooms, total: 2 });
    if (String(path).endsWith('/doctor-eligibility')) {
      const input = JSON.parse(String(options?.body)); const eligible = Boolean(input.profile?.degrees?.length);
      return json([{ id: 'internal', name: 'Khám Nội', room_kind: 'CLINIC', state: eligible ? 'ELIGIBLE' : 'LOCKED', reason: eligible ? 'Đủ điều kiện' : 'Thiếu văn bằng' }, { id: 'dental', name: 'Khám Răng', room_kind: 'CLINIC', state: 'LOCKED', reason: 'Không phù hợp chuyên ngành' }]);
    }
    return json({ id: 'doctor-1' });
  });
});

describe('Structured doctor credentials', () => {
  it('renders verified degrees and reasons for locked rooms without permission checkboxes', async () => {
    render(<DoctorCredentialsEditor doctorId="doctor-1" licenseNumber="TEST" currentPoint="internal" legacyDegree="Văn bằng cũ" onChange={test.fn()} onRooms={test.fn()} onLoading={test.fn()}/>);
    expect(await screen.findByText('Không phù hợp chuyên ngành')).toBeVisible();
    const locked = screen.getByText('Khám Răng', { selector: 'strong' }).closest('.eligibility-room');
    expect(locked).toHaveAttribute('aria-disabled', 'true');
    expect(locked).toHaveAttribute('title', 'Không phù hợp chuyên ngành');
    expect(within(locked as HTMLElement).queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.getByDisplayValue('TEST-NOI')).toBeVisible();
    expect(screen.getByText(/Văn bằng cũ/)).toHaveTextContent(t.legacy);
  });
  it('adds multiple degrees, searches specialties and offers only configured degree types', async () => {
    render(<DoctorCredentialsEditor doctorId="doctor-1" licenseNumber="TEST" onChange={test.fn()} onRooms={test.fn()} onLoading={test.fn()}/>);
    fireEvent.click(await screen.findByRole('button', { name: t.addDegree }));
    expect(screen.getAllByRole('group', { name: /Văn bằng/ })).toHaveLength(2);
    const second = screen.getAllByRole('group', { name: /Văn bằng/ })[1];
    fireEvent.change(within(second).getByRole('searchbox'), { target: { value: 'RHM' } });
    fireEvent.change(within(second).getByLabelText(t.specialty), { target: { value: 'rhm' } });
    expect(within(second).getByRole('option', { name: 'Bác sĩ chuyên khoa II' })).toBeInTheDocument();
    expect(within(second).queryByRole('option', { name: /^Bác sĩ$/ })).not.toBeInTheDocument();
    fireEvent.click(within(second).getByRole('button', { name: t.removeDegree }));
    expect(screen.getAllByRole('group', { name: /Văn bằng/ })).toHaveLength(1);
  });
  it('keeps the current room when removing its degree and saves the structured change', async () => {
    const saved = test.fn();
    render(<AdminEditor resource="accounts" row={{ id: 'doctor-1', full_name: 'Bác sĩ mẫu', role: 'DOCTOR', status: 'ACTIVE', license_number: 'TEST', assigned_service_point_id: 'internal', assigned_service_point_id_label: 'Khám Nội' }} onClose={test.fn()} onSaved={saved}/>);
    fireEvent.click(await screen.findByRole('button', { name: t.removeDegree }));
    await screen.findByText(/Bác sĩ không còn đủ điều kiện tại phòng hiện tại/);
    expect(screen.getByLabelText(/Điểm phụ trách/)).toHaveValue('internal');
    expect(within(screen.getByLabelText(/Điểm phụ trách/)).queryByRole('option', { name: 'Khám Răng' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: vi.save }));
    fireEvent.click(screen.getByRole('button', { name: vi.confirm }));
    await waitFor(() => expect(saved).toHaveBeenCalledOnce());
    const request = fetchMock.mock.calls.find(([, options]) => options?.method === 'PUT');
    const body = JSON.parse(String(request?.[1]?.body));
    expect(body.professional_profile.degrees).toEqual([]);
    expect(body).not.toHaveProperty('assigned_service_point_id');
    expect(body).not.toHaveProperty('qualified_service_point_ids');
  });
});

it('creates a doctor with a degree and selects the eligible room below the credentials', async () => {
  const saved = test.fn();
  render(<AdminEditor resource="accounts" onClose={test.fn()} onSaved={saved}/>);
  fireEvent.click(await screen.findByRole('button', { name: t.addDegree }));
  fireEvent.change(screen.getByLabelText(/Tên đăng nhập/), { target: { value: 'doctor-new' } });
  fireEvent.change(screen.getByLabelText(/Họ và tên/), { target: { value: 'Nguyễn An' } });
  fireEvent.change(screen.getByLabelText(/Mật khẩu ban đầu/), { target: { value: crypto.randomUUID() } });
  fireEvent.change(screen.getByLabelText(/Số giấy phép/), { target: { value: 'TEST-LICENSE' } });
  fireEvent.change(screen.getByLabelText(t.licenseStatus), { target: { value: 'VERIFIED' } });
  fireEvent.change(screen.getByLabelText(t.licenseEvidence), { target: { value: 'Đã đối chiếu hồ sơ mẫu' } });
  const degree = screen.getByRole('group', { name: 'Văn bằng 1' });
  fireEvent.change(within(degree).getByLabelText(t.specialty), { target: { value: 'noi' } });
  fireEvent.change(within(degree).getByLabelText(t.degreeType), { target: { value: 'bs' } });
  fireEvent.change(within(degree).getByLabelText(t.diplomaNumber), { target: { value: 'TEST-DEGREE' } });
  fireEvent.change(within(degree).getByLabelText(t.institution), { target: { value: 'Trường mẫu' } });
  fireEvent.change(within(degree).getByLabelText(t.verification), { target: { value: 'VERIFIED' } });
  fireEvent.change(within(degree).getByLabelText(t.evidence), { target: { value: 'Đã đối chiếu văn bằng mẫu' } });
  fireEvent.click(screen.getByText(t.scopes));
  const scope = screen.getByRole('group', { name: 'Khám Nội' });
  fireEvent.change(within(scope).getByLabelText(t.scopeStatus), { target: { value: 'VERIFIED' } });
  fireEvent.change(within(scope).getByLabelText(t.evidence), { target: { value: 'Phạm vi mẫu đã xác minh' } });
  const select = screen.getByLabelText(/Điểm phụ trách/);
  await waitFor(() => expect(within(select).getByRole('option', { name: 'Khám Nội' })).toBeInTheDocument());
  expect(within(select).queryByRole('option', { name: 'Khám Răng' })).not.toBeInTheDocument();
  expect(degree.compareDocumentPosition(select) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  fireEvent.change(select, { target: { value: 'internal' } });
  fireEvent.change(screen.getByLabelText(t.reason), { target: { value: 'Phân công ban đầu' } });
  fireEvent.click(screen.getByRole('button', { name: vi.save }));
  fireEvent.click(screen.getByRole('button', { name: vi.confirm }));
  await waitFor(() => expect(saved).toHaveBeenCalledOnce());
  const call = fetchMock.mock.calls.find(([path]) => String(path).endsWith('/admin/accounts'));
  const payload = JSON.parse(String(call?.[1]?.body));
  expect(payload.assigned_service_point_id).toBe('internal');
  expect(payload.professional_profile.degrees[0]).toMatchObject({ diploma_number: 'TEST-DEGREE', verification_status: 'VERIFIED' });
  expect(payload.professional_profile.practice_scopes[0].service_point_id).toBe('internal');
});

it('offers active rooms when a new employee is a coordinator', async () => {
  render(<AdminEditor resource="accounts" onClose={test.fn()} onSaved={test.fn()}/>);
  const role = await screen.findByLabelText(/Vai trò/);
  fireEvent.change(role, { target: { value: 'COORDINATOR' } });
  const room = screen.getByLabelText(/Điểm phụ trách/);
  expect(within(room).getByRole('option', { name: 'Khám Nội' })).toBeInTheDocument();
  expect(within(room).getByRole('option', { name: 'Khám Răng' })).toBeInTheDocument();
  fireEvent.change(room, { target: { value: 'dental' } });
  expect(room).toHaveValue('dental');
  expect(screen.queryByText(t.title)).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: vi.save })).toBeEnabled();
});


it('suggests specialties without accents and resets verification when choosing one', async () => {
  const changed = test.fn();
  render(<DoctorCredentialsEditor doctorId="doctor-1" licenseNumber="TEST" onChange={changed} onRooms={test.fn()} onLoading={test.fn()}/>);
  const search = await screen.findByRole('searchbox');
  fireEvent.change(search, { target: { value: 'rang ham' } });
  fireEvent.click(screen.getByRole('button', { name: 'RHM · Răng Hàm Mặt' }));
  expect(screen.getByLabelText(t.specialty)).toHaveValue('rhm');
  expect(screen.getByLabelText(t.degreeType)).toHaveValue('');
  expect(screen.getByRole('option', { name: 'Bác sĩ chuyên khoa II' })).toBeVisible();
  expect(within(screen.getByLabelText(t.degreeType)).queryByRole('option', { name: /^Bác sĩ$/ })).not.toBeInTheDocument();
  expect(changed.mock.lastCall?.[0].degrees[0].verification_status).toBe('PENDING');
  expect(search).toHaveValue('');
});

it('opens a visible discard dialog and can exit with an incomplete degree', async () => {
  const closed = test.fn();
  render(<AdminEditor resource="accounts" onClose={closed} onSaved={test.fn()}/>);
  fireEvent.click(await screen.findByRole('button', { name: t.addDegree }));
  fireEvent.click(screen.getByRole('button', { name: vi.close }));
  const confirmation = screen.getByRole('dialog', { name: vi.unsavedTitle });
  expect(confirmation).toBeVisible();
  fireEvent.click(within(confirmation).getByRole('button', { name: vi.keepEditing }));
  expect(closed).not.toHaveBeenCalled();
  expect(screen.getByRole('group', { name: 'Văn bằng 1' })).toBeVisible();
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  fireEvent(screen.getByRole('dialog', { name: vi.unsavedTitle }), new Event('cancel', { cancelable: true }));
  expect(screen.queryByRole('dialog', { name: vi.unsavedTitle })).not.toBeInTheDocument();
  expect(closed).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: vi.cancel }));
  fireEvent.click(within(screen.getByRole('dialog', { name: vi.unsavedTitle })).getByRole('button', { name: vi.discardChanges }));
  expect(closed).toHaveBeenCalledOnce();
  expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST' && String(init.body).includes('username'))).toBe(false);
});
