import React from 'react';
import {
  X,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  Clock,
  Tag,
  ArrowRight,
  Radio,
} from 'lucide-react';
import { NotificationItem, Role } from '../types';
import {
  CHANNEL_LABELS,
  ENTITY_TYPE_LABELS,
  METADATA_FIELD_LABELS,
  NOTIFICATION_CATEGORY_LABELS,
  NOTIFICATION_TEXT,
  SEVERITY_LABELS,
} from '../resources/notifications';
import { formatDurationMinutes, formatFacilityDateTime } from '../utils/formatTime';

interface NotificationDetailModalProps {
  notification: NotificationItem | null;
  isLoading: boolean;
  userRole: Role;
  onClose: () => void;
  onNavigateTab?: (tab: string, servicePointId?: string) => void;
}

const ROLE_ALLOWED_TABS: Record<Role, string[]> = {
  ADMIN: ['admin-overview'],
  DOCTOR: ['my-service-point', 'reception', 'doctor-consultation', 'appointments', 'authorization'],
  COORDINATOR: ['my-service-point', 'reception', 'appointments', 'authorization'],
  PATIENT: ['journey', 'advisor', 'queues'],
};

function formatMetadataValue(key: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (key === 'estimated_total_duration_seconds' && typeof value === 'number') {
    return formatDurationMinutes(value);
  }
  if ((key === 'appointment_time' || key === 'started_at' || key === 'ended_at' || key === 'accepted_at') && typeof value === 'string') {
    return formatFacilityDateTime(value);
  }
  if (typeof value === 'boolean') {
    if (key === 'approved') return value ? 'Đã phê duyệt' : 'Từ chối';
    return value ? 'Có' : 'Không';
  }
  if (Array.isArray(value)) {
    return value.map((item) => String(item)).join(', ');
  }
  if (typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>)
      .map(([subKey, subVal]) => `${subKey}: ${String(subVal)}`)
      .join(' | ');
  }
  return String(value);
}

export const NotificationDetailModal: React.FC<NotificationDetailModalProps> = ({
  notification,
  isLoading,
  userRole,
  onClose,
  onNavigateTab,
}) => {
  if (!notification) return null;

  const categoryLabel =
    NOTIFICATION_CATEGORY_LABELS[notification.notificationType] || notification.notificationType;
  const severityLabel = SEVERITY_LABELS[notification.severity] || notification.severity;
  const channelLabel = CHANNEL_LABELS[notification.channel] || notification.channel;
  const entityLabel = notification.relatedEntityType
    ? ENTITY_TYPE_LABELS[notification.relatedEntityType] || notification.relatedEntityType
    : null;

  const hiddenMetaKeys = new Set([
    'recommended_tab',
    'visit_id',
    'progress_id',
    'route_id',
    'service_point_id',
    'authorization_id',
    'appointment_id',
    'exam_result_id',
    'conclusion_id',
    'account_id',
    'request_id',
  ]);

  const visibleEntries = Object.entries(notification.metadata || {}).filter(
    ([key, value]) => !hiddenMetaKeys.has(key) && value !== null && value !== undefined && value !== ''
  );

  const recommendedTab =
    typeof notification.metadata?.recommended_tab === 'string'
      ? notification.metadata.recommended_tab
      : null;
  const targetServicePointId =
    typeof notification.metadata?.service_point_id === 'string'
      ? notification.metadata.service_point_id
      : undefined;
  const canNavigate =
    Boolean(onNavigateTab) &&
    Boolean(recommendedTab) &&
    ROLE_ALLOWED_TABS[userRole].includes(recommendedTab as string);

  const severityStyles = {
    URGENT: 'bg-rose-50 border-rose-200 text-rose-800',
    WARNING: 'bg-amber-50 border-amber-200 text-amber-800',
    SUCCESS: 'bg-emerald-50 border-emerald-200 text-emerald-800',
    INFO: 'bg-blue-50 border-blue-200 text-blue-800',
  }[notification.severity];

  const SeverityIcon =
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
        aria-label={NOTIFICATION_TEXT.detailTitle}
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold text-slate-900">{NOTIFICATION_TEXT.detailTitle}</span>
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">
              {categoryLabel}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={NOTIFICATION_TEXT.close}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
          {/* Severity & Content Banner */}
          <div className={`p-4 rounded-xl border ${severityStyles} flex items-start gap-3`}>
            <SeverityIcon className="w-5 h-5 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <div className="flex items-center flex-wrap gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider">
                  {severityLabel}
                </span>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/80 font-semibold">
                  {notification.isRead ? NOTIFICATION_TEXT.statusRead : NOTIFICATION_TEXT.statusUnread}
                </span>
              </div>
              <h4 className="text-base font-bold text-slate-900 mt-1">{notification.title}</h4>
              <p className="text-sm text-slate-700 mt-1.5 leading-relaxed">{notification.content}</p>
            </div>
          </div>

          {/* Timing & Delivery Metadata */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-2.5">
              <Clock className="w-4 h-4 text-slate-500 shrink-0" />
              <div>
                <div className="text-[11px] text-slate-500">{NOTIFICATION_TEXT.sentAtLabel}</div>
                <div className="font-semibold text-slate-800">
                  {formatFacilityDateTime(notification.createdAt)}
                </div>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-2.5">
              <Radio className="w-4 h-4 text-slate-500 shrink-0" />
              <div>
                <div className="text-[11px] text-slate-500">{NOTIFICATION_TEXT.channelLabel}</div>
                <div className="font-semibold text-slate-800">{channelLabel}</div>
              </div>
            </div>

            {notification.readAt && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <div>
                  <div className="text-[11px] text-slate-500">{NOTIFICATION_TEXT.readAtLabel}</div>
                  <div className="font-semibold text-slate-800">
                    {formatFacilityDateTime(notification.readAt)}
                  </div>
                </div>
              </div>
            )}

            {entityLabel && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-2.5">
                <Tag className="w-4 h-4 text-slate-500 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-500">{NOTIFICATION_TEXT.entityLabel}</div>
                  <div className="font-semibold text-slate-800 truncate">
                    {entityLabel}
                    {notification.relatedEntityId ? ` (${notification.relatedEntityId})` : ''}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Related Details Grid */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h5 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                {NOTIFICATION_TEXT.relatedSectionTitle}
              </h5>
              {isLoading && (
                <span className="text-[11px] text-primary-600">{NOTIFICATION_TEXT.detailLoading}</span>
              )}
            </div>

            {visibleEntries.length === 0 ? (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500">
                {NOTIFICATION_TEXT.noRelatedMetadata}
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
                {visibleEntries.map(([key, value]) => (
                  <div
                    key={key}
                    className="px-4 py-2.5 bg-white flex flex-col sm:flex-row sm:items-start sm:justify-between gap-1 text-xs"
                  >
                    <span className="text-slate-500 font-medium shrink-0">
                      {METADATA_FIELD_LABELS[key] || key}
                    </span>
                    <span className="font-semibold text-slate-800 sm:text-right break-words">
                      {formatMetadataValue(key, value)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
          {canNavigate && recommendedTab && (
            <button
              type="button"
              onClick={() => {
                onNavigateTab?.(recommendedTab, targetServicePointId);
                onClose();
              }}
              className="px-4 py-2 rounded-xl bg-primary-600 hover:bg-primary-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors"
            >
              <span>{NOTIFICATION_TEXT.navigateAction}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-semibold transition-colors"
          >
            {NOTIFICATION_TEXT.close}
          </button>
        </div>
      </div>
    </div>
  );
};
