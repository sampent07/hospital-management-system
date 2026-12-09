import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, it, vi as mock } from 'vitest';
import { AdminCompanyEditor } from './AdminCompanyEditor';
import { companyText as t, vi } from '../utils/adminResources';
import { setAdminSession } from '../utils/adminApi';

const row = { id: 'company-1', code: 'DEMO-A', name: 'Công ty Ánh Dương', tax_code: '9900000081', phone_number: '0900000081', email: 'demo@example.com', contact_person: 'Nguyễn An', address: 'Địa chỉ mẫu', status: 'ACTIVE' };
const fetchMock = mock.fn<typeof fetch>();
const response = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });
beforeEach(() => { fetchMock.mockReset(); mock.stubGlobal('fetch', fetchMock); setAdminSession(''); });

it('edits all contact fields, preserves the fixed company code and prevents duplicate saves', async () => {
  const saved = mock.fn(); let finish!: (value: Response) => void;
  fetchMock.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  render(<AdminCompanyEditor row={row} onClose={mock.fn()} onSaved={saved}/>);
  expect(screen.getByLabelText(/^Mã \*/)).toHaveAttribute('readonly');
  expect(screen.getByRole('button', { name: vi.save })).toBeDisabled();
  fireEvent.change(screen.getByLabelText(/^Tên/), { target: { value: 'Công ty Ánh Dương mới' } });
  fireEvent.change(screen.getByLabelText('Điện thoại'), { target: { value: '0900000082' } });
  const form = screen.getByRole('button', { name: vi.save }).closest('form')!;
  fireEvent.submit(form); fireEvent.submit(form);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('button', { name: vi.saving })).toBeDisabled();
  expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toMatchObject({ name: 'Công ty Ánh Dương mới', code: 'DEMO-A', phone_number: '0900000082', email: row.email });
  finish(response(row)); await waitFor(() => expect(saved).toHaveBeenCalledOnce());
});

it('validates inputs before requesting and keeps the draft with server field errors', async () => {
  const saved = mock.fn();
  render(<AdminCompanyEditor row={row} onClose={mock.fn()} onSaved={saved}/>);
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'invalid' } });
  fireEvent.click(screen.getByRole('button', { name: vi.save }));
  expect(screen.getByText(t.emailFormat)).toBeVisible(); expect(fetchMock).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'changed@example.com' } });
  fetchMock.mockResolvedValue(response({ message: 'Kiểm tra thông tin liên hệ', details: { fields: { email: 'Email cần kiểm tra lại.' } } }, 400));
  fireEvent.click(screen.getByRole('button', { name: vi.save }));
  expect(await screen.findByText('Email cần kiểm tra lại.')).toBeVisible();
  expect(screen.getByLabelText('Email')).toHaveValue('changed@example.com'); expect(saved).not.toHaveBeenCalled();
});

it('requires an explicit reason and same-entity confirmation for tax correction', async () => {
  fetchMock.mockResolvedValue(response(row));
  render(<AdminCompanyEditor row={row} onClose={mock.fn()} onSaved={mock.fn()}/>);
  fireEvent.change(screen.getByLabelText(/^Mã số thuế/), { target: { value: '9900000082' } });
  fireEvent.click(screen.getByRole('button', { name: vi.save }));
  const dialog = await screen.findByRole('dialog', { name: t.confirmTitle });
  expect(fetchMock).not.toHaveBeenCalled();
  fireEvent.change(within(dialog).getByLabelText(t.reason), { target: { value: 'Sửa sai khi nhập liệu mẫu' } });
  expect(within(dialog).getByRole('button', { name: vi.confirm })).toBeDisabled();
  fireEvent.click(within(dialog).getByRole('checkbox'));
  fireEvent.click(within(dialog).getByRole('button', { name: vi.confirm }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
  expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toMatchObject({ tax_correction_confirmed: true, expected_tax_code: '9900000081', change_reason: 'Sửa sai khi nhập liệu mẫu' });
});

it.each(['ACTIVE', 'DISABLED'])('confirms status changes from %s without cancelling existing registrations', async status => {
  fetchMock.mockResolvedValue(response(row));
  render(<AdminCompanyEditor row={{ ...row, status }} onClose={mock.fn()} onSaved={mock.fn()}/>);
  fireEvent.change(screen.getByLabelText('Trạng thái'), { target: { value: status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE' } });
  fireEvent.click(screen.getByRole('button', { name: vi.save }));
  const dialog = screen.getByRole('dialog', { name: t.confirmTitle });
  expect(within(dialog).getByText(status === 'ACTIVE' ? t.disableNote : t.enableNote)).toBeVisible();
  fireEvent.change(within(dialog).getByLabelText(t.reason), { target: { value: 'Thay đổi theo hồ sơ mẫu' } });
  fireEvent.click(within(dialog).getByRole('button', { name: vi.confirm }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
  expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/admin/companies/company-1');
});

it('creates a company with all editable contact data', async () => {
  fetchMock.mockResolvedValue(response(row, 201)); const saved = mock.fn();
  render(<AdminCompanyEditor onClose={mock.fn()} onSaved={saved}/>);
  fireEvent.change(screen.getByLabelText(/^Mã \*/), { target: { value: row.code } });
  fireEvent.change(screen.getByLabelText(/^Tên/), { target: { value: row.name } });
  fireEvent.change(screen.getByLabelText(/^Mã số thuế/), { target: { value: row.tax_code } });
  fireEvent.change(screen.getByLabelText('Điện thoại'), { target: { value: row.phone_number } });
  fireEvent.click(screen.getByRole('button', { name: vi.save }));
  await waitFor(() => expect(saved).toHaveBeenCalledOnce());
  expect(fetchMock.mock.calls[0][1]?.method).toBe('POST');
});
