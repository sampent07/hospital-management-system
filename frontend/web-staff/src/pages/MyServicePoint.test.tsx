import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { MyServicePoint } from './MyServicePoint';
import type { QueuePatient, ServicePointQueueSummary } from '../types';

it('shows the room QR and the updated arrival badge without completing the service', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
    qr_payload: '0123456789ABCDEF01234567',
    room_code: '4281',
    valid_until: new Date(Date.now() + 60_000).toISOString(),
  }))));
  const waiting: QueuePatient = {
    progressId: 'step', visitId: 'visit', visitCode: 'LK1', patientName: 'Bệnh nhân mẫu',
    queuedAt: new Date().toISOString(), queueNumber: 1, isPriority: false, status: 'WAITING', version: 1,
  };
  const queueSummary: ServicePointQueueSummary = {
    servicePointId: 'room', servicePointCode: 'ROOM1', servicePointName: 'Phòng mẫu',
    avgServiceDurationSeconds: 60, estimatedWaitSeconds: 60, queueCapacity: 10, resourceCount: 1,
    waitingCount: 1, inProgressCount: 0, isFull: false, waitingPatients: [waiting],
    inProgressPatients: [], recentlyCompletedPatients: [],
  };
  const onUpdateStatus = vi.fn().mockResolvedValue(undefined);
  const props = { canTreat: true, services: [], isLoading: false, onUpdateStatus, onUndoStatus: vi.fn() };
  const { rerender, unmount } = render(<MyServicePoint {...props} queueSummary={queueSummary} />);
  try {
    expect(await screen.findByText('4281')).toBeVisible();
    expect(screen.getByRole('img', { name: /QR check-in/ })).toBeVisible();
    expect(screen.getByText('Chưa xác nhận có mặt tại cửa')).toBeVisible();
    rerender(<MyServicePoint {...props} queueSummary={{
      ...queueSummary, waitingPatients: [{ ...waiting, patientArrivedAt: new Date().toISOString(), version: 2 }],
    }} />);
    expect(screen.getByText('Bệnh nhân đã xác nhận có mặt tại cửa')).toBeVisible();
    expect(onUpdateStatus).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /bắt đầu/i }));
    expect(onUpdateStatus).toHaveBeenCalledWith('step', 'IN_PROGRESS', 2);
  } finally {
    unmount();
    vi.unstubAllGlobals();
  }
});
