import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { createPortal } from 'react-dom';

interface DateRangePickerProps {
  from: string;
  to: string;
  onChange: (from: string, to: string) => void;
  label: string;
  min?: string;
  max?: string;
  floating?: boolean;
}

function parseDate(value: string): Date | null {
  if (!value) return null;
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function toIsoDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function formatDate(value: string): string {
  const date = parseDate(value);
  return date ? new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(date) : '';
}

export function DateRangePicker({ from, to, onChange, label, min, max, floating = false }: DateRangePickerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [choosingEnd, setChoosingEnd] = useState(false);
  const [floatingPosition, setFloatingPosition] = useState({ top: 12, left: 12 });
  const [month, setMonth] = useState(() => {
    const initial = parseDate(from) ?? new Date();
    return new Date(initial.getFullYear(), initial.getMonth(), 1);
  });

  const days = useMemo(() => {
    const firstDay = new Date(month.getFullYear(), month.getMonth(), 1);
    const mondayOffset = (firstDay.getDay() + 6) % 7;
    const dayCount = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    return [
      ...Array.from({ length: mondayOffset }, () => null),
      ...Array.from({ length: dayCount }, (_, index) => index + 1),
    ];
  }, [month]);

  useEffect(() => {
    if (!open) return;
    function closeOnOutsideClick(event: PointerEvent) {
      if (event.target instanceof Node && !containerRef.current?.contains(event.target) && !popoverRef.current?.contains(event.target)) setOpen(false);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }
    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  function openPicker() {
    if (open) {
      setOpen(false);
      return;
    }
    if (from) {
      const selected = parseDate(from);
      if (selected) setMonth(new Date(selected.getFullYear(), selected.getMonth(), 1));
    }
    if (floating && triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      const width = Math.min(304, window.innerWidth - 32);
      setFloatingPosition({
        top: Math.max(12, rect.top - 332),
        left: Math.max(16, Math.min(rect.left, window.innerWidth - width - 16)),
      });
    }
    setChoosingEnd(Boolean(from && !to));
    setOpen(true);
  }

  function selectDay(day: number) {
    const selected = new Date(month.getFullYear(), month.getMonth(), day);
    const value = toIsoDate(selected);
    if (!choosingEnd) {
      onChange(value, '');
      setChoosingEnd(true);
      return;
    }
    if (value < from) {
      onChange(value, '');
      setChoosingEnd(true);
      return;
    }
    onChange(from, value);
    setChoosingEnd(false);
    setOpen(false);
  }

  const monthLabel = new Intl.DateTimeFormat('vi-VN', { month: 'long', year: 'numeric' }).format(month);
  const calendar = open && (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label={label}
      style={floating ? { position: 'fixed', top: floatingPosition.top, left: floatingPosition.left, zIndex: 100 } : undefined}
      className={`w-[min(19rem,calc(100vw-3rem))] rounded-2xl border border-slate-200 bg-white p-3 shadow-xl ${floating ? '' : 'absolute left-0 top-full z-40 mt-2'}`}
    >
      <div className="mb-2 flex items-center justify-between">
        <button type="button" aria-label="Tháng trước" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} className="grid h-8 w-8 place-items-center rounded-full text-slate-600 hover:bg-slate-100"><ChevronLeft size={17} /></button>
        <strong className="text-sm capitalize text-slate-800">{monthLabel}</strong>
        <button type="button" aria-label="Tháng sau" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} className="grid h-8 w-8 place-items-center rounded-full text-slate-600 hover:bg-slate-100"><ChevronRight size={17} /></button>
      </div>
      <div className="mb-1 grid grid-cols-7 text-center text-[10px] font-bold text-slate-400">
        {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((day) => <span key={day} className="py-1">{day}</span>)}
      </div>
      <div className="grid grid-cols-7 gap-y-1 text-center">
        {days.map((day, index) => {
          if (day === null) return <span key={`empty-${index}`} />;
          const value = toIsoDate(new Date(month.getFullYear(), month.getMonth(), day));
          const inRange = Boolean(from && to && value >= from && value <= to);
          const isEdge = value === from || value === to;
          const disabled = Boolean((min && value < min) || (max && value > max));
          return <div key={value} className={`flex h-8 items-center justify-center ${inRange ? 'bg-blue-50' : ''} ${value === from ? 'rounded-l-full' : ''} ${value === to ? 'rounded-r-full' : ''}`}>
            <button type="button" aria-pressed={isEdge} disabled={disabled} onClick={() => selectDay(day)} className={`grid h-8 w-8 place-items-center rounded-full text-xs transition ${isEdge ? 'bg-blue-600 font-bold text-white' : inRange ? 'text-blue-800' : 'text-slate-700 hover:bg-slate-100'} disabled:cursor-not-allowed disabled:text-slate-300 disabled:hover:bg-transparent`}>{day}</button>
          </div>;
        })}
      </div>
      <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-2">
        <p className="text-[10px] font-medium text-slate-500">{choosingEnd ? 'Chọn ngày kết thúc' : 'Chọn ngày bắt đầu'}</p>
        <button type="button" onClick={() => { setOpen(false); setChoosingEnd(false); }} className="rounded-lg px-2.5 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-50">Đóng</button>
      </div>
    </div>
  );

  return (
    <div className="relative min-w-0" ref={containerRef}>
      <span className="mb-1 block text-[11px] font-semibold text-slate-500">{label}</span>
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={openPicker}
        className="flex min-h-9 w-full items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-left text-xs text-slate-800 hover:bg-white focus:border-blue-500 focus:bg-white focus:outline-none"
      >
        <CalendarDays size={15} className="shrink-0 text-blue-600" />
        <span className="min-w-0 truncate">{from ? `${formatDate(from)}${to ? ` – ${formatDate(to)}` : ' – Chọn ngày kết thúc'}` : 'Chọn khoảng ngày'}</span>
      </button>

      {floating ? (calendar ? createPortal(calendar, document.body) : null) : calendar}
    </div>
  );
}
