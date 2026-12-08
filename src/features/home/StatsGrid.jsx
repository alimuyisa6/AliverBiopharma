import { useEffect, useRef } from 'react';

function formatNumber(value) {
  return Math.round(Number(value) || 0).toLocaleString();
}

function MetricIcon({ name }) {
  const common = { viewBox: '0 0 48 48', fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round', className: 'h-8 w-8', 'aria-hidden': true };
  const drawings = {
    downloads: <><path d="M10 9.5h18l7 7V24" /><path d="M28 9.5v8h7" /><path d="M10 9.5v29h13" /><path d="M24 31h14m-7-7 7 7-7 7" /><path d="M15 17h7m-7 6h9" /></>,
    passes: <><rect x="11" y="8" width="26" height="32" rx="4" /><path d="M18 8V5.5h12V8M17 19h14M17 25l4 4 9-9M17 34h8" /></>,
    quizUsers: <><circle cx="19" cy="16" r="6" /><path d="M7 37c1.5-7 5.5-10 12-10 3 0 5.5.8 7.5 2.4" /><circle cx="34" cy="32" r="8" /><path d="m30.5 32 2.3 2.3 4.5-5" /></>,
    recall: <><path d="M24 9c-5-5-13-1-13 5-5 2-6 9-2 12-2 6 2 11 8 11h7V9Z" /><path d="M24 9c5-5 13-1 13 5 5 2 6 9 2 12 2 6-2 11-8 11h-7" /><path d="M17 17c-3 0-4 3-2 5m17-5c3 0 4 3 2 5M17 29c2-2 4-2 7 0m7 0c-2-2-4-2-7 0M24 9v29" /></>,
    library: <><path d="M9 13 24 7l15 6-15 6-15-6Z" /><path d="M9 21l15 6 15-6M9 29l15 6 15-6M9 13v16m30-16v16M24 19v16" /></>,
    resources: <><path d="M12 8h18a5 5 0 0 1 5 5v25H17a5 5 0 0 1-5-5V8Z" /><path d="M12 33c0-3 2-5 5-5h18M19 15h10m-10 6h10" /><path d="m25 34 4 4 8-9" /></>
  };
  return <svg {...common}>{drawings[name] || drawings.library}</svg>;
}

function MetricTicker({ items, direction = 1, label }) {
  const trackRef = useRef(null);
  const positionRef = useRef(0);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || items.length < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    let frame;
    let previous = 0;
    const step = (time) => {
      if (previous) {
        const delta = Math.min(32, time - previous);
        positionRef.current += direction * delta * 0.022;
        const half = track.scrollWidth / 2;
        if (half > 0) {
          if (positionRef.current >= half) positionRef.current -= half;
          if (positionRef.current <= 0) positionRef.current += half;
          track.style.transform = `translate3d(${-positionRef.current}px,0,0)`;
        }
      }
      previous = time;
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [direction, items.length]);

  const loop = items.length > 1 ? [...items, ...items] : items;
  return (
    <div className="overflow-hidden" aria-label={label}>
      <div ref={trackRef} className="flex w-max gap-3 py-1">
        {loop.map((item, index) => (
          <article key={`${item.label}-${index}`} className="flex min-w-[17rem] items-center gap-4 rounded-xl border border-primary-700 bg-primary-800 px-4 py-4 text-white sm:min-w-[19rem] sm:px-5">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-secondary-500 text-primary-900 shadow-inner">
              <MetricIcon name={item.icon} />
            </span>
            <span className="min-w-0">
              <strong className="block text-2xl font-extrabold leading-none tracking-tight tabular-nums sm:text-3xl">{formatNumber(item.value)}</strong>
              <span className="mt-2 block text-xs font-semibold leading-5 text-primary-100 sm:text-sm">{item.label}</span>
            </span>
          </article>
        ))}
      </div>
    </div>
  );
}

function RankingColumn({ title, items, metric, icon }) {
  return (
    <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-5" aria-label={title}>
      <div className="flex items-center gap-3 border-b border-slate-100 pb-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary-900 text-white">
          <MetricIcon name={icon} />
        </span>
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
    { icon: 'downloads', label: 'Resource downloads', value: stats.downloads_count },
    { icon: 'passes', label: 'Quiz passes', value: stats.quiz_passes },
    { icon: 'quizUsers', label: 'Active quiz learners', value: stats.quiz_active_users },
    { icon: 'recall', label: 'Active Recall learners', value: stats.recall_active_users },
    { icon: 'library', label: 'Learning resources', value: stats.resources_count },
    { icon: 'resources', label: 'Available to download', value: stats.downloadable_count }
  ];

  return (
    <section className="w-full overflow-hidden bg-primary-900 px-5 py-10 text-white sm:px-8 sm:py-12 lg:px-12" aria-labelledby="platform-impact-title">
      <div className="mx-auto max-w-7xl">
        <header className="mb-6 flex flex-col gap-3 border-b border-primary-700 pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <h2 id="platform-impact-title" className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">Learning is happening here</h2>
            <p className="mt-2 text-sm leading-6 text-primary-100 sm:text-base">A snapshot of learning activity across {scopeLabel}, drawn from recorded platform events.</p>
          </div>
          <span className="inline-flex w-fit items-center gap-2 rounded-full border border-primary-600 bg-primary-800 px-3 py-2 text-xs font-semibold text-primary-50">
            <span className="h-2 w-2 rounded-full bg-secondary-400" aria-hidden="true" />
            Recorded platform activity
          </span>
        </header>
        <div className="grid gap-3" aria-label="Learning activity counters">
          <MetricTicker items={counters.slice(0, 3)} direction={1} label="Activity moving forward" />
          <MetricTicker items={counters.slice(3)} direction={-1} label="Activity moving in the opposite direction" />
        </div>
      </div>
    </section>
  );
}

export function InteractiveMaterialRankings({ stats = {} }) {
  const passed = Array.isArray(stats.most_passed) ? stats.most_passed : [];
  const failed = Array.isArray(stats.most_failed) ? stats.most_failed : [];
  return (
    <section className="w-full bg-slate-100 px-5 py-10 sm:px-8 sm:py-12 lg:px-12" aria-label="Interactive material rankings">
      <div className="mx-auto max-w-7xl">
        <header className="mb-5">
          <h2 className="text-2xl font-extrabold tracking-tight text-primary-950 sm:text-3xl">Explore how learners are progressing</h2>
          <p className="mt-2 text-sm leading-6 text-slate-700">Rankings across interactive materials in this learning scope.</p>
        </header>
        <div className="grid gap-4 lg:grid-cols-2">
          <RankingColumn title="Most passed across interactive materials" items={passed} metric="passes" icon="passes" />
          <RankingColumn title="Most challenging materials" items={failed} metric="developing" icon="recall" />
        </div>
      </div>
    </section>
  );
}
