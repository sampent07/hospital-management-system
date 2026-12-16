import { useEffect, useRef } from 'react';

export interface NotificationCreatedEvent {
  event_type: 'notification.created';
  payload: {
    notification_id: string;
    notification_type: string;
  };
}

export function useNotificationWebSocket(
  token: string | undefined,
  onNotification: (event: NotificationCreatedEvent) => void,
) {
  const handlerRef = useRef(onNotification);

  useEffect(() => {
    handlerRef.current = onNotification;
  }, [onNotification]);

  useEffect(() => {
    if (!token) return undefined;

    let closed = false;
    let socket: WebSocket | null = null;
    let timer = 0;
    let delay = 1000;

    const connect = () => {
      if (closed) return;
      const scheme = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      socket = new WebSocket(
        `${scheme}//${window.location.host}/ws/notifications?token=${encodeURIComponent(token)}`,
      );
      socket.onopen = () => {
        delay = 1000;
      };
      socket.onmessage = (message) => {
        try {
          const event = JSON.parse(message.data) as NotificationCreatedEvent;
          if (event.event_type === 'notification.created') handlerRef.current(event);
        } catch {
          // Ignore malformed events; the REST notification list remains available.
        }
      };
      socket.onclose = () => {
        if (closed) return;
        timer = window.setTimeout(connect, delay);
        delay = Math.min(delay * 2, 30000);
      };
      socket.onerror = () => socket?.close();
    };

    connect();
    return () => {
      closed = true;
      window.clearTimeout(timer);
      socket?.close();
    };
  }, [token]);
}
