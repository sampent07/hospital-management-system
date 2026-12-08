import { expect, it } from 'vitest';
import { auditSummary } from './adminFormat';
it('describes an account lock with its exact target and recorded reason', () => {
  expect(auditSummary({ action_type: 'ACCOUNT_UPDATE', target_record: 'BS18 · Bác sĩ mẫu', details: { operation: 'DISABLE', disable_note: 'Đối chiếu giấy phép' } })).toBe('Vô hiệu hóa · BS18 · Bác sĩ mẫu. Lý do thực hiện: Đối chiếu giấy phép');
});
it('does not invent reasons for historical events', () => {
  expect(auditSummary({ action_type: 'LOGIN', target_record: 'DN1 · Đại diện mẫu', details: {} })).toContain('Lý do thực hiện: Không được ghi nhận');
});
