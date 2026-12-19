import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  Map as MapIcon,
  MapPin,
  QrCode,
  RotateCw,
} from 'lucide-react';
import { EmptyState, ErrorState, LoadingState } from '../components/PageState';
import { FeedbackModal } from '../components/FeedbackModal';
import { QrScanner } from '../components/QrScanner';
import { usePatientWebSocket } from '../hooks/usePatientWebSocket';
import { vi } from '../i18n/vi';
import { ApiError, patientApi } from '../services/api';
import type { PatientRoute, PatientVisit, VisitProgress } from '../types/api';
import { formatFacilityDateTime } from '../utils/facilityTime';
import { formatDurationMinutes } from '../utils/formatTime';
import { findNodeByServicePointCode, resolveServicePointCode } from '../utils/mapRouting';
import { HospitalMapFullscreenModal } from './HospitalMapPage';
import { PageTitle } from './ProfilePage';

export function JourneyPage({
  token,
  facilityTimezone,
  selectedVisitId,
  onSelectVisit,
  onOpenMap,
}: {
  token: string;
  facilityTimezone: string;
  selectedVisitId: string | null;
  onSelectVisit: (visitId: string) => void;
  onOpenMap: (servicePointCode?: string) => void;
}) {
  const [visits, setVisits] = useState<PatientVisit[]>([]);
  const [route, setRoute] = useState<PatientRoute | null>(null);
  const [proposedRoute, setProposedRoute] = useState<PatientRoute | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [mapModalRoute, setMapModalRoute] = useState<{ fromNodeId: string; toNodeId: string } | null>(
    null,
  );
  const [offRouteWarningTarget, setOffRouteWarningTarget] = useState<{
    stepIndex: number;
    targetSpCode?: string;
  } | null>(null);
  const loadInFlightRef = useRef<Promise<void> | null>(null);

  const loadVisits = useCallback(async () => {
    const result = await patientApi.visits(token);
    setVisits(result);
    const current = result.find((visit) => visit.id === selectedVisitId) ?? result[0];
    if (current && current.id !== selectedVisitId) onSelectVisit(current.id);
    return current?.id ?? null;
  }, [onSelectVisit, selectedVisitId, token]);

  const load = useCallback(() => {
    if (loadInFlightRef.current) return loadInFlightRef.current;
    const task = (async () => {
      setError(null);
      try {
        const visitId = await loadVisits();
        if (!visitId) {
          setRoute(null);
          setProposedRoute(null);
          return;
        }
        try {
          setRoute(await patientApi.route(token, visitId));
        } catch (reason) {
          if (reason instanceof ApiError && reason.status === 404) {
            setRoute(await patientApi.startRoute(token, visitId));
          } else {
            throw reason;
          }
        }
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : vi.networkIssue);
      } finally {
        setLoading(false);
        loadInFlightRef.current = null;
      }
    })();
    loadInFlightRef.current = task;
    return task;
  }, [loadVisits, token]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  const selectedVisit = visits.find((visit) => visit.id === selectedVisitId) ?? visits[0] ?? null;
  const refreshRealtime = useCallback(() => {
    void load();
  }, [load]);
  const { isConnected } = usePatientWebSocket(token, selectedVisit?.id ?? null, refreshRealtime);

  async function recalculate() {
    if (!selectedVisit) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await patientApi.recalculateRoute(token, selectedVisit.id);
      if (result.is_better && result.id !== route?.id) setProposedRoute(result);
      else setNotice(result.message ?? vi.routeRecalculated);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : vi.networkIssue);
    } finally {
      setBusy(false);
    }
  }

  async function decide(decision: 'ACCEPTED_NEW' | 'KEPT_EXISTING') {
    if (!proposedRoute) return;
    setBusy(true);
    setError(null);
    try {
      await patientApi.decideRoute(token, proposedRoute.id, decision);
      setProposedRoute(null);
      setNotice(decision === 'ACCEPTED_NEW' ? vi.routeAccepted : vi.routeKept);
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : vi.networkIssue);
    } finally {
      setBusy(false);
    }
  }

  const orderedRouteProgress = route?.steps
    .map((s) => selectedVisit?.progress_items.find((p) => p.id === s.visit_progress_id))
    .find(
      (p) =>
        p &&
        (p.status === 'IN_PROGRESS' || (p.status === 'WAITING' && !p.patient_arrived_at)),
    );

  const currentServiceItem = selectedVisit
    ? orderedRouteProgress ??
      selectedVisit.progress_items.find((p) => p.status === 'IN_PROGRESS') ??
      selectedVisit.progress_items.find((p) => p.status === 'WAITING' && !p.patient_arrived_at) ??
      selectedVisit.progress_items.find((p) => p.status === 'WAITING') ??
      selectedVisit.progress_items.find((p) => p.status === 'NOT_STARTED') ??
      selectedVisit.progress_items[0] ??
      null
    : null;

  const currentStepInfo = currentServiceItem
    ? route?.steps.find((s) => s.visit_progress_id === currentServiceItem.id)
    : undefined;
  const currentStepIndex = currentStepInfo
    ? route?.steps.findIndex((s) => s.id === currentStepInfo.id) ?? -1
    : -1;
  const currentMapCode = currentServiceItem
    ? resolveServicePointCode(
        currentServiceItem.service_point_name,
        currentStepInfo?.room_number,
      )
    : undefined;

  function openSequentialMapModal(stepIndex: number, targetSpCode?: string) {
    // Ưu tiên lấy bước gần nhất trước đó mà bệnh nhân thực sự đã đến/khám (hữu ích khi bệnh nhân nhảy cóc thứ tự)
    let fromStep = stepIndex > 0 ? route?.steps[stepIndex - 1] : undefined;
    if (route && selectedVisit && stepIndex > 0) {
      let arrivedStep = undefined;
      for (let idx = stepIndex - 1; idx >= 0; idx -= 1) {
        const candidate = route.steps[idx];
        const candidateProgress = selectedVisit.progress_items.find(
          (item) => item.id === candidate.visit_progress_id,
        );
        if (
          candidateProgress &&
          (candidateProgress.patient_arrived_at ||
            candidateProgress.status === 'IN_PROGRESS' ||
            candidateProgress.status === 'COMPLETED')
        ) {
          arrivedStep = candidate;
          break;
        }
      }
      fromStep = arrivedStep;
    }

    const fromCode = fromStep
      ? resolveServicePointCode(fromStep.service_point_name, fromStep.room_number) ?? 'SP-REC'
      : 'SP-REC';
    const fromNode = findNodeByServicePointCode(fromCode);
    const toNode = findNodeByServicePointCode(targetSpCode);
    setMapModalRoute({
      fromNodeId: fromNode?.id ?? 'NODE-SP-REC',
      toNodeId: toNode?.id ?? fromNode?.id ?? 'NODE-SP-REC',
    });
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageTitle title={vi.progress} subtitle={vi.routeSubtitle} />
        <span
          className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-bold ${
            isConnected ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'
          }`}
        >
          {isConnected ? vi.connected : vi.disconnected}
        </span>
      </div>

      {loading ? (
        <LoadingState />
      ) : error && visits.length === 0 ? (
        <ErrorState
          message={error}
          onRetry={() => {
            setLoading(true);
            void load();
          }}
        />
      ) : visits.length === 0 ? (
        <EmptyState message={vi.noVisits} />
      ) : (
        <>
          {visits.length > 1 && (
            <label className="block text-sm font-semibold text-slate-700">
              {vi.selectVisit}
              <select
                value={selectedVisit?.id ?? ''}
                onChange={(event) => onSelectVisit(event.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-3"
              >
                {visits.map((visit) => (
                  <option key={visit.id} value={visit.id}>
                    {visit.visit_code} · {formatFacilityDateTime(visit.check_in_at, facilityTimezone)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <FeedbackModal
            error={error}
            notice={notice}
            onClearError={() => setError(null)}
            onClearNotice={() => setNotice(null)}
          />

          <div className="home-hero space-y-3">
            <div className="flex items-center justify-between">
              <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-bold">
                {selectedVisit?.visit_code}
              </span>
              <span className="text-xs">{vi.queueNumber} #{selectedVisit?.queue_number}</span>
            </div>

            {currentServiceItem && (
              <div className="rounded-2xl bg-white/15 p-3.5 space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-blue-100">
                  {vi.currentServiceTitle}
                </p>
                <p className="text-lg font-black text-white">
                  {currentServiceItem.service_name ?? vi.serviceNameFallback}
                </p>
                <p className="flex items-center gap-1.5 text-xs text-blue-100">
                  <MapPin size={14} />
                  <span>
                    {currentServiceItem.service_point_name ?? vi.servicePointFallback}
                    {currentStepInfo?.room_number ? ` (${currentStepInfo.room_number})` : ''}
                  </span>
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-bold text-white">
                    {formatProgressStatus(currentServiceItem)}
                  </span>
                  <button
                    type="button"
                    onClick={() => openSequentialMapModal(currentStepIndex >= 0 ? currentStepIndex : 0, currentMapCode)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-extrabold text-blue-800 hover:bg-blue-50"
                  >
                    <MapIcon size={14} />
                    {vi.currentServiceOpenMapBtn}
                  </button>
                </div>
              </div>
            )}

            <div>
              <p className="text-sm text-blue-100">{vi.estimatedTotal}</p>
              <p className="text-3xl font-black">
                {route ? formatDurationMinutes(route.estimated_total_duration_seconds) : '—'}
              </p>
              {route && (
                <p className="mt-1 text-xs text-blue-100">
                  {vi.routeSource}:{' '}
                  {route.suggestion_source === 'AI_RL' ? vi.aiSuggestion : vi.fallbackSuggestion} ·{' '}
                  {vi.estimated} · {vi.currentServiceEstimateNote}
                </p>
              )}
            </div>
          </div>

          {route && (
            <button
              onClick={() => void recalculate()}
              disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-blue-200 bg-white px-4 py-3 text-sm font-bold text-blue-800 disabled:opacity-60"
            >
              <RotateCw size={17} className={busy ? 'animate-spin' : ''} />
              {busy ? vi.loading : vi.recalculate}
            </button>
          )}
          {proposedRoute && (
            <section className="rounded-3xl border-2 border-blue-300 bg-blue-50 p-4">
              <h3 className="font-extrabold text-blue-950">{vi.routeSuggestion}</h3>
              <p className="mt-1 text-sm text-blue-900">
                {vi.estimated}: {formatDurationMinutes(proposedRoute.estimated_total_duration_seconds)}
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  disabled={busy}
                  onClick={() => void decide('ACCEPTED_NEW')}
                  className="rounded-xl bg-blue-700 px-3 py-3 text-sm font-bold text-white"
                >
                  {vi.acceptRoute}
                </button>
                <button
                  disabled={busy}
                  onClick={() => void decide('KEPT_EXISTING')}
                  className="rounded-xl border border-blue-300 bg-white px-3 py-3 text-sm font-bold text-blue-900"
                >
                  {vi.keepRoute}
                </button>
              </div>
            </section>
          )}

          {route && route.steps.length > 0 ? (
            <section className="surface-card p-5">
              <h3 className="mb-4 font-extrabold text-slate-900">{vi.suggestedOrder}</h3>
              <ol className="space-y-3">
                {(() => {
                  const nextDestinationIndex = route.steps.findIndex((s) => {
                    const p = selectedVisit?.progress_items.find(
                      (item) => item.id === s.visit_progress_id,
                    );
                    return (
                      p &&
                      (p.status === 'WAITING' || p.status === 'NOT_STARTED') &&
                      !p.patient_arrived_at
                    );
                  });
                  const nextDestinationProgressId =
                    nextDestinationIndex >= 0
                      ? route.steps[nextDestinationIndex]?.visit_progress_id
                      : undefined;

                  return route.steps.map((step, index) => {
                    const progress = selectedVisit?.progress_items.find(
                      (p) => p.id === step.visit_progress_id,
                    );
                    const isNextDestination =
                      Boolean(progress) && step.visit_progress_id === nextDestinationProgressId;
                    const spCode = resolveServicePointCode(step.service_point_name, step.room_number);
                    const isOutOfRouteOrder =
                      nextDestinationIndex >= 0 && index > nextDestinationIndex;
                    return (
                      <RouteStepRow
                        key={step.id}
                        step={step}
                        progress={progress}
                        isNextDestination={isNextDestination}
                        token={token}
                        onArrival={loadVisits}
                        onOpenStepMap={() => {
                          if (isOutOfRouteOrder) {
                            setOffRouteWarningTarget({ stepIndex: index, targetSpCode: spCode });
                            return;
                          }
                          openSequentialMapModal(index, spCode);
                        }}
                      />
                    );
                  });
                })()}
              </ol>
            </section>
          ) : (
            selectedVisit &&
            selectedVisit.progress_items.length > 0 && (
              <section className="surface-card p-5">
                <h3 className="mb-4 font-extrabold text-slate-900">{vi.allServices}</h3>
                <div className="space-y-3">
                  {selectedVisit.progress_items.map((item) => (
                    <ProgressCard
                      key={item.id}
                      item={item}
                      token={token}
                      onArrival={loadVisits}
                      onOpenMap={onOpenMap}
                    />
                  ))}
                </div>
              </section>
            )
          )}
        </>
      )}
      <HospitalMapFullscreenModal
        isOpen={Boolean(mapModalRoute)}
        fromNodeId={mapModalRoute?.fromNodeId ?? 'NODE-SP-REC'}
        toNodeId={mapModalRoute?.toNodeId ?? 'NODE-SP-REC'}
        onClose={() => setMapModalRoute(null)}
      />

      {offRouteWarningTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="off-route-warning-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-amber-200 bg-white p-5 shadow-2xl">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700">
                <AlertTriangle size={20} />
              </span>
              <div className="space-y-1.5">
                <h3
                  id="off-route-warning-title"
                  className="text-base font-extrabold text-slate-900"
                >
                  {vi.journeyOffRouteTitle}
                </h3>
                <p className="text-sm leading-relaxed text-slate-600">
                  {vi.journeyOffRouteMessage}
                </p>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setOffRouteWarningTarget(null)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-700 transition hover:bg-slate-50"
              >
                {vi.journeyOffRouteCancelBtn}
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = offRouteWarningTarget;
                  setOffRouteWarningTarget(null);
                  openSequentialMapModal(target.stepIndex, target.targetSpCode);
                }}
                className="rounded-xl bg-amber-600 px-4 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-amber-700"
              >
                {vi.journeyOffRouteContinueBtn}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function formatProgressStatus(item: VisitProgress): string {
  const labels: Record<VisitProgress['status'], string> = {
    NOT_STARTED: vi.notStarted,
    WAITING: vi.waitingStatus,
    IN_PROGRESS: vi.inProgressStatus,
    COMPLETED: vi.completed,
    CANCELLED: vi.cancelled,
  };
  if (item.status === 'WAITING' && item.patient_arrived_at) {
    return vi.arrivedAtRoom;
  }
  return labels[item.status];
}

function getRouteStepStatusBadge(
  progress: VisitProgress | undefined,
  isNextDestination: boolean,
): { label: string; className: string } | null {
  if (!progress) return null;
  if (progress.status === 'COMPLETED') {
    return {
      label: vi.completed,
      className: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    };
  }
  if (progress.status === 'IN_PROGRESS') {
    return {
      label: vi.inProgressStatus,
      className: 'border-indigo-200 bg-indigo-50 text-indigo-800',
    };
  }
  if (progress.status === 'CANCELLED') {
    return {
      label: vi.cancelled,
      className: 'border-rose-200 bg-rose-50 text-rose-700',
    };
  }
  if (progress.status === 'WAITING' && progress.patient_arrived_at) {
    return {
      label: vi.journeyStepStatusArrived,
      className: 'border-emerald-200 bg-emerald-100 text-emerald-800',
    };
  }
  if (isNextDestination) {
    return {
      label: vi.journeyStepStatusNext,
      className: 'border-blue-200 bg-blue-100 text-blue-800',
    };
  }
  return {
    label: vi.journeyStepStatusWaiting,
    className: 'border-slate-200 bg-slate-100 text-slate-600',
  };
}

function RouteStepRow({
  step,
  progress,
  isNextDestination,
  token,
  onArrival,
  onOpenStepMap,
}: {
  step: PatientRoute['steps'][number];
  progress: VisitProgress | undefined;
  isNextDestination: boolean;
  token: string;
  onArrival: () => Promise<string | null>;
  onOpenStepMap: () => void;
}) {
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleArrivalSubmit = useCallback(
    async (proof: { qr_payload: string } | { demo_confirm: true }) => {
      if (!progress) return;
      setScanning(false);
      setBusy(true);
      setError('');
      try {
        await patientApi.confirmArrival(token, progress.visit_id, progress.id, proof);
        await onArrival();
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : vi.networkIssue);
      } finally {
        setBusy(false);
      }
    },
    [onArrival, progress, token],
  );

  const isDone = progress?.status === 'COMPLETED';
  const canConfirmArrival = Boolean(
    progress && progress.status === 'WAITING' && !progress.patient_arrived_at,
  );
  const statusBadge = getRouteStepStatusBadge(progress, isNextDestination);

  return (
    <li
      className={`flex items-start gap-3 rounded-2xl border p-3.5 transition ${
        isNextDestination
          ? 'border-blue-200 bg-blue-50/40'
          : 'border-slate-100 bg-slate-50/70'
      }`}
    >
      <span
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-black ${
          isDone ? 'bg-emerald-100 text-emerald-700' : 'bg-blue-100 text-blue-800'
        }`}
      >
        {isDone ? <CheckCircle2 size={16} /> : step.step_order}
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="font-bold text-slate-900">{step.service_name}</p>
            <p className="mt-1 flex items-center gap-1 text-xs text-slate-600">
              <MapPin size={13} />
              {step.service_point_name} · {step.room_number}
            </p>
            <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
              <Clock3 size={13} />
              {vi.estimatedWait}: {formatDurationMinutes(step.estimated_wait_seconds)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {statusBadge && (
              <span
                className={`inline-flex items-center rounded-xl border px-2.5 py-1.5 text-xs font-bold ${statusBadge.className}`}
              >
                {statusBadge.label}
              </span>
            )}
            <button
              type="button"
              onClick={onOpenStepMap}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-blue-200 bg-white px-2.5 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-50"
            >
              <MapIcon size={13} />
              {vi.journeyStepMapBtn}
            </button>
          </div>
        </div>

        {canConfirmArrival && (
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setError('');
                setScanning(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-50"
            >
              <QrCode size={13} />
              {vi.journeyStepScanBtn}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleArrivalSubmit({ demo_confirm: true })}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-50"
            >
              <CheckCircle2 size={13} />
              {busy ? vi.loading : vi.journeyStepConfirmArrivalBtn}
            </button>
          </div>
        )}

        <FeedbackModal error={error || null} onClearError={() => setError('')} />

        {scanning && (
          <QrScanner
            title={vi.journeyStepScanBtn}
            note={vi.qrOnlyRuleNote}
            onScan={(value) => {
              void handleArrivalSubmit({ qr_payload: value.trim() });
            }}
            onClose={() => setScanning(false)}
          />
        )}
      </div>
    </li>
  );
}

