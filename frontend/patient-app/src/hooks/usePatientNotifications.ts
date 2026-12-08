import { useState, useEffect, useCallback } from 'react';
import { NotificationItem, NotificationSeverity } from '../types';
import {
  buildDemoPatientNotifications,
  PATIENT_NOTIFICATION_TEXT,
} from '../resources/notifications';

interface RawNotificationDto {
  id: string;
  recipient_account_id?: string;
  notification_type?: string;
  title?: string;
  content: string;
  severity?: string;
  channel?: string;
  status?: string;
  is_read?: boolean;
  read_at?: string | null;
  related_entity_type?: string | null;
  related_entity_id?: string | null;
  metadata?: Record<string, unknown>;
  created_at?: string;
}

interface RawNotificationListDto {
  items?: RawNotificationDto[];
  total?: number;
  unread_count?: number;
}

function normalizeSeverity(value?: string): NotificationSeverity {
  if (value === 'URGENT' || value === 'WARNING' || value === 'SUCCESS' || value === 'INFO') {
    return value;
  }
  return 'INFO';
}

function normalizeNotification(raw: RawNotificationDto): NotificationItem {
  return {
    id: raw.id,
    recipientAccountId: raw.recipient_account_id || '',
    notificationType: raw.notification_type || 'SYSTEM',
    title: raw.title || raw.notification_type || 'Thông báo',
    content: raw.content,
    severity: normalizeSeverity(raw.severity),
    channel: raw.channel || 'IN_APP',
    status: raw.status || 'SENT',
    isRead: Boolean(raw.is_read),
    readAt: raw.read_at ?? null,
    relatedEntityType: raw.related_entity_type ?? null,
    relatedEntityId: raw.related_entity_id ?? null,
    metadata: raw.metadata ?? {},
    createdAt: raw.created_at || new Date().toISOString(),
  };
}

export function usePatientNotifications() {
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>(() =>
    buildDemoPatientNotifications(new Date().toISOString())
  );
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedNotification, setSelectedNotification] = useState<NotificationItem | null>(null);

  const fetchBackendNotifications = useCallback(
    async (token: string) => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await fetch('/api/v1/notifications?limit=50', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) {
          throw new Error(PATIENT_NOTIFICATION_TEXT.loadError);
        }
        const data = (await res.json()) as RawNotificationListDto;
        setNotifications((data.items || []).map(normalizeNotification));
      } catch (err) {
        setError(err instanceof Error ? err.message : PATIENT_NOTIFICATION_TEXT.loadError);
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!accessToken) return;
    const initialFetch = window.setTimeout(() => void fetchBackendNotifications(accessToken), 0);

    const isDev = window.location.port === '5173' || window.location.port === '5174';
    const wsUrl = isDev
      ? `ws://${window.location.hostname || 'localhost'}:8000/ws`
      : `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}/ws`;

    let socket: WebSocket | null = null;
    try {
      socket = new WebSocket(wsUrl);
      socket.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data) as {
            event_type?: string;
            payload?: Record<string, unknown>;
          };
          if (
            parsed.event_type === 'notification.created' &&
            parsed.payload?.recipient_account_id === accountId
          ) {
            void fetchBackendNotifications(accessToken);
          }
        } catch {
          // ignore
        }
      };
    } catch {
      // ignore
    }
    return () => {
      window.clearTimeout(initialFetch);
      socket?.close();
    };
  }, [accessToken, accountId, fetchBackendNotifications]);

  const signIn = useCallback(
    async (username: string, password: string) => {
      const res = await fetch('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = (await res.json()) as {
        access_token?: string;
        account_id?: string;
        role?: string;
        message?: string;
      };
      if (!res.ok || !data.access_token) {
        throw new Error(data.message || 'Đăng nhập thất bại.');
      }
      if (data.role !== 'PATIENT') {
        throw new Error('Vui lòng sử dụng tài khoản bệnh nhân.');
      }
      setAccountId(data.account_id || null);
      setAccessToken(data.access_token);
    },
    []
  );

  const signOut = useCallback(() => {
    setAccessToken(null);
    setAccountId(null);
    setNotifications(buildDemoPatientNotifications(new Date().toISOString()));
    setError(null);
  }, []);

  const openNotificationDetail = useCallback(
    async (item: NotificationItem) => {
      const readAtNow = item.readAt || new Date().toISOString();
      setSelectedNotification(item.isRead ? item : { ...item, isRead: true, readAt: readAtNow });
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id && !n.isRead ? { ...n, isRead: true, readAt: readAtNow } : n))
      );

      if (accessToken) {
        try {
          if (!item.isRead) {
            await fetch(`/api/v1/notifications/${item.id}/read`, {
              method: 'POST',
              headers: { Authorization: `Bearer ${accessToken}` },
            });
          }
          const detailRes = await fetch(`/api/v1/notifications/${item.id}`, {
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          if (detailRes.ok) {
            const detail = normalizeNotification((await detailRes.json()) as RawNotificationDto);
            setSelectedNotification(detail);
            setNotifications((prev) => prev.map((n) => (n.id === detail.id ? detail : n)));
          }
        } catch {
          // keep optimistic state
        }
      }
    },
    [accessToken]
  );

  const markAllRead = useCallback(async () => {
    const readAtNow = new Date().toISOString();
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true, readAt: n.readAt || readAtNow })));
    if (accessToken) {
      try {
        await fetch('/api/v1/notifications/read-all', {
          method: 'POST',
          headers: { Authorization: `Bearer ${accessToken}` },
        });
      } catch {
        // ignore
      }
    }
  }, [accessToken]);

  const pushLocalNotification = useCallback(
    (
      notificationType: string,
      title: string,
      content: string,
      severity: NotificationSeverity = 'INFO',
      metadata: Record<string, unknown> = {}
    ) => {
      const newItem: NotificationItem = {
        id: `local-${Date.now()}`,
        recipientAccountId: accountId || 'acc-04-patient',
        notificationType,
        title,
        content,
        severity,
        channel: 'IN_APP',
        status: 'SENT',
        isRead: false,
        relatedEntityType: 'ROUTE',
        metadata,
        createdAt: new Date().toISOString(),
      };
      setNotifications((prev) => [newItem, ...prev]);
    },
    [accountId]
  );

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const visibleNotifications =
    filter === 'unread' ? notifications.filter((n) => !n.isRead) : notifications;

  return {
    isSynced: Boolean(accessToken),
    notifications: visibleNotifications,
    totalCount: notifications.length,
    unreadCount,
    filter,
    setFilter,
    isLoading,
    error,
    selectedNotification,
    refresh: () => {
      if (accessToken) {
        void fetchBackendNotifications(accessToken);
      }
    },
    openNotificationDetail,
    closeDetail: () => setSelectedNotification(null),
    markAllRead,
    pushLocalNotification,
    signIn,
    signOut,
  };
}
