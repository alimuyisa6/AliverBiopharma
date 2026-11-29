import { useEffect, useRef, useState } from 'react';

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
      <div ref={trackRef} className="flex w-max gap-3 py-1 will-change-transform">
        {loop.map((item, index) => (
          <div key={`${item.label}-${index}`} className="flex min-w-48 items-center gap-3 rounded-lg border border-primary-700 bg-primary-800 px-4 py-3 text-white">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/10 text-sm font-bold">{item.icon}</span>
            <span className="min-w-0"><strong className="block text-xl font-extrabold leading-none">{formatNumber(item.value)}</strong><span className="mt-1 block text-xs font-semibold text-primary-100">{item.label}</span></span>
          </div>
        ))}
      </div>
    </div>
  );
}

function RankingColumn({ title, items, metric }) {
  return (
    <section className="min-w-0 rounded-lg border border-primary-100 bg-white p-4" aria-label={title}>
      <h3 className="text-lg font-extrabold text-primary-900">{title}</h3>
      <ol className="mt-3 grid gap-2">
        {items.length ? items.map((item, index) => (
          <li key={item.key} className="flex min-w-0 items-center gap-3 border-b border-slate-100 py-2 last:border-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary-100 text-xs font-extrabold text-primary-800">{String(index + 1).padStart(2, '0')}</span>
            <span className="min-w-0 flex-1"><strong className="block truncate text-sm text-primary-900">{item.name}</strong><span className="text-xs font-semibold text-slate-500">{item.type}</span></span>
            <strong className="shrink-0 text-xs text-primary-800">{formatNumber(item.count)} {metric}</strong>
          </li>
        )) : <li className="rounded-md bg-slate-50 p-3 text-sm leading-6 text-slate-600">Recorded activity will appear here as learners complete interactive materials in this learning group.</li>}
      </ol>
    </section>
  );
}

export function StatsGrid({ stats = {}, scopeLabel = 'All learning levels' }) {
  const counters = [
    { icon: '↓', label: 'Resource downloads', value: stats.downloads_count },
    { icon: '✓', label: 'Quiz passes', value: stats.quiz_passes },
    { icon: '◎', label: 'Active quiz learners', value: stats.quiz_active_users },
    { icon: '↻', label: 'Active Recall learners', value: stats.recall_active_users },
    { icon: '▤', label: 'Learning resources', value: stats.resources_count },
    { icon: '◉', label: 'Available to download', value: stats.downloadable_count }
  ];

  return (
    <section className="w-full overflow-hidden bg-primary-900 px-5 py-10 text-white sm:px-8 sm:py-12 lg:px-12" aria-labelledby="platform-impact-title">
      <div className="mx-auto max-w-7xl">
        <header className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div><h2 id="platform-impact-title" className="text-2xl font-extrabold sm:text-3xl">Learning is happening here</h2><p className="mt-2 text-sm leading-6 text-primary-100">Live platform activity for {scopeLabel}, based on recorded learning events.</p></div>
          <span className="text-xs font-semibold text-primary-100">Activity totals · updated from platform records</span>
        </header>
        <div className="grid gap-2" aria-label="Learning activity counters">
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
    <section className="w-full bg-secondary-50 px-5 py-10 sm:px-8 sm:py-12 lg:px-12" aria-label="Interactive material rankings">
      <div className="mx-auto max-w-7xl">
        <header className="mb-5">
          <h2 className="text-2xl font-extrabold text-primary-900 sm:text-3xl">Explore how learners are progressing</h2>
          <p className="mt-2 text-sm leading-6 text-slate-700">Rankings across interactive materials in this learning scope.</p>
        </header>
        <div className="grid gap-4 lg:grid-cols-2">
          <RankingColumn title="Most passed across interactive materials" items={passed} metric="passes" />
          <RankingColumn title="Most challenging materials" items={failed} metric="developing attempts" />
        </div>
      </div>
    </section>
  );
}
