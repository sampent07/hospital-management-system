import { useState, useEffect, useRef } from 'react';

export interface WebSocketEventMessage {
  event_id: string;
  event_type: string;
  occurred_at: string;
  payload: Record<string, unknown>;
}

export function useWebSocket(
  onEvent?: (event: WebSocketEventMessage) => void,
  token?: string,
  onReconnect?: () => void,
  enabled = true,
  channel: 'staff' | 'admin' = 'admin',
) {
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [lastEvent, setLastEvent] = useState<WebSocketEventMessage | null>(null);
  const eventHandler = useRef(onEvent);
  eventHandler.current = onEvent;
  const reconnectHandler = useRef(onReconnect);
  reconnectHandler.current = onReconnect;
  useEffect(() => {
    if (!enabled || !token) {
      setIsConnected(false);
      return;
    }
    let stopped = false;
    let activeSocket: WebSocket | undefined;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws${channel === 'admin' ? '/admin' : ''}`;
    const connectionEvent = `${channel}.connected`;

    function connect() {
      if (stopped) return;
      try {
        const socket = new WebSocket(wsUrl);
        activeSocket = socket;

        socket.onopen = () => {
          socket.send(JSON.stringify({ token }));
        };
        socket.onmessage = (event) => {
          try {
            const parsed: WebSocketEventMessage = JSON.parse(event.data);
            if (typeof parsed.event_type !== 'string') return;
            if (parsed.event_type === connectionEvent) {
              setIsConnected(true);
              reconnectHandler.current?.();
              return;
            }
            setIsConnected(true);
            setLastEvent(parsed);
            eventHandler.current?.(parsed);
          } catch {
            socket.close();
          }
        };
        socket.onclose = (event) => {
          setIsConnected(false);
          reconnectHandler.current?.();
          if (!stopped && event.code !== 1008) reconnectTimer = setTimeout(connect, 3000);
        };
        socket.onerror = () => socket.close();
      } catch {
        setIsConnected(false);
        if (!stopped) reconnectTimer = setTimeout(connect, 3000);
      }
    }

    reconnectTimer = setTimeout(connect, 0);
    return () => {
      stopped = true;
      clearTimeout(reconnectTimer);
      if (activeSocket) {
        activeSocket.onopen = null;
        activeSocket.onmessage = null;
        activeSocket.onclose = null;
        activeSocket.onerror = null;
        activeSocket.close();
      }
    };
  }, [token, enabled, channel]);

  return { isConnected, lastEvent };
}
