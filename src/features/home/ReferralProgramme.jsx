import { Link } from 'react-router-dom';

function ShareIllustration() {
  return <svg viewBox="0 0 260 210" role="img" aria-label="A learner sharing an invitation link" className="h-auto w-full max-w-[260px]"><circle cx="130" cy="104" r="88" fill="#eaf3fb" /><circle cx="49" cy="53" r="13" fill="#f4bd91" /><circle cx="216" cy="151" r="10" fill="#f4bd91" /><rect x="65" y="62" width="130" height="86" rx="16" fill="#fff" stroke="#2563a6" strokeWidth="3" /><rect x="80" y="79" width="100" height="12" rx="6" fill="#cfe2f4" /><rect x="80" y="101" width="65" height="8" rx="4" fill="#DCE8EB" /><rect x="80" y="118" width="83" height="8" rx="4" fill="#DCE8EB" /><circle cx="184" cy="132" r="25" fill="#f4bd91" stroke="#fff" strokeWidth="5" /><path d="M174 132h19m-7-7 7 7-7 7" fill="none" stroke="#15304b" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" /><path d="M46 150c8-18 20-26 35-26 8 0 15 3 21 8" fill="none" stroke="#194775" strokeWidth="5" strokeLinecap="round" /><circle cx="47" cy="129" r="13" fill="#E9A17C" /><path d="M34 128c1-13 8-20 17-20 8 0 13 5 15 13-10-3-20 0-32 7Z" fill="#243B53" /><path d="M27 177c2-18 10-27 23-27 14 0 22 9 24 27" fill="#2563a6" /></svg>;
}
function JoinIllustration() {
  return <svg viewBox="0 0 260 210" role="img" aria-label="A new learner joining a learning community" className="h-auto w-full max-w-[260px]"><circle cx="130" cy="105" r="88" fill="#eff6fc" /><circle cx="130" cy="89" r="28" fill="#E9A17C" /><path d="M102 86c2-22 13-34 29-34 17 0 28 13 29 34-13-8-39-9-58 0Z" fill="#263C55" /><path d="M77 174c5-38 23-58 53-58s48 20 53 58" fill="#2563a6" /><path d="m110 125 20 19 20-19" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" /><circle cx="58" cy="91" r="18" fill="#f4bd91" /><path d="M50 91h16m-8-8v16" stroke="#15304b" strokeWidth="3" strokeLinecap="round" /><circle cx="202" cy="74" r="17" fill="#f4bd91" /><path d="m194 74 6 6 11-13" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}
function RewardIllustration() {
  return <svg viewBox="0 0 260 210" role="img" aria-label="A learner celebrating a reward" className="h-auto w-full max-w-[260px]"><circle cx="130" cy="105" r="88" fill="#eaf3fb" /><path d="M94 81h72v73H94z" fill="#f4bd91" stroke="#15304b" strokeWidth="3" /><path d="M130 81v73m-36-49h72" stroke="#fff" strokeWidth="8" /><path d="M130 81c-29-2-37-13-28-24 10-12 25 4 28 24Zm0 0c29-2 37-13 28-24-10-12-25 4-28 24Z" fill="#f4bd91" stroke="#15304b" strokeWidth="3" /><path d="m58 68 5 10 11 2-8 8 2 11-10-5-10 5 2-11-8-8 11-2Z" fill="#2563a6" /><path d="M91 166c-12-8-20-19-24-32m102 32c12-8 20-19 24-32" fill="none" stroke="#194775" strokeWidth="5" strokeLinecap="round" /><circle cx="130" cy="174" r="9" fill="#f4bd91" /></svg>;
}
const steps = [
  { number: '01', title: 'Share your link', description: 'Invite friends, classmates and fellow learners using your personal referral code.', Illustration: ShareIllustration },
  { number: '02', title: 'Your friend joins', description: 'When someone follows your invitation and creates an account, your referral can be tracked.', Illustration: JoinIllustration },
  { number: '03', title: 'Follow your rewards', description: 'Eligible referrals and any recorded rewards appear in your referral dashboard.', Illustration: RewardIllustration }
];

export default function ReferralProgramme({ user }) {
  return (
    <section id="referral-programme" className="w-full overflow-hidden bg-background">
      <div className="relative isolate bg-gradient-to-br from-primary-50 via-white to-background px-5 py-16 sm:px-8 sm:py-24 lg:px-12">
        <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-primary-200/50 blur-3xl" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-12 lg:grid-cols-[1.05fr_0.95fr] lg:gap-20">
          <div className="max-w-2xl">
            <h2 className="text-3xl font-extrabold leading-tight text-primary-900 sm:text-4xl lg:text-5xl">Did you know you could earn <span className="relative inline-block whitespace-nowrap">money and XP<svg aria-hidden="true" viewBox="0 0 180 14" preserveAspectRatio="none" className="pointer-events-none absolute -bottom-2 left-0 h-3 w-full overflow-visible"><path d="M2 4.5 C24 1.5 42 7 66 4.5 S111 2 134 4.5 S160 6 178 3.5" fill="none" stroke="#f28c28" strokeWidth="2.4" strokeLinecap="round" /><path d="M1 10 C25 7 43 12 68 9.5 S112 7 136 10 S161 11.5 179 8.5" fill="none" stroke="#f28c28" strokeWidth="2.2" strokeLinecap="round" /></svg></span> by referring friends?</h2>
            <p className="mt-6 max-w-xl text-base leading-8 text-slate-700 sm:text-lg">Good learning is worth sharing. Invite friends to explore Biology and Pharmacy learning resources with you, and keep track of eligible referrals from your account.</p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link to={user ? '/profile?section=referral' : '/register'} className="ab-btn-primary inline-flex items-center gap-3">Start referring <span aria-hidden="true" className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-yellow-300 bg-[#fff8dc] p-1 shadow-[0_0_10px_rgba(250,204,21,0.75),0_0_20px_rgba(242,140,40,0.35)]"><svg viewBox="0 0 36 36" className="h-full w-full" fill="none"><defs><linearGradient id="referral-arrow-gradient" x1="4" y1="4" x2="32" y2="32" gradientUnits="userSpaceOnUse"><stop stopColor="#f28c28"/><stop offset="1" stopColor="#102f55"/></linearGradient><filter id="referral-arrow-glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1.6" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs><circle cx="18" cy="18" r="16" fill="url(#referral-arrow-gradient)" filter="url(#referral-arrow-glow)"/><path d="M9 18h17m-7-7 7 7-7 7" stroke="#fff" strokeWidth="2.7" strokeLinecap="round" strokeLinejoin="round"/></svg></span></Link>
            </div>
          </div>
          <div className="relative mx-auto w-full max-w-xl">
            <img src="https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&w=1100&q=85" alt="University learners studying and sharing ideas together" loading="lazy" className="aspect-[5/4] w-full rounded-[2rem] object-cover shadow-xl shadow-primary-900/10" />
            <div className="absolute -bottom-6 -left-4 hidden rounded-2xl bg-white/95 px-5 py-4 shadow-lg sm:block"><p className="text-sm font-extrabold text-primary-900">Knowledge grows</p><p className="mt-1 text-xs font-medium text-slate-600">when it is shared.</p></div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function ReferralHowItWorks() {
  return (
    <main className="w-full bg-primary-50 px-5 py-14 sm:px-8 sm:py-20 lg:px-12">
      <div className="mx-auto max-w-7xl">
        <div className="mx-auto max-w-2xl text-center"><h1 className="text-3xl font-extrabold text-primary-900 sm:text-4xl">How referrals work</h1><p className="mt-4 text-base leading-7 text-slate-700">Three clear steps connect your invitation to your referral activity.</p></div>
        <div className="relative mt-12 grid gap-12 md:grid-cols-3 md:gap-8">
          <div className="pointer-events-none absolute left-[16%] right-[16%] top-24 hidden border-t-2 border-dashed border-primary-200 md:block" />
          {steps.map(({ number, title, description, Illustration }) => <article key={number} className="relative z-10 flex flex-col items-center px-3 text-center"><div className="flex min-h-[190px] w-full items-center justify-center"><Illustration /></div><h2 className="mt-5 text-xl font-extrabold text-primary-900">{title}</h2><p className="mt-3 max-w-sm text-sm leading-7 text-slate-700">{description}</p></article>)}
        </div>
        <div className="mt-12 flex justify-center"><Link to="/referrals/activity" className="ab-btn-primary">View your referral activity <span aria-hidden="true">→</span></Link></div>
      </div>
    </main>
  );
}

export function ReferralActivity() {
  return (
    <main className="relative w-full overflow-hidden bg-primary-900 px-5 py-14 text-white sm:px-8 sm:py-20 lg:px-12">
      <div className="mx-auto grid max-w-7xl items-center gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:gap-20">
        <div className="overflow-hidden"><img src="https://images.unsplash.com/photo-1529390079861-591de354faf5?auto=format&fit=crop&w=1100&q=85" alt="Learners celebrating a shared academic achievement" loading="lazy" className="aspect-[5/4] w-full rounded-[2rem] object-cover" /></div>
        <div><h1 className="text-3xl font-extrabold leading-tight text-white sm:text-4xl">See your invitations make a difference.</h1><p className="mt-5 max-w-xl text-base leading-8 text-primary-50">Your referral dashboard brings your referral code, invited learners, referral status and recorded XP together. Reward eligibility and status are shown there, so you can see what has actually been earned.</p><Link to="/profile?section=referral" className="ab-btn-primary mt-8">Open referral dashboard <span aria-hidden="true">→</span></Link></div>
      </div>
    </main>
  );
}
