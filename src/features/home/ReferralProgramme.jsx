import { Link } from 'react-router-dom';

function ShareIllustration() {
  return (
    <svg viewBox="0 0 260 210" role="img" aria-labelledby="share-title" className="h-auto w-full max-w-[260px]">
      <title id="share-title">A learner sharing an invitation link</title>
      <circle cx="130" cy="104" r="88" fill="#eaf3fb" />
      <circle cx="49" cy="53" r="13" fill="#f4bd91" />
      <circle cx="216" cy="151" r="10" fill="#f4bd91" />
      <rect x="65" y="62" width="130" height="86" rx="16" fill="#FFFFFF" stroke="#2563a6" strokeWidth="3" />
      <rect x="80" y="79" width="100" height="12" rx="6" fill="#cfe2f4" />
      <rect x="80" y="101" width="65" height="8" rx="4" fill="#DCE8EB" />
      <rect x="80" y="118" width="83" height="8" rx="4" fill="#DCE8EB" />
      <circle cx="184" cy="132" r="25" fill="#f4bd91" stroke="#FFFFFF" strokeWidth="5" />
      <path d="M174 132h19m-7-7 7 7-7 7" fill="none" stroke="#15304b" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M46 150c8-18 20-26 35-26 8 0 15 3 21 8" fill="none" stroke="#194775" strokeWidth="5" strokeLinecap="round" />
      <circle cx="47" cy="129" r="13" fill="#E9A17C" />
      <path d="M34 128c1-13 8-20 17-20 8 0 13 5 15 13-10-3-20 0-32 7Z" fill="#243B53" />
      <path d="M27 177c2-18 10-27 23-27 14 0 22 9 24 27" fill="#2563a6" />
      <path d="m205 49 5 10 11 2-8 8 2 11-10-5-10 5 2-11-8-8 11-2Z" fill="#f4bd91" />
    </svg>
  );
}

function JoinIllustration() {
  return (
    <svg viewBox="0 0 260 210" role="img" aria-labelledby="join-title" className="h-auto w-full max-w-[260px]">
      <title id="join-title">A new learner joining a learning community</title>
      <circle cx="130" cy="105" r="88" fill="#eff6fc" />
      <circle cx="130" cy="89" r="28" fill="#E9A17C" />
      <path d="M102 86c2-22 13-34 29-34 17 0 28 13 29 34-13-8-39-9-58 0Z" fill="#263C55" />
      <path d="M77 174c5-38 23-58 53-58s48 20 53 58" fill="#2563a6" />
      <path d="m110 125 20 19 20-19" fill="none" stroke="#FFFFFF" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="58" cy="91" r="18" fill="#f4bd91" />
      <path d="M50 91h16m-8-8v16" stroke="#15304b" strokeWidth="3" strokeLinecap="round" />
      <circle cx="202" cy="74" r="17" fill="#f4bd91" />
      <path d="m194 74 6 6 11-13" fill="none" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M44 154c9-9 18-13 28-13m116 17c10-8 19-11 29-10" fill="none" stroke="#75a8d5" strokeWidth="5" strokeLinecap="round" />
      <path d="m196 126 4 8 9 1-7 6 2 9-8-5-8 5 2-9-7-6 9-1Z" fill="#f4bd91" />
    </svg>
  );
}

function RewardIllustration() {
  return (
    <svg viewBox="0 0 260 210" role="img" aria-labelledby="reward-title" className="h-auto w-full max-w-[260px]">
      <title id="reward-title">A learner celebrating a reward</title>
      <circle cx="130" cy="105" r="88" fill="#eaf3fb" />
      <path d="M94 81h72v73H94z" fill="#f4bd91" stroke="#15304b" strokeWidth="3" />
      <path d="M130 81v73m-36-49h72" stroke="#FFFFFF" strokeWidth="8" />
      <path d="M130 81c-29-2-37-13-28-24 10-12 25 4 28 24Zm0 0c29-2 37-13 28-24-10-12-25 4-28 24Z" fill="#f4bd91" stroke="#15304b" strokeWidth="3" />
      <path d="m58 68 5 10 11 2-8 8 2 11-10-5-10 5 2-11-8-8 11-2Z" fill="#2563a6" />
      <path d="m201 43 4 9 10 1-7 7 2 10-9-5-9 5 2-10-7-7 10-1Z" fill="#f4bd91" />
      <path d="M91 166c-12-8-20-19-24-32m102 32c12-8 20-19 24-32" fill="none" stroke="#194775" strokeWidth="5" strokeLinecap="round" />
      <circle cx="130" cy="174" r="9" fill="#f4bd91" />
    </svg>
  );
}

const steps = [
  {
    number: '01',
    title: 'Share your link',
    description: 'Invite friends, classmates and fellow learners using your personal referral link.',
    Illustration: ShareIllustration,
    tone: 'text-primary-700',
  },
  {
    number: '02',
    title: 'Your friend joins',
    description: 'When someone follows your invitation and creates an account, your referral can be tracked.',
    Illustration: JoinIllustration,
    tone: 'text-primary-700',
  },
  {
    number: '03',
    title: 'Follow your rewards',
    description: 'Eligible referrals and any rewards are recorded in your referral area, where you can follow their status.',
    Illustration: RewardIllustration,
    tone: 'text-secondary-700',
  },
];

