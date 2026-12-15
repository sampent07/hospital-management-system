import React, { useEffect, useState } from 'react';
import { Play, CheckCircle2, RotateCcw, Clock, Award, ShieldAlert, HeartPulse, XCircle } from 'lucide-react';
import { ExamService, ServicePointQueueSummary, QueuePatient } from '../types';
import { formatFacilityDateTime, formatFacilityTimeOnly, formatDurationMinutes } from '../utils/formatTime';
import { RouteSupportModal } from '../components/RouteSupportModal';
import { ArrivalQr } from '../components/ArrivalQr';
import { apiFetch } from '../session';

interface ArrivalCode { room_code: string; qr_payload: string; valid_until: string }

interface MyServicePointProps {
  queueSummary: ServicePointQueueSummary | null;
  services: ExamService[];
  canTreat: boolean;
  onUpdateStatus: (progressId: string, newStatus: string, expectedVersion: number) => Promise<void>;
  onUndoStatus: (progressId: string) => Promise<void>;
  onCancelStatus?: (progressId: string, reason: string) => Promise<void>;
  isLoading: boolean;
}

export const MyServicePoint: React.FC<MyServicePointProps> = ({
  queueSummary,
  services,
  canTreat,
  onUpdateStatus,
  onUndoStatus,
  onCancelStatus,
  isLoading,
}) => {
  const [actionError, setActionError] = useState<string | null>(null);

  // Modal hỗ trợ lộ trình
  const [supportVisit, setSupportVisit] = useState<{ id: string; name: string } | null>(null);

  if (isLoading) {
    return (
      <div className="p-8 flex items-center justify-center text-slate-500 gap-2">
        <Clock className="w-5 h-5 animate-spin text-primary-600" />
        <span>Đang đồng bộ dữ liệu hàng đợi...</span>
      </div>
    );
  }

  if (!queueSummary) {
    return (
      <div className="p-8 text-center text-slate-500">
        Không tìm thấy thông tin điểm dịch vụ được chọn.
      </div>
    );
  }

  const handleStart = async (p: QueuePatient) => {
    setActionError(null);
    try {
      await onUpdateStatus(p.progressId, 'IN_PROGRESS', p.version);
    } catch (err: unknown) {
      if (err instanceof Error) setActionError(err.message);
    }
  };

  const handleComplete = async (p: QueuePatient) => {
    setActionError(null);
    try {
      await onUpdateStatus(p.progressId, 'COMPLETED', p.version);
    } catch (err: unknown) {
      if (err instanceof Error) setActionError(err.message);
    }
  };

  const handleCancel = async (p: QueuePatient) => {
    const reason = window.prompt('Nhập lý do hủy lượt khám. Suất doanh nghiệp sẽ được trả lại để bệnh nhân đặt lượt mới:');
    if (!reason?.trim() || !onCancelStatus) return;
    setActionError(null);
    try {
      await onCancelStatus(p.progressId, reason.trim());
    } catch (err: unknown) {
      if (err instanceof Error) setActionError(err.message);
    }
  };

  const handleUndo = async (progressId: string) => {
    setActionError(null);
    try {
      await onUndoStatus(progressId);
    } catch (err: unknown) {
      if (err instanceof Error) setActionError(err.message);
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header chỉ số điểm dịch vụ */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h2 className="text-xl font-bold text-slate-900">{queueSummary.servicePointName}</h2>
            <span className="bg-slate-100 text-slate-700 text-xs px-2.5 py-1 rounded-md font-mono font-bold">
              {queueSummary.roomNumber || queueSummary.servicePointCode}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Thời gian phục vụ trung bình: <strong>{formatDurationMinutes(queueSummary.avgServiceDurationSeconds)}</strong> | Sức chứa tối đa: <strong>{queueSummary.queueCapacity} người</strong>
          </p>
        </div>

        <div className="flex items-center gap-6">
          <div className="text-right">
            <span className="text-xs text-slate-500 block">Thời gian chờ ước tính</span>
            <span className="text-2xl font-black text-primary-600">
              {formatDurationMinutes(queueSummary.estimatedWaitSeconds)}
            </span>
          </div>
          <div className="text-right border-l border-slate-200 pl-6">
            <span className="text-xs text-slate-500 block">Số người đang chờ</span>
            <span className={`text-2xl font-black ${queueSummary.isFull ? 'text-rose-600' : 'text-slate-800'}`}>
              {queueSummary.waitingCount} / {queueSummary.queueCapacity}
            </span>
          </div>
        </div>
      </div>

      {actionError && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-sm flex items-center gap-2">
          <ShieldAlert className="w-5 h-5 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      <RoomArrivalCode key={queueSummary.servicePointId} pointId={queueSummary.servicePointId} />

      {/* 3 KHỐI NGHIỆP VỤ BẮT BUỘC: ĐANG THỰC HIỆN - ĐANG CHỜ - VỪA HOÀN THÀNH */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* KHỐI 1: ĐANG THỰC HIỆN */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col h-full">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-emerald-50/50 rounded-t-2xl">
            <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
              <span>1. Đang Thực Hiện</span>
            </div>
            <span className="text-xs bg-emerald-100 text-emerald-700 font-bold px-2 py-0.5 rounded-full">
              {queueSummary.inProgressPatients.length} / {queueSummary.resourceCount}
            </span>
          </div>

          <div className="p-4 space-y-3 flex-1 overflow-y-auto max-h-[500px]">
            {queueSummary.inProgressPatients.length === 0 ? (
              <div className="text-center py-12 text-slate-400 text-sm">
                Hiện chưa có bệnh nhân nào đang thực hiện.
              </div>
            ) : (
              queueSummary.inProgressPatients.map((p) => (
                <div key={p.progressId} className="p-4 bg-emerald-50/30 border border-emerald-200 rounded-xl space-y-3 shadow-sm">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-base font-bold text-slate-900">{p.patientName}</span>
                        {p.isPriority && (
                          <span className="bg-amber-100 text-amber-800 text-[10px] font-bold px-1.5 py-0.5 rounded flex items-center gap-1">
                            <Award className="w-3 h-3" /> Ưu tiên
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-slate-500 font-mono">Mã khám: {p.visitCode}</span>
                    </div>
                    <span className="text-xs font-mono font-bold bg-white px-2 py-1 rounded border border-slate-200">
                      STT: #{p.queueNumber}
                    </span>
                  </div>
                  <div className="flex gap-2">
                    {canTreat && <button
                      onClick={() => handleComplete(p)}
                      className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg text-sm transition-all shadow-sm flex items-center justify-center gap-2"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Hoàn Thành Khám (1-Chạm)</span>
                    </button>}
                    {onCancelStatus && <button
                      onClick={() => handleCancel(p)}
                      className="px-3 py-2.5 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold rounded-lg text-xs transition-all flex items-center justify-center gap-1"
                      title="Hủy lượt đang khám; bệnh nhân cần check-in lại khi sẵn sàng"
                    >
                      <XCircle className="w-4 h-4" />
                      <span>Hủy lượt</span>
                    </button>}
                    <button
                      onClick={() => setSupportVisit({ id: p.visitId, name: p.patientName })}
                      className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1"
                      title="Hỗ trợ tối ưu lộ trình cho bệnh nhân"
                    >
                      <HeartPulse className="w-3.5 h-3.5 text-primary-600" />
                      <span>Lộ trình</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* KHỐI 2: ĐANG CHỜ (HÀNG ĐỢI) */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col h-full">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-amber-50/50 rounded-t-2xl">
            <div className="flex items-center gap-2 text-amber-800 font-bold text-sm">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500"></span>
              <span>2. Đang Chờ Đến Lượt</span>
            </div>
            <span className="text-xs bg-amber-100 text-amber-800 font-bold px-2 py-0.5 rounded-full">
              {queueSummary.waitingPatients.length} người
            </span>
          </div>

          <div className="p-4 space-y-3 flex-1 overflow-y-auto max-h-[500px]">
            {queueSummary.waitingPatients.length === 0 ? (
              <div className="text-center py-12 text-slate-400 text-sm">
                Hàng đợi đang trống. Sẵn sàng nhận bệnh nhân mới.
              </div>
            ) : (
              queueSummary.waitingPatients.map((p) => (
                <div
                  key={p.progressId}
                  className={`p-3.5 rounded-xl border transition-all space-y-2.5 ${
                    p.isPriority
                      ? 'bg-amber-50/40 border-amber-300 shadow-sm'
                      : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-slate-800">{p.patientName}</span>
                        {p.isPriority && (
                          <span className="bg-amber-100 text-amber-800 text-[9px] font-bold px-1.5 py-0.2 rounded flex items-center gap-0.5">
                            <Award className="w-3 h-3" /> Ưu tiên
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                        <span className="font-mono">Mã: {p.visitCode}</span>
                        <span>•</span>
                        <span>Vào hàng: {formatFacilityTimeOnly(p.queuedAt)}</span>
                      </div>
                    </div>
                    <span className="text-xs font-mono font-bold bg-slate-100 px-2 py-0.5 rounded text-slate-700">
                      STT: #{p.queueNumber}
                    </span>
                  </div>

                  <div className={`rounded-lg px-3 py-2 text-xs font-semibold ${p.patientArrivedAt ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>
                    {p.patientArrivedAt ? 'Bệnh nhân đã xác nhận có mặt tại cửa' : 'Chưa xác nhận có mặt tại cửa'}
                  </div>

                  <div className="flex gap-2">
                    {canTreat && <button
                      onClick={() => handleStart(p)}
                      className="flex-1 py-2 bg-primary-600 hover:bg-primary-700 text-white font-semibold rounded-lg text-xs transition-all shadow-sm flex items-center justify-center gap-1.5"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Bắt Đầu Khám (1-Chạm)</span>
                    </button>}
                    <button
                      onClick={() => setSupportVisit({ id: p.visitId, name: p.patientName })}
                      className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg text-xs font-medium flex items-center gap-1"
                      title="Hỗ trợ lộ trình"
                    >
                      <HeartPulse className="w-3 h-3 text-primary-600" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* KHỐI 3: VỪA HOÀN THÀNH (CỬA SỔ HOÀN TÁC 60 GIÂY) */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col h-full">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50 rounded-t-2xl">
            <div className="flex items-center gap-2 text-slate-700 font-bold text-sm">
              <CheckCircle2 className="w-4 h-4 text-slate-500" />
              <span>3. Vừa Hoàn Thành</span>
            </div>
            <span className="text-xs bg-slate-200 text-slate-700 font-bold px-2 py-0.5 rounded-full">
              {queueSummary.recentlyCompletedPatients.length}
            </span>
          </div>

          <div className="p-4 space-y-3 flex-1 overflow-y-auto max-h-[500px]">
            {queueSummary.recentlyCompletedPatients.length === 0 ? (
              <div className="text-center py-12 text-slate-400 text-sm">
                Chưa có lượt khám nào vừa hoàn thành gần đây.
              </div>
            ) : (
              queueSummary.recentlyCompletedPatients.map((p) => (
                <div key={p.progressId} className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between text-xs">
                  <div>
                    <div className="font-bold text-slate-800">{p.patientName}</div>
                    <div className="font-mono">STT: #{p.queueNumber}</div>
                    <div className="text-[11px] text-slate-500 font-mono">Mã: {p.visitCode}</div>
                  </div>
                  {canTreat && <button
                    onClick={() => handleUndo(p.progressId)}
                    className="px-2.5 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 transition-all flex items-center gap-1 shadow-2xs"
                    title="Hoàn tác thao tác trong vòng 60 giây"
                  >
                    <RotateCcw className="w-3 h-3 text-amber-600" />
                    <span>Hoàn tác (60s)</span>
                  </button>}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Modal hỗ trợ lộ trình khám */}
      {supportVisit && (
        <RouteSupportModal
          isOpen={true}
          onClose={() => setSupportVisit(null)}
          visitId={supportVisit.id}
          patientName={supportVisit.name}
          services={services}
        />
      )}
    </div>
  );
};

function RoomArrivalCode({ pointId }: { pointId: string }) {
  const [code, setCode] = useState<ArrivalCode | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let refreshTimer = 0;
    async function loadCode() {
      setCode(null);
      setError('');
      try {
        const response = await apiFetch(`/api/v1/queues/service-points/${pointId}/arrival-code`);
        if (!response.ok) throw new Error('Không thể tải mã QR và PIN của điểm dịch vụ.');
        const data: ArrivalCode = await response.json();
        if (cancelled) return;
        setCode(data);
        const remaining = Date.parse(data.valid_until) - Date.now();
        refreshTimer = window.setTimeout(() => { void loadCode(); }, Math.max(remaining, 1000));
      } catch (reason) {
        if (!cancelled) setError(reason instanceof Error ? reason.message : 'Không thể tải mã check-in.');
      }
    }
    void loadCode();
    return () => { cancelled = true; window.clearTimeout(refreshTimer); };
  }, [pointId, attempt]);

  return (
    <section className="flex flex-wrap items-center gap-5 rounded-2xl border border-slate-200 bg-white p-5"
      aria-label="Mã check-in tại điểm dịch vụ">
      {code ? <>
        <ArrivalQr value={code.qr_payload} />
        <div>
          <h3 className="font-bold text-slate-900">QR &amp; PIN xác nhận có mặt</h3>
          <p className="mt-1 text-xs text-slate-600">Bệnh nhân quét QR hoặc nhập PIN tại đúng phòng.</p>
          <p className="mt-2 font-mono text-3xl font-black tracking-[0.35em] text-primary-700">{code.room_code}</p>
          <p className="mt-1 text-xs text-slate-500">Có hiệu lực đến {formatFacilityDateTime(code.valid_until)}</p>
        </div>
      </> : error ? <>
        <p role="alert" className="text-sm text-slate-600">{error}</p>
        <button type="button" className="secondary-button" onClick={() => setAttempt(value => value + 1)}>Thử lại</button>
      </> : <p role="status" className="text-sm text-slate-600">Đang tải mã check-in…</p>}
    </section>
  );
}
