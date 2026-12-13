import { Link } from 'react-router-dom';

const journey = [
  { number: '01', title: 'Share your invitation', detail: 'Send your personal referral link to friends and fellow learners.', color: 'blue' },
  { number: '02', title: 'A learner joins', detail: 'Their registration is associated with your invitation.', color: 'orange' },
  { number: '03', title: 'Eligibility is checked', detail: 'The programme verifies qualifying activity on the server.', color: 'green' },
  { number: '04', title: 'Follow your rewards', detail: 'Approved rewards and payout progress appear in your dashboard.', color: 'sky' }
];

const activity = [
  { title: 'Invitation shared', detail: 'Your referral link is sent', status: 'Invitation', color: 'blue' },
  { title: 'Account created', detail: 'A referred learner registers', status: 'Registered', color: 'orange' },
  { title: 'Eligibility confirmed', detail: 'The qualifying activity is verified', status: 'Verified', color: 'green' },
  { title: 'Reward recorded', detail: 'An eligible reward is added to your ledger', status: 'Recorded', color: 'sky' }
];

const colorStyles = {
  blue: 'bg-[#E5F7FF] text-[#0292D3]',
  orange: 'bg-[#FFF1E5] text-[#C45A12]',
  green: 'bg-[#F1F4E5] text-[#66751A]',
  sky: 'bg-[#E5F5FA] text-[#0279A8]'
};

