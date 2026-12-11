import { useEffect, useRef } from 'react';

function formatNumber(value) {
  return Math.round(Number(value) || 0).toLocaleString();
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
    { label: 'Available to download', value: stats.downloadable_count }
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
          <RankingColumn title="Most passed across interactive materials" items={passed} metric="passes" />
          <RankingColumn title="Materials needing more practice" items={failed} metric="responses needing practice" />
        </div>
      </div>
    </section>
  );
}
