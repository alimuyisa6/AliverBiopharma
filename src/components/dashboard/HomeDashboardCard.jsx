import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import StorysetIllustration from '../StorysetIllustration';
import { useAuth } from '../../contexts/AuthContext';
import { getUserDashboard } from '../../api/cachedClient';

export default function HomeDashboardCard() {
  const { user } = useAuth();
  const [summary, setSummary] = useState(null);

  useEffect(() => {
    if (!user) {
      setSummary(null);
      return undefined;
    }
    let mounted = true;
    getUserDashboard()
      .then((data) => { if (mounted) setSummary(data); })
      .catch(() => {});
    return () => { mounted = false; };
  }, [user]);

  if (!summary) return null;
  const platform = summary.platform || {};
  const quiz = summary.quiz || {};
  const achievements = summary.achievements || {};
  const metrics = [
    { label: 'Total XP', value: Number(platform.total_xp || 0).toLocaleString(), detail: `${platform.xp_progress?.xpToNext ?? 0} to next level`, surface: 'border-violet-200 bg-violet-50', labelTone: 'text-violet-700', tone: 'text-violet-800', accent: 'bg-violet-500' },
    { label: 'Day streak', value: platform.current_streak ?? 0, detail: 'Keep going', surface: 'border-teal-200 bg-teal-50', labelTone: 'text-teal-700', tone: 'text-teal-800', accent: 'bg-teal-500' },
    { label: 'Badges', value: achievements.earned_count ?? 0, detail: `of ${achievements.total_count ?? 0}`, surface: 'border-amber-200 bg-amber-50', labelTone: 'text-amber-700', tone: 'text-amber-800', accent: 'bg-amber-500' },
    { label: 'Quiz blocks', value: quiz.blocks_completed ?? 0, detail: `${quiz.recent_pass_rate ?? 0}% pass rate`, surface: 'border-secondary-200 bg-secondary-50', labelTone: 'text-secondary-700', tone: 'text-secondary-800', accent: 'bg-secondary-500' }
  ];

  return (
    <section className="mx-auto w-full max-w-7xl py-2" aria-labelledby="home-learning-snapshot-title">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <StorysetIllustration name="personalGoals" alt="Learner tracking study goals" className="w-16 shrink-0 object-contain sm:w-20" />
          <h2 id="home-learning-snapshot-title" className="m-0 text-2xl font-bold text-primary-900 sm:text-3xl">Learning snapshot</h2>
        </div>
        <Link to="/dashboard" className="inline-flex items-center gap-2 text-sm font-bold text-primary-700 hover:text-secondary-700">View full dashboard <span aria-hidden="true">→</span></Link>
      </header>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map((metric) => (
          <article key={metric.label} className={`rounded-2xl border p-5 transition-colors hover:border-primary-300 ${metric.surface}`}>
            <p className={`text-xs font-extrabold uppercase tracking-wider ${metric.labelTone}`}>{metric.label}</p>
            <strong className={`mt-3 block text-3xl font-extrabold tracking-tight ${metric.tone}`}>{metric.value}</strong>
            <p className="mt-2 text-xs font-semibold text-muted">{metric.detail}</p><div className={`mt-4 h-1 w-12 rounded-full ${metric.accent}`} aria-hidden="true" />
          </article>
        ))}
      </div>
    </section>
  );
}
