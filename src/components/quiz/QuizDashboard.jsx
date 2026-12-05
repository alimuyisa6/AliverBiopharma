import { useEffect, useState } from 'react';
import { getUserDashboard } from '../../api/cachedClient';
import Skeleton from '../../components/Skeleton/Skeleton';
import { UI } from '../../design-system';

const quizDashboardIcons = {
  rank: '/assets/quiz/rank-trophy.svg',
  streak: '/assets/quiz/streak-flame.svg',
  badges: '/assets/quiz/achievement-medal.svg',
  completed: '/assets/quiz/completed-microscope.svg',
  passRate: '/assets/quiz/pass-rate-target.svg',
};

function DashboardIcon({ src }) {
  return (
    <img
      src={src}
      alt=""
      aria-hidden="true"
      className="h-12 w-12 object-contain"
      loading="lazy"
      decoding="async"
    />
  );
}

export default function QuizDashboard({ user, level, class_name }) {
  const [summary, setSummary] = useState(null);

  useEffect(() => {
    if (!user) return;

    getUserDashboard().then(setSummary).catch(() => {});
  }, [user]);

  if (!summary) {
    return (
      <div className={`${UI.container} py-2`}>
        <Skeleton height={100} />
      </div>
    );
  }

  const { platform, quiz, achievements } = summary;
  return (
    <div className={`${UI.container} py-2`}>
      <h3 className={UI.sectionHeadingTitle}>Your learning dashboard</h3>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-5">
        <div className={UI.compactStatCard}>
          <DashboardIcon src={quizDashboardIcons.rank} />
          <div className={UI.compactStatValue}>{platform.rank_title}</div>
          <div className={UI.statCardLabel}>Rank</div>
        </div>

        <div className={UI.compactStatCard}>
          <DashboardIcon src={quizDashboardIcons.streak} />
          <div className={UI.compactStatValue}>{platform.current_streak} days</div>
          <div className={UI.statCardLabel}>Streak</div>
        </div>

        <div className={UI.compactStatCard}>
          <DashboardIcon src={quizDashboardIcons.badges} />
          <div className={UI.compactStatValue}>{achievements?.earned_count || 0}</div>
          <div className={UI.statCardLabel}>Badges</div>
        </div>

        <div className={UI.compactStatCard}>
          <DashboardIcon src={quizDashboardIcons.completed} />
          <div className={UI.compactStatValue}>{quiz.blocks_completed}</div>
          <div className={UI.statCardLabel}>Question sets completed</div>
        </div>

        <div className={UI.compactStatCard}>
          <DashboardIcon src={quizDashboardIcons.passRate} />
          <div className={UI.compactStatValue}>{quiz.recent_pass_rate}%</div>
          <div className={UI.statCardLabel}>Recent pass rate</div>
        </div>
      </div>
    </div>
  );
}
