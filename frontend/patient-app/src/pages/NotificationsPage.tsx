import { useState, useEffect, useCallback } from 'react';
import { Bell, BellRing, Building2, Check, RefreshCw, Sparkles } from 'lucide-react';
import { vi } from '../i18n/vi';
import { patientApi } from '../services/api';
import type { NotificationItem } from '../types/api';

export function NotificationsPage({
  token,
  onNotificationsRead,
}: {
  token?: string;
  onNotificationsRead?: () => void;
}) {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [markingAllRead, setMarkingAllRead] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchNotifications = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const data = await patientApi.myNotifications(token);
      setNotifications(data);
      onNotificationsRead?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải thông báo');
    } finally {
      setLoading(false);
    }
  }, [token, onNotificationsRead]);

  useEffect(() => {
    void fetchNotifications();
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') {
        void fetchNotifications();
      }
    };
    const intervalId = window.setInterval(refreshWhenVisible, 15000);
    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [fetchNotifications]);

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  async function handleMarkRead(notificationId: string) {
    if (!token) return;
    try {
      await patientApi.markNotificationRead(token, notificationId);
      setNotifications((prev) =>
        prev.map((n) => (n.id === notificationId ? { ...n, is_read: true } : n))
      );
      onNotificationsRead?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể đánh dấu thông báo đã đọc');
    }
  }

  async function handleMarkAllRead() {
    if (!token || unreadCount === 0) return;
    setMarkingAllRead(true);
    setError(null);
    try {
      await patientApi.markAllNotificationsRead(token);
      setNotifications((current) => current.map((notification) => ({ ...notification, is_read: true })));
      onNotificationsRead?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể đánh dấu tất cả thông báo đã đọc');
    } finally {
      setMarkingAllRead(false);
    }
  }

  return (
    <section className="space-y-4">
      <header className="flex items-center justify-between">
        <div>
          <p className="section-eyebrow">{vi.patientPortal}</p>
          <h1 className="page-heading mt-1 flex items-center gap-2">
            {vi.navNotifications}
            {unreadCount > 0 && (
              <span className="rounded-full bg-rose-500 px-2 py-0.5 text-xs font-bold text-white">
                {unreadCount} mới
              </span>
            )}
          </h1>
          <p className="page-subtitle mt-0.5">{vi.notificationsDescription}</p>
        </div>
        <div className="flex items-center gap-2">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => void handleMarkAllRead()}
              disabled={markingAllRead}
              className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-[11px] font-bold text-blue-700 hover:bg-blue-100 disabled:opacity-50"
            >
              {markingAllRead ? 'Đang cập nhật...' : 'Đánh dấu tất cả đã đọc'}
            </button>
          )}
          <button
            type="button"
            onClick={fetchNotifications}
            disabled={loading}
            className="rounded-xl border border-slate-200 p-2 text-slate-500 hover:bg-slate-50 transition"
            title="Làm mới thông báo"
          >
            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </header>

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700">
          {error}
        </div>
      )}

      {loading && notifications.length === 0 ? (
        <div className="surface-card flex min-h-48 items-center justify-center p-7 text-center text-xs text-slate-400">
          Đang tải thông báo...
        </div>
      ) : notifications.length === 0 ? (
        <div className="surface-card flex min-h-64 flex-col items-center justify-center p-7 text-center">
          <span className="grid h-16 w-16 place-items-center rounded-3xl bg-blue-50 text-blue-700">
            <BellRing size={28} aria-hidden="true" />
          </span>
          <h2 className="mt-4 text-base font-extrabold text-slate-900">{vi.notificationsEmptyTitle}</h2>
          <p className="mt-2 max-w-xs text-sm leading-relaxed text-slate-500">{vi.notificationsEmptyDescription}</p>
          <Bell className="mt-5 text-slate-300" size={18} aria-hidden="true" />
        </div>
      ) : (
        <div className="space-y-3">
          {notifications.map((n) => {
            const isCompanyBatch = n.notification_type.startsWith('COMPANY_BATCH_');
            const isCompanyMembershipDecision = n.notification_type.startsWith('COMPANY_MEMBER_');
            const createdDateStr = new Date(n.created_at).toLocaleString('vi-VN', {
              hour: '2-digit',
              minute: '2-digit',
              day: '2-digit',
              month: '2-digit',
              year: 'numeric',
            });

            return (
              <div
                key={n.id}
                className={`relative rounded-2xl border p-4 transition ${
                  n.is_read
                    ? 'border-slate-200 bg-white text-slate-700'
                    : 'border-blue-200 bg-blue-50/40 shadow-xs text-slate-900'
                }`}
              >
                <div className="flex items-start gap-3">
                  <span
                    className={`grid h-10 w-10 shrink-0 place-items-center rounded-2xl ${
                      isCompanyBatch || isCompanyMembershipDecision
                        ? 'bg-blue-100 text-blue-700'
                        : 'bg-emerald-100 text-emerald-700'
                    }`}
                  >
                    {isCompanyBatch || isCompanyMembershipDecision ? <Building2 size={20} /> : <Sparkles size={20} />}
                  </span>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {isCompanyMembershipDecision ? (
                          <span className="rounded-md bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-800">
                            Liên kết doanh nghiệp
                          </span>
                        ) : isCompanyBatch ? (
                          <span className="rounded-md bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-800">
                            Khám sức khỏe đoàn
                          </span>
                        ) : (
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                            Thông báo
                          </span>
                        )}
                        {!n.is_read && (
                          <span className="h-2 w-2 rounded-full bg-rose-500" title="Chưa đọc" />
                        )}
                      </div>
                      <span className="text-[10px] text-slate-400 whitespace-nowrap">
                        {createdDateStr}
                      </span>
                    </div>

                    <p className="text-xs leading-relaxed font-medium">
                      {n.content}
                    </p>

                    <div className="flex items-center justify-end pt-1">
                      {!n.is_read ? (
                        <button
                          type="button"
                          onClick={() => handleMarkRead(n.id)}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:text-blue-800 hover:underline"
                        >
                          <Check size={13} />
                          Đánh dấu đã đọc
                        </button>
                      ) : (
                        <span className="text-[10px] text-slate-400">Đã xem</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
