import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import Icon from '../components/Icon/Icon';
import StorysetIllustration from '../components/StorysetIllustration';
import Spinner from '../components/Spinner/Spinner';
import { getPersonalizedDailyChallenge } from '../api/client';
import { getChallengeMeta, getChallengeProgress, isChallengeCompleted } from '../utils/challengeConfig';
import PageHeader from '../components/PageHeader/PageHeader';
import { UI } from '../design-system';

function ChallengeCard({ challenge, onOpen }) {
  const type = challenge.challenge_type || challenge.type;
  const targetCount = Number(challenge.target_count ?? challenge.target ?? 0);
  const meta = getChallengeMeta(type);
  const progress = getChallengeProgress(challenge);
  const completed = isChallengeCompleted(challenge);

  return (
    <article className={UI.challengeCard}>
      <div className={UI.challengeVisual}>
        <div className="absolute -right-16 -top-16 h-48 w-48 rounded-full border border-white/10" />
        <div className="absolute -bottom-20 -left-16 h-56 w-56 rounded-full border border-white/10" />
        <div className={UI.challengeVisualIcon}>
          <Icon name={meta.icon} className="h-14 w-14 sm:h-20 sm:w-20" />
        </div>
        <span className={UI.challengeBadge}>
          <Icon name="clipboard-check" className="h-4 w-4" /> {meta.label}
        </span>
      </div>

      <div className="flex min-w-0 flex-col gap-5 p-5 sm:p-8 lg:p-10">
        <div>
          <span className={UI.quizKicker}>Today's challenge</span>
          <h2 className={`${UI.sectionHeadingTitle} mt-3 break-words`}>{challenge.title}</h2>
          <p className="mt-3 text-base leading-7 text-muted">{challenge.description}</p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className={UI.challengeMeta}>
            <Icon name="book-open" className="mt-0.5 h-5 w-5 shrink-0 text-primary-700" />
            <div className="min-w-0">
              <p className={UI.challengeMetaLabel}>Learning area</p>
              <p className={UI.challengeMetaValue}>{challenge.unit_name || 'Selected learning area'}</p>
            </div>
          </div>
          <div className={UI.challengeMeta}>
            <Icon name="list-check" className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
            <div>
              <p className={UI.challengeMetaLabel}>Tasks</p>
              <p className={UI.challengeMetaValue}>{targetCount} {targetCount === 1 ? 'task' : 'tasks'}</p>
            </div>
          </div>
          <div className={UI.challengeMeta}>
            <Icon name="star" className="mt-0.5 h-5 w-5 shrink-0 text-secondary-700" />
            <div>
              <p className={UI.challengeMetaLabel}>Reward</p>
              <p className={UI.challengeMetaValue}>+{challenge.reward_xp} XP</p>
            </div>
          </div>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between gap-3 text-sm">
            <span className="font-medium text-muted">{completed ? 'Challenge completed' : 'Your progress'}</span>
            <span className="font-bold tabular-nums text-primary-950">{Math.round(progress)}%</span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-slate-200">
            <div className="h-full rounded-full bg-primary-600 transition-all duration-500" style={{ width: progress + '%' }} />
          </div>
        </div>

        <button type="button" onClick={() => onOpen(meta.route, challenge.id)} className={`${UI.primaryButton} w-full sm:w-auto sm:self-start`}>
          {completed ? 'Review your challenge' : 'Start your challenge'}
          <Icon name="arrow-right" className="h-5 w-5" />
        </button>
      </div>
    </article>
  );
}

function EmptyState({ onScope, signedIn = true }) {
  return (
    <main className="min-h-screen w-full bg-background">
      <PageHeader
        title="Your daily challenge"
        subtitle="Build your skills with a short learning challenge matched to your selected programme and progress."
        className="mx-auto max-w-7xl px-4 pt-8 sm:px-6 lg:px-8"
      />
      <section className="w-full bg-primary-50 py-7 sm:py-10">
        <div className={UI.container}>
          <div className="grid min-w-0 overflow-hidden rounded-3xl border border-border bg-white shadow-sm lg:grid-cols-[minmax(0,1.05fr)_minmax(280px,0.95fr)]">
            <div className="flex min-w-0 flex-col items-start justify-center p-6 sm:p-9 lg:p-10">
              <span className="inline-flex items-center gap-2 rounded-full border border-secondary-200 bg-secondary-50 px-3 py-1.5 text-sm font-bold text-secondary-900">
                <Icon name="target" className="h-4 w-4" />
                Daily challenge
              </span>
              <h2 className="mt-5 max-w-xl text-2xl font-extrabold leading-tight tracking-tight text-primary-950 sm:text-3xl lg:text-4xl">
                {signedIn ? 'Your next challenge isn’t ready yet' : 'Sign in to view your daily challenge'}
              </h2>
              <p className="mt-4 max-w-xl text-base leading-7 text-slate-600 sm:text-lg sm:leading-8">
                {signedIn
                  ? 'We couldn’t prepare a challenge for your selected programme just yet. Check your learning level and topic, then try again.'
                  : 'Your personalized daily challenge will appear here after you sign in.'}
              </p>
              {signedIn && (
                <button type="button" onClick={onScope} className={`${UI.primaryButton} mt-7`}>
                  Check learning level
                  <Icon name="arrow-right" className="h-5 w-5" />
                </button>
              )}
            </div>
            <div className="flex min-h-[260px] items-center justify-center bg-primary-100 px-5 py-7 sm:min-h-[340px] sm:px-8 lg:min-h-[420px]">
              <StorysetIllustration
                name="onlineTest"
                alt="Learner getting ready to complete a daily knowledge challenge"
                className="w-full max-w-[320px] object-contain"
                loading="eager"
              />
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}

export default function Challenges() {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (authLoading || !user) {
      setData(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    getPersonalizedDailyChallenge()
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [authLoading, user]);

  if (authLoading || loading) {
    return <main className="flex min-h-[60vh] items-center justify-center bg-background px-4 py-12"><Spinner size="lg" /></main>;
  }

  if (!user) {
    return <EmptyState signedIn={false} />;
  }

  if (!data?.challenge) {
    return <EmptyState onScope={() => navigate('/settings/scope')} />;
  }

  return (
    <main className="min-h-screen bg-background">
      <PageHeader
        label="AliverBiopharm challenges"
        title="Your daily challenge"
        subtitle="Build your skills with a short challenge matched to your selected programme and recent progress."
        className="mx-auto max-w-7xl px-4 pt-8 sm:px-6 lg:px-8"
      />
      {(data.scope?.level_name || data.scope?.group_name) && (
        <div className="mx-auto mb-7 flex w-full max-w-7xl flex-wrap gap-2 px-4 sm:px-6 lg:px-8">
          {[data.scope.level_name, data.scope.group_name].filter(Boolean).map((label, index) => (
            <span key={index} className="inline-flex max-w-full items-center rounded-full border border-border bg-white px-3 py-1.5 text-sm font-medium text-slate-700">{label}</span>
          ))}
        </div>
      )}
      <section className="w-full bg-secondary-50 py-6 sm:py-8">
        <div className={UI.container}>
          <ChallengeCard challenge={data.challenge} onOpen={(route, id) => navigate(route + '?challenge_id=' + encodeURIComponent(id))} />
        </div>
      </section>
    </main>
  );
}