function ArrowIcon() {
  return <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4" fill="none"><path d="M3.5 10h12m-5-5 5 5-5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function ReferralVisual() {
  return (
    <div className="relative mx-auto w-full max-w-xl">
      <div className="rounded-[1.75rem] border border-[#DCEAF0] bg-white p-4 shadow-[0_20px_60px_rgba(2,146,211,0.10)] sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EEF1F3] pb-4">
          <div><p className="text-sm font-extrabold text-[#222132]">Referral overview</p><p className="mt-1 text-xs text-[#5C5B6C]">A preview of your referral workspace</p></div>
          <span className="rounded-full bg-[#E5F7FF] px-3 py-1.5 text-xs font-bold text-[#0279A8]">Your activity</span>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-[#E5F7FF] p-4"><span className="text-xs font-semibold text-[#0279A8]">Referrals</span><div className="mt-2 text-xl font-extrabold text-[#222132]">Track</div><p className="mt-1 text-xs text-[#5C5B6C]">Invitations and registrations</p></div>
          <div className="rounded-2xl bg-[#FFF1E5] p-4"><span className="text-xs font-semibold text-[#C45A12]">Rewards</span><div className="mt-2 text-xl font-extrabold text-[#222132]">Review</div><p className="mt-1 text-xs text-[#5C5B6C]">Verified earnings and XP</p></div>
        </div>
        <div className="mt-4 rounded-2xl border border-[#E8ECEF] p-4">
          <div className="flex items-center justify-between gap-3"><p className="text-sm font-extrabold text-[#222132]">Referral journey</p><span className="text-xs font-semibold text-[#5C5B6C]">Activity preview</span></div>
          <div className="mt-4 space-y-4">
            {activity.map((item, index) => <div key={item.title} className="flex items-start gap-3"><span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${colorStyles[item.color]}`}>{index + 1}</span><div className="min-w-0 flex-1 border-b border-[#F0F1F2] pb-3 last:border-0 last:pb-0"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-bold text-[#222132]">{item.title}</p><span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${colorStyles[item.color]}`}>{item.status}</span></div><p className="mt-1 text-xs leading-5 text-[#5C5B6C]">{item.detail}</p></div></div>)}
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#F1F4E5] p-4"><div><p className="text-sm font-extrabold text-[#222132]">Payout centre</p><p className="mt-1 text-xs text-[#5C5B6C]">Eligible balance and payout requests</p></div><span className="rounded-full bg-white px-3 py-1.5 text-xs font-bold text-[#66751A]">Securely managed</span></div>
      </div>
      <div className="absolute -right-2 -top-4 hidden rounded-2xl bg-[#F37F29] px-4 py-3 text-white shadow-lg sm:block"><p className="text-xs font-bold">Share knowledge</p><p className="text-sm font-extrabold">Grow together</p></div>
    </div>
  );
}

export default function ReferralProgramme({ user }) {
  const dashboardHref = user ? '/dashboard#referral-programme-section' : '/register';

  return (
    <section id="referral-programme" className="w-full overflow-hidden bg-white" aria-labelledby="referral-programme-heading">
      <div className="bg-[#F5FBFD] px-5 py-14 sm:px-8 sm:py-20 lg:px-12">
        <div className="mx-auto grid max-w-7xl items-center gap-12 lg:grid-cols-[0.95fr_1.05fr] lg:gap-16">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full bg-[#E5F7FF] px-3 py-1.5 text-xs font-extrabold text-[#0279A8]"><span className="h-2 w-2 rounded-full bg-[#00B2FF]" /> ALIVER REFERRAL PROGRAMME</span>
            <h2 id="referral-programme-heading" className="mt-5 text-3xl font-extrabold leading-tight tracking-tight text-[#222132] sm:text-4xl lg:text-5xl">Share what you learn. <span className="text-[#0292D3]">Earn as you grow.</span></h2>
            <p className="mt-5 max-w-xl text-base leading-8 text-[#5C5B6C] sm:text-lg">Invite friends to learn with AliverBiopharm. Follow each referral from invitation to verification, see eligible rewards, and manage payout requests from one secure dashboard.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to={dashboardHref} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#00B2FF] px-6 py-3 text-sm font-extrabold text-white no-underline transition hover:bg-[#0292D3] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0292D3]">{user ? 'Open referral dashboard' : 'Join the programme'} <ArrowIcon /></Link>
              <a href="#referral-how-it-works" className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[#B9DDEB] bg-white px-6 py-3 text-sm font-bold text-[#0279A8] no-underline transition hover:bg-[#E5F7FF]">How it works</a>
            </div>
            <div className="mt-8 flex flex-wrap gap-x-6 gap-y-3 text-sm font-semibold text-[#5C5B6C]">
              <span className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-[#889922]" />Verified referral activity</span>
              <span className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-[#F37F29]" />Reward progress</span>
              <span className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-[#0292D3]" />Payout tracking</span>
            </div>
          </div>
          <ReferralVisual />
        </div>
      </div>

      <div id="referral-how-it-works" className="px-5 py-14 sm:px-8 sm:py-16 lg:px-12">
        <div className="mx-auto max-w-7xl">
          <div className="max-w-2xl"><h3 className="text-2xl font-extrabold tracking-tight text-[#222132] sm:text-3xl">A clear journey from invite to reward</h3><p className="mt-3 text-sm leading-7 text-[#5C5B6C] sm:text-base">Every stage is recorded and checked before reward balances or payout options are updated.</p></div>
          <div className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {journey.map((step) => <article key={step.number} className="rounded-2xl border border-[#E7ECEF] bg-white p-5"><div className={`flex h-10 w-10 items-center justify-center rounded-xl text-sm font-extrabold ${colorStyles[step.color]}`}>{step.number}</div><h4 className="mt-4 text-base font-extrabold text-[#222132]">{step.title}</h4><p className="mt-2 text-sm leading-6 text-[#5C5B6C]">{step.detail}</p></article>)}
          </div>
        </div>
      </div>

      <div className="bg-[#FFF8F1] px-5 py-12 sm:px-8 lg:px-12">
        <div className="mx-auto grid max-w-7xl gap-8 lg:grid-cols-[1fr_auto] lg:items-center">
          <div><h3 className="text-2xl font-extrabold text-[#222132]">Your rewards, activity and payouts in one place</h3><p className="mt-3 max-w-3xl text-sm leading-7 text-[#5C5B6C] sm:text-base">The homepage introduces the programme. Your signed-in dashboard shows your actual referral records, verified earnings, milestone progress, available balance and payout history. Personal financial information is never displayed publicly.</p></div>
          <Link to={dashboardHref} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#F37F29] px-6 py-3 text-sm font-extrabold text-white no-underline transition hover:bg-[#D96B1C] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D96B1C]">{user ? 'Go to my referrals' : 'Get started'} <ArrowIcon /></Link>
        </div>
      </div>
    </section>
  );
}
