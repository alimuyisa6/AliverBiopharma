import { PolarAngleAxis, RadialBar, RadialBarChart, ResponsiveContainer } from 'recharts';
import useChartTheme from './useChartTheme';

export default function LearningGoalsGauge({ summary }) {
  const theme = useChartTheme();
  const available = summary?.available === true;
  const completed = Number(summary?.completed_count) || 0;
  const target = Number(summary?.target_count) || null;
  const percentage = Number.isFinite(Number(summary?.progress_percent))
    ? Number(summary.progress_percent)
    : null;
  const hasTarget = target !== null;
  const chartValue = hasTarget ? Number(summary?.chart_value) || 0 : 0;
  const chartDomainMax = hasTarget ? Number(summary?.chart_domain_max) || target : 1;

  return (
    <section className="min-w-0 rounded-2xl border border-border bg-white p-5 shadow-card" aria-labelledby="learning-goal-title">
      <div className="space-y-1">
        <h3 id="learning-goal-title" className="text-lg font-bold text-primary-900">Daily learning goal</h3>
        <p className="text-sm leading-6 text-muted">Completed learning activities today.</p>
      </div>

      {available ? (
        <>
          <div className="relative mx-auto mt-3 h-52 w-full max-w-56" role="img" aria-label={hasTarget ? `${completed} of ${target} completed learning activities today, ${percentage}% of the daily goal.` : `${completed} completed learning activities recorded today. No daily target has been set.`}>
            <ResponsiveContainer width="100%" height="100%">
              <RadialBarChart
                data={[{ name: 'Daily learning goal', value: chartValue }]}
                innerRadius="76%"
                outerRadius="92%"
                startAngle={90}
                endAngle={-270}
              >
                <PolarAngleAxis type="number" domain={[0, chartDomainMax]} tick={false} />
                <RadialBar
                  dataKey="value"
                  cornerRadius={999}
                  fill={theme.series[0]}
                  background={{ fill: theme.border }}
                  isAnimationActive={false}
                />
                <text x="50%" y="47%" textAnchor="middle" dominantBaseline="middle" className="fill-primary-900 text-3xl font-bold">
                  {hasTarget ? `${percentage}%` : completed.toLocaleString()}
                </text>
                <text x="50%" y="61%" textAnchor="middle" dominantBaseline="middle" className="fill-muted text-xs font-medium">
                  {hasTarget ? 'of daily goal' : 'activities today'}
                </text>
              </RadialBarChart>
            </ResponsiveContainer>
          </div>

          <div className="space-y-1 text-center">
            <p className="text-base font-bold tabular-nums text-primary-900">
              {hasTarget ? `${completed.toLocaleString()} of ${target.toLocaleString()} activities` : `${completed.toLocaleString()} completed activities`}
            </p>
            <p className="text-sm leading-6 text-muted">{summary.status_message}</p>
          </div>

          <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-4 text-sm">
            <div>
              <dt className="text-muted">Quizzes</dt>
              <dd className="font-bold tabular-nums text-primary-900">{summary.breakdown?.quizzes ?? 0}</dd>
            </div>
            <div>
              <dt className="text-muted">Recall</dt>
              <dd className="font-bold tabular-nums text-primary-900">{summary.breakdown?.recall ?? 0}</dd>
            </div>
            <div>
              <dt className="text-muted">Flashcards</dt>
              <dd className="font-bold tabular-nums text-primary-900">{summary.breakdown?.flashcards ?? 0}</dd>
            </div>
            <div>
              <dt className="text-muted">Reading</dt>
              <dd className="font-bold tabular-nums text-primary-900">{summary.breakdown?.readings ?? 0}</dd>
            </div>
          </dl>
        </>
      ) : (
        <div className="mt-5 rounded-xl border border-border bg-surface p-4 text-sm leading-6 text-muted" role="status">
          Daily learning activity is temporarily unavailable. Please refresh the dashboard.
        </div>
      )}
    </section>
  );
}
