import { useEffect, useRef } from 'react';

function formatNumber(value) {
  return Math.round(Number(value) || 0).toLocaleString();
}

const CARD_STYLES = [
  'from-[#E5E3D8] via-[#D9D7CB] to-[#C9C7B9] text-[#555448] border-[#C7C5B8]',
  'from-[#D8DDE0] via-[#C9D0D3] to-[#B8C2C6] text-[#465158] border-[#B8C2C6]',
  'from-[#E4DAD0] via-[#D8CBBF] to-[#C8B8A9] text-[#5C4D42] border-[#C8B8A9]',
  'from-[#DADBD2] via-[#CBCEC2] to-[#B9BDAE] text-[#4D5144] border-[#B9BDAE]'
];

function MetricCard({ item, index }) {
  return (
    <article className={`relative flex min-h-[5.35rem] min-w-0 flex-col justify-between overflow-hidden rounded-lg border bg-gradient-to-br p-2.5 shadow-[0_2px_7px_rgba(45,43,36,0.07)] transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_4px_10px_rgba(45,43,36,0.10)] sm:min-h-[5.7rem] sm:p-3 ${CARD_STYLES[index % CARD_STYLES.length]}`}>
      <div className="flex items-center justify-between gap-1">
        <span className="truncate text-[9px] font-semibold uppercase tracking-[0.08em] opacity-70">{item.label}</span>
        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-black/[0.06] text-xs font-semibold opacity-70" aria-hidden="true">↗</span>
      </div>
      <strong className="mt-1 block truncate text-xl font-bold leading-none tracking-tight tabular-nums sm:text-[1.35rem]">{formatNumber(item.value)}</strong>
    </article>
  );
}

function RankingColumn({ title, items, metric }) {
  return (
    <section className="min-w-0 rounded-lg border border-[#D4D2C8] bg-[#F1F0E9] p-4 sm:p-5" aria-label={title}>
      <div className="border-b border-[#D8D6CC] pb-3">
        <h3 className="text-base font-bold leading-5 text-[#45443D] sm:text-lg">{title}</h3>
      </div>
      <ol className="mt-2 grid gap-1">
        {items.length ? items.map((item, index) => (
          <li key={item.key} className="flex min-w-0 items-center gap-3 border-b border-[#DEDDD5] py-3 last:border-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#E2E0D7] text-xs font-bold text-[#555449]">{String(index + 1).padStart(2, '0')}</span>
            <span className="min-w-0 flex-1"><strong className="block truncate text-sm text-[#48473F]">{item.name}</strong><span className="text-xs font-medium text-[#77756B]">{item.type}</span></span>
            <strong className="shrink-0 text-right text-xs font-bold text-[#5C5A4E]">{formatNumber(item.count)}<span className="ml-1 font-medium text-[#77756B]">{metric}</span></strong>
          </li>
        )) : <li className="rounded-md bg-[#E9E8E0] p-4 text-sm leading-6 text-[#77756B]">Recorded activity will appear here as learners complete interactive materials in this learning group.</li>}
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
    <section className="w-full overflow-hidden bg-gradient-to-br from-[#E8E7DF] via-[#E1E0D7] to-[#D8DAD3] px-5 py-7 text-[#55544C] sm:px-8 sm:py-9 lg:px-12" aria-labelledby="platform-impact-title">
      <div className="mx-auto max-w-7xl">
        <header className="mb-4 flex flex-col gap-1.5 sm:mb-5">
          <h2 id="platform-impact-title" className="text-xl font-bold tracking-tight text-[#4D4C44] sm:text-2xl">Learning statistics</h2>
          <p className="text-xs leading-5 text-[#77766D] sm:text-sm">A snapshot of activity across {scopeLabel}.</p>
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
    <section className="w-full bg-[#E2E3DC] px-5 py-9 sm:px-8 sm:py-10 lg:px-12" aria-label="Interactive material rankings">
      <div className="mx-auto max-w-7xl">
        <header className="mb-5">
          <h2 className="text-xl font-bold tracking-tight text-[#4D4C44] sm:text-2xl">Learner progress</h2>
          <p className="mt-1.5 text-xs leading-5 text-[#77766D] sm:text-sm">Rankings across interactive materials in this learning scope.</p>
        </header>
        <div className="grid gap-4 lg:grid-cols-2">
          <RankingColumn title="Most passed across interactive materials" items={passed} metric="passes" />
          <RankingColumn title="Materials needing more practice" items={failed} metric="responses needing practice" />
        </div>
      </div>
    </section>
  );
}