function ProgressCard({
  item,
  roomNumber,
  token,
  onArrival,
  onOpenMap,
}: {
  item: VisitProgress;
  roomNumber?: string | null;
  token: string;
  onArrival: () => Promise<string | null>;
  onOpenMap: (servicePointCode?: string) => void;
}) {
  const isDone = item.status === 'COMPLETED';
  const isWaiting = item.status === 'WAITING';
  const spCode = resolveServicePointCode(item.service_point_name, roomNumber);
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-slate-100 p-3">
      <span
        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
          isDone ? 'bg-emerald-100 text-emerald-700' : 'bg-blue-100 text-blue-800'
        }`}
      >
        {isDone ? <CheckCircle2 size={17} /> : <Clock3 size={16} />}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="font-bold text-slate-900">{item.service_name ?? vi.serviceNameFallback}</p>
            <p className="mt-1 text-xs text-slate-600">
              {item.service_point_name ?? vi.servicePointFallback}
              {roomNumber ? ` · ${roomNumber}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenMap(spCode)}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-blue-700 hover:bg-blue-50"
          >
            <MapIcon size={12} />
            {vi.journeyStepMapBtn}
          </button>
        </div>
        <span className="mt-2 inline-block rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700">
          {formatProgressStatus(item)}
        </span>
        {isWaiting && !item.patient_arrived_at && (
          <RoomArrivalQrForm item={item} token={token} onArrival={onArrival} />
        )}
      </div>
    </div>
  );
}

