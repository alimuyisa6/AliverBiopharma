import { useNavigate } from 'react-router-dom';
import Icon from '../../components/Icon/Icon';

function formatPrice(plan) {
  const amount = Number(plan.price_amount);
  if (!Number.isFinite(amount)) return 'Contact us';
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

function planFeatures(features) {
  if (Array.isArray(features)) return features.filter(Boolean);
  if (features && typeof features === 'object') {
    return Object.entries(features).filter(([, enabled]) => enabled).map(([name]) => name.replaceAll('_', ' '));
  }
  return [];
}

export function PricingCards({ plans = [], user = null, activeLevelName = "", activeLevelId = null, activeGroupName = "", activeGroupId = null }) {
  const navigate = useNavigate();
  const matchesScope = (plan, arrayKeys, singleKeys, values) => {
    const restriction = arrayKeys.map((key) => plan?.[key]).find((value) => Array.isArray(value) && value.length);
    const single = singleKeys.map((key) => plan?.[key]).find((value) => value != null && value !== '');
    const allowed = restriction || (single != null ? [single] : null);
    return !allowed || values.some((value) => value && allowed.map(String).some((entry) => entry.toLowerCase() === String(value).toLowerCase() || entry.toLowerCase().includes(String(value).toLowerCase()) || String(value).toLowerCase().includes(entry.toLowerCase())));
  };
  const availablePlans = Array.isArray(plans) ? plans.filter((plan) => plan?.id && matchesScope(plan, ['level_ids', 'allowed_levels', 'applicable_levels', 'target_levels'], ['level_id', 'level', 'level_slug'], [activeLevelId, activeLevelName]) && matchesScope(plan, ['group_ids', 'allowed_groups', 'applicable_groups', 'target_groups'], ['group_id', 'group', 'class_name'], [activeGroupId, activeGroupName])) : [];
  const planBadges = {
    'monthly-access': 'Flexible access',
    'quarterly-access': 'Best balance',
    'annual-access': 'Best value'
  };

  const choosePlan = (plan) => {
    const search = `?section=billing&plan_id=${encodeURIComponent(plan.id)}`;
    if (user) {
      navigate(`/profile${search}`, { state: { activeSection: 'billing' } });
      return;
    }
    navigate('/login', { state: { from: { pathname: '/profile', search } } });
  };

  return (
    <section className="w-full bg-secondary-50 px-5 py-10 sm:px-8 sm:py-12 lg:px-12" id="membership" aria-labelledby="pricing-title">
      <div className="mx-auto max-w-7xl">
        <header className="mb-5 max-w-3xl">
          
          <h2 id="pricing-title" className="text-3xl font-bold text-primary-900 sm:text-4xl">Choose your premium access</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">Unlock premium learning materials across your programme. Pay securely in USDT on the TRON network.</p>
        </header>
        {availablePlans.length ? (
          <div className="grid grid-cols-1 items-stretch gap-2 md:grid-cols-2 xl:grid-cols-3">
            {availablePlans.map((plan) => (
              <article key={plan.id} className="flex h-full flex-col rounded-lg border border-slate-200 bg-white p-4 transition-colors hover:border-primary-300">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <h3 className="m-0 text-xl font-bold text-primary-900">{plan.name}</h3>
                  {planBadges[plan.slug] && <span className="rounded-full bg-secondary-100 px-3 py-1 text-xs font-bold text-secondary-800">{planBadges[plan.slug]}</span>}
                </div>
                {plan.description && <p className="mt-2 text-xs leading-5 text-slate-600">{plan.description}</p>}
                <div className="mt-3 border-b border-slate-100 pb-3">
                  <strong className="text-3xl font-extrabold tracking-tight text-primary-900">{formatPrice(plan)}</strong>
                  <span className="ml-2 text-sm text-slate-500">/ {Number(plan.duration_days) || 0} days</span>
                  {plan.slug === 'annual-access' && <p className="mt-1 text-xs font-semibold text-secondary-700">Just ${(Number(plan.price_amount) / 12).toFixed(2)} per month, billed annually.</p>}
                </div>
                <ul className="my-3 grid flex-1 grid-cols-1 gap-x-3 gap-y-2 p-0 sm:grid-cols-2">
                  {planFeatures(plan.features).map((feature, index) => (
                    <li key={`${plan.id}-feature-${index}`} className="flex items-start gap-3 text-sm leading-6 text-slate-700">
                      <span aria-hidden="true" className="mt-0.5 inline-flex h-4 w-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-primary-700 text-white"><svg viewBox="0 0 20 20" fill="none" className="block h-3 w-3"><path d="M4 10.2 8 14l8-8" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /></svg></span>
                      <span>{String(feature)}</span>
                    </li>
                  ))}
                </ul>
                <button type="button" className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary-700 px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-primary-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500" onClick={() => choosePlan(plan)}>
                  Continue with USDT <Icon name="arrow-right" />
                </button>
              </article>
            ))}
          </div>
        ) : (
          <div className="rounded-lg border border-secondary-200 bg-white p-4">
            <h3 className="text-xl font-bold text-primary-900">Premium plans are being prepared</h3>
            <p className="mt-2 text-sm leading-7 text-slate-600">Subscription options will appear here as soon as the plans are published.</p>
          </div>
        )}
      </div>
    </section>
  );
}
