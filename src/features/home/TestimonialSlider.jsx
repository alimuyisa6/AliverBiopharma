import { Icon } from '../../design-system.jsx';

function getInitials(name = '') {
  return name.trim().split(/\\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'AB';
}

export function TestimonialSlider({ quotes = [] }) {
  if (!Array.isArray(quotes) || quotes.length === 0) return null;

  return (
    <section className="w-full bg-white px-5 py-10 sm:px-8 sm:py-12 lg:px-12" aria-labelledby="testimonials-heading">
      <div className="mx-auto max-w-7xl">
        <header className="mx-auto mb-5 max-w-3xl text-center">
          
          <h2 id="testimonials-heading" className="text-3xl font-bold text-primary-900 sm:text-4xl">Experiences shared by our learners</h2>
        </header>
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
          {quotes.slice(0, 6).map((quote, index) => {
            const name = quote.name || quote.author || 'AliverBiopharm learner';
            const content = quote.content || quote.text || '';
            const role = quote.role || quote.program || '';
            const avatar = quote.avatar || quote.avatar_url || '';
            const rating = Math.max(0, Math.min(5, Number(quote.rating) || 0));
            if (!content) return null;
            return (
              <figure className="flex h-full flex-col rounded-lg border border-slate-200 bg-primary-50 p-3" key={quote.id || `${name}-${index}`}>
                <span className="text-5xl font-bold leading-none text-secondary-400" aria-hidden="true">“</span>
                <blockquote className="mt-2 flex-1 text-sm leading-6 text-slate-700">{content}</blockquote>
                {rating > 0 && <div className="mt-5 flex gap-1 text-secondary-500" aria-label={`Rated ${rating} out of 5`}>{Array.from({ length: rating }, (_, star) => <Icon key={star} name="star" size={16} className="fill-current" aria-hidden="true" />)}</div>}
                <figcaption className="mt-3 flex items-center gap-2 border-t border-primary-100 pt-3">
                  {avatar ? <img src={avatar} alt="" className="h-8 w-8 rounded-full object-cover" loading="lazy" /> : <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary-100 text-sm font-extrabold text-primary-800" aria-hidden="true">{getInitials(name)}</span>}
                  <span className="flex min-w-0 flex-col"><strong className="truncate text-sm font-bold text-primary-900">{name}</strong>{role && <small className="mt-0.5 text-xs text-slate-500">{role}</small>}</span>
                </figcaption>
              </figure>
            );
          })}
        </div>
      </div>
    </section>
  );
}
