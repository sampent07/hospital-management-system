import { useEffect, useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, Copy, KeyRound } from 'lucide-react';
import { patientApi } from '../services/api';
import type { CompanyJoinCode, CompanySummary } from '../types/api';

interface CompanyJoinCodePanelProps {
  token: string;
  company: CompanySummary;
}

export function CompanyJoinCodePanel({ token, company }: CompanyJoinCodePanelProps) {
  const [busy, setBusy] = useState(false);
  const [currentTime, setCurrentTime] = useState(Date.now());
  const [generatedCode, setGeneratedCode] = useState<CompanyJoinCode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copying, setCopying] = useState(false);
  const [copied, setCopied] = useState(false);

  const expiry = generatedCode?.expires_at;
  useEffect(() => {
    if (!expiry) return;
    const timerId = window.setInterval(() => setCurrentTime(Date.now()), 1000);
    return () => window.clearInterval(timerId);
  }, [expiry]);

  const remainingSeconds = generatedCode
    ? Math.max(0, Math.ceil((new Date(generatedCode.expires_at).getTime() - currentTime) / 1000))
    : 0;

  async function createJoinCode() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const code = await patientApi.createCompanyJoinCode(token, company.id);
      setGeneratedCode(code);
      setCurrentTime(Date.now());
      setCopied(false);
      setNotice('Mã đã được tạo. Chia sẻ mã này với nhân viên; mã chỉ dùng được một lần trong 10 phút.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Không thể tạo mã tham gia doanh nghiệp.');
    } finally {
      setBusy(false);
    }
  }

  async function copyJoinCode() {
    if (!generatedCode) return;
    if (!navigator.clipboard?.writeText) {
      setError('Trình duyệt hiện không hỗ trợ sao chép tự động. Vui lòng sao chép mã thủ công.');
      return;
    }

    setCopying(true);
    setError(null);
    try {
      await navigator.clipboard.writeText(generatedCode.code);
      setCopied(true);
      setNotice('Đã sao chép mã tham gia vào bộ nhớ tạm.');
    } catch {
      setError('Không thể sao chép mã. Vui lòng kiểm tra quyền clipboard hoặc sao chép mã thủ công.');
    } finally {
      setCopying(false);
    }
  }

  return (
    <section className="space-y-3 rounded-2xl border border-blue-200 bg-gradient-to-br from-blue-50 to-white p-4 shadow-sm">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-blue-600 text-white">
          <KeyRound size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-extrabold text-slate-900">Mã tham gia doanh nghiệp</h3>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
            Tạo mã để nhân viên gửi yêu cầu gia nhập {company.name}. Mỗi mã chỉ dùng một lần và hết hạn sau 10 phút.
          </p>
        </div>
      </div>

      {error && (
        <div role="alert" className="flex items-center gap-2 rounded-xl bg-rose-50 p-2.5 text-xs text-rose-700">
          <AlertTriangle size={15} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div role="status" className="flex items-center gap-2 rounded-xl bg-emerald-50 p-2.5 text-xs text-emerald-800">
          <CheckCircle2 size={15} className="shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <button
        type="button"
        disabled={busy}
        onClick={() => void createJoinCode()}
        className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-50"
      >
        <KeyRound size={15} />
        {busy ? 'Đang tạo mã...' : 'Tạo mã tham gia'}
      </button>

      {generatedCode && (
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <p className="text-[11px] font-semibold text-slate-500">Mã dành cho nhân viên của {company.name}</p>
          <p className="my-2 break-all font-mono text-xl font-black tracking-[0.16em] text-slate-900">
            {generatedCode.code}
          </p>
          <button
            type="button"
            disabled={copying}
            onClick={() => void copyJoinCode()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700 transition hover:bg-blue-100 disabled:opacity-50"
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copying ? 'Đang sao chép...' : copied ? 'Đã sao chép' : 'Sao chép mã'}
          </button>
          <p className={`text-xs font-semibold ${remainingSeconds > 0 ? 'text-amber-700' : 'text-rose-700'}`}>
            {remainingSeconds > 0
              ? `Còn hiệu lực ${Math.floor(remainingSeconds / 60)
                  .toString()
                  .padStart(2, '0')}:${(remainingSeconds % 60).toString().padStart(2, '0')} · hết hạn lúc ${new Date(
                  generatedCode.expires_at,
                ).toLocaleTimeString('vi-VN')}`
              : 'Mã đã hết hạn. Hãy tạo mã mới.'}
          </p>
          <p className="mt-2 text-[10px] leading-relaxed text-slate-500">
            Mã chỉ hiển thị sau khi tạo. Nếu đã được sử dụng, mã không thể dùng lại dù vẫn còn hạn.
          </p>
        </div>
      )}
    </section>
  );
}
