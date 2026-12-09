import { useEffect, useId, useRef, type ReactNode } from 'react';
import { AlertCircle, Inbox, LoaderCircle, X } from 'lucide-react';
import { vi, values } from '../utils/adminResources';

export function StatusBadge({ value }: { value: string }) {
  const tone = ['ACTIVE', 'APPROVED', 'COMPLETED', 'ACCEPTED_NEW'].includes(value) ? 'success' : ['PENDING', 'WAITING', 'REGISTERED', 'WARNING'].includes(value) ? 'warning' : ['DELETED', 'REJECTED', 'DISABLED', 'CANCELLED', 'EXPIRED'].includes(value) ? 'muted' : 'info';
  return <span className={`status-badge ${tone}`}><span aria-hidden="true" />{values[value] || value}</span>;
}
export function Loading() { return <div className="state-panel" role="status"><LoaderCircle className="spin" size={28} /><p>{vi.loading}</p></div>; }
export function ErrorPanel({ message, retry }: { message: string; retry?: () => void }) {
  return <div className="error-panel" role="alert"><AlertCircle size={20} /><div><strong>{vi.error}</strong><p>{message}</p>{retry && <button className="text-button" onClick={retry}>{vi.retry}</button>}</div></div>;
}
export function Empty({ filtered = false }: { filtered?: boolean }) {
  return <div className="state-panel"><div className="empty-icon"><Inbox size={30} /></div><h3>{filtered ? vi.noResults : vi.empty}</h3><p>{filtered ? vi.noResultsDesc : vi.emptyDesc}</p></div>;
}
export function Modal({ title, children, onClose, busy = false, context = vi.admin }: { context?: string; title: string; children: ReactNode; onClose: () => void; busy?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const closeState = useRef({ onClose, busy });
  closeState.current = { onClose, busy };
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current; const overflow = document.body.style.overflow;
    const cancel = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
      if (!closeState.current.busy) closeState.current.onClose();
    };
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') cancel(event);
    };
    dialog?.addEventListener('cancel', cancel);
    dialog?.addEventListener('keydown', keydown);
    dialog?.showModal(); document.body.style.overflow = 'hidden';
    return () => { dialog?.removeEventListener('cancel', cancel); dialog?.removeEventListener('keydown', keydown); dialog?.close(); document.body.style.overflow = overflow; };
  }, []);
  return <dialog ref={ref} className="admin-dialog" aria-labelledby={titleId}><div className="dialog-heading"><div><span className="dialog-eyebrow">{vi.brand} / {context}</span><h2 id={titleId}>{title}</h2></div><button className="icon-button" type="button" aria-label={vi.close} disabled={busy} onClick={onClose}><X size={20} /></button></div>{children}</dialog>;
}
