import { useState, useEffect, useCallback } from 'react';
import { apiFetch } from '../session';
import { NotificationItem, NotificationSeverity } from '../types';
import { NOTIFICATION_TEXT } from '../resources/notifications';

interface RawNotificationDto {
  id: string;
  recipient_account_id?: string;
  recipientAccountId?: string;
  notification_type?: string;
  notificationType?: string;
  title?: string;
  content: string;
  severity?: string;
  channel?: string;
  status?: string;
  is_read?: boolean;
  isRead?: boolean;
  read_at?: string | null;
  readAt?: string | null;
  related_entity_type?: string | null;
  relatedEntityType?: string | null;
  related_entity_id?: string | null;
  relatedEntityId?: string | null;
  metadata?: Record<string, unknown>;
  created_at?: string;
  createdAt?: string;
}

interface RawNotificationListDto {
  items?: RawNotificationDto[];
  total?: number;
  unread_count?: number;
  unreadCount?: number;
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
    recipientAccountId: raw.recipientAccountId || raw.recipient_account_id || '',
    notificationType: raw.notificationType || raw.notification_type || 'SYSTEM',
    title: raw.title || raw.notificationType || raw.notification_type || 'Thông báo',
    content: raw.content,
    severity: normalizeSeverity(raw.severity),
    channel: raw.channel || 'IN_APP',
    status: raw.status || 'SENT',
    isRead: raw.isRead !== undefined ? raw.isRead : Boolean(raw.is_read),
    readAt: raw.readAt ?? raw.read_at ?? null,
    relatedEntityType: raw.relatedEntityType ?? raw.related_entity_type ?? null,
    relatedEntityId: raw.relatedEntityId ?? raw.related_entity_id ?? null,
    metadata: raw.metadata ?? {},
    createdAt: raw.createdAt || raw.created_at || new Date().toISOString(),
  };
}

export function useNotifications(accountId: string) {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [total, setTotal] = useState<number>(0);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedNotification, setSelectedNotification] = useState<NotificationItem | null>(null);
  const [isDetailLoading, setIsDetailLoading] = useState<boolean>(false);

  const fetchNotifications = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const query = filter === 'unread' ? '?unread_only=true&limit=50' : '?limit=50';
      const response = await apiFetch(`/api/v1/notifications${query}`);
      if (!response.ok) {
        throw new Error(NOTIFICATION_TEXT.loadError);
      }
      const data = (await response.json()) as RawNotificationListDto;
      setNotifications((data.items || []).map(normalizeNotification));
      setTotal(data.total ?? 0);
      setUnreadCount(data.unreadCount ?? data.unread_count ?? 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : NOTIFICATION_TEXT.loadError);
    } finally {
      setIsLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    let cancelled = false;
    const query = filter === 'unread' ? '?unread_only=true&limit=50' : '?limit=50';
    apiFetch(`/api/v1/notifications${query}`)
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(NOTIFICATION_TEXT.loadError);
        }
        return (await response.json()) as RawNotificationListDto;
      })
      .then((data) => {
        if (cancelled) return;
        setNotifications((data.items || []).map(normalizeNotification));
        setTotal(data.total ?? 0);
        setUnreadCount(data.unreadCount ?? data.unread_count ?? 0);
        setError(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : NOTIFICATION_TEXT.loadError);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [accountId, filter]);

  const openNotificationDetail = useCallback(async (item: NotificationItem) => {
    setSelectedNotification(item);
    setIsDetailLoading(true);

    if (!item.isRead) {
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n))
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
      try {
        await apiFetch(`/api/v1/notifications/${item.id}/read`, { method: 'POST' });
      } catch {
        // Giữ trải nghiệm xem chi tiết mượt mà
      }
    }

    try {
      const detailRes = await apiFetch(`/api/v1/notifications/${item.id}`);
      if (detailRes.ok) {
        const detail = normalizeNotification((await detailRes.json()) as RawNotificationDto);
        setSelectedNotification(detail);
        setNotifications((prev) => prev.map((n) => (n.id === detail.id ? detail : n)));
      }
    } catch {
      // Dùng bản ghi hiện có nếu mất mạng tạm thời
    } finally {
      setIsDetailLoading(false);
    }
  }, []);

  const markAllRead = useCallback(async () => {
    try {
      const res = await apiFetch('/api/v1/notifications/read-all', { method: 'POST' });
      if (res.ok) {
        setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
        setUnreadCount(0);
      }
    } catch {
      // ignore
    }
  }, []);

  const handleRealtimeEvent = useCallback(
    (payload: Record<string, unknown>) => {
      const recipientId = payload.recipient_account_id;
      if (typeof recipientId === 'string' && recipientId === accountId) {
        void fetchNotifications();
      }
    },
    [accountId, fetchNotifications]
  );

  return {
    notifications,
    unreadCount,
    total,
    filter,
    setFilter,
    isLoading,
    error,
    selectedNotification,
    isDetailLoading,
    fetchNotifications,
    openNotificationDetail,
    closeDetail: () => setSelectedNotification(null),
    markAllRead,
    handleRealtimeEvent,
  };
}
