import { Link } from 'react-router-dom';

function ImageSlot({ label, className = '' }) {
  return <div className={`ab-referral-image-slot ${className}`} role="img" aria-label={label}><span>Custom image slot</span></div>;
}

export default function ReferralProgramme({ user }) {
  return (
    <section id="referral-programme" className="ab-referral-section">
      <div className="ab-referral-inner">
        <div className="ab-referral-intro">
          <h2>Good things grow when you share them.</h2>
          <p>Invite friends to learn with AliverBiopharm. Follow your referrals and see eligible rewards from your dashboard.</p>
          <Link to={user ? '/dashboard?section=referrals' : '/register'} className="ab-btn-primary">Invite friends <span aria-hidden="true">→</span></Link>
        </div>
        <div className="ab-referral-bento" aria-label="How sharing with Aliver works">
          <article className="ab-referral-tile ab-referral-tile--share">
            <ImageSlot label="Custom image: sharing an invitation link" className="ab-referral-art--share" />
            <div className="ab-referral-tile-copy"><h3>Share your link</h3><p>Invite a friend to learn alongside you.</p></div>
          </article>
          <article className="ab-referral-tile ab-referral-tile--join">
            <ImageSlot label="Custom image: a learner joining AliverBiopharm" className="ab-referral-art--join" />
            <div className="ab-referral-tile-copy"><h3>A friend joins</h3><p>See when they get started.</p></div>
          </article>
          <article className="ab-referral-tile ab-referral-tile--learn">
            <ImageSlot label="Custom image: learners studying together" className="ab-referral-art--learn" />
            <div className="ab-referral-tile-copy"><h3>Learn together</h3><p>Grow the learning community.</p></div>
          </article>
          <article className="ab-referral-tile ab-referral-tile--rewards">
            <ImageSlot label="Custom image: rewards and XP" className="ab-referral-art--rewards" />
            <div className="ab-referral-tile-copy"><h3>Rewards that follow</h3><p>Eligible referrals can earn rewards and XP. Track everything in your dashboard.</p></div>
          </article>
        </div>
      </div>
    </section>
  );
}

export function ReferralHowItWorks() {
  const steps = [
    { number: '01', title: 'Share your link', description: 'Invite friends, classmates and fellow learners using your personal referral code.', art: 'Custom image: sharing an invitation' },
    { number: '02', title: 'Your friend joins', description: 'When someone follows your invitation and creates an account, your referral can be tracked.', art: 'Custom image: a learner joining AliverBiopharm' },
    { number: '03', title: 'Follow your rewards', description: 'Eligible referrals and recorded rewards appear in your referral dashboard.', art: 'Custom image: earned rewards' }
  ];
  return (
    <main className="ab-referral-steps-page">
      <div className="ab-referral-steps-inner">
        <div className="ab-referral-steps-heading"><h1>How referrals work</h1><p>Three simple steps connect your invitation to your referral activity.</p></div>
        <div className="ab-referral-steps-grid">
          {steps.map(step => <article key={step.number} className="ab-referral-step"><ImageSlot label={step.art} className="ab-referral-step-art" /><span className="ab-referral-step-number">{step.number}</span><h2>{step.title}</h2><p>{step.description}</p></article>)}
        </div>
        <div className="ab-referral-steps-action"><Link to="/dashboard?section=referrals" className="ab-btn-primary">View your referral activity <span aria-hidden="true">→</span></Link></div>
      </div>
    </main>
  );
}

export function ReferralActivity() {
  return (
    <main className="ab-referral-activity-page">
      <div className="ab-referral-activity-inner">
        <ImageSlot label="Custom image: learners celebrating a shared academic achievement" className="ab-referral-activity-art" />
        <div><h1>See your invitations make a difference.</h1><p>Your referral dashboard brings your referral code, invited learners, referral status and recorded XP together. Reward eligibility and status are shown there, so you can see what has actually been earned.</p><Link to="/dashboard?section=referrals" className="ab-btn-primary">Open referral dashboard <span aria-hidden="true">→</span></Link></div>
      </div>
    </main>
  );
}