function RoomArrivalQrForm({
  item,
  token,
  onArrival,
}: {
  item: VisitProgress;
  token: string;
  onArrival: () => Promise<string | null>;
}) {
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleArrivalSubmit = useCallback(
    async (proof: { qr_payload: string } | { demo_confirm: true }) => {
      setScanning(false);
      setBusy(true);
      setError('');
      try {
        await patientApi.confirmArrival(token, item.visit_id, item.id, proof);
        await onArrival();
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : vi.networkIssue);
      } finally {
        setBusy(false);
      }
    },
    [item.id, item.visit_id, onArrival, token],
  );

  return (
    <div className="mt-2 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-50"
          disabled={busy}
          onClick={() => {
            setError('');
            setScanning(true);
          }}
        >
          <QrCode size={13} />
          {vi.journeyStepScanBtn}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleArrivalSubmit({ demo_confirm: true })}
          className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-50"
        >
          <CheckCircle2 size={13} />
          {busy ? vi.loading : vi.journeyStepConfirmArrivalBtn}
        </button>
      </div>
      <FeedbackModal error={error || null} onClearError={() => setError('')} />
      {scanning && (
        <QrScanner
          title={vi.journeyStepScanBtn}
          note={vi.qrOnlyRuleNote}
          onScan={(value) => {
            void handleArrivalSubmit({ qr_payload: value.trim() });
          }}
          onClose={() => setScanning(false)}
        />
      )}
    </div>
  );
}
