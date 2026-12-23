import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useLayout } from '../contexts/LayoutContext';
import { getSubscriptionPlans } from '../api/cachedClient';
import { getCachedStale } from '../utils/cache';
import PageHeader from '../components/PageHeader/PageHeader';
import { PricingCards } from '../features/home/PricingCards';

export default function SubscriptionPlans() {
  const { user } = useAuth();
  const { level, activeGroupId, groups } = useLayout();
  const [plans, setPlans] = useState(() => {
    const cached = getCachedStale('subscription_plans');
    return Array.isArray(cached) ? cached : [];
  });
  const [loading, setLoading] = useState(!plans.length);
  const activeGroup = groups?.find((group) => String(group.id) === String(activeGroupId));

  useEffect(() => {
    let cancelled = false;
    getSubscriptionPlans()
      .then((result) => {
        if (!cancelled) setPlans(Array.isArray(result) ? result : []);
      })
      .catch(() => {
        if (!cancelled) setPlans([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, []);

  return (
    <main className="min-h-screen bg-background text-foreground">
      <PageHeader title="Subscription plans" description="Choose the access that suits your learning." />
      {loading && !plans.length ? (
        <div className="mx-auto max-w-7xl px-5 py-12 text-sm text-muted sm:px-8">Loading available plans…</div>
      ) : (
        <PricingCards
          plans={plans}
          user={user}
          activeLevelName={level?.display_name || user?.profile?.track || ''}
          activeLevelId={level?.id || null}
          activeGroupName={activeGroup?.name || ''}
          activeGroupId={activeGroupId || null}
        />
      )}
      <div className="mx-auto max-w-7xl px-5 pb-12 sm:px-8">
        <Link to="/" className="text-sm font-semibold text-primary-700 hover:text-primary-800">← Back to home</Link>
      </div>
    </main>
  );
}
