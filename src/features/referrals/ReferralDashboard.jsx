import { useEffect, useMemo, useState } from 'react';
import { getReferralStats } from '../../api/client';
import Icon from '../../components/Icon/Icon';
import Spinner from '../../components/Spinner/Spinner';
import { useToast } from '../../components/Toast/Toast';

const panel = 'rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6';
const heading = 'text-lg font-extrabold text-primary-950 sm:text-xl';
const periods = [{ value: 15, label: '15 days' }, { value: 30, label: '30 days' }, { value: 90, label: '90 days' }];
const money = (value) => (Number.isFinite(Number(value)) ? Number(value).toFixed(2) : '0.00');
const dateText = (value) => new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

function EarningsChart({ data }) {
  const width = 760;
  const height = 220;
  const max = Math.max(1, ...data.map((item) => item.amount));
  const points = data.map((item, index) => ({
    ...item,
    x: 16 + (index / Math.max(1, data.length - 1)) * 728,
    y: 16 + (1 - item.amount / max) * 158
  }));
  const line = points.map((point, index) => `${index ? 'L' : 'M'} ${point.x} ${point.y}`).join(' ');
  const area = `${line} L 744 174 L 16 174 Z`;
  return <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Daily referral earnings chart" className="mt-5 h-auto w-full">
    {[0, 1, 2, 3].map((n) => <line key={n} x1="16" x2="744" y1={16 + n * 52.6} y2={16 + n * 52.6} stroke="#E2E8F0" strokeDasharray="4 6" />)}
    <path d={area} fill="#00B2FF" fillOpacity=".12" />
    <path d={line} fill="none" stroke="#0292D3" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
    {points.filter((point, index) => index === 0 || index === points.length - 1 || point.amount > 0).map((point) => <circle key={point.date.toISOString()} cx={point.x} cy={point.y} r="4" fill="white" stroke="#0292D3" strokeWidth="2.5" />)}
    <text x="16" y="205" fill="#64748B" fontSize="11">{dateText(data[0].date)}</text>
    <text x="744" y="205" fill="#64748B" fontSize="11" textAnchor="end">{dateText(data.at(-1).date)}</text>
  </svg>;
}

