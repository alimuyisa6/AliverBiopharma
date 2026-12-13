import { Link } from 'react-router-dom';

function ArrowIcon() {
  return <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4" fill="none"><path d="M3.5 10h12m-5-5 5 5-5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function ReferralPreview() {
  return (
    <div className="ab-referral-scene" aria-label="A preview of referral activity and rewards">
      <div className="ab-referral-orbit" aria-hidden="true" />
      <div className="ab-referral-mini-card ab-referral-float-up ab-referral-card-invite">
        <span className="ab-referral-card-icon ab-referral-icon-blue">↗</span>
        <span><strong>Invitation sent</strong><small>Share your link</small></span>
      </div>
      <div className="ab-referral-mini-card ab-referral-float-down ab-referral-card-joined">
        <span className="ab-referral-card-icon ab-referral-icon-orange">＋</span>
        <span><strong>A friend joined</strong><small>Another learner on board</small></span>
      </div>
      <div className="ab-referral-main-card">
        <div className="flex items-center justify-between gap-3">
          <div><p className="text-sm font-extrabold text-[#222132]">Your referral space</p><p className="mt-1 text-xs text-[#5C5B6C]">All your activity, together</p></div>
          <span className="ab-referral-status">On track</span>
        </div>
        <div className="ab-referral-progress-row">
          <div className="ab-referral-progress-ring"><span>↗</span></div>
          <div><strong>Keep sharing</strong><p>See your progress as friends join and qualify.</p></div>
        </div>
        <div className="ab-referral-main-footer"><span><i className="ab-referral-dot ab-referral-dot-green" />Activity checked</span><span><i className="ab-referral-dot ab-referral-dot-orange" />Rewards tracked</span></div>
      </div>
      <div className="ab-referral-mini-card ab-referral-float-down ab-referral-card-reward">
        <span className="ab-referral-card-icon ab-referral-icon-green">✓</span>
        <span><strong>Reward recorded</strong><small>When eligibility is met</small></span>
      </div>
      <div className="ab-referral-mini-card ab-referral-float-up ab-referral-card-payout">
        <span className="ab-referral-card-icon ab-referral-icon-sky">◎</span>
        <span><strong>Payout progress</strong><small>Managed securely</small></span>
      </div>
    </div>
  );
}

export default function ReferralProgramme({ user }) {
  const destination = user ? '/dashboard#referral-programme-section' : '/register';

  return (
    <section id="referral-programme" className="ab-referral-section" aria-labelledby="referral-programme-heading">
      <div className="ab-referral-inner">
        <div className="ab-referral-copy">
          <h2 id="referral-programme-heading">Good things grow when you share them.</h2>
          <p>Invite a friend to learn with AliverBiopharm. You can follow their journey, see rewards you qualify for and manage everything from your dashboard.</p>
          <Link to={destination} className="ab-referral-cta">{user ? 'View your referrals' : 'Invite friends and earn'} <ArrowIcon /></Link>
        </div>
        <ReferralPreview />
      </div>
    </section>
  );
}
