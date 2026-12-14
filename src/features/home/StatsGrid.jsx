import { useEffect, useRef } from 'react';

function formatNumber(value) {
  return Math.round(Number(value) || 0).toLocaleString();
}

const CARD_STYLES = [
  'from-[#D8F8E5] via-[#C3F2D7] to-[#A8EAC7] text-[#164B35] border-[#A8EAC7]',
  'from-[#003294] via-[#0754B8] to-[#00A3D7] text-white border-[#1479C8]',
  'from-[#FFE4D3] via-[#FFD2B8] to-[#F7B58F] text-[#713719] border-[#F7B58F]',
  'from-[#E7E4FF] via-[#D6D0FF] to-[#BDB5FF] text-[#342C79] border-[#BDB5FF]',
  'from-[#D9F4FA] via-[#BCEAF5] to-[#8ED8EA] text-[#104B5B] border-[#8ED8EA]',
  'from-[#FFE0E4] via-[#FFC8D0] to-[#F5A6B2] text-[#702D3A] border-[#F5A6B2]',
  'from-[#EAF2C9] via-[#DCEBAA] to-[#C8DC82] text-[#3F4C16] border-[#C8DC82]',
  'from-[#222132] via-[#34334A] to-[#4A4963] text-white border-[#5C5B6C]',
  'from-[#DCEBFF] via-[#C7DEFF] to-[#A8CCFA] text-[#173D73] border-[#A8CCFA]',
  'from-[#FBE8C5] via-[#F6D99F] to-[#EFC575] text-[#684711] border-[#EFC575]'
];

function MetricCard({ item, index }) {
  return (
    <article className={`group relative flex min-h-[7.6rem] min-w-0 flex-col justify-between overflow-hidden rounded-2xl border bg-gradient-to-br p-3.5 shadow-[0_8px_22px_rgba(34,33,50,0.08)] transition duration-300 hover:-translate-y-1 hover:shadow-[0_14px_28px_rgba(34,33,50,0.14)] sm:min-h-[8.2rem] sm:p-4 ${CARD_STYLES[index % CARD_STYLES.length]} ${index % 4 === 1 ? 'lg:translate-y-3' : index % 4 === 3 ? 'lg:-translate-y-2' : ''}`}>
      <div className="flex items-start justify-between gap-2">
        <span className="text-[10px] font-extrabold uppercase tracking-[0.13em] opacity-75">Platform metric</span>
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/25 text-lg font-bold leading-none" aria-hidden="true">↗</span>
      </div>
      <div className="mt-2 min-w-0">
        <strong className="block truncate text-[1.65rem] font-extrabold leading-none tracking-tight tabular-nums sm:text-3xl">{formatNumber(item.value)}</strong>
        <span className="mt-2 block truncate text-xs font-bold leading-4 sm:text-sm">{item.label}</span>
      </div>
      <span className="pointer-events-none absolute -bottom-7 -right-5 h-20 w-20 rounded-full border-[12px] border-white/10" aria-hidden="true" />
    </article>
  );
}

function RankingColumn({ title, items, metric }) {
  return (
    <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-5" aria-label={title}>
      <div className="border-b border-slate-100 pb-3">
        <h3 className="text-base font-extrabold leading-5 text-primary-950 sm:text-lg">{title}</h3>
      </div>
      <ol className="mt-2 grid gap-1">
        {items.length ? items.map((item, index) => (
          <li key={item.key} className="flex min-w-0 items-center gap-3 border-b border-slate-100 py-3 last:border-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs font-extrabold text-primary-900">{String(index + 1).padStart(2, '0')}</span>
            <span className="min-w-0 flex-1"><strong className="block truncate text-sm text-slate-900">{item.name}</strong><span className="text-xs font-medium text-slate-500">{item.type}</span></span>
            <strong className="shrink-0 text-right text-xs font-bold text-primary-800">{formatNumber(item.count)}<span className="ml-1 font-medium text-slate-500">{metric}</span></strong>
          </li>
        )) : <li className="rounded-lg bg-slate-50 p-4 text-sm leading-6 text-slate-600">Recorded activity will appear here as learners complete interactive materials in this learning group.</li>}
      </ol>
    </section>
  );
}

export function StatsGrid({ stats = {}, scopeLabel = 'All learning levels' }) {
  const counters = [
    { label: 'Resource downloads', value: stats.downloads_count },
    { label: 'Quiz passes', value: stats.quiz_passes },
    { label: 'Active quiz learners', value: stats.quiz_active_users },
    { label: 'Active Recall learners', value: stats.recall_active_users },
    { label: 'Learning resources', value: stats.resources_count },
    { label: 'Available to download', value: stats.downloadable_count },
    { label: 'Quiz participants', value: stats.quiz_users },
    { label: 'Recall participants', value: stats.recall_users },
    { label: 'Recall questions', value: stats.recall_questions },
    { label: 'Quiz attempts needing practice', value: stats.quiz_failures }
  ];

  return (
    <section className="w-full overflow-hidden bg-gradient-to-br from-[#F3F5E8] via-[#EDF5E9] to-[#EAF7FC] px-5 py-9 text-[#222132] sm:px-8 sm:py-11 lg:px-12" aria-labelledby="platform-impact-title">
      <div className="mx-auto max-w-7xl">
        <header className="mb-5 flex flex-col gap-2 sm:mb-6 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <span className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-primary-700">Platform activity</span>
            <h2 id="platform-impact-title" className="mt-1 text-2xl font-extrabold tracking-tight text-[#222132] sm:text-3xl">Learning is happening here</h2>
            <p className="mt-1.5 text-sm leading-6 text-[#5C5B6C] sm:text-base">A live snapshot across {scopeLabel}, based on recorded learning activity.</p>
          </div>
          <span className="inline-flex w-fit items-center gap-2 rounded-full border border-white/80 bg-white/70 px-3 py-1.5 text-[11px] font-bold text-[#5C5B6C] shadow-sm">
            <span className="h-2 w-2 rounded-full bg-[#889922]" />
            Recorded totals
          </span>
        </header>
        <div className="grid grid-cols-2 items-start gap-2.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-5 lg:gap-4" aria-label="Learning activity statistics">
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
    <section className="w-full bg-[#EAF7FC] px-5 py-10 sm:px-8 sm:py-12 lg:px-12" aria-label="Interactive material rankings">
      <div className="mx-auto max-w-7xl">
        <header className="mb-5">
          <h2 className="text-2xl font-extrabold tracking-tight text-primary-950 sm:text-3xl">Explore how learners are progressing</h2>
          <p className="mt-2 text-sm leading-6 text-slate-700">Rankings across interactive materials in this learning scope.</p>
        </header>
        <div className="grid gap-4 lg:grid-cols-2">
          <RankingColumn title="Most passed across interactive materials" items={passed} metric="passes" />
          <RankingColumn title="Materials needing more practice" items={failed} metric="responses needing practice" />
        </div>
      </div>
    </section>
  );
}
