const testimonialPortraits = [
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=640&h=640&q=85',
  'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=640&h=640&q=85',
  'https://images.unsplash.com/photo-1531123897727-8f129e1688ce?auto=format&fit=crop&w=640&h=640&q=85',
  'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=640&h=640&q=85',
  'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=640&h=640&q=85',
  'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=640&h=640&q=85'
];

const testimonialAccents = [
  { name: 'orange', color: '#F37F29' },
  { name: 'rose', color: 'var(--color-accent)' },
  { name: 'primary', color: 'var(--color-primary)' }
];

function getInitials(name = '') {
  return name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'AB';
}

function TestimonialCard({ quote, index }) {
  const name = quote.name || quote.author || 'Aliver Biopharm learner';
  const content = quote.content || quote.text || '';
  const role = quote.role || quote.program || quote.designation || '';
  const avatar = quote.avatar || quote.avatar_url || testimonialPortraits[index % testimonialPortraits.length];
  const rating = Math.max(0, Math.min(5, Number(quote.rating) || 0));
  const accent = testimonialAccents[index % testimonialAccents.length];
  const shapeClipId = `testimonial-card-shape-${index}`;

  if (!content) return null;

  return (
    <figure
      className="relative isolate min-w-0 px-0 pb-3 pt-0"
      style={{ '--testimonial-accent': accent.color }}
    >
      <svg aria-hidden="true" className="pointer-events-none absolute h-0 w-0">
        <defs>
          <clipPath id={shapeClipId} clipPathUnits="objectBoundingBox">
            <path d="M .12 0 C .053 0 0 .053 0 .12 L 0 .88 C 0 .94 .04 .98 .10 .96 L .88 .75 C .96 .73 1 .69 1 .61 L 1 .12 C 1 .053 .947 0 .88 0 Z" />
          </clipPath>
        </defs>
      </svg>
      <div
        className="pointer-events-none absolute inset-0 rounded-[2rem]"
        style={{
          backgroundColor: 'var(--testimonial-accent)',
          clipPath: `url(#${shapeClipId})`
        }}
        aria-hidden="true"
      />
      <div
        className="relative mb-5 mr-3 flex min-h-[27rem] flex-col items-center rounded-[2rem] bg-surface px-5 pb-7 pt-[6.8rem] text-center shadow-[0_10px_28px_-24px_rgba(34,33,50,0.45)] sm:min-h-[29rem] sm:px-7"
        style={{
          clipPath: `url(#${shapeClipId})`
        }}
      >
        <div
          className="absolute left-1/2 top-0 flex h-[7.8rem] w-[7.8rem] -translate-x-1/2 -translate-y-[34%] items-center justify-center rounded-full border-[5px] border-white shadow-sm"
          style={{ backgroundColor: 'var(--testimonial-accent)' }}
        >
          <img
            src={avatar}
            alt=""
            loading="lazy"
            decoding="async"
            onError={(event) => {
              event.currentTarget.style.display = 'none';
              event.currentTarget.nextElementSibling.style.display = 'flex';
            }}
            className="h-full w-full rounded-full object-cover"
          />
          <span
            className="absolute inset-0 hidden items-center justify-center rounded-full text-3xl font-extrabold text-white"
            aria-hidden="true"
          >
            {getInitials(name)}
          </span>
          <span className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-success text-sm font-black text-white shadow-sm" aria-label="Verified testimonial">
            ✓
          </span>
        </div>

        <figcaption className="w-full">
          <strong
            className="block break-words text-[1.45rem] font-extrabold leading-tight sm:text-[1.6rem]"
            style={{ color: 'var(--testimonial-accent)' }}
          >
            {name}
          </strong>
          {role && <span className="mt-1 block text-sm font-medium text-text sm:text-base">{role}</span>}
        </figcaption>

        {rating > 0 && (
          <div
            className="mt-4 inline-flex min-w-[8.8rem] items-center justify-center gap-1 rounded-full px-5 py-2 text-lg leading-none tracking-wide text-white shadow-sm"
            style={{ backgroundColor: 'var(--testimonial-accent)' }}
            role="img"
            aria-label={`Rated ${rating} out of 5 stars`}
          >
            {Array.from({ length: 5 }, (_, starIndex) => (
              <span key={starIndex} className={starIndex < rating ? 'opacity-100' : 'opacity-45'}>★</span>
            ))}
          </div>
        )}

        <blockquote className="mt-6 w-full max-w-[19rem] text-[0.9rem] italic leading-[1.65] text-muted sm:text-[0.95rem]">
          {content}
        </blockquote>

        <div
          className="pointer-events-none absolute bottom-6 left-5 flex items-end gap-1 text-[5.3rem] font-black leading-[0.65] tracking-[-0.12em] sm:bottom-7 sm:left-6 sm:text-[5.8rem]"
          style={{ color: 'var(--testimonial-accent)' }}
          aria-hidden="true"
        >
          <span>“</span><span>“</span>
        </div>
      </div>
    </figure>
  );
}

export function TestimonialSlider({ quotes = [] }) {
  if (!Array.isArray(quotes) || quotes.length === 0) return null;
  const visibleQuotes = quotes.filter((quote) => quote?.content || quote?.text).slice(0, 6);

  if (!visibleQuotes.length) return null;

  return (
    <section className="w-full ab-section-surface-accent px-5 py-14 sm:px-8 sm:py-16 lg:px-12" aria-labelledby="testimonials-heading">
      <div className="mx-auto max-w-7xl">
        <header className="mx-auto mb-16 max-w-3xl text-center">
          <h2 id="testimonials-heading" className="text-3xl font-bold text-primary-900 sm:text-4xl">Experiences shared by our learners</h2>
        </header>
        <div className="grid grid-cols-1 items-stretch gap-x-7 gap-y-12 sm:grid-cols-2 lg:grid-cols-3 lg:gap-x-8">
          {visibleQuotes.map((quote, index) => (
            <TestimonialCard
              key={quote.id || `${quote.name || quote.author || 'learner'}-${index}`}
              quote={quote}
              index={index}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
