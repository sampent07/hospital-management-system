import React from 'react';
import {
  X,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  Clock,
  ArrowRight,
  Radio,
} from 'lucide-react';
import { NotificationItem } from '../types';
import {
  PATIENT_METADATA_LABELS,
  PATIENT_NOTIFICATION_CATEGORIES,
  PATIENT_NOTIFICATION_TEXT,
} from '../resources/notifications';
import { formatDurationMinutes, formatFacilityDateTime } from '../utils/formatTime';

interface NotificationDetailModalProps {
  notification: NotificationItem | null;
  onClose: () => void;
  onNavigateTab?: (tab: 'journey' | 'advisor' | 'queues') => void;
}

function formatMetaValue(key: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (key === 'estimated_total_duration_seconds' && typeof value === 'number') {
    return formatDurationMinutes(value);
  }
  if (Array.isArray(value)) return value.map((item) => String(item)).join(', ');
  if (typeof value === 'boolean') return value ? 'Có' : 'Không';
  return String(value);
}

export const NotificationDetailModal: React.FC<NotificationDetailModalProps> = ({
  notification,
  onClose,
  onNavigateTab,
}) => {
  if (!notification) return null;

  const categoryLabel =
    PATIENT_NOTIFICATION_CATEGORIES[notification.notificationType] || notification.notificationType;

  const hiddenKeys = new Set(['recommended_tab', 'visit_id', 'progress_id', 'route_id']);
  const entries = Object.entries(notification.metadata || {}).filter(
    ([key, value]) => !hiddenKeys.has(key) && value !== null && value !== undefined && value !== ''
  );

  const recommendedTab = notification.metadata?.recommended_tab;
  const targetTab =
    recommendedTab === 'journey' || recommendedTab === 'advisor' || recommendedTab === 'queues'
      ? recommendedTab
      : null;

  const bannerStyle = {
    URGENT: 'bg-rose-50 border-rose-200 text-rose-800',
    WARNING: 'bg-amber-50 border-amber-200 text-amber-800',
    SUCCESS: 'bg-emerald-50 border-emerald-200 text-emerald-800',
    INFO: 'bg-blue-50 border-blue-200 text-blue-800',
  }[notification.severity];

  const Icon =
    notification.severity === 'URGENT'
      ? AlertCircle
      : notification.severity === 'WARNING'
      ? AlertTriangle
      : notification.severity === 'SUCCESS'
      ? CheckCircle2
      : Info;

  return (
    <div
      className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={PATIENT_NOTIFICATION_TEXT.detailTitle}
        className="bg-white rounded-3xl border-2 border-blue-200 shadow-2xl w-full max-w-lg overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-sm font-extrabold text-slate-900">
              {PATIENT_NOTIFICATION_TEXT.detailTitle}
            </span>
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-700">
              {categoryLabel}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={PATIENT_NOTIFICATION_TEXT.close}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/70"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
          <div className={`p-4 rounded-2xl border ${bannerStyle} flex items-start gap-3`}>
            <Icon className="w-5 h-5 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <h4 className="text-base font-extrabold text-slate-900">{notification.title}</h4>
              <p className="text-sm text-slate-700 mt-1.5 leading-relaxed">{notification.content}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 flex items-center gap-2.5">
              <Clock className="w-4 h-4 text-slate-500 shrink-0" />
              <div>
                <div className="text-[11px] text-slate-500">{PATIENT_NOTIFICATION_TEXT.sentAtLabel}</div>
                <div className="font-bold text-slate-800">
                  {formatFacilityDateTime(notification.createdAt)}
                </div>
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 flex items-center gap-2.5">
              <Radio className="w-4 h-4 text-slate-500 shrink-0" />
              <div>
                <div className="text-[11px] text-slate-500">{PATIENT_NOTIFICATION_TEXT.channelLabel}</div>
                <div className="font-bold text-slate-800">{notification.channel}</div>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <h5 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              {PATIENT_NOTIFICATION_TEXT.relatedSectionTitle}
            </h5>
            {entries.length === 0 ? (
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-500">
                {PATIENT_NOTIFICATION_TEXT.noRelatedMetadata}
              </div>
            ) : (
              <div className="rounded-2xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
                {entries.map(([key, value]) => (
                  <div
                    key={key}
                    className="px-4 py-2.5 bg-white flex flex-col sm:flex-row sm:items-start sm:justify-between gap-1 text-xs"
                  >
                    <span className="text-slate-500 font-medium shrink-0">
                      {PATIENT_METADATA_LABELS[key] || key}
                    </span>
                    <span className="font-bold text-slate-800 sm:text-right break-words">
                      {formatMetaValue(key, value)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
          {targetTab && onNavigateTab && (
            <button
              type="button"
              onClick={() => {
                onNavigateTab(targetTab);
                onClose();
              }}
              className="px-4 py-2 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5"
            >
              <span>{PATIENT_NOTIFICATION_TEXT.navigateAction}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-2xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-bold"
          >
            {PATIENT_NOTIFICATION_TEXT.close}
          </button>
        </div>
      </div>
    </div>
  );
};
