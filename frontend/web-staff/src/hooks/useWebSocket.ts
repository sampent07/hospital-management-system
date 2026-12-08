import { useState, useEffect } from 'react';

export interface WebSocketEventMessage {
  event_id: string;
  event_type: string;
  occurred_at: string;
  payload: Record<string, unknown>;
}

export function useWebSocket(onEvent?: (event: WebSocketEventMessage) => void) {
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [lastEvent, setLastEvent] = useState<WebSocketEventMessage | null>(null);
  useEffect(() => {
    let activeSocket: WebSocket | undefined;
    let reconnectTimer: number | undefined;
    // Trong môi trường dev local (Vite port 5173/5174), kết nối trực tiếp cổng 8000 của Backend
    const isDev = window.location.port === '5173' || window.location.port === '5174';
    const wsUrl = isDev
      ? `ws://${window.location.hostname || 'localhost'}:8000/ws`
      : `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}/ws`;

    function connect() {
      try {
        const socket = new WebSocket(wsUrl);
        activeSocket = socket;

        socket.onopen = () => setIsConnected(true);
        socket.onmessage = (event) => {
          try {
            const parsed: WebSocketEventMessage = JSON.parse(event.data);
            setLastEvent(parsed);
            onEvent?.(parsed);
          } catch {
            // B? qua th?ng ?i?p kh?ng h?p l?.
          }
        };
        socket.onclose = () => {
          setIsConnected(false);
          reconnectTimer = window.setTimeout(connect, 3000);
        };
        socket.onerror = () => socket.close();
      } catch {
        setIsConnected(false);
        reconnectTimer = window.setTimeout(connect, 3000);
      }
    }

    reconnectTimer = window.setTimeout(connect, 0);
    return () => {
      window.clearTimeout(reconnectTimer);
      if (activeSocket) {
        activeSocket.onopen = null;
        activeSocket.onmessage = null;
        activeSocket.onclose = null;
        activeSocket.onerror = null;
        activeSocket.close();
      }
    };
  }, [onEvent]);

  return { isConnected, lastEvent };
}
