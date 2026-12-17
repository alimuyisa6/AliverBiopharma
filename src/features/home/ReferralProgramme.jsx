import { Link } from 'react-router-dom';

const sampleImages = {
  share: 'https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&w=900&q=85',
  join: 'https://images.unsplash.com/photo-1529390079861-591de354faf5?auto=format&fit=crop&w=700&q=85',
  learn: 'https://images.unsplash.com/photo-1523580494863-6f3031224c94?auto=format&fit=crop&w=700&q=85',
  rewards: 'https://images.unsplash.com/photo-1434030216411-0b793f4b4173?auto=format&fit=crop&w=900&q=85',
  activity: 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?auto=format&fit=crop&w=1100&q=85'
};

function SampleImage({ src, alt, className = '' }) {
  return <img src={src} alt={alt} loading="lazy" decoding="async" className={className} />;
}

function ArrowIcon() {
  return <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-4 w-4 shrink-0"><path d="M3.5 10h12m-5-5 5 5-5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

export default function ReferralProgramme({ user }) {
  return (
    <section id="referral-programme" className="ab-referral-section">
      <div className="ab-referral-inner">
        <div className="ab-referral-intro">
          <h2>Good things grow when you share them.</h2>
          <p>Invite friends to learn with AliverBiopharm. Follow your referrals and see eligible rewards from your dashboard.</p>
          <Link to={user ? '/dashboard?section=referrals' : '/onboarding'} className="ab-btn-primary ab-home-action inline-flex items-center gap-2">
            Invite friends <ArrowIcon />
          </Link>
        </div>
        <div className="ab-referral-bento" aria-label="How sharing with Aliver works">
          <article className="ab-referral-tile ab-referral-tile--share">
            <SampleImage src={sampleImages.share} alt="University learners sharing ideas around a table" className="ab-referral-sample-image ab-referral-art--share" />
            <div className="ab-referral-tile-copy"><h3>Share your link</h3><p>Invite a friend to learn alongside you.</p></div>
          </article>
          <article className="ab-referral-tile ab-referral-tile--join">
            <SampleImage src={sampleImages.join} alt="A group of learners studying together" className="ab-referral-sample-image ab-referral-art--join" />
            <div className="ab-referral-tile-copy"><h3>A friend joins</h3><p>See when they get started.</p></div>
          </article>
          <article className="ab-referral-tile ab-referral-tile--learn">
            <SampleImage src={sampleImages.learn} alt="Students collaborating on their studies" className="ab-referral-sample-image ab-referral-art--learn" />
            <div className="ab-referral-tile-copy"><h3>Learn together</h3><p>Grow the learning community.</p></div>
          </article>
          <article className="ab-referral-tile ab-referral-tile--rewards">
            <SampleImage src={sampleImages.rewards} alt="A learner working through study notes" className="ab-referral-sample-image ab-referral-art--rewards" />
            <div className="ab-referral-tile-copy"><h3>Rewards that follow</h3><p>Eligible referrals can earn rewards and XP. Track everything in your dashboard.</p></div>
          </article>
        </div>
      </div>
    </section>
  );
}

export function ReferralHowItWorks() {
  const steps = [
    { number: '01', title: 'Share your link', description: 'Invite friends, classmates and fellow learners using your personal referral code.', src: sampleImages.share, alt: 'Learners sharing ideas' },
    { number: '02', title: 'Your friend joins', description: 'When someone follows your invitation and creates an account, your referral can be tracked.', src: sampleImages.join, alt: 'Learners joining a study group' },
    { number: '03', title: 'Follow your rewards', description: 'Eligible referrals and recorded rewards appear in your referral dashboard.', src: sampleImages.rewards, alt: 'A learner reviewing study notes' }
  ];
  return (
    <main className="ab-referral-steps-page">
      <div className="ab-referral-steps-inner">
        <div className="ab-referral-steps-heading"><h1>How referrals work</h1><p>Three simple steps connect your invitation to your referral activity.</p></div>
        <div className="ab-referral-steps-grid">
          {steps.map(step => <article key={step.number} className="ab-referral-step"><SampleImage src={step.src} alt={step.alt} className="ab-referral-step-art ab-referral-sample-image" /><span className="ab-referral-step-number">{step.number}</span><h2>{step.title}</h2><p>{step.description}</p></article>)}
        </div>
        <div className="ab-referral-steps-action"><Link to="/dashboard?section=referrals" className="ab-btn-primary ab-home-action">View your referral activity <ArrowIcon /></Link></div>
      </div>
    </main>
  );
}

export function ReferralActivity() {
  return (
    <main className="ab-referral-activity-page">
      <div className="ab-referral-activity-inner">
        <SampleImage src={sampleImages.activity} alt="Learners collaborating on a shared academic project" className="ab-referral-activity-art ab-referral-sample-image" />
        <div><h1>See your invitations make a difference.</h1><p>Your referral dashboard brings your referral code, invited learners, referral status and recorded XP together. Reward eligibility and status are shown there, so you can see what has actually been earned.</p><Link to="/dashboard?section=referrals" className="ab-btn-primary ab-home-action inline-flex items-center gap-2">Open referral dashboard <ArrowIcon /></Link></div>
      </div>
    </main>
  );
}
