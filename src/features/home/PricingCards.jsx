import Icon from '../../components/Icon/Icon';
import { useNavigate } from 'react-router-dom';

function formatPrice(plan) {
  const amount = Number(plan.price_amount);
  if (!Number.isFinite(amount)) return '';
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: String(plan.currency || 'USD').toUpperCase(),
      maximumFractionDigits: 2
    }).format(amount);
  } catch {
    return `${plan.currency || ''} ${amount.toLocaleString()}`.trim();
  }
}

export function PricingCards({ plans = [], pageContent = {}, user = null }) {
  const navigate = useNavigate();
  const sectionHeader = pageContent.section_header || {};
  const emptyState = pageContent.empty_state || {};

  const choosePlan = (plan) => {
    const search = `?section=billing&plan_id=${encodeURIComponent(plan.id)}`;
    if (user) {
      navigate(`/profile${search}`, { state: { activeSection: 'billing' } });
      return;
    }
    navigate('/login', { state: { from: { pathname: '/profile', search } } });
  };

  return (
    <section className="w-full bg-white px-5 py-10 sm:px-8 sm:py-12 lg:px-12" id="membership" aria-labelledby="pricing-title">
      <div className="mx-auto max-w-7xl">
        <header className="mb-5 max-w-3xl">
          <h2 id="pricing-title" className="text-3xl font-bold text-primary-900 sm:text-4xl">{sectionHeader.title}</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">{sectionHeader.description}</p>
        </header>
        {plans.length ? (
          <div className="grid grid-cols-1 items-stretch gap-2 md:grid-cols-2 xl:grid-cols-3">
            {plans.map((plan) => (
              <article key={plan.id} className="flex h-full flex-col border-t border-slate-200 bg-transparent py-5 transition-colors first:border-t-0 md:first:border-t [&:nth-child(-n+2)]:border-t-0 xl:[&:nth-child(-n+3)]:border-t-0">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <h3 className="m-0 text-xl font-bold text-primary-900">{plan.name}</h3>
                  {plan.badge_label && <span className="rounded-full bg-secondary-100 px-3 py-1 text-xs font-bold text-secondary-800">{plan.badge_label}</span>}
                </div>
                {plan.description && <p className="mt-2 text-xs leading-5 text-slate-600">{plan.description}</p>}
                <div className="mt-3 border-b border-slate-100 pb-3">
                  <strong className="text-3xl font-extrabold tracking-tight text-primary-900">{formatPrice(plan)}</strong>
                  {plan.duration_label && <span className="ml-2 text-sm text-slate-500">/ {plan.duration_label}</span>}
                  {plan.billing_caption && <p className="mt-1 text-xs font-semibold text-primary-800">{plan.billing_caption}</p>}
                </div>
                <ul className="my-3 grid flex-1 grid-cols-1 gap-x-3 gap-y-2 p-0 sm:grid-cols-2">
                  {(Array.isArray(plan.features) ? plan.features : []).map((feature, index) => (
                    <li key={`${plan.id}-feature-${index}`} className="flex items-start gap-3 text-sm leading-6 text-slate-700">
                      <span aria-hidden="true" className="mt-0.5 inline-flex h-4 w-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-primary-700 text-white"><Icon name="check" size={12} /></span>
                      <span>{String(feature)}</span>
                    </li>
                  ))}
                </ul>
                <button type="button" className="ab-home-action ab-btn-primary inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border px-5 py-3 text-sm font-bold shadow-sm transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500" onClick={() => choosePlan(plan)}>
                  {plan.action_label}
                </button>
              </article>
            ))}
          </div>
        ) : (
          <div className="border-t border-secondary-200 py-5">
            <h3 className="text-xl font-bold text-primary-900">{emptyState.title}</h3>
            <p className="mt-2 text-sm leading-7 text-slate-600">{emptyState.description}</p>
          </div>
        )}
      </div>
    </section>
  );
}
