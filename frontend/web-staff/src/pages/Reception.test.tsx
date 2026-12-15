import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { StaffWorkspace } from '../App';

vi.mock('../hooks/useWebSocket', () => ({
  useWebSocket: () => ({ isConnected: true }),
}));

it.each([false, true])('opens the fallback route for the received visit (initial failure: %s)', async failFirstRoute => {
  const requests: string[] = [];
  let checkedIn = false;
  let routeRequests = 0;
  function json(body: unknown) {
    return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
  }
  const fetchMock = vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
    const path = String(input);
    if (path === '/api/v1/company-appointments/upcoming') {
      return json(checkedIn ? [] : [{
        appointment_id: 'appt-1', appointment_code: 'CT-42', patient_id: 'patient-1',
        patient_name: 'Nhân viên mẫu', company_name: 'Doanh nghiệp mẫu',
        package_name: 'Gói khám mẫu', appointment_time: '2026-12-14T02:00:00Z', status: 'CONFIRMED',
      }]);
    }
    if (path === '/api/v1/appointments/check-in') {
      expect(options?.method).toBe('POST');
      expect(JSON.parse(String(options?.body))).toEqual({ appointment_code: 'CT-42' });
      checkedIn = true;
      requests.push('check-in');
      return json({ id: 'visit-42', patient_name: 'Nhân viên mẫu' });
    }
    if (path === '/api/v1/routes/visits/visit-42/initial') {
      expect(options?.method).toBe('POST');
      requests.push('initial');
      routeRequests += 1;
      if (failFirstRoute && routeRequests === 1) return new Response(null, { status: 503 });
      return json({ id: 'route-42' });
    }
    if (path === '/api/v1/routes/visits/visit-42/current') {
      requests.push('current');
      return json({
        id: 'route-42', visit_id: 'visit-42', version: 1, status: 'ACTIVE',
        suggestion_source: 'HEURISTIC_FALLBACK', estimated_total_duration_seconds: 600,
        steps: [{
          id: 'step-42', step_order: 1, service_name: 'Dịch vụ mẫu',
          service_point_name: 'Phòng mẫu', estimated_wait_seconds: 60,
          parallel_group: 'Nhóm mẫu',
        }],
      });
    }
    return json([]);
  });
  vi.stubGlobal('fetch', fetchMock);
  const { unmount } = render(<StaffWorkspace account={{
    id: 'coordinator', role: 'COORDINATOR', username: 'coordinator', fullName: 'Điều phối mẫu',
  }} onLogout={vi.fn()} />);
  try {
    fireEvent.click(screen.getByRole('button', { name: /Quầy Tiếp Nhận & Hồ Sơ/i }));
    fireEvent.click(screen.getByRole('tab', { name: /Lịch hẹn doanh nghiệp/i }));
    expect(await screen.findByText('Nhân viên mẫu')).toBeVisible();
    fireEvent.change(screen.getByLabelText(/Mã QR hoặc mã lịch hẹn/i), { target: { value: ' ct-42 ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check-in lịch hẹn' }));
    if (failFirstRoute) {
      expect(await screen.findByText(/Đã check-in lịch hẹn\. Chưa tạo được lộ trình/i)).toBeVisible();
      fireEvent.click(screen.getByRole('button', { name: 'Thử tạo lại lộ trình' }));
    }
    expect(await screen.findByText(/Đã check-in lịch hẹn và khởi tạo lộ trình/i)).toBeVisible();
    expect(await screen.findByText(/Không có lịch hẹn doanh nghiệp sắp tới/i)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Xem lộ trình khám' }));
    expect(await screen.findByText('Nguồn lộ trình: Dự phòng')).toBeVisible();
    expect(screen.getByText('Nhân viên mẫu')).toBeVisible();
    expect(screen.getByText(/Nhóm có thể thực hiện song song.*Nhóm mẫu/i)).toBeVisible();
    expect(requests).toEqual(failFirstRoute
      ? ['check-in', 'initial', 'initial', 'current']
      : ['check-in', 'initial', 'current']);
  } finally {
    unmount();
    vi.unstubAllGlobals();
  }
});
