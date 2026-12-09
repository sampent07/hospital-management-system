import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi as test } from 'vitest';
import { CompanyOnlineRegistration } from './CompanyOnlineRegistration';
import { AdminRecordTable } from './AdminRecordTable';
import { AdminEditor } from './AdminEditor';
import { AdminNotifications } from './AdminNotifications';
import { AdminRecords } from '../pages/AdminRecords';
import { setAdminSession } from '../utils/adminApi';
import { companyOnlineText as t, vi } from '../utils/adminResources';
import { fieldLabel } from '../utils/adminFormat';

const fetchMock = test.fn<typeof fetch>();
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
beforeEach(() => { setAdminSession(''); fetchMock.mockReset(); test.stubGlobal('fetch', fetchMock); });

function fill() {
  for (const [key, value] of Object.entries({name: 'Công ty mẫu', tax_code: '9900000031', contact_person: 'Liên hệ mẫu', phone_number: '0900000001', email: 'demo@example.com', target_group: 'Nhân viên', quantity_registered: '20', valid_from: '2030-12-05T08:00', valid_to: '2030-12-06T16:00', package_id: 'p'})) fireEvent.change(screen.getByLabelText(fieldLabel(key)), { target: { value } });
}

it('submits online registration and shows a pending receipt without creating a booking locally', async () => {
  fetchMock.mockImplementation(async (_url, options) => options?.method === 'POST' ? json({id: 'receipt', status: 'PENDING'}) : json({items:[{id:'p', name:'Gói doanh nghiệp', base_price:100000}], total:1}));
  render(<CompanyOnlineRegistration onClose={test.fn()}/>);
  await screen.findByRole('option', {name: /Gói doanh nghiệp/}); fill();
  fireEvent.click(screen.getByRole('button', {name:t.submit}));
  expect(await screen.findByText(t.success)).toBeVisible();
  const calls = fetchMock.mock.calls.filter(([, options]) => options?.method === 'POST');
  expect(calls).toHaveLength(1);
  const payload = JSON.parse(String(calls[0][1]?.body));
  expect(payload.quantity_registered).toBe(20); expect(payload.status).toBeUndefined(); expect(payload.valid_from).toMatch(/Z$/);
});

it('retains form input and shows server validation on the field', async () => {
  fetchMock.mockImplementation(async (_url, options) => options?.method === 'POST' ? json({detail:[{loc:['body','email'], msg:'Email không hợp lệ'}]},422) : json({items:[{id:'p', name:'Gói doanh nghiệp', base_price:100000}], total:1}));
  render(<CompanyOnlineRegistration onClose={test.fn()}/>);
  await screen.findByRole('option', {name:/Gói doanh nghiệp/}); fill();
  fireEvent.click(screen.getByRole('button', {name:t.submit}));
  expect(await screen.findByText('Email không hợp lệ')).toBeVisible();
  expect(screen.getByLabelText(fieldLabel('name'))).toHaveValue('Công ty mẫu');
  expect(screen.getByLabelText(fieldLabel('email'))).toHaveAttribute('aria-invalid','true');
});

it('locks editing using the backend flag while retaining the detail action', () => {
  render(<AdminRecordTable resource="registrations" rows={[{id:'expired',can_edit:false}, {id:'future',can_edit:true}]} accountId="admin" onDetail={test.fn()} onEdit={test.fn()}/>);
  expect(screen.getByRole('button',{name:`${vi.edit} expired`})).toBeDisabled();
  expect(screen.getByRole('button',{name:`${vi.edit} future`})).toBeEnabled();
  expect(screen.getByRole('button',{name:`${vi.detail} expired`})).toBeEnabled();
});

it('includes the disabling note in the confirmed account update', async () => {
  fetchMock.mockResolvedValue(json({}));
  render(<AdminEditor resource="patient-accounts" row={{id:'a',role:'PATIENT',status:'ACTIVE',full_name:'Mẫu'}} onClose={test.fn()} onSaved={test.fn()}/>);
  await waitFor(() => expect(screen.getByRole('button',{name:vi.save})).toBeEnabled());
  fireEvent.change(screen.getByLabelText(/Trạng thái/),{target:{value:'DISABLED'}});
  fireEvent.change(screen.getByLabelText(fieldLabel('disable_note')),{target:{value:'Tạm dừng theo yêu cầu'}});
  fireEvent.click(screen.getByRole('button',{name:vi.save}));
  fireEvent.click(screen.getByRole('button',{name:vi.confirm}));
  await waitFor(() => expect(fetchMock).toHaveBeenCalled());
  expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).disable_note).toBe('Tạm dừng theo yêu cầu');
});

it('opens the enterprise approval page from its notification', async () => {
  fetchMock.mockResolvedValue(json({items:[{id:'n', content:'Đăng ký doanh nghiệp mới',notification_type:'COMPANY_REQUEST',is_read:true,created_at:'2026-12-01T01:00:00Z'}],total:1,unread_count:0,page_size:10}));
  const company = test.fn(); const profile = test.fn();
  render(<AdminNotifications revision={0} onReview={profile} onCompanyReview={company}/>);
  fireEvent.click(screen.getByRole('button',{name:'Thông báo'}));
  fireEvent.click(await screen.findByRole('button',{name:'Đăng ký doanh nghiệp mới'}));
  expect(company).toHaveBeenCalledOnce(); expect(profile).not.toHaveBeenCalled();
});

it('requires a reason and submits the chosen company review decision', async () => {
  const row = {id:'r',name:'Công ty mẫu',status:'PENDING'};
  fetchMock.mockResolvedValue(json({items:[row],total:1,page:1,page_size:12}));
  render(<AdminRecords resource="company-requests" accountId="admin"/>);
  fireEvent.click(await screen.findByRole('button',{name:`${vi.detail} Công ty mẫu`}));
  fireEvent.click(screen.getByRole('button',{name:vi.approve}));
  expect(fetchMock.mock.calls.filter(([, options])=>options?.method==='PUT')).toHaveLength(0);
  fireEvent.change(screen.getByLabelText(vi.reviewReason),{target:{value:'Đã đối chiếu hồ sơ'}});
  fireEvent.click(screen.getByRole('button',{name:vi.approve}));
  await waitFor(()=>expect(fetchMock.mock.calls.some(([url,options])=>String(url).endsWith('/admin/company-requests/r') && options?.method==='PUT')).toBe(true));
});
