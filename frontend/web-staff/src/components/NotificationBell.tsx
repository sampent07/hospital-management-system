import React, { useState, useRef, useEffect } from 'react';
import {
  Bell,
  CheckCheck,
  RefreshCw,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  Inbox,
} from 'lucide-react';
import { NotificationItem, NotificationSeverity } from '../types';
import { NOTIFICATION_CATEGORY_LABELS, NOTIFICATION_TEXT } from '../resources/notifications';
import { formatFacilityDateTime } from '../utils/formatTime';

interface NotificationBellProps {
  notifications: NotificationItem[];
  unreadCount: number;
  total: number;
  filter: 'all' | 'unread';
  onFilterChange: (filter: 'all' | 'unread') => void;
  isLoading: boolean;
  error: string | null;
  onRefresh: () => void;
  onMarkAllRead: () => void;
  onSelectNotification: (item: NotificationItem) => void;
}

function SeverityIcon({ severity }: { severity: NotificationSeverity }) {
  if (severity === 'URGENT') {
    return (
      <div className="w-9 h-9 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
        <AlertCircle className="w-4 h-4" />
      </div>
    );
  }
  if (severity === 'WARNING') {
    return (
      <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-600 flex items-center justify-center shrink-0">
        <AlertTriangle className="w-4 h-4" />
      </div>
    );
  }
  if (severity === 'SUCCESS') {
    return (
      <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0">
        <CheckCircle2 className="w-4 h-4" />
      </div>
    );
  }
  return (
    <div className="w-9 h-9 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center shrink-0">
      <Info className="w-4 h-4" />
    </div>
  );
}

export const NotificationBell: React.FC<NotificationBellProps> = ({
  notifications,
  unreadCount,
  total,
  filter,
  onFilterChange,
  isLoading,
  error,
  onRefresh,
  onMarkAllRead,
  onSelectNotification,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label={NOTIFICATION_TEXT.buttonLabel}
        aria-expanded={isOpen}
        title={NOTIFICATION_TEXT.buttonLabel}
        className={`relative w-10 h-10 rounded-xl border flex items-center justify-center transition-all ${
          isOpen
            ? 'bg-primary-50 border-primary-300 text-primary-700 shadow-sm'
            : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-700'
        }`}
      >
        <Bell className="w-5 h-5" />
        {unreadCount > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center shadow-sm ring-2 ring-white">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label={NOTIFICATION_TEXT.panelTitle}
          className="absolute right-0 mt-2 w-96 max-w-[calc(100vw-2rem)] bg-white rounded-2xl border border-slate-200 shadow-2xl z-50 overflow-hidden"
        >
          {/* Header popover */}
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900">{NOTIFICATION_TEXT.panelTitle}</h3>
              {unreadCount > 0 && (
                <span className="text-[11px] font-bold bg-rose-100 text-rose-700 px-2 py-0.5 rounded-full">
                  {unreadCount} {NOTIFICATION_TEXT.unreadSuffix}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={onMarkAllRead}
                  className="text-[11px] font-semibold text-primary-600 hover:text-primary-700 hover:bg-primary-50 px-2 py-1 rounded-lg flex items-center gap-1 transition-colors"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>{NOTIFICATION_TEXT.markAllRead}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onRefresh}
                title={NOTIFICATION_TEXT.refresh}
                aria-label={NOTIFICATION_TEXT.refresh}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* Filter tabs */}
          <div className="px-4 py-2 border-b border-slate-100 flex items-center gap-2 bg-white">
            <button
              type="button"
              onClick={() => onFilterChange('all')}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                filter === 'all'
                  ? 'bg-primary-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {NOTIFICATION_TEXT.filterAll}
            </button>
            <button
              type="button"
              onClick={() => onFilterChange('unread')}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                filter === 'unread'
                  ? 'bg-primary-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {NOTIFICATION_TEXT.filterUnread} ({unreadCount})
            </button>
          </div>

          {/* Body: 4 states (loading, error, empty, data) */}
          <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-100">
            {isLoading && notifications.length === 0 ? (
              <div className="py-12 px-4 text-center text-xs text-slate-500 space-y-2">
                <RefreshCw className="w-5 h-5 animate-spin mx-auto text-primary-600" />
                <p>{NOTIFICATION_TEXT.loading}</p>
              </div>
            ) : error ? (
              <div className="py-10 px-4 text-center space-y-3">
                <AlertCircle className="w-7 h-7 text-rose-500 mx-auto" />
                <p className="text-xs text-rose-700">{error}</p>
                <button
                  type="button"
                  onClick={onRefresh}
                  className="text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200 px-3 py-1.5 rounded-lg hover:bg-rose-100"
                >
                  {NOTIFICATION_TEXT.retry}
                </button>
              </div>
            ) : notifications.length === 0 ? (
              <div className="py-12 px-4 text-center text-slate-400 space-y-2">
                <Inbox className="w-8 h-8 mx-auto text-slate-300" />
                <p className="text-xs">
                  {filter === 'unread' ? NOTIFICATION_TEXT.emptyUnread : NOTIFICATION_TEXT.emptyAll}
                </p>
              </div>
            ) : (
              notifications.map((item) => {
                const categoryLabel =
                  NOTIFICATION_CATEGORY_LABELS[item.notificationType] || item.notificationType;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setIsOpen(false);
                      onSelectNotification(item);
                    }}
                    className={`w-full text-left px-4 py-3 flex items-start gap-3 transition-colors hover:bg-slate-50 ${
                      !item.isRead ? 'bg-blue-50/40' : 'bg-white'
                    }`}
                  >
                    <SeverityIcon severity={item.severity} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <span
                          className={`text-xs leading-snug ${
                            !item.isRead ? 'font-bold text-slate-900' : 'font-semibold text-slate-700'
                          }`}
                        >
                          {item.title}
                        </span>
                        {!item.isRead && (
                          <span
                            className="w-2 h-2 rounded-full bg-primary-600 shrink-0 mt-1.5"
                            title={NOTIFICATION_TEXT.statusUnread}
                          />
                        )}
                      </div>
                      <p className="text-[11px] text-slate-600 mt-1 line-clamp-2 leading-relaxed">
                        {item.content}
                      </p>
                      <div className="mt-2 flex items-center justify-between gap-2 text-[10px]">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-semibold">
                          {categoryLabel}
                        </span>
                        <span className="text-slate-400">
                          {formatFacilityDateTime(item.createdAt)}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Footer */}
          <div className="px-4 py-2 bg-slate-50 border-t border-slate-200 text-[11px] text-slate-500 flex items-center justify-between">
            <span>
              {NOTIFICATION_TEXT.footerSummary} {notifications.length} / {total}
            </span>
            <span className="text-[10px] text-slate-400">Nhấn vào thông báo để xem chi tiết</span>
          </div>
        </div>
      )}
    </div>
  );
};
