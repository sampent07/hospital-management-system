import { AlertTriangle, Calendar, CheckCircle2, X } from 'lucide-react';
import { createPortal } from 'react-dom';

interface FeedbackModalProps {
  error?: string | null;
  notice?: string | null;
  onClearError?: () => void;
  onClearNotice?: () => void;
}

interface ParsedFeedback {
  title: string;
  lines: string[];
}

function parseFeedbackContent(rawMessage: string, isError: boolean): ParsedFeedback {
  const normalized = rawMessage.trim();
  const sentences = normalized
    .split(/(?<=\.)\s+/)
    .map((part) => part.trim())
    .filter(Boolean);

  if (sentences.length > 1 && sentences[0].length <= 48) {
    const cleanTitle = sentences[0].replace(/\.+$/, '');
    const restLines = sentences.slice(1).map((line) => line.replace(/^Quý khách vui lòng\s+/i, 'Vui lòng '));
    return { title: cleanTitle, lines: restLines };
  }

  return {
    title: isError ? 'Không thể thực hiện' : 'Thông báo',
    lines: [normalized],
  };
}

function renderLineWithDatePill(line: string, isError: boolean) {
  const dateRegex = /(\b\d{2}\/\d{2}\/\d{4}\b)/g;
  const parts = line.split(dateRegex);
  if (parts.length === 1) return line;

  const pillClasses = isError
    ? 'inline-flex items-center gap-1.5 rounded-lg bg-rose-50 px-2.5 py-0.5 font-extrabold text-[#9e0826] align-baseline mx-1'
    : 'inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-0.5 font-extrabold text-emerald-700 align-baseline mx-1';

  return parts.map((part, idx) => {
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(part)) {
      return (
        <span key={`${part}-${idx}`} className={pillClasses}>
          <Calendar size={14} className="shrink-0" />
          <span>{part}</span>
        </span>
      );
    }
    if (/^\.\s*$/.test(part)) return '';
    return part;
  });
}

/** Hiển thị cửa sổ thông báo nhỏ gọn ở giữa màn hình thay cho banner in trực tiếp trên trang. */
export function FeedbackModal({
  error,
  notice,
  onClearError,
  onClearNotice,
}: FeedbackModalProps) {
  const activeError = error?.trim() ? error : null;
  const activeNotice = !activeError && notice?.trim() ? notice : null;
  const rawMessage = activeError ?? activeNotice;
  if (!rawMessage || typeof document === 'undefined') return null;

  const isError = Boolean(activeError);
  const { title, lines } = parseFeedbackContent(rawMessage, isError);

  const handleClose = () => {
    if (isError) {
      onClearError?.();
    } else {
      onClearNotice?.();
    }
  };

  return createPortal(
    <div
      role={isError ? 'alertdialog' : 'dialog'}
      aria-modal="true"
      aria-labelledby="feedback-modal-title"
      onClick={handleClose}
      className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-[440px] rounded-3xl bg-white p-6 shadow-2xl"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <span
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${
                isError ? 'bg-rose-100/80 text-[#9e0826]' : 'bg-emerald-100 text-emerald-700'
              }`}
            >
              {isError ? <AlertTriangle size={21} /> : <CheckCircle2 size={21} />}
            </span>
            <h3
              id="feedback-modal-title"
              className="text-xl font-black tracking-tight text-slate-900"
            >
              {title}
            </h3>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Đóng thông báo"
            className="shrink-0 rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
          >
            <X size={20} />
          </button>
        </div>

        <div className="mt-4 space-y-1.5 text-[15px] leading-relaxed text-slate-600">
          {lines.map((line, index) => (
            <p key={index}>{renderLineWithDatePill(line, isError)}</p>
          ))}
        </div>

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={handleClose}
            className={`rounded-xl px-5 py-2.5 text-sm font-bold text-white shadow-sm transition ${
              isError
                ? 'bg-[#9e0826] hover:bg-[#82061e]'
                : 'bg-emerald-600 hover:bg-emerald-700'
            }`}
          >
            Đã hiểu
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
