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
  LogIn,
  LogOut,
} from 'lucide-react';
import { NotificationItem, NotificationSeverity } from '../types';
import {
  PATIENT_NOTIFICATION_CATEGORIES,
  PATIENT_NOTIFICATION_TEXT,
} from '../resources/notifications';
import { formatFacilityDateTime } from '../utils/formatTime';

interface NotificationBellProps {
  isSynced: boolean;
  notifications: NotificationItem[];
  totalCount: number;
  unreadCount: number;
  filter: 'all' | 'unread';
  onFilterChange: (filter: 'all' | 'unread') => void;
  isLoading: boolean;
  error: string | null;
  onRefresh: () => void;
  onMarkAllRead: () => void;
  onSelectNotification: (item: NotificationItem) => void;
  onOpenLogin: () => void;
  onSignOut: () => void;
}

function SeverityBadgeIcon({ severity }: { severity: NotificationSeverity }) {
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
  isSynced,
  notifications,
  totalCount,
  unreadCount,
  filter,
  onFilterChange,
  isLoading,
  error,
  onRefresh,
  onMarkAllRead,
  onSelectNotification,
  onOpenLogin,
  onSignOut,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [isOpen]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label={PATIENT_NOTIFICATION_TEXT.buttonLabel}
        aria-expanded={isOpen}
        title={PATIENT_NOTIFICATION_TEXT.buttonLabel}
        className={`relative w-10 h-10 rounded-2xl border flex items-center justify-center transition-all ${
          isOpen
            ? 'bg-blue-600 border-blue-600 text-white shadow-md'
            : 'bg-slate-100 hover:bg-blue-50 border-slate-200 text-slate-700 hover:text-blue-700'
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
          aria-label={PATIENT_NOTIFICATION_TEXT.panelTitle}
          className="absolute right-0 mt-2 w-96 max-w-[calc(100vw-2rem)] bg-white rounded-3xl border-2 border-blue-200 shadow-2xl z-50 overflow-hidden"
        >
          {/* Header */}
          <div className="px-4 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-extrabold text-slate-900">
                {PATIENT_NOTIFICATION_TEXT.panelTitle}
              </h3>
              {unreadCount > 0 && (
                <span className="text-[10px] font-bold bg-rose-100 text-rose-700 px-2 py-0.5 rounded-full">
                  {unreadCount} {PATIENT_NOTIFICATION_TEXT.unreadSuffix}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={onMarkAllRead}
                  className="text-[11px] font-bold text-blue-600 hover:bg-blue-50 px-2 py-1 rounded-xl flex items-center gap-1"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>{PATIENT_NOTIFICATION_TEXT.markAllRead}</span>
                </button>
              )}
              {isSynced && (
                <button
                  type="button"
                  onClick={onRefresh}
                  title={PATIENT_NOTIFICATION_TEXT.refresh}
                  className="p-1.5 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-200/70"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                </button>
              )}
            </div>
          </div>

          {/* Filter + Account Sync Status */}
          <div className="px-4 py-2 border-b border-slate-100 flex items-center justify-between gap-2 bg-white">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onFilterChange('all')}
                className={`px-3 py-1 rounded-xl text-xs font-bold transition-colors ${
                  filter === 'all'
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {PATIENT_NOTIFICATION_TEXT.filterAll} ({totalCount})
              </button>
              <button
                type="button"
                onClick={() => onFilterChange('unread')}
                className={`px-3 py-1 rounded-xl text-xs font-bold transition-colors ${
                  filter === 'unread'
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {PATIENT_NOTIFICATION_TEXT.filterUnread} ({unreadCount})
              </button>
            </div>

            {isSynced ? (
              <button
                type="button"
                onClick={onSignOut}
                className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-1 rounded-xl flex items-center gap-1 hover:bg-emerald-100"
              >
                <LogOut className="w-3 h-3" />
                <span>{PATIENT_NOTIFICATION_TEXT.disconnectAccount}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  onOpenLogin();
                }}
                className="text-[10px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-1 rounded-xl flex items-center gap-1 hover:bg-blue-100"
              >
                <LogIn className="w-3 h-3" />
                <span>{PATIENT_NOTIFICATION_TEXT.connectAccount}</span>
              </button>
            )}
          </div>

          {/* List Body */}
          <div className="max-h-[400px] overflow-y-auto divide-y divide-slate-100">
            {isLoading && notifications.length === 0 ? (
              <div className="py-12 px-4 text-center text-xs text-slate-500 space-y-2">
                <RefreshCw className="w-5 h-5 animate-spin mx-auto text-blue-600" />
                <p>{PATIENT_NOTIFICATION_TEXT.loading}</p>
              </div>
            ) : error ? (
              <div className="py-10 px-4 text-center space-y-3">
                <AlertCircle className="w-7 h-7 text-rose-500 mx-auto" />
                <p className="text-xs text-rose-700">{error}</p>
                <button
                  type="button"
                  onClick={onRefresh}
                  className="text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200 px-3 py-1.5 rounded-xl"
                >
                  {PATIENT_NOTIFICATION_TEXT.retry}
                </button>
              </div>
            ) : notifications.length === 0 ? (
              <div className="py-12 px-4 text-center text-slate-400 space-y-2">
                <Inbox className="w-8 h-8 mx-auto text-slate-300" />
                <p className="text-xs">
                  {filter === 'unread'
                    ? PATIENT_NOTIFICATION_TEXT.emptyUnread
                    : PATIENT_NOTIFICATION_TEXT.emptyAll}
                </p>
              </div>
            ) : (
              notifications.map((item) => {
                const categoryLabel =
                  PATIENT_NOTIFICATION_CATEGORIES[item.notificationType] || item.notificationType;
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
                    <SeverityBadgeIcon severity={item.severity} />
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
                          <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0 mt-1.5" />
                        )}
                      </div>
                      <p className="text-[11px] text-slate-600 mt-1 line-clamp-2 leading-relaxed">
                        {item.content}
                      </p>
                      <div className="mt-2 flex items-center justify-between gap-2 text-[10px]">
                        <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-600 font-semibold">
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
        </div>
      )}
    </div>
  );
};
