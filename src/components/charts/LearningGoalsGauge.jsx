import { PolarAngleAxis, RadialBar, RadialBarChart, ResponsiveContainer } from 'recharts';
import useChartTheme from './useChartTheme';

export default function LearningGoalsGauge({ value = 0, target = 10 }) {
  const theme = useChartTheme();
  const safeTarget = Math.max(1, Number(target) || 10);
  const completed = Math.max(0, Number(value) || 0);
  const progress = Math.min(completed, safeTarget);
  const percentage = Math.round((progress / safeTarget) * 100);
  const goalReached = completed >= safeTarget;

  return (
    <section className="min-w-0 rounded-2xl border border-border bg-white p-5 shadow-card" aria-labelledby="learning-goal-title">
      <div className="space-y-1">
        <h3 id="learning-goal-title" className="text-lg font-bold text-primary-900">Daily learning goal</h3>
        <p className="text-sm leading-6 text-muted">Your recorded learning sessions today.</p>
      </div>

      <div className="mx-auto mt-3 h-52 w-full max-w-56" role="img" aria-label={`${completed} of ${safeTarget} learning sessions completed today, ${percentage}% of the daily goal.`}>
        <ResponsiveContainer width="100%" height="100%">
          <RadialBarChart
            data={[{ name: 'Daily learning goal', value: progress }]}
            innerRadius="76%"
            outerRadius="92%"
            startAngle={90}
            endAngle={-270}
          >
            <PolarAngleAxis type="number" domain={[0, safeTarget]} tick={false} />
            <RadialBar
              dataKey="value"
              cornerRadius={999}
              fill={theme.series[0]}
              background={{ fill: theme.border }}
              isAnimationActive={false}
            />
            <text x="50%" y="47%" textAnchor="middle" dominantBaseline="middle" className="fill-primary-900 text-3xl font-bold">
              {percentage}%
            </text>
            <text x="50%" y="61%" textAnchor="middle" dominantBaseline="middle" className="fill-muted text-xs font-medium">
              of daily goal
            </text>
          </RadialBarChart>
        </ResponsiveContainer>
      </div>

      <div className="space-y-1 text-center">
        <p className="text-base font-bold tabular-nums text-primary-900">{completed.toLocaleString()} of {safeTarget.toLocaleString()} sessions</p>
        <p className="text-sm leading-6 text-muted">
          {goalReached
            ? completed > safeTarget
              ? `Daily goal reached, with ${(completed - safeTarget).toLocaleString()} extra sessions.`
              : 'Daily learning goal reached.'
            : completed > 0
              ? `${(safeTarget - completed).toLocaleString()} more ${safeTarget - completed === 1 ? 'session' : 'sessions'} to reach your goal.`
              : 'Start with a focused learning session today.'}
        </p>
      </div>
    </section>
  );
}