export default function ReferralDashboard() {
  const [referral, setReferral] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [period, setPeriod] = useState(15);
  const [refreshing, setRefreshing] = useState(false);
  const addToast = useToast();

  const load = async (refresh = false) => {
    if (refresh) setRefreshing(true);
    try {
      const data = await getReferralStats();
      if (!data || typeof data !== 'object') throw new Error('Referral information is unavailable.');
      setReferral(data);
      setError('');
    } catch (err) {
      setError(err?.message || 'Unable to load referral information.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    let active = true;
    getReferralStats().then((data) => {
      if (active) setReferral(data);
    }).catch((err) => {
      if (active) setError(err?.message || 'Unable to load referral information.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  const rewards = Array.isArray(referral?.rewards) ? referral.rewards : [];
  const referrals = Array.isArray(referral?.referrals) ? referral.referrals : [];
  const payouts = Array.isArray(referral?.payouts) ? referral.payouts : [];
  const currency = referral?.programme?.referral_reward_currency || Object.keys(referral?.balances || {})[0] || 'USD';
  const validRewards = rewards.filter((item) => item.status !== 'reversed' && (!item.currency || item.currency === currency));
  const totalEarnings = validRewards.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const todayEarnings = validRewards.filter((item) => item.created_at && new Date(item.created_at).toDateString() === new Date().toDateString()).reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const successful = new Set(validRewards.filter((item) => item.reward_type === 'premium_referral_reward' && item.referred_user_id).map((item) => item.referred_user_id)).size;
  const trend = useMemo(() => {
    const result = [];
    for (let offset = period - 1; offset >= 0; offset -= 1) {
      const date = new Date();
      date.setHours(0, 0, 0, 0);
      date.setDate(date.getDate() - offset);
      const total = validRewards.filter((item) => item.created_at && new Date(item.created_at).toDateString() === date.toDateString()).reduce((sum, item) => sum + Number(item.amount || 0), 0);
      result.push({ date, amount: total });
    }
    return result;
  }, [validRewards, period]);

  const inviteLink = referral?.referral_code ? `${window.location.origin}/register?ref=${encodeURIComponent(referral.referral_code)}` : '';
  const copy = async (value, message) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      addToast(message, 'success');
    } catch {
      addToast('Unable to copy. Please try again.', 'error');
    }
  };

  if (loading) return <div className={panel}><Spinner context="data" size="sm" /></div>;
  if (error) return <div className={panel} role="alert"><p className="font-semibold text-red-700">{error}</p><button type="button" onClick={() => load()} className="ab-btn-primary mt-4">Try again</button></div>;

  const programme = referral?.programme || {};

  return <div className="space-y-5">
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div><p className="text-xs font-extrabold uppercase tracking-wider text-primary-700">Grow the learning community</p><h2 className="mt-1 text-2xl font-extrabold text-primary-950 sm:text-3xl">Referral programme</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">Invite learners, monitor referral progress and track rewards recorded on your account.</p></div>
      <button type="button" onClick={() => load(true)} disabled={refreshing} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-primary-800 hover:bg-primary-50 disabled:opacity-60"><Icon name="refresh" className={refreshing ? 'animate-spin' : ''} /> Refresh</button>
    </header>

    <div className="grid gap-4 xl:grid-cols-[1.3fr_0.9fr]">
      <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 shadow-sm sm:p-6">
        <h3 className="text-lg font-extrabold text-slate-900">Earnings overview</h3>
        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          <div><p className="text-sm font-semibold text-slate-600">Today’s earnings</p><p className="mt-1 text-3xl font-extrabold text-slate-950">{currency} {money(todayEarnings)}</p><p className="mt-1 text-xs text-slate-500">Rewards recorded today</p></div>
          <div className="border-t border-emerald-200 pt-4 sm:border-l sm:border-t-0 sm:pl-6 sm:pt-0"><p className="text-sm font-semibold text-slate-600">Total recorded earnings</p><p className="mt-1 text-3xl font-extrabold text-slate-950">{currency} {money(totalEarnings)}</p><p className="mt-1 text-xs text-slate-500">Non-reversed reward entries</p></div>
        </div>
      </section>
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center gap-3 bg-slate-950 px-5 py-4 text-white"><Icon name="radio" /><div><p className="text-xs font-bold uppercase tracking-wider text-slate-300">Programme status</p><p className="font-extrabold">{programme.is_active ? 'Active' : 'Not currently active'}</p></div></div>
        <div className="p-5"><p className="flex items-center gap-2 text-sm font-bold text-slate-800"><span className={`h-2.5 w-2.5 rounded-full ${programme.is_active ? 'bg-emerald-500' : 'bg-slate-400'}`} />{programme.is_active ? 'Referral programme is accepting invitations' : 'Referral rewards are currently paused'}</p><p className="mt-3 text-sm leading-6 text-slate-600">{Number(programme.withdrawal_eligibility_referrals) > 0 ? `Payout eligibility begins after ${programme.withdrawal_eligibility_referrals} successful premium referrals.` : 'Referral activity is recorded here as it happens.'}</p><p className="mt-2 text-sm leading-6 text-slate-600">{Number(programme.commission_unlock_referrals) > 0 ? `Subscription commission unlocks at ${programme.commission_unlock_referrals} referrals.` : 'Commission milestones will appear when configured.'}</p></div>
      </section>
    </div>

    <section className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className={heading}>Earnings statistics</h3><p className="mt-1 text-sm text-slate-500">Daily reward-ledger entries in the selected period.</p></div><label className="flex items-center gap-2 text-sm font-semibold text-slate-600">Period<select value={period} onChange={(event) => setPeriod(Number(event.target.value))} className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-primary-900">{periods.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label></div>
      {trend.some((item) => item.amount > 0) ? <EarningsChart data={trend} /> : <div className="mt-5 rounded-xl bg-slate-50 px-4 py-10 text-center"><Icon name="chartLine" className="mx-auto h-8 w-8 text-slate-400" /><p className="mt-2 text-sm font-semibold text-slate-700">No earnings recorded in this period</p><p className="mt-1 text-xs text-slate-500">The chart updates when rewards are added to your ledger.</p></div>}
    </section>

    <section className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className={heading}>Your referral network</h3><p className="mt-1 text-sm text-slate-500">Invitations, learner status and recorded rewards.</p></div><span className="rounded-full bg-primary-50 px-3 py-1 text-xs font-extrabold text-primary-800">{successful} successful</span></div>
      <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead><tr className="border-y border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><th className="px-3 py-3">Date invited</th><th className="px-3 py-3">Learner</th><th className="px-3 py-3">Status</th><th className="px-3 py-3 text-right">XP earned</th><th className="px-3 py-3 text-right">Reward</th></tr></thead><tbody>{referrals.length ? referrals.map((item) => { const earned = rewards.filter((entry) => entry.referred_user_id === item.referred_user_id && entry.status !== 'reversed').reduce((sum, entry) => sum + Number(entry.amount || 0), 0); return <tr key={item.id} className="border-b border-slate-100 last:border-0"><td className="px-3 py-4 text-slate-600">{item.created_at ? dateText(item.created_at) : '—'}</td><td className="px-3 py-4 font-semibold text-slate-800">Invited learner</td><td className="px-3 py-4"><span className="rounded-full bg-primary-50 px-3 py-1 text-xs font-bold capitalize text-primary-800">{String(item.status || 'pending').replace(/[_-]/g, ' ')}</span></td><td className="px-3 py-4 text-right font-bold text-primary-800">{Number(item.xp_awarded) || 0}</td><td className="px-3 py-4 text-right font-bold text-slate-800">{money(earned)} {currency}</td></tr>; }) : <tr><td colSpan="5" className="px-3 py-10 text-center text-slate-500">No referrals yet. Share your invitation link to get started.</td></tr>}</tbody></table></div>
    </section>

    <div className="grid gap-5 xl:grid-cols-2">
      <section className={panel}><h3 className={heading}>Your invitation link</h3><p className="mt-2 text-sm leading-6 text-slate-600">Share your personal link with a learner you would like to invite.</p><div className="mt-4 flex flex-col gap-2 sm:flex-row"><input readOnly value={inviteLink} aria-label="Personal referral link" className="min-h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-700" /><button type="button" disabled={!inviteLink} onClick={() => copy(inviteLink, 'Referral link copied.')} className="ab-btn-primary"><Icon name="copy" /> Copy link</button></div><p className="mt-3 text-xs text-slate-500">Referral code: <strong className="text-primary-900">{referral?.referral_code || 'Not available'}</strong></p><button type="button" disabled={!referral?.referral_code} onClick={() => copy(referral.referral_code, 'Referral code copied.')} className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-xl border border-primary-200 px-4 py-2 text-sm font-bold text-primary-800 hover:bg-primary-50 disabled:opacity-50"><Icon name="copy" /> Copy code</button></section>
      <section className={panel}><h3 className={heading}>Rewards and payouts</h3><div className="mt-4 grid gap-3 sm:grid-cols-2">{Object.entries(referral?.balances || {}).length ? Object.entries(referral.balances).map(([code, balance]) => <div key={code} className="rounded-xl bg-primary-50 p-4"><p className="text-xs font-bold uppercase text-primary-800">{code} available balance</p><p className="mt-1 text-2xl font-extrabold text-primary-950">{money(balance)}</p></div>) : <p className="text-sm text-slate-500">No available reward balance yet.</p>}</div><div className="mt-5 space-y-3"><h4 className="text-sm font-extrabold text-slate-800">Recent payout requests</h4>{payouts.length ? payouts.slice(0, 4).map((item) => <div key={item.id} className="flex items-center justify-between gap-3 border-t border-slate-100 pt-3 text-sm"><div><p className="font-bold text-slate-800">{money(item.amount)} {item.currency}</p><p className="text-xs text-slate-500">{item.created_at ? dateText(item.created_at) : '—'}</p></div><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold capitalize text-slate-700">{String(item.status || '').replace(/_/g, ' ')}</span></div>) : <p className="text-sm text-slate-500">No payout requests yet.</p>}</div></section>
    </div>

    <section className={panel}><div className="flex items-center justify-between gap-3"><h3 className={heading}>Reward history</h3><span className="text-xs font-bold text-slate-500">{rewards.length} entries</span></div><div className="mt-4 overflow-x-auto"><table className="w-full min-w-[520px] text-left text-sm"><thead><tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500"><th className="px-3 py-3">Date</th><th className="px-3 py-3">Reward type</th><th className="px-3 py-3">Status</th><th className="px-3 py-3 text-right">Amount</th></tr></thead><tbody>{rewards.length ? rewards.map((item) => <tr key={item.id} className="border-b border-slate-100 last:border-0"><td className="px-3 py-3">{item.created_at ? dateText(item.created_at) : '—'}</td><td className="px-3 py-3 capitalize">{String(item.reward_type || '').replace(/_/g, ' ')}</td><td className="px-3 py-3 capitalize">{String(item.status || '').replace(/_/g, ' ')}</td><td className="px-3 py-3 text-right font-bold">{money(item.amount)} {item.currency}</td></tr>) : <tr><td colSpan="4" className="px-3 py-8 text-center text-slate-500">No reward entries yet.</td></tr>}</tbody></table></div></section>
  </div>;
}
