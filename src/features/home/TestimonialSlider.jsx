const testimonialPortraits = [
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=640&h=640&q=85',
  'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=640&h=640&q=85',
  'https://images.unsplash.com/photo-1531123897727-8f129e1688ce?auto=format&fit=crop&w=640&h=640&q=85',
  'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=640&h=640&q=85',
  'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=640&h=640&q=85',
  'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=640&h=640&q=85'
];

function getInitials(name = '') {
  return name.trim().split(/\\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'AB';
}

function TestimonialCard({ quote, index }) {
  const name = quote.name || quote.author || 'Aliver Biopharma learner';
  const content = quote.content || quote.text || '';
  const role = quote.role || quote.program || '';
  const avatar = quote.avatar || quote.avatar_url || testimonialPortraits[index % testimonialPortraits.length];
  const rating = Math.max(0, Math.min(5, Number(quote.rating) || 0));

  if (!content) return null;

  return (
    <figure className={`ab-testimonial-card relative z-10 flex min-h-[25rem] min-w-0 flex-col rounded-2xl border border-slate-100 bg-white p-7 shadow-[0_18px_48px_-28px_rgba(20,35,68,0.28)] sm:p-9 ${index % 2 === 1 ? 'md:mt-20' : ''}`}>
      <img
        src={avatar}
        alt=""
        loading="lazy"
        decoding="async"
        className="mb-8 h-24 w-24 shrink-0 rounded-full border-4 border-white object-cover shadow-sm sm:h-28 sm:w-28"
      />
      <blockquote className="max-w-[34rem] text-base font-medium leading-8 text-slate-700 sm:text-lg sm:leading-9">
        {content}
      </blockquote>
      {rating > 0 && (
        <p className="mt-3 text-sm font-semibold tracking-wide text-amber-600" aria-label={`Rated ${rating} out of 5`}>
          {'★'.repeat(rating)}<span className="sr-only"> Rated {rating} out of 5</span>
        </p>
      )}
      <figcaption className="mt-auto pt-8">
        <strong className="block text-xl font-extrabold leading-tight text-slate-950 sm:text-2xl">{name}</strong>
        {role && <span className="mt-1 block text-sm italic leading-6 text-slate-500 sm:text-base">{role}</span>}
      </figcaption>
    </figure>
  );
}

export function TestimonialSlider({ quotes = [] }) {
  if (!Array.isArray(quotes) || quotes.length === 0) return null;
  const visibleQuotes = quotes.filter((quote) => quote?.content || quote?.text).slice(0, 6);

  if (!visibleQuotes.length) return null;

  return (
    <section className="relative isolate w-full overflow-hidden bg-[#f8f9ff] px-5 py-14 sm:px-8 sm:py-20 lg:px-12" aria-labelledby="testimonials-heading">
      <div className="pointer-events-none absolute left-1/2 top-1/2 z-[-1] h-[38rem] w-[min(88vw,64rem)] -translate-x-1/2 -translate-y-1/2 rounded-[42%_58%_53%_47%/38%_37%_63%_62%] bg-[#f0f1ff]" aria-hidden="true" />
      <div className="mx-auto max-w-6xl">
        <header className="mx-auto mb-12 max-w-3xl text-center">
          <h2 id="testimonials-heading" className="text-3xl font-bold text-primary-900 sm:text-4xl">Experiences shared by our learners</h2>
        </header>
        <div className="grid grid-cols-1 items-start gap-6 md:grid-cols-2 md:gap-x-12 md:gap-y-8">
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
