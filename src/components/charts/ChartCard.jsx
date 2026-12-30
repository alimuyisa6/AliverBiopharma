import { useId } from 'react';

export default function ChartCard({
  title,
  subtitle,
  action,
  children,
  loading = false,
  empty = false,
  error = null,
  summary = '',
  className = '',
  embedded = false
}) {
  const titleId = useId();

  if (embedded) {
    if (loading) return <div className="grid gap-3 rounded-xl bg-background p-4" role="status" aria-label="Loading chart"><span className="h-4 animate-pulse rounded bg-border" /><span className="h-4 animate-pulse rounded bg-border" /><span className="h-4 animate-pulse rounded bg-border" /></div>;
    if (error) return <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm leading-6 text-red-800" role="alert">{error}</div>;
    if (empty) return <div className="rounded-xl border border-dashed border-border bg-background px-4 py-8 text-center text-sm text-muted" role="status">No chart data available.</div>;
    return <>{children}{summary && <p className="mt-4 rounded-xl bg-background px-4 py-3 text-sm leading-6 text-muted">{summary}</p>}</>;
  }

  return (
    <section className={`w-full min-w-0 ${className}`} aria-labelledby={title ? titleId : undefined} aria-busy={loading}>
      <div className="overflow-hidden rounded-2xl border border-border bg-surface">
        <header className="flex flex-col gap-3 border-b border-border px-4 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-5">
          <div className="min-w-0">
            {title && <h2 id={titleId} className="text-base font-bold leading-6 text-text sm:text-lg">{title}</h2>}
            {subtitle && <p className="mt-1 text-sm leading-5 text-muted">{subtitle}</p>}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </header>

        <div className="min-w-0 p-4 sm:p-5">
          {loading ? (
            <div className="grid gap-3 rounded-xl bg-background p-4" role="status" aria-label="Loading chart">
              <span className="h-4 animate-pulse rounded bg-border" />
              <span className="h-4 animate-pulse rounded bg-border" />
              <span className="h-4 animate-pulse rounded bg-border" />
            </div>
          ) : error ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm leading-6 text-red-800" role="alert">{error}</div>
          ) : empty ? (
            <div className="rounded-xl border border-dashed border-border bg-background px-4 py-8 text-center text-sm text-muted" role="status">No chart data available.</div>
          ) : (
            <>
              {children}
              {summary && <p className="mt-4 rounded-xl bg-background px-4 py-3 text-sm leading-6 text-muted">{summary}</p>}
            </>
          )}
        </div>
      </div>
    </section>
  );
}