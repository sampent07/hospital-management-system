import { Building2, Clock3, HeartPulse, Phone } from 'lucide-react';
import { vi } from '../i18n/vi';

export function HospitalWebFooter({ onOpenGuide }: { onOpenGuide?: () => void }) {
  return (
    <footer className="web-footer">
      <div className="mx-auto grid max-w-[100rem] gap-8 px-6 py-10 sm:grid-cols-2 sm:px-8 lg:grid-cols-[1.1fr_.8fr_1.2fr] lg:px-10 lg:py-12">
        <section>
          <div className="flex items-center gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-blue-600 text-white"><Building2 size={23} /></span>
            <div><h2 className="font-extrabold text-slate-950">{vi.hospitalDemoName}</h2><p className="mt-0.5 text-xs font-semibold text-blue-700">{vi.appName}</p></div>
          </div>
          <p className="mt-4 max-w-sm text-sm leading-6 text-slate-600">{vi.webFooterAbout}</p>
          <p className="mt-5 text-xs text-slate-500">(c) {new Date().getFullYear()} Smart OPD. {vi.webFooterCopyright}</p>
        </section>
        <section>
          <h2 className="font-extrabold text-slate-900">{vi.webFooterContact}</h2>
          <a href="tel:19007178" className="mt-4 inline-flex items-center gap-2 rounded-xl border border-blue-100 bg-blue-50 px-3 py-2.5 text-sm font-extrabold text-blue-800 hover:bg-blue-100"><Phone size={16} />1900 7178</a>
          <p className="mt-2 text-xs text-slate-500">{vi.webFooterHotline}</p>
          <p className="mt-4 inline-flex items-center gap-2 text-xs text-slate-500"><Clock3 size={15} />{vi.hospitalHours}</p>
        </section>
        <section className="rounded-2xl border border-blue-100 bg-gradient-to-br from-blue-50 to-white p-5 sm:col-span-2 lg:col-span-1">
          <div className="flex items-start gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white text-blue-700 shadow-sm"><HeartPulse size={23} /></span>
            <div><h2 className="font-extrabold text-slate-900">{vi.webFooterAppTitle}</h2><p className="mt-2 text-sm leading-6 text-slate-600">{vi.webFooterAppDescription}</p></div>
          </div>
          {onOpenGuide ? (
            <button type="button" onClick={onOpenGuide} className="mt-4 inline-flex rounded-lg bg-blue-700 px-3 py-2 text-xs font-bold text-white hover:bg-blue-800">{vi.appGuideOpen}</button>
          ) : (
            <span className="mt-4 inline-flex rounded-lg bg-slate-100 px-3 py-2 text-xs font-bold text-slate-600">{vi.webFooterAppComingSoon}</span>
          )}
        </section>
      </div>
    </footer>
  );
}
