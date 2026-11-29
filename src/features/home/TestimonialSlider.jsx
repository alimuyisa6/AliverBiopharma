import { Icon } from '../../design-system.jsx';

function getInitials(name = '') {
  return name.trim().split(/\\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'AB';
}

export function TestimonialSlider({ quotes = [] }) {
  if (!Array.isArray(quotes) || quotes.length === 0) return null;

  return (
    <section className="w-full bg-white px-5 py-10 sm:px-8 sm:py-12 lg:px-12" aria-labelledby="testimonials-heading">
      <div className="mx-auto max-w-7xl">
        <header className="mx-auto mb-7 max-w-3xl text-center">
          <h2 id="testimonials-heading" className="text-3xl font-bold text-primary-900 sm:text-4xl">Experiences shared by our learners</h2>
        </header>
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {quotes.slice(0, 6).map((quote, index) => {
            const name = quote.name || quote.author || 'AliverBiopharm learner';
            const content = quote.content || quote.text || '';
            const role = quote.role || quote.program || '';
            const avatar = quote.avatar || quote.avatar_url || '';
            const rating = Math.max(0, Math.min(5, Number(quote.rating) || 0));
            if (!content) return null;
            return (
              <figure className="relative isolate h-[450px] sm:h-[470px] overflow-hidden rounded-[2.75rem_0.75rem_2.75rem_0.75rem] border-2 border-primary-200 bg-primary-50 shadow-[0_14px_35px_-20px_rgba(18,59,103,0.45)]" key={quote.id || `${name}-${index}`}>
                <div className="absolute right-0 top-0 h-[48%] w-[72%] overflow-hidden rounded-bl-[9rem] rounded-tr-[2.75rem] bg-primary-100">
                  {avatar ? (
                    <img src={avatar} alt={`Portrait of ${name}`} className="h-full w-full object-cover object-center" loading="lazy" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-primary-100 text-5xl font-extrabold text-primary-700" aria-hidden="true">{getInitials(name)}</div>
                  )}
                </div>
                <svg className="pointer-events-none absolute inset-0 z-[1] h-full w-full" viewBox="0 0 600 470" preserveAspectRatio="none" aria-hidden="true">
                  <path d="M300 0 C365 72 445 155 600 205" fill="none" stroke="#C5A04A" strokeWidth="5" />
                  <path d="M300 9 C365 81 445 164 600 214" fill="none" stroke="#123B67" strokeWidth="5" />
                </svg>
                <div className="absolute inset-x-0 bottom-0 z-[2] flex h-[66%] flex-col justify-end bg-primary-50 px-5 pb-5 pt-12 sm:px-6 sm:pb-6">
                  <span className="mb-1 text-5xl font-bold leading-none text-secondary-500" aria-hidden="true">“</span>
                  <blockquote className="max-w-[95%] text-base font-medium leading-7 text-slate-800 sm:text-lg sm:leading-8">{content}</blockquote>
                  {rating > 0 && <div className="mt-4 flex gap-1 text-secondary-500" aria-label={`Rated ${rating} out of 5`}>{Array.from({ length: rating }, (_, star) => <Icon key={star} name="star" size={17} className="fill-current" aria-hidden="true" />)}</div>}
                  <figcaption className="mt-4 flex min-w-0 items-center gap-3 border-t border-primary-200 pt-3">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary-900 text-sm font-extrabold text-white" aria-hidden="true">{getInitials(name)}</span>
                    <span className="flex min-w-0 flex-col"><strong className="break-words text-sm font-bold text-primary-950 sm:text-base">{name}</strong>{role && <small className="mt-0.5 text-xs leading-5 text-slate-600 sm:text-sm">{role}</small>}</span>
                  </figcaption>
                </div>
              </figure>
            );
          })}
        </div>
      </div>
    </section>
  );
}
