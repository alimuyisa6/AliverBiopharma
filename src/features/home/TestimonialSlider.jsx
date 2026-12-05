import { Icon } from '../../design-system.jsx';

const testimonialPortraits = [
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=640&h=480&q=85',
  'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=640&h=480&q=85',
  'https://images.unsplash.com/photo-1531123897727-8f129e1688ce?auto=format&fit=crop&w=640&h=480&q=85',
  'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=640&h=480&q=85',
  'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=640&h=480&q=85',
  'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=640&h=480&q=85'
];

function getInitials(name = '') {
  return name.trim().split(/\\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'AB';
}

function TestimonialCard({ quote, index }) {
  const name = quote.name || quote.author || 'AliverBiopharm learner';
  const content = quote.content || quote.text || '';
  const role = quote.role || quote.program || '';
  const avatar = quote.avatar || quote.avatar_url || testimonialPortraits[index % testimonialPortraits.length];
  const rating = Math.max(0, Math.min(5, Number(quote.rating) || 0));
  const imageClipId = `testimonial-portrait-${quote.id || index}`.replace(/[^a-zA-Z0-9_-]/g, '');

  if (!content) return null;

  return (
    <figure className="relative isolate h-[470px] min-w-0 overflow-hidden rounded-[2.5rem_0.75rem_2.5rem_0.75rem] border border-primary-200 bg-primary-50 shadow-[0_16px_38px_-22px_rgba(18,59,103,0.5)]">
      <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 600 470" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <clipPath id={imageClipId}>
            <path d="M300 0 H600 V205 C510 190 420 138 385 82 C355 35 330 12 300 0 Z" />
          </clipPath>
        </defs>
        <rect x="0" y="0" width="600" height="470" fill="#E8EFF6" />
        <image href={avatar} x="300" y="0" width="300" height="220" preserveAspectRatio="xMidYMid slice" clipPath={`url(#${imageClipId})`} />
        <path d="M282 -14 C350 25 390 82 430 128 C475 180 535 198 616 205" fill="none" stroke="#C5A04A" strokeWidth="7" />
        <path d="M300 -14 C368 25 408 82 448 128 C493 180 553 216 616 225" fill="none" stroke="#123B67" strokeWidth="7" />
      </svg>
      <div className="absolute inset-x-0 bottom-0 z-[1] flex h-[66%] flex-col justify-end px-5 pb-5 pt-12 sm:px-6 sm:pb-6">
        <span className="mb-1 text-5xl font-bold leading-none text-secondary-500" aria-hidden="true">“</span>
        <blockquote className="line-clamp-5 text-base font-medium leading-7 text-slate-800 sm:text-lg sm:leading-8">{content}</blockquote>
        {rating > 0 && <div className="mt-3 flex shrink-0 gap-1 text-secondary-500" aria-label={`Rated ${rating} out of 5`}>{Array.from({ length: rating }, (_, star) => <Icon key={star} name="star" size={17} className="fill-current" aria-hidden="true" />)}</div>}
        <figcaption className="mt-3 flex min-w-0 shrink-0 items-center gap-3 border-t border-primary-200 pt-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary-900 text-sm font-extrabold text-white" aria-hidden="true">{getInitials(name)}</span>
          <span className="flex min-w-0 flex-col"><strong className="break-words text-sm font-bold text-primary-950 sm:text-base">{name}</strong>{role && <small className="mt-0.5 text-xs leading-5 text-slate-600 sm:text-sm">{role}</small>}</span>
        </figcaption>
      </div>
    </figure>
  );
}

export function TestimonialSlider({ quotes = [] }) {
  if (!Array.isArray(quotes) || quotes.length === 0) return null;
  const visibleQuotes = quotes.filter((quote) => quote?.content || quote?.text).slice(0, 6);

  if (!visibleQuotes.length) return null;

  return (
    <section className="w-full bg-white px-5 py-10 sm:px-8 sm:py-12 lg:px-12" aria-labelledby="testimonials-heading">
      <div className="mx-auto max-w-7xl">
        <header className="mx-auto mb-7 max-w-3xl text-center">
          <h2 id="testimonials-heading" className="text-3xl font-bold text-primary-900 sm:text-4xl">Experiences shared by our learners</h2>
        </header>
        <div className="grid grid-cols-1 items-stretch gap-5 md:grid-cols-2 xl:grid-cols-3">
          {visibleQuotes.map((quote, index) => <TestimonialCard key={quote.id || `${quote.name || quote.author || 'learner'}-${index}`} quote={quote} index={index} />)}
        </div>
      </div>
    </section>
  );
}
