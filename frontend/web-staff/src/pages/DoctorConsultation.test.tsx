import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { DoctorConsultation } from './DoctorConsultation';
import type { ExamService } from '../types';

it.each(['DOCTOR', 'COORDINATOR'] as const)('applies the %s order permissions in the consultation screen', async role => {
  const warning = 'Ràng buộc mẫu. Cần hoàn tất dịch vụ trước khi chỉ định bước này.';
  const availableServices: ExamService[] = ([1, 2, 3] as const).map(level => ({
    id: `service-${level}`,
    code: `DV-MAU-${level}`,
    name: `Dịch vụ mẫu ${level}`,
    category: 'Dịch vụ mẫu',
    stageLevel: level,
    hasResultWaiting: false,
    defaultServicePointId: 'point-1',
  }));
  const submitPreview = vi.fn();
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith('/preview')) {
      submitPreview(JSON.parse(String(init?.body)));
      return Response.json({ code: 'CONSTRAINT_VIOLATION', message: warning }, { status: 400 });
    }
    if (url === '/api/v1/visits/visit-1') return Response.json({ patient_id: 'patient-1' });
    if (url === '/api/v1/patients/patient-1') return Response.json({
      id: 'patient-1', full_name: 'Bệnh nhân mẫu', date_of_birth: '1990-01-12', gender: 'FEMALE',
    });
    if (url.endsWith('/summary')) return Response.json({
      visit_id: 'visit-1', visit_code: 'LK-MAU', patient_name: 'Bệnh nhân mẫu',
    });
    throw new Error(`Unexpected request: ${url}`);
  });

  vi.stubGlobal('fetch', fetchMock);
  const { unmount } = render(<DoctorConsultation
    availableServices={availableServices}
    packages={[]}
    currentAccount={{ id: 'staff-1', username: 'nhan-vien-mau', fullName: 'Nhân viên mẫu', role }}
    currentVisitId="visit-1"
    currentProgressId="progress-1"
    currentVersion={4}
    onOrderServices={vi.fn()}
    onRefresh={vi.fn()}
    onEndConsultation={vi.fn()}
    onPrintingChange={vi.fn()}
    onPrinted={vi.fn()}
    onSheetSaved={vi.fn()}
  />);
  try {
    expect(await screen.findByText('Bệnh nhân mẫu')).toBeVisible();
    if (role === 'COORDINATOR') {
      expect(screen.queryByRole('heading', { name: /Chỉ định gói khám và dịch vụ lẻ/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('checkbox', { name: 'Dịch vụ mẫu 3' })).not.toBeInTheDocument();
      return;
    }
    for (const level of [1, 2, 3]) {
      const heading = screen.getByRole('heading', { name: new RegExp(`^Mức ${level}`) });
      const section = heading.closest('section');
      if (!section) throw new Error('Service stages must be grouped in sections');
      expect(within(section).getByRole('checkbox', { name: `Dịch vụ mẫu ${level}` })).toBeVisible();
    }
    fireEvent.click(screen.getByRole('checkbox', { name: 'Dịch vụ mẫu 3' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xem phiếu' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(warning);
    expect(submitPreview).toHaveBeenCalledOnce();
    expect(submitPreview).toHaveBeenCalledWith(expect.objectContaining({
      service_ids: ['service-3'], progress_id: 'progress-1', expected_version: 4,
    }));
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/print'))).toBe(false);
  } finally {
    unmount();
    vi.unstubAllGlobals();
  }
});
