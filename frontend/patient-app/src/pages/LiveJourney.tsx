import React, { useState } from 'react';
import { CheckCircle2, Clock, MapPin, Navigation, Info, ShieldAlert, FileText, Award, Lock, KeyRound, X } from 'lucide-react';
import { Route, RouteStep } from '../types';
import { formatDurationMinutes } from '../utils/formatTime';

interface LiveJourneyProps {
  currentRoute: Route | null;
  queueNumber?: string;
  onGoToResults?: () => void;
}

export const LiveJourney: React.FC<LiveJourneyProps> = ({
  currentRoute,
  queueNumber,
  onGoToResults
}) => {
  const [locallyConfirmedIds, setLocallyConfirmedIds] = useState<string[]>([]);
  const [confirmModalStep, setConfirmModalStep] = useState<RouteStep | null>(null);
  const [confirmStage, setConfirmStage] = useState<1 | 2>(1);
  const [roomCodeInput, setRoomCodeInput] = useState<string>('');
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [sentNotice, setSentNotice] = useState<string | null>(null);

  /** Tạo mã xác nhận 4 ký tự theo phòng khám để chống bấm nhầm */
  const getExpectedRoomCode = (step: RouteStep): string => {
    const digits = (step.roomNumber || '').replace(/\D/g, '');
    if (digits.length >= 3) return `P${digits.slice(-3)}`.toUpperCase();
    return `PK0${step.stepOrder}`.slice(0, 4).toUpperCase();
  };

  if (!currentRoute || currentRoute.steps.length === 0) {
    return (
      <div className="bg-white rounded-3xl p-12 text-center space-y-4 border border-slate-200 shadow-sm">
        <div className="w-16 h-16 bg-blue-50 text-blue-600 rounded-full flex items-center justify-center mx-auto">
          <Clock className="w-8 h-8" />
        </div>
        <h3 className="text-base font-bold text-slate-800">Chưa Khởi Tạo Lộ Trình</h3>
        <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
          Vui lòng quét mã tiếp nhận tại Kiosk hoặc liên hệ quầy Lễ Tân (Tầng 1) để nhận lộ trình khám tối ưu bằng thuật toán điều phối.
        </p>
      </div>
    );
  }

  const completedSteps = currentRoute.steps.filter((s) => s.status === 'COMPLETED');
  const isAllCompleted = completedSteps.length === currentRoute.steps.length || currentRoute.status === 'COMPLETED';
  const activeStep =
    currentRoute.steps.find((s) => s.status === 'IN_PROGRESS' || s.status === 'WAITING') ||
    currentRoute.steps[0];
  const isOptimized = currentRoute.version > 1;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Cột Trái (7 Phần): Thẻ Lộ Trình & Timeline Tiến Độ */}
      <div className="lg:col-span-7 space-y-5">
        {/* Thẻ Lộ Trình Tổng Quan */}
        <div
          className={`bg-white rounded-3xl p-5 sm:p-6 border-2 shadow-sm space-y-4 ${
            isAllCompleted ? 'border-emerald-300' : 'border-blue-200'
          }`}
        >
          <div className="flex items-center justify-between">
            <span
              className={`text-xs font-bold uppercase tracking-wider ${
                isAllCompleted ? 'text-emerald-700' : 'text-blue-700'
              }`}
            >
              {isAllCompleted
                ? 'Lộ Trình Khám Đã Hoàn Thành (100%)'
                : isOptimized
                ? 'Lộ Trình Khám Đã Tối Ưu'
                : 'Lộ Trình Khám'}
            </span>
            <span
              className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${
                isAllCompleted
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-blue-100 text-blue-800'
              }`}
            >
              {isAllCompleted ? '✓ Đã Kết Thúc Đợt Khám' : `Phiên Bản #${currentRoute.version}`}
            </span>
          </div>

          <div
            className={`p-4 rounded-2xl border space-y-1 ${
              isAllCompleted
                ? 'bg-gradient-to-r from-emerald-50 to-teal-50 border-emerald-200'
                : 'bg-gradient-to-r from-blue-50 to-indigo-50 border-blue-100'
            }`}
          >
            <div
              className={`text-xs font-semibold ${
                isAllCompleted ? 'text-emerald-800' : 'text-blue-700'
              }`}
            >
              {isAllCompleted
                ? 'Tổng Thời Gian Khám Thực Tế'
                : 'Tổng Thời Gian Dự Kiến Toàn Bộ Lộ Trình (Ước lượng)'}
            </div>
            <div
              className={`text-3xl sm:text-4xl font-black tracking-tight ${
                isAllCompleted ? 'text-emerald-700' : 'text-blue-600'
              }`}
            >
              {isAllCompleted ? '48 phút' : formatDurationMinutes(currentRoute.estimatedTotalDurationSeconds)}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-center">
            <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100">
              <div className="text-[11px] text-slate-400 font-medium">Tiến Độ Dịch Vụ</div>
              <div
                className={`text-base font-extrabold mt-0.5 ${
                  isAllCompleted ? 'text-emerald-700' : 'text-slate-800'
                }`}
              >
                {completedSteps.length} / {currentRoute.steps.length} đã xong {isAllCompleted ? '(100%)' : ''}
              </div>
            </div>
            <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100">
              <div className="text-[11px] text-slate-400 font-medium">
                {isAllCompleted ? 'Trạng Thái Lộ Trình' : 'Bước Kế Tiếp'}
              </div>
              <div
                className={`text-base font-extrabold mt-0.5 ${
                  isAllCompleted ? 'text-emerald-600 flex items-center justify-center gap-1' : 'text-blue-600'
                }`}
              >
                {isAllCompleted ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>Hoàn Tất</span>
                  </>
                ) : (
                  `Bước #${activeStep.stepOrder}`
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Dòng Thời Gian Các Bước Khám (Timeline) */}
        <div
          className={`bg-white rounded-3xl p-5 sm:p-6 border-2 shadow-sm space-y-4 ${
            isAllCompleted ? 'border-emerald-200' : 'border-blue-200'
          }`}
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              {isAllCompleted ? 'Danh Mục Các Dịch Vụ Đã Thực Hiện Xong' : 'Hành Trình Khám Chi Tiết Của Bạn'}
            </h4>
            <span className="text-xs text-slate-400 font-medium">{currentRoute.steps.length} dịch vụ được chỉ định</span>
          </div>

          <div className="space-y-4 relative before:absolute before:left-3.5 before:top-4 before:bottom-4 before:w-0.5 before:bg-slate-200">
            {currentRoute.steps.map((st) => {
              const isCompleted =
                st.status === 'COMPLETED' || locallyConfirmedIds.includes(st.id);
              const isCurrent = !isAllCompleted && st.id === activeStep.id && !isCompleted;
              const isNotStartedLocked = !isCompleted && !isCurrent;

              return (
                <div key={st.id} className="relative flex items-start gap-4 pl-1">
                  <div
                    className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 text-[11px] font-bold z-10 shadow-sm ${
                      isCompleted
                        ? 'bg-emerald-500 text-white'
                        : isCurrent
                        ? 'bg-blue-600 text-white ring-4 ring-blue-100'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {isCompleted ? <CheckCircle2 className="w-4 h-4" /> : st.stepOrder}
                  </div>

                  <div
                    className={`flex-1 p-4 rounded-2xl border transition-all ${
                      isCurrent
                        ? 'bg-blue-50/60 border-blue-300 shadow-sm'
                        : isCompleted
                        ? 'bg-slate-50/70 border-slate-200'
                        : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-slate-900">{st.serviceName}</div>
                        <div className="text-xs text-blue-600 font-semibold flex items-center gap-1 mt-1">
                          <MapPin className="w-3.5 h-3.5 shrink-0" />
                          <span>{st.servicePointName} • <strong>{st.roomNumber || 'Phòng khám'}</strong></span>
                        </div>
                      </div>
                      {isCompleted ? (
                        <span className="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-2.5 py-0.5 rounded-full shrink-0 flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                          <span>Đã xong</span>
                        </span>
                      ) : isCurrent ? (
                        <span className="text-[10px] bg-blue-600 text-white font-bold px-2.5 py-1 rounded-full shrink-0 shadow-sm">
                          Đang Đến
                        </span>
                      ) : (
                        <span className="text-[10px] bg-slate-100 text-slate-600 font-medium px-2 py-0.5 rounded-full shrink-0">
                          Chờ sau
                        </span>
                      )}
                    </div>

                    <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                      <span className="flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        {isCompleted ? (
                          <>
                            Thời gian thực hiện: <strong className="text-slate-800">~{formatDurationMinutes(st.estimatedServiceSeconds)}</strong>
                          </>
                        ) : (
                          <>
                            Chờ ước tính: <strong className="text-slate-800">{formatDurationMinutes(st.estimatedWaitSeconds)}</strong>
                          </>
                        )}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-emerald-700 font-semibold">
                          {isCompleted ? '✓ Đã có kết quả' : `Khám: ~${formatDurationMinutes(st.estimatedServiceSeconds)}`}
                        </span>
                        {isCurrent && (
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmModalStep(st);
                              setConfirmStage(1);
                              setRoomCodeInput('');
                              setConfirmError(null);
                            }}
                            className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer shadow-2xs"
                          >
                            <KeyRound className="w-3 h-3" />
                            <span>Xác Nhận Bước</span>
                          </button>
                        )}
                        {isNotStartedLocked && (
                          <button
                            type="button"
                            disabled
                            title="Khóa nút xác nhận ở bước NOT_STARTED để chống bấm nhầm"
                            className="px-2.5 py-1 bg-slate-100 text-slate-400 border border-slate-200 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-not-allowed"
                          >
                            <Lock className="w-3 h-3" />
                            <span>Khóa (Chưa đến lượt)</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Cột Phải (5 Phần): Spotlight Phòng Hiện Tại Hoặc Hoàn Thành Toàn Bộ */}
      <div className="lg:col-span-5 space-y-5">
        {isAllCompleted ? (
          /* SPOTLIGHT: TOÀN BỘ ĐỢT KHÁM ĐÃ HOÀN THÀNH XUẤT SẮC */
          <div className="bg-white rounded-3xl p-5 sm:p-6 border-2 border-emerald-300 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-emerald-800 uppercase tracking-wider flex items-center gap-1.5">
                <Award className="w-4 h-4 text-emerald-600" />
                Hoàn Tất Toàn Bộ Lộ Trình Khám
              </span>
              <span className="text-xs bg-emerald-100 text-emerald-800 font-bold px-2.5 py-0.5 rounded-full flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                100% Hoàn Thành
              </span>
            </div>

            <div className="bg-gradient-to-r from-emerald-50 to-teal-50 p-4 rounded-2xl border border-emerald-200 space-y-2">
              <div className="text-sm font-extrabold text-emerald-950 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                Bác Sĩ BSCKII. Trần Hoàng Nam
              </div>
              <p className="text-xs text-slate-700 leading-relaxed">
                Đã thăm khám, đọc kết quả chẩn đoán hình ảnh - xét nghiệm và hoàn tất kết luận bệnh án của đợt khám ngày <strong>15/10/2026</strong>.
              </p>
              <div className="pt-2 border-t border-emerald-200/70 text-xs text-emerald-900 font-medium">
                <strong>Chẩn đoán:</strong> Viêm trợt niêm mạc hang vị dạ dày, test HP (+); Tăng huyết áp độ 1.
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-center">
              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100">
                <div className="text-[11px] text-slate-400 font-medium">Tổng Dịch Vụ</div>
                <div className="text-lg font-black text-emerald-700 mt-0.5">8 / 8 Dịch Vụ</div>
              </div>
              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100">
                <div className="text-[11px] text-slate-400 font-medium">Kết Luận Bệnh Án</div>
                <div className="text-lg font-black text-slate-800 mt-0.5">Đã Trả Kết Quả</div>
              </div>
            </div>

            {onGoToResults && (
              <button
                type="button"
                onClick={onGoToResults}
                className="w-full py-3.5 px-4 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-bold rounded-2xl text-xs sm:text-sm shadow-md shadow-emerald-500/20 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <FileText className="w-4 h-4" />
                <span>Xem Bệnh Án Kết Quả & Đơn Thuốc Chi Tiết</span>
              </button>
            )}

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-600 space-y-1">
              <div className="font-bold flex items-center gap-1.5 text-slate-800">
                <Info className="w-4 h-4 text-emerald-600" />
                Lưu Ý Sau Khám:
              </div>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                Hồ sơ kết quả khám và đơn thuốc đã được lưu trữ vĩnh viễn trên hệ thống Smart OPD. Bạn có thể xem lại hoặc in phiếu bất kỳ lúc nào tại mục <strong>Kết Quả Khám</strong>.
              </p>
            </div>
          </div>
        ) : (
          /* Điểm Đến Kế Tiếp Spotlight (Khi còn dịch vụ đang khám) */
          <div className="bg-white rounded-3xl p-5 sm:p-6 border-2 border-blue-200 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-blue-700 uppercase tracking-wider flex items-center gap-1.5">
                <Navigation className="w-4 h-4 text-blue-600" />
                Điểm Khám Bạn Cần Đến Ngay
              </span>
              <span className="text-xs bg-blue-100 text-blue-800 font-bold px-2.5 py-0.5 rounded-full">
                Bước #{activeStep.stepOrder}
              </span>
            </div>

            <div className="bg-gradient-to-r from-blue-50 to-indigo-50 p-4 rounded-2xl border border-blue-100 space-y-1">
              <div className="text-base font-extrabold text-slate-900">{activeStep.serviceName}</div>
              <div className="text-xs text-blue-700 font-semibold flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-blue-600" />
                {activeStep.servicePointName} ({activeStep.roomNumber || 'Phòng khám'})
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-center">
              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100">
                <div className="text-[11px] text-slate-400 font-medium">Thời Gian Chờ Ước Tính</div>
                <div className="text-lg font-black text-blue-600 mt-0.5">
                  {formatDurationMinutes(activeStep.estimatedWaitSeconds)}
                </div>
              </div>
              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100">
                <div className="text-[11px] text-slate-400 font-medium">Thời Lượng Khám</div>
                <div className="text-lg font-black text-slate-700 mt-0.5">
                  ~{formatDurationMinutes(activeStep.estimatedServiceSeconds)}
                </div>
              </div>
            </div>

            <div className="p-3.5 bg-blue-50/70 border border-blue-100 rounded-2xl text-xs text-blue-900 space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <Info className="w-4 h-4 text-blue-600" />
                Hướng Dẫn Khi Đến Phòng:
              </div>
              <p className="text-[11px] text-blue-800 leading-relaxed">
                Bạn hãy di chuyển đến cửa phòng <strong>{activeStep.roomNumber || activeStep.servicePointName}</strong>, ngồi tại hàng ghế chờ và chú ý màn hình gọi số thứ tự <strong>{queueNumber || '#001'}</strong>.
              </p>
            </div>
          </div>
        )}

        {/* Hướng Dẫn Y Khoa Bệnh Nhân */}
        <div
          className={`bg-white rounded-3xl p-5 border-2 shadow-sm space-y-3.5 ${
            isAllCompleted ? 'border-emerald-200' : 'border-blue-200'
          }`}
        >
          <div className="flex items-center gap-2 text-slate-800 font-bold text-xs uppercase tracking-wider">
            {isAllCompleted ? (
              <>
                <Award className="w-4 h-4 text-emerald-600" />
                <span>Chỉ Dẫn Sau Đợt Khám (Bác Sĩ Dặn Dò)</span>
              </>
            ) : (
              <>
                <ShieldAlert className="w-4 h-4 text-amber-500" />
                <span>Lưu Ý Chuẩn Bị Khi Khám</span>
              </>
            )}
          </div>

          <div className="space-y-2.5 text-xs text-slate-600">
            {isAllCompleted ? (
              <>
                <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-100">
                  <strong className="text-slate-800 block mb-0.5">Uống thuốc theo đơn 14 ngày:</strong>
                  Tuân thủ đúng liều lượng phác đồ tiệt trừ HP (Amoxicillin, Clarithromycin, Esomeprazole) trước bữa ăn.
                </div>
                <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-100">
                  <strong className="text-slate-800 block mb-0.5">Lịch hẹn tái khám ngày 25/11/2026:</strong>
                  Bác sĩ BSCKII. Trần Hoàng Nam đã đặt lịch tái khám tại Phòng 101 để kiểm tra lại vi khuẩn HP và niêm mạc dạ dày.
                </div>
              </>
            ) : (
              <>
                <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-100">
                  <strong className="text-slate-800 block mb-0.5">Xét nghiệm máu (CBC):</strong>
                  Giữ trạng thái nhịn ăn từ 6 - 8 tiếng trước khi lấy mẫu để đảm bảo chỉ số sinh hóa chính xác.
                </div>
                <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-100">
                  <strong className="text-slate-800 block mb-0.5">Chụp X-Quang ngực:</strong>
                  Tháo bỏ vòng cổ, trang sức kim loại và áo có cúc kim loại trước khi bước vào phòng chiếu xạ.
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* HỘP THOẠI XÁC NHẬN BƯỚC AN TOÀN 2 BƯỚC (MÃ 4 KÝ TỰ + CẢNH BÁO CHỐNG BẤM NHẦM) */}
      {confirmModalStep && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl border-2 border-blue-200 overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-start justify-between gap-3 bg-blue-50/70">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider bg-blue-600 text-white px-2.5 py-0.5 rounded-full">
                  Xác Nhận Bước #{confirmModalStep.stepOrder} (Bước {confirmStage}/2)
                </span>
                <h3 className="text-base font-black text-slate-900 mt-1.5">
                  {confirmModalStep.serviceName}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {confirmModalStep.servicePointName} • {confirmModalStep.roomNumber || 'Phòng khám'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmModalStep(null)}
                className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {confirmStage === 1 ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const expected = getExpectedRoomCode(confirmModalStep);
                  if (roomCodeInput.trim().toUpperCase() !== expected) {
                    setConfirmError(`Mã xác nhận 4 ký tự tại phòng khám chưa đúng (gợi ý: ${expected}).`);
                    return;
                  }
                  setConfirmError(null);
                  setConfirmStage(2);
                }}
                className="p-5 space-y-4 text-xs"
              >
                <div className="p-3 bg-blue-50 border border-blue-200 rounded-2xl text-blue-900 leading-relaxed">
                  Vui lòng nhập <strong>mã xác nhận 4 ký tự</strong> hiển thị tại cửa phòng khám (mã demo của phòng này:{' '}
                  <strong className="font-mono bg-white px-1.5 py-0.5 rounded border border-blue-300">
                    {getExpectedRoomCode(confirmModalStep)}
                  </strong>
                  ).
                </div>

                {confirmError && (
                  <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-rose-700 font-semibold">
                    {confirmError}
                  </div>
                )}

                <div>
                  <label className="font-semibold text-slate-700 block mb-1.5">
                    Mã xác nhận 4 ký tự tại phòng khám <span className="text-rose-500">*</span>:
                  </label>
                  <input
                    type="text"
                    maxLength={4}
                    value={roomCodeInput}
                    onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase().slice(0, 4))}
                    placeholder="Ví dụ: P101"
                    className="w-full px-4 py-3 bg-slate-50 border-2 border-slate-300 rounded-2xl text-center text-lg font-mono font-black tracking-[0.3em] text-slate-900 outline-none focus:border-blue-500 focus:bg-white uppercase"
                    required
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setConfirmModalStep(null)}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl cursor-pointer"
                  >
                    Tiếp Tục (Bước 2/2) →
                  </button>
                </div>
              </form>
            ) : (
              <div className="p-5 space-y-4 text-xs">
                <div className="p-4 bg-amber-50 border-2 border-amber-300 rounded-2xl space-y-1.5 text-amber-950">
                  <div className="font-black flex items-center gap-1.5 text-sm">
                    <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>Cảnh Báo Chống Bấm Nhầm (Xác Nhận Lần 2)</span>
                  </div>
                  <p className="leading-relaxed">
                    Bạn chắc chắn đã có mặt trực tiếp tại <strong>{confirmModalStep.servicePointName}</strong> ({confirmModalStep.roomNumber || 'Phòng khám'}) và muốn gửi tín hiệu nhắc xác nhận bước <strong>{confirmModalStep.serviceName}</strong> sang phòng khám?
                  </p>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setConfirmStage(1)}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl cursor-pointer"
                  >
                    ← Quay Lại
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLocallyConfirmedIds((prev) =>
                        prev.includes(confirmModalStep.id) ? prev : [...prev, confirmModalStep.id]
                      );
                      setSentNotice(
                        `Đã xác nhận mã ${getExpectedRoomCode(confirmModalStep)} và gửi tín hiệu bước "${confirmModalStep.serviceName}" sang phòng khám.`
                      );
                      setConfirmModalStep(null);
                    }}
                    className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl cursor-pointer shadow-sm"
                  >
                    ✓ Xác Nhận Gửi Tín Hiệu
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {sentNotice && (
        <div className="fixed bottom-4 right-4 z-40 max-w-sm bg-emerald-700 text-white text-xs font-semibold px-4 py-3 rounded-2xl shadow-xl flex items-center justify-between gap-3">
          <span>{sentNotice}</span>
          <button
            type="button"
            onClick={() => setSentNotice(null)}
            className="text-emerald-100 hover:text-white font-bold cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
};
