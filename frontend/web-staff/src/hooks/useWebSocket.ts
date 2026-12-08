import { useState, useEffect, useRef } from 'react';

export interface WebSocketEventMessage {
  event_id: string;
  event_type: string;
  occurred_at: string;
  payload: Record<string, unknown>;
}
const RECONNECT_DELAY_MS = 3000;

export function useWebSocket(onEvent?: (event: WebSocketEventMessage) => void, token?: string, onReconnect?: () => void, enabled = true) {
  const [isConnected, setIsConnected] = useState(false);
  const [lastEvent, setLastEvent] = useState<WebSocketEventMessage | null>(null);
  const callback = useRef(onEvent); callback.current = onEvent;
  const refresh = useRef(onReconnect); refresh.current = onReconnect;
  useEffect(() => {
    if (!enabled) return;
    let stopped = false; let socket: WebSocket | undefined; let timer: ReturnType<typeof setTimeout>;
    function connect() {
      if (stopped) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      socket = new WebSocket(`${protocol}//${window.location.host}/ws${token ? '/admin' : ''}`);
      socket.onopen = () => { if (token) socket?.send(JSON.stringify({ token })); else setIsConnected(true); };
      socket.onmessage = event => {
        try {
          const message: WebSocketEventMessage = JSON.parse(String(event.data));
          if (typeof message.event_type !== 'string') return;
          if (message.event_type === 'admin.connected') { setIsConnected(true); refresh.current?.(); return; }
          setLastEvent(message); callback.current?.(message);
        } catch { socket?.close(); }
      };
      socket.onclose = event => {
        if (stopped) return;
        setIsConnected(false); refresh.current?.();
        if (event.code !== 1008) timer = setTimeout(connect, RECONNECT_DELAY_MS);
      };
      socket.onerror = () => socket?.close();
    }
    connect();
    return () => { stopped = true; clearTimeout(timer); socket?.close(); };
  }, [token, enabled]);
  return { isConnected, lastEvent };
}
