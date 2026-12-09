import { FeatureMenu } from '../components/FeatureMenu';
import { HospitalPromotionCarousel } from '../components/HospitalPromotionCarousel';
import { vi } from '../i18n/vi';
import type { PatientPage, PreviewFeature } from '../types/navigation';

export function HomePage({
  onNavigate,
  onPreview,
}: {
  token?: string;
  onNavigate: (page: PatientPage) => void;
  onPreview: (feature: PreviewFeature) => void;
}) {
  return (
    <section className="space-y-4">
      <HospitalPromotionCarousel audience="patient" onAction={(index) => onNavigate(index === 0 ? 'appointments' : index === 1 ? 'features' : 'profile')} />
      <header className="hospital-brand-card">
        <h1 className="text-2xl font-black tracking-tight text-blue-800">{vi.homeWelcomeTitle}</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">{vi.homeWelcome}</p>
      </header>

      <FeatureMenu onNavigate={onNavigate} onPreview={onPreview} />
    </section>
  );
}
