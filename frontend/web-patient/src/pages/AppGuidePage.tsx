import { ArrowLeft, Download, LockKeyhole, Search, Smartphone, UserRoundCheck } from 'lucide-react';
import { vi } from '../i18n/vi';

const steps = [
  { icon: Search, title: vi.appGuideSearchTitle, description: vi.appGuideSearch },
  { icon: Download, title: vi.appGuideInstallTitle, description: vi.appGuideInstall },
  { icon: LockKeyhole, title: vi.appGuideLoginTitle, description: vi.appGuideLogin },
  { icon: UserRoundCheck, title: vi.appGuideAfterLoginTitle, description: vi.appGuideAfterLogin },
];

export function AppGuidePage({ onBack }: { onBack: () => void }) {
  return (
    <section className="space-y-6">
      <header className="flex items-start gap-4">
        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-blue-100 text-blue-700"><Smartphone size={29} /></span>
        <div>
          <p className="section-eyebrow">{vi.appName}</p>
          <h1 className="page-heading mt-1">{vi.appGuideTitle}</h1>
          <p className="page-subtitle mt-2">{vi.appGuideIntro}</p>
        </div>
      </header>

      <div role="status" className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
        <h2 className="font-extrabold text-amber-950">{vi.appGuideAvailabilityTitle}</h2>
        <p className="mt-2 text-sm leading-6 text-amber-900">{vi.appGuideAvailability}</p>
      </div>

      <ol className="grid gap-4 lg:grid-cols-2">
        {steps.map(({ icon: Icon, title, description }, index) => (
          <li key={title} className="surface-card flex gap-4 p-5">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-700"><Icon size={22} /></span>
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-blue-700">0{index + 1}</p>
              <h2 className="mt-1 font-extrabold text-slate-900">{title}</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">{description}</p>
              {index === 2 && (
                <div className="mt-3 space-y-1 rounded-xl bg-slate-50 p-3 text-xs font-semibold text-slate-700">
                  <p>{vi.appGuideLoginName}</p>
                  <p>{vi.appGuideLoginPassword}</p>
                </div>
              )}
            </div>
          </li>
        ))}
      </ol>

      <button type="button" onClick={onBack} className="secondary-button"><ArrowLeft size={16} />{vi.appGuideBackToPortal}</button>
    </section>
  );
}
