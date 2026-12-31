import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { getSubscriptionPlans } from '../api/cachedClient';
import { getCachedStale } from '../utils/cache';
import PageHeader from '../components/PageHeader/PageHeader';
import { PricingCards } from '../features/home/PricingCards';

export default function SubscriptionPlans() {
  const { user } = useAuth();
  const [catalogue, setCatalogue] = useState(() => {
    const cached = getCachedStale('subscription_plans_v2');
    return cached && typeof cached === 'object' ? cached : { plans: [], page_content: {} };
  });
  const [loading, setLoading] = useState(() => !catalogue.plans?.length);

  useEffect(() => {
    let cancelled = false;
    getSubscriptionPlans()
      .then((result) => {
        if (!cancelled) {
          setCatalogue({
            plans: Array.isArray(result?.plans) ? result.plans : [],
            page_content: result?.page_content || {},
          });
        }
      })
      .catch(() => {
        if (!cancelled) setCatalogue({ plans: [], page_content: {} });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const pageContent = catalogue.page_content || {};

  return (
    <main className="min-h-screen bg-background text-foreground">
      {pageContent.page_header && (
        <PageHeader
          title={pageContent.page_header.title}
          description={pageContent.page_header.description}
        />
      )}
      {loading && !catalogue.plans.length ? (
        <div className="mx-auto max-w-7xl px-5 py-12 text-sm text-muted sm:px-8" role="status">{pageContent.loading?.title || ''}</div>
      ) : (
        <PricingCards plans={catalogue.plans} pageContent={pageContent} user={user} />
      )}
      <div className="mx-auto max-w-7xl px-5 pb-12 sm:px-8">
        <Link to="/" className="text-sm font-semibold text-primary-700 hover:text-primary-800">{pageContent.back_home?.title || ''}</Link>
      </div>
    </main>
  );
}
