import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Building2, CalendarDays, HeartPulse, Pause, Play } from 'lucide-react';
import { vi } from '../i18n/vi';

type Audience = 'patient' | 'enterprise';
const icons = [CalendarDays, HeartPulse, Building2];

export function HospitalPromotionCarousel({ audience, onAction }: { audience: Audience; onAction: (slideIndex: number) => void }) {
  const slides = audience === 'enterprise'
    ? (vi.webEnterprisePromotionSlides ?? vi.webPromotionSlides)
    : vi.webPromotionSlides;
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const SlideIcon = icons[activeIndex];

  useEffect(() => {
    if (paused) return;
    const timer = window.setInterval(() => setActiveIndex((index) => (index + 1) % slides.length), 5000);
    return () => window.clearInterval(timer);
  }, [paused, slides.length]);

  return (
    <section className="web-promotion relative isolate overflow-hidden rounded-[1.6rem] text-white shadow-lg shadow-blue-950/10" aria-roledescription="carousel" aria-label={vi.webPromotionLabel} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <div className="absolute -right-10 -top-20 -z-10 h-72 w-72 rounded-full bg-white/10 blur-2xl" aria-hidden="true" />
      <div className="grid min-h-[15rem] items-center gap-6 px-6 py-7 sm:grid-cols-[minmax(0,1.2fr)_minmax(14rem,.8fr)] sm:px-9 sm:py-8 lg:min-h-[17rem] lg:px-12">
        <div key={activeIndex} className="web-promotion-copy">
          <span className="inline-flex rounded-full border border-white/25 bg-white/10 px-3 py-1 text-xs font-bold tracking-wide text-blue-50">{vi.webPromotionLabel}</span>
          <h1 className="mt-4 max-w-2xl text-2xl font-black leading-tight tracking-tight sm:text-3xl lg:text-4xl">{slides[activeIndex].title}</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-blue-50 sm:text-base">{slides[activeIndex].description}</p>
          <button type="button" onClick={() => onAction(activeIndex)} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-extrabold text-blue-800 shadow-sm transition hover:bg-blue-50">{slides[activeIndex].action}<ArrowRight size={16} aria-hidden="true" /></button>
        </div>
        <div className="hidden min-h-40 items-center justify-center sm:flex" aria-hidden="true">
          <div className="relative grid h-48 w-48 place-items-center rounded-full border border-white/20 bg-white/10 shadow-inner lg:h-56 lg:w-56">
            <div className="grid h-28 w-28 place-items-center rounded-[2rem] bg-white text-blue-700 shadow-xl shadow-blue-950/20 lg:h-32 lg:w-32"><SlideIcon size={56} strokeWidth={1.6} /></div>
            <span className="absolute right-1 top-6 grid h-12 w-12 place-items-center rounded-2xl border border-white/30 bg-white/15"><HeartPulse size={24} /></span>
            <span className="absolute bottom-4 left-0 grid h-11 w-11 place-items-center rounded-2xl border border-white/30 bg-white/15"><Building2 size={22} /></span>
          </div>
        </div>
      </div>
      <div className="absolute bottom-3 right-4 flex items-center gap-2 sm:bottom-4 sm:right-6">
        <button type="button" className="web-carousel-control" aria-label={vi.webPromotionPrevious} onClick={() => setActiveIndex((activeIndex + slides.length - 1) % slides.length)}><ArrowLeft size={16} /></button>
        {slides.map((slide, index) => <button key={slide.title} type="button" aria-label={(index + 1) + ' / ' + slides.length} aria-current={activeIndex === index ? 'true' : undefined} className={'web-carousel-dot ' + (activeIndex === index ? 'web-carousel-dot-active' : '')} onClick={() => setActiveIndex(index)} />)}
        <button type="button" className="web-carousel-control" aria-label={vi.webPromotionNext} onClick={() => setActiveIndex((activeIndex + 1) % slides.length)}><ArrowRight size={16} /></button>
        <button type="button" className="web-carousel-control" aria-label={paused ? vi.webPromotionPlay : vi.webPromotionPause} onClick={() => setPaused(!paused)}>{paused ? <Play size={15} /> : <Pause size={15} />}</button>
      </div>
    </section>
  );
}
