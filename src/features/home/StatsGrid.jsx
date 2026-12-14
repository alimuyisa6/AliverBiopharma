function formatNumber(value) {
  return Math.round(Number(value) || 0).toLocaleString();
}

const CARD_STYLES = [
  'border-border bg-surface text-foreground',
  'border-border bg-section-blue text-foreground',
  'border-border bg-section-orange text-foreground',
  'border-border bg-section-cyan text-foreground'
];

function MetricCard({ item, index }) {
  return (
    <article className={`flex min-h-[5.35rem] min-w-0 flex-col justify-between rounded-card border p-3 shadow-card sm:min-h-[5.7rem] sm:p-4 ${CARD_STYLES[index % CARD_STYLES.length]}`}>
      <span className="truncate text-[9px] font-semibold uppercase tracking-[0.08em] text-muted">{item.label}</span>
      <strong className="mt-2 block truncate text-xl font-bold leading-none tracking-tight tabular-nums text-primary-900 sm:text-[1.35rem]">{formatNumber(item.value)}</strong>
    </article>
  );
}

function RankingColumn({ title, items, metric }) {
  return (
    <section className="min-w-0 rounded-card border border-border bg-surface p-4 sm:p-5" aria-label={title}>
      <div className="border-b border-border pb-3">
        <h3 className="text-base font-bold leading-5 text-primary-900 sm:text-lg">{title}</h3>
      </div>
      <ol className="mt-2 grid gap-1">
        {items.length ? items.map((item, index) => (
          <li key={item.key} className="flex min-w-0 items-center gap-3 border-b border-border py-3 last:border-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control bg-background text-xs font-bold text-foreground">{String(index + 1).padStart(2, '0')}</span>
            <span className="min-w-0 flex-1"><strong className="block truncate text-sm text-foreground">{item.name}</strong><span className="text-xs font-medium text-muted">{item.type}</span></span>
            <strong className="shrink-0 text-right text-xs font-bold text-primary-800">{formatNumber(item.count)}<span className="ml-1 font-medium text-muted">{metric}</span></strong>
          </li>
        )) : <li className="rounded-control bg-background p-4 text-sm leading-6 text-muted">Recorded activity will appear here as learners complete interactive materials in this learning group.</li>}
      </ol>
    </section>
  );
}

export function StatsGrid({ stats = {}, scopeLabel = 'All learning levels' }) {
  const counters = [
    { label: 'PDF resources', value: stats.pdf_resources_count },
    { label: 'Lessons', value: stats.lesson_count },
    { label: 'Live downloads', value: stats.downloads_count },
    { label: 'Live subscriptions', value: stats.active_subscriptions }
  ];

  return (
    <section className="w-full bg-section-ivory px-5 py-7 text-foreground sm:px-8 sm:py-9 lg:px-12" aria-labelledby="platform-impact-title">
      <div className="mx-auto max-w-7xl">
        <header className="mb-4 flex flex-col gap-1.5 sm:mb-5">
          <h2 id="platform-impact-title" className="text-xl font-bold tracking-tight text-primary-900 sm:text-2xl">Learning statistics</h2>
          <p className="text-xs leading-5 text-muted sm:text-sm">A snapshot of activity across {scopeLabel}.</p>
        </header>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-2.5" aria-label="Learning activity statistics">
          {counters.map((item, index) => <MetricCard key={item.label} item={item} index={index} />)}
        </div>
      </div>
    </section>
  );
}

export function InteractiveMaterialRankings({ stats = {} }) {
  const passed = Array.isArray(stats.most_passed) ? stats.most_passed : [];
  const failed = Array.isArray(stats.most_failed) ? stats.most_failed : [];
  return (
    <section className="w-full bg-background px-5 py-9 sm:px-8 sm:py-10 lg:px-12" aria-label="Interactive material rankings">
      <div className="mx-auto max-w-7xl">
        <header className="mb-5">
          <h2 className="text-xl font-bold tracking-tight text-primary-900 sm:text-2xl">Learner progress</h2>
          <p className="mt-1.5 text-xs leading-5 text-muted sm:text-sm">Rankings across interactive materials in this learning scope.</p>
        </header>
        <div className="grid gap-4 lg:grid-cols-2">
          <RankingColumn title="Most passed across interactive materials" items={passed} metric="passes" />
          <RankingColumn title="Materials needing more practice" items={failed} metric="responses needing practice" />
        </div>
      </div>
    </section>
  );
}
