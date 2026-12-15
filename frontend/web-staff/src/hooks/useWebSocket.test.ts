import { act, renderHook, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useWebSocket } from './useWebSocket';

it.each(['staff', 'admin'] as const)('authenticates the %s channel before reporting it connected', async channel => {
  class TestSocket {
    static instances: TestSocket[] = [];
    onopen: (() => void) | null = null;
    onmessage: ((event: MessageEvent<string>) => void) | null = null;
    send = vi.fn();
    close = vi.fn();

    constructor(readonly url: string) {
      TestSocket.instances.push(this);
    }
  }

  vi.stubGlobal('WebSocket', TestSocket);
  const onReconnect = vi.fn();
  const onEvent = vi.fn();
  const { result, unmount } = renderHook(() =>
    useWebSocket(onEvent, 'session-fixture', onReconnect, true, channel),
  );
  try {
    await waitFor(() => expect(TestSocket.instances).toHaveLength(1));
    const socket = TestSocket.instances[0];
    expect(new URL(socket.url).pathname).toBe(channel === 'staff' ? '/ws' : '/ws/admin');
    act(() => socket.onopen?.());
    expect(socket.send).toHaveBeenCalledWith(JSON.stringify({ token: 'session-fixture' }));
    expect(result.current.isConnected).toBe(false);
    act(() => socket.onmessage?.(new MessageEvent('message', { data: JSON.stringify({
      event_type: `${channel}.connected`,
    }) })));
    expect(result.current.isConnected).toBe(true);
    expect(onReconnect).toHaveBeenCalledOnce();
    expect(onEvent).not.toHaveBeenCalled();
  } finally {
    unmount();
    vi.unstubAllGlobals();
  }
});
