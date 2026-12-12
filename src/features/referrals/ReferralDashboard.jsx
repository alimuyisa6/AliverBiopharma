import { useEffect, useState } from 'react';
import { getReferralStats } from '../../api/client';
import Icon from '../../components/Icon/Icon';
import Spinner from '../../components/Spinner/Spinner';
import { useToast } from '../../components/Toast/Toast';
import { Link } from 'react-router-dom';

const panelClass = 'rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6';
const headingClass = 'text-lg font-extrabold text-primary-900 sm:text-xl';

function formatAmount(value) {
  const amount = Number(value);
  return Number.isFinite(amount) ? amount.toFixed(2) : '0.00';
}

export default function ReferralDashboard() {
  const [referral, setReferral] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const addToast = useToast();

  useEffect(() => {
    let active = true;
    getReferralStats()
      .then((data) => {
        if (!active) return;
        if (!data || typeof data !== 'object') throw new Error('Referral information is unavailable.');
        setReferral(data);
      })
      .catch((loadError) => {
        if (active) setError(loadError?.message || 'Unable to load your referral information.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const copyText = async (value, successMessage) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      addToast(successMessage, 'success');
    } catch {
      addToast('Unable to copy. Please try again.', 'error');
    }
  };

  const inviteLink = referral?.referral_code
    ? `${window.location.origin}/register?ref=${encodeURIComponent(referral.referral_code)}`
    : '';

  return (
    <div className="space-y-5">
      <header className="rounded-2xl bg-primary-900 p-5 text-white shadow-card sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-xs font-extrabold uppercase tracking-wider text-primary-200">Share learning. Earn rewards.</p>
            <h2 className="mt-2 text-2xl font-extrabold text-white sm:text-3xl">Your referral programme</h2>
            <p className="mt-3 text-sm leading-7 text-primary-50">Invite fellow learners, follow successful referrals and track the rewards recorded on your account.</p>
          </div>
          <Link to="/referrals/how-it-works" className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/30 px-4 py-2 text-sm font-bold text-white no-underline transition hover:bg-white/10">
            How it works <Icon name="arrow-up-right" />
          </Link>
        </div>
        {loading ? <div className="mt-6"><Spinner context="data" size="sm" /></div> : error ? (
          <div className="mt-5 rounded-xl border border-white/20 bg-white/10 p-4 text-sm text-white" role="alert">{error}</div>
        ) : (
          <div className="mt-6 grid gap-4 rounded-xl border border-white/15 bg-white/10 p-4 sm:grid-cols-[1fr_auto_auto] sm:items-center">
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-wider text-primary-100">Your personal referral code</p>
              <p className="mt-1 break-all text-2xl font-extrabold tracking-wider text-white">{referral?.referral_code || 'Not available'}</p>
              <p className="mt-2 break-all text-xs text-primary-100">{inviteLink || 'A referral link will appear when your code is available.'}</p>
            </div>
            <button type="button" disabled={!referral?.referral_code} onClick={() => copyText(referral?.referral_code, 'Referral code copied.')} className="ab-btn-primary">
              <Icon name="copy" /> Copy code
            </button>
            <button type="button" disabled={!inviteLink} onClick={() => copyText(inviteLink, 'Referral link copied. Share it with a friend.')} className="ab-btn-primary">
              <Icon name="link" /> Copy link
            </button>
          </div>
        )}
      </header>

      {!loading && referral && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <article className={panelClass}><p className="text-sm font-semibold text-muted">Learners referred</p><p className="mt-2 text-3xl font-extrabold text-primary-900">{Number(referral.referral_count) || 0}</p></article>
            <article className={panelClass}><p className="text-sm font-semibold text-muted">XP recorded</p><p className="mt-2 text-3xl font-extrabold text-primary-900">{Number(referral.total_xp_earned) || 0}</p></article>
            <article className={panelClass}><p className="text-sm font-semibold text-muted">Reward currencies</p><p className="mt-2 text-3xl font-extrabold text-primary-900">{Object.keys(referral.balances || {}).length}</p></article>
            <article className={panelClass}><p className="text-sm font-semibold text-muted">Referral records</p><p className="mt-2 text-3xl font-extrabold text-primary-900">{Array.isArray(referral.referrals) ? referral.referrals.length : 0}</p></article>
          </div>

          <div className="grid gap-5 xl:grid-cols-[1.1fr_0.9fr]">
            <section className={panelClass}>
              <h3 className={headingClass}>Reward balances</h3>
              {Object.keys(referral.balances || {}).length ? (
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {Object.entries(referral.balances).map(([currency, amount]) => (
                    <div key={currency} className="rounded-xl bg-primary-50 p-4">
                      <p className="text-sm font-semibold text-primary-800">{currency} available</p>
                      <p className="mt-1 text-2xl font-extrabold text-primary-900">{formatAmount(amount)}</p>
                    </div>
                  ))}
                </div>
              ) : <p className="mt-3 text-sm leading-6 text-muted">No monetary rewards have been recorded yet.</p>}
              {referral.programme?.is_active && (
                <div className="mt-5 rounded-xl bg-secondary-50 p-4 text-sm leading-7 text-secondary-900">
                  <strong className="block">Current programme rules</strong>
                  {formatAmount(referral.programme.referral_reward_amount)} {referral.programme.referral_reward_currency} per eligible premium referral. Payout eligibility begins at {referral.programme.withdrawal_eligibility_referrals} successful premium referrals. Subscription commission unlocks at {referral.programme.commission_unlock_referrals} referrals.
                </div>
              )}
            </section>
            <section className={panelClass}>
              <h3 className={headingClass}>Payout requests</h3>
              {Array.isArray(referral.payouts) && referral.payouts.length ? (
                <div className="mt-4 space-y-3">
                  {referral.payouts.map((item) => (
                    <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-4">
                      <div><p className="font-bold text-primary-900">{formatAmount(item.amount)} {item.currency}</p><p className="mt-1 text-xs text-muted">{item.created_at ? new Date(item.created_at).toLocaleDateString() : '—'} · {item.payout_method || 'Payout method not set'}</p></div>
                      <span className="rounded-full bg-primary-50 px-3 py-1 text-xs font-bold capitalize text-primary-800">{String(item.status || '').replace(/_/g, ' ')}</span>
                    </div>
                  ))}
                </div>
              ) : <p className="mt-3 text-sm text-muted">No payout requests yet.</p>}
            </section>
          </div>

          <section className={panelClass}>
            <div className="flex flex-wrap items-center justify-between gap-3"><h3 className={headingClass}>Reward history</h3><span className="text-sm text-muted">{Array.isArray(referral.rewards) ? referral.rewards.length : 0} entries</span></div>
            {Array.isArray(referral.rewards) && referral.rewards.length ? (
              <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[520px] text-left text-sm"><thead><tr className="border-b border-border text-xs uppercase tracking-wide text-muted"><th className="px-3 py-3">Date</th><th className="px-3 py-3">Reward</th><th className="px-3 py-3">Status</th><th className="px-3 py-3 text-right">Amount</th></tr></thead><tbody>{referral.rewards.map((item) => <tr key={item.id} className="border-b border-slate-100 last:border-0"><td className="px-3 py-3">{item.created_at ? new Date(item.created_at).toLocaleDateString() : '—'}</td><td className="px-3 py-3">{String(item.reward_type || '').replace(/_/g, ' ')}</td><td className="px-3 py-3 capitalize">{String(item.status || '').replace(/_/g, ' ')}</td><td className="px-3 py-3 text-right font-bold">{formatAmount(item.amount)} {item.currency}</td></tr>)}</tbody></table></div>
            ) : <p className="mt-3 text-sm text-muted">No monetary rewards have been earned yet.</p>}
          </section>

          <section className={panelClass}>
            <div className="flex flex-wrap items-center justify-between gap-3"><h3 className={headingClass}>Referral activity</h3><span className="text-sm text-muted">{Array.isArray(referral.referrals) ? referral.referrals.length : 0} records</span></div>
            {Array.isArray(referral.referrals) && referral.referrals.length ? (
              <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[540px] text-left text-sm"><thead><tr className="border-b border-border text-xs uppercase tracking-wide text-muted"><th className="px-3 py-3">Date</th><th className="px-3 py-3">Referral</th><th className="px-3 py-3">Status</th><th className="px-3 py-3 text-right">XP</th></tr></thead><tbody>{referral.referrals.map((item) => <tr key={item.id} className="border-b border-slate-100 last:border-0"><td className="px-3 py-4">{item.created_at ? new Date(item.created_at).toLocaleDateString() : '—'}</td><td className="px-3 py-4 font-semibold text-primary-900">Invited learner</td><td className="px-3 py-4 capitalize"><span className="inline-flex rounded-full bg-primary-50 px-3 py-1 text-xs font-bold text-primary-800">{String(item.status || 'pending').replace(/[_-]/g, ' ')}</span></td><td className="px-3 py-4 text-right font-bold text-primary-800">{Number(item.xp_awarded) || 0}</td></tr>)}</tbody></table></div>
            ) : <p className="mt-4 text-sm leading-6 text-muted">No referral activity has been recorded yet. Share your code to invite your first learner.</p>}
          </section>
        </>
      )}
    </div>
  );
}