export default function ReferralProgramme({ user }) {
  const referralHref = user ? '/profile?section=referral' : '/register';

  return (
    <section id="referral-programme" className="w-full overflow-hidden bg-background">
      <div className="relative isolate bg-gradient-to-br from-primary-50 via-white to-background px-5 py-16 sm:px-8 sm:py-24 lg:px-12">
        <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-primary-200/50 blur-3xl" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-12 lg:grid-cols-[1.05fr_0.95fr] lg:gap-20">
          <div className="max-w-2xl">
            <span className="text-sm font-bold uppercase tracking-[0.18em] text-primary-700">AliverBiopharm community</span>
            <h2 className="mt-5 text-3xl font-extrabold leading-tight text-primary-900 sm:text-4xl lg:text-5xl">Learn together.<br /><span className="text-primary-600">Grow together.</span></h2>
            <p className="mt-6 max-w-xl text-base leading-8 text-slate-700 sm:text-lg">Good learning is worth sharing. Invite friends to explore Biology and Pharmacy learning resources with you, and keep track of eligible referrals from your account.</p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link to={referralHref} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary-700 px-6 py-3 text-sm font-bold text-white transition hover:bg-primary-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-700">Start referring <span aria-hidden="true">→</span></Link>
              <a href="#how-referrals-work" className="inline-flex min-h-11 items-center px-2 py-3 text-sm font-bold text-primary-800 underline-offset-4 hover:underline">See how it works</a>
            </div>
          </div>
          <div className="relative mx-auto w-full max-w-xl">
            <img src="https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&w=1100&q=85" alt="University learners studying and sharing ideas together" loading="lazy" className="aspect-[5/4] w-full rounded-[2rem] object-cover shadow-xl shadow-primary-900/10" />
            <div className="absolute -bottom-6 -left-4 hidden rounded-2xl bg-white/95 px-5 py-4 shadow-lg sm:block">
              <p className="text-sm font-extrabold text-primary-900">Knowledge grows</p>
              <p className="mt-1 text-xs font-medium text-slate-600">when it is shared.</p>
            </div>
          </div>
        </div>
      </div>

      <div id="how-referrals-work" className="bg-primary-50 px-5 py-16 sm:px-8 sm:py-24 lg:px-12">
        <div className="mx-auto max-w-7xl">
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-sm font-bold uppercase tracking-[0.18em] text-primary-700">Simple from start to finish</span>
            <h2 className="mt-4 text-3xl font-extrabold text-primary-900 sm:text-4xl">How referrals work</h2>
            <p className="mt-4 text-base leading-7 text-slate-700">Three clear steps connect your invitation to your referral activity.</p>
          </div>
          <div className="relative mt-14 grid gap-14 md:grid-cols-3 md:gap-8">
            <div className="pointer-events-none absolute left-[16%] right-[16%] top-24 hidden border-t-2 border-dashed border-primary-200 md:block" />
            {steps.map(({ number, title, description, Illustration, tone }) => (
              <article key={number} className="relative z-10 flex flex-col items-center px-3 text-center">
                <div className="flex min-h-[190px] w-full items-center justify-center">
                  <Illustration />
                </div>
                <span className={`mt-5 text-sm font-extrabold tracking-[0.16em] ${tone}`}>STEP {number}</span>
                <h3 className="mt-3 text-xl font-extrabold text-primary-900">{title}</h3>
                <p className="mt-3 max-w-sm text-sm leading-7 text-slate-700">{description}</p>
              </article>
            ))}
          </div>
        </div>
      </div>

      <div className="relative overflow-hidden bg-primary-900 px-5 py-16 text-white sm:px-8 sm:py-24 lg:px-12">
        <div className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-primary-500/20 blur-3xl" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:gap-20">
          <div className="order-2 overflow-hidden lg:order-1">
            <img src="https://images.unsplash.com/photo-1529390079861-591de354faf5?auto=format&fit=crop&w=1100&q=85" alt="Learners celebrating a shared academic achievement" loading="lazy" className="aspect-[5/4] w-full rounded-[2rem] object-cover" />
          </div>
          <div className="order-1 lg:order-2">
            <span className="text-sm font-bold uppercase tracking-[0.18em] text-secondary-300">Your referral activity</span>
            <h2 className="mt-5 text-3xl font-extrabold leading-tight sm:text-4xl">See your invitations make a difference.</h2>
            <p className="mt-5 max-w-xl text-base leading-8 text-primary-50">Your referral area brings your activity together, including your referral code, invited learners and recorded XP. Reward eligibility and status are shown there, so you can see what has actually been earned.</p>
            <Link to={referralHref} className="mt-8 inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-secondary-500 px-6 py-3 text-sm font-extrabold text-primary-900 transition hover:bg-secondary-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">Explore your referrals <span aria-hidden="true">→</span></Link>
          </div>
        </div>
      </div>
    </section>
  );
}
