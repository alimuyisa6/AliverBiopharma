const pulse = 'animate-pulse rounded-lg bg-slate-200/90';
const soft = 'animate-pulse rounded-2xl bg-slate-100';
const line = (width = 'w-full', height = 'h-4') => <span className={`${pulse} ${height} ${width}`} />;

function PageHeading({ wide = false }) {
  return (
    <div className="mb-8 grid gap-3">
      {line('w-24', 'h-3')}
      {line(wide ? 'w-4/5 max-w-3xl' : 'w-2/3 max-w-2xl', 'h-9 sm:h-11')}
      {line('w-full max-w-2xl', 'h-4')}
      {line('w-4/5 max-w-xl', 'h-4')}
    </div>
  );
}

function SkeletonCard({ tall = false }) {
  return (
    <div className="grid content-start gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className={`${soft} ${tall ? 'h-44 sm:h-52' : 'h-32 sm:h-36'} w-full`} />
      <div className="grid gap-3">
        {line('w-3/4', 'h-5')}
        {line('w-full', 'h-3')}
        {line('w-5/6', 'h-3')}
      </div>
      <div className="mt-1 flex items-center justify-between">
        <span className={`${pulse} h-8 w-24 rounded-full`} />
        {line('w-16', 'h-3')}
      </div>
    </div>
  );
}

function LibrarySkeleton() {
  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:py-10">
      <PageHeading />
      <div className="mb-7 flex flex-wrap items-center gap-3 rounded-2xl bg-white p-3 shadow-sm">
        <span className={`${pulse} h-11 min-w-0 flex-1 rounded-xl`} />
        <span className={`${pulse} h-11 w-28 rounded-xl`} />
        <span className={`${pulse} h-11 w-28 rounded-xl`} />
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        <aside className="hidden content-start gap-4 rounded-2xl border border-slate-200 bg-white p-5 lg:grid">
          {line('w-2/3', 'h-5')}
          {Array.from({ length: 7 }, (_, i) => <div key={i} className="flex items-center gap-3">{line('w-4', 'h-4')}{line('w-4/5', 'h-4')}</div>)}
        </aside>
        <div className="grid content-start gap-5">
          <div className="flex items-center justify-between">{line('w-36', 'h-5')}{line('w-24', 'h-4')}</div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }, (_, i) => <SkeletonCard key={i} />)}
          </div>
        </div>
      </div>
    </div>
  );
}

function ArticleSkeleton() {
  return (
    <div className="mx-auto grid w-full max-w-7xl gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[minmax(0,1fr)_280px] lg:py-10">
      <article className="min-w-0">
        <div className="mb-6 flex gap-2">{line('w-16', 'h-3')}{line('w-24', 'h-3')}{line('w-20', 'h-3')}</div>
        <PageHeading wide />
        <div className={`${soft} mb-8 h-52 w-full sm:h-80`} />
        <div className="grid gap-5">
          {line('w-2/5', 'h-6')}
          {line('w-full', 'h-4')}{line('w-full', 'h-4')}{line('w-11/12', 'h-4')}
          <div className={`${soft} my-2 h-36 w-full`} />
          {line('w-1/2', 'h-6')}
          {Array.from({ length: 7 }, (_, i) => <div key={i} className="grid gap-2">{line('w-full', 'h-4')}{line('w-10/12', 'h-4')}</div>)}
        </div>
      </article>
      <aside className="hidden content-start gap-4 lg:grid">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">{line('w-2/3', 'h-5')}<div className="mt-5 grid gap-4">{Array.from({ length: 5 }, (_, i) => line('w-full', 'h-4'))}</div></div>
        <div className={`${soft} h-52 w-full`} />
      </aside>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:py-10">
      <PageHeading />
      <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => <div key={i} className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5">{line('w-2/3', 'h-3')}{line('w-1/2', 'h-8')}{line('w-4/5', 'h-3')}</div>)}
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(260px,1fr)]">
        <div className="grid gap-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          {line('w-1/3', 'h-6')}<div className={`${soft} h-56 w-full`} />
          <div className="grid grid-cols-2 gap-4">{Array.from({ length: 4 }, (_, i) => <div key={i} className="grid gap-2">{line('w-3/4', 'h-4')}{line('w-full', 'h-3')}</div>)}</div>
        </div>
        <div className="grid content-start gap-4">{Array.from({ length: 3 }, (_, i) => <div key={i} className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5">{line('w-2/3', 'h-5')}{line('w-full', 'h-3')}{line('w-4/5', 'h-3')}</div>)}</div>
      </div>
    </div>
  );
}

function LandingSkeleton() {
  return (
    <div className="w-full">
      <section className="w-full bg-slate-100 px-4 py-12 sm:px-8 lg:py-20">
        <div className="mx-auto grid w-full max-w-7xl items-center gap-10 lg:grid-cols-2">
          <div className="grid content-center gap-5">{line('w-28', 'h-4')}{line('w-full max-w-xl', 'h-12')}{line('w-4/5 max-w-lg', 'h-12')}{line('w-full max-w-lg', 'h-4')}{line('w-5/6 max-w-md', 'h-4')}<div className="mt-3 flex gap-3"><span className={`${pulse} h-12 w-36 rounded-full`} /><span className={`${pulse} h-12 w-32 rounded-full`} /></div></div>
          <div className={`${soft} min-h-64 rounded-[2rem] sm:min-h-80`} />
        </div>
      </section>
      <section className="mx-auto grid w-full max-w-7xl gap-5 px-4 py-10 sm:px-8">
        {line('w-2/5 max-w-sm', 'h-7')}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <div key={i} className="grid gap-3 rounded-2xl bg-slate-100 p-5">{line('w-1/2', 'h-8')}{line('w-4/5', 'h-3')}</div>)}</div>
        <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 3 }, (_, i) => <SkeletonCard key={i} tall />)}</div>
      </section>
    </div>
  );
}

function AuthSkeleton() {
  return (
    <div className="flex min-h-[72vh] w-full items-center justify-center bg-slate-50 px-4 py-10">
      <div className="grid w-full max-w-md gap-5 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-9">
        <div className="mx-auto h-14 w-14 rounded-2xl bg-slate-100 animate-pulse" />
        {line('mx-auto w-2/3', 'h-8')}
        {line('mx-auto w-4/5', 'h-4')}
        {Array.from({ length: 3 }, (_, i) => <div key={i} className="grid gap-2">{line('w-1/3', 'h-3')}<span className={`${pulse} h-12 w-full rounded-xl`} /></div>)}
        <span className={`${pulse} h-12 w-full rounded-xl`} />
        {line('mx-auto w-3/4', 'h-3')}
      </div>
    </div>
  );
}

function SimplePageSkeleton() {
  return (
    <div className="mx-auto grid w-full max-w-7xl gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(240px,320px)] lg:py-10">
      <div className="grid content-start gap-6"><PageHeading wide /><div className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">{Array.from({ length: 8 }, (_, i) => <div key={i} className="grid gap-2">{line(i % 3 === 0 ? 'w-2/5' : 'w-full', 'h-4')}{i % 2 === 0 && line('w-11/12', 'h-4')}</div>)}</div></div>
      <aside className="hidden content-start gap-4 lg:grid"><div className={`${soft} h-48 w-full`} /><div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5">{line('w-2/3', 'h-5')}{line('w-full', 'h-4')}{line('w-4/5', 'h-4')}</div></aside>
    </div>
  );
}

export default function PageSkeleton({ pathname = '/', variant = 'page' }) {
  const path = pathname.toLowerCase();
  let content;
  if (variant === 'compact') content = <div className="mx-auto grid w-full max-w-7xl gap-3 px-4 py-4">{line('w-1/3', 'h-5')}{line('w-full', 'h-16')}</div>;
  else if (path === '/') content = <LandingSkeleton />;
  else if (/^\/(login|register)$/.test(path)) content = <AuthSkeleton />;
  else if (/^\/(dashboard|profile|classroom)(\/|$)|^\/tutor\/dashboard/.test(path)) content = <DashboardSkeleton />;
  else if (/^\/(notes\/read|learning\/explanation|blog\/[^/]+|glossary\/[^/]+)/.test(path)) content = <ArticleSkeleton />;
  else if (/^\/(notes|resources|flashcards|pdfs|past-papers|question-bank|quiz|recall|challenges|tutors)(\/|$)/.test(path)) content = <LibrarySkeleton />;
  else content = <SimplePageSkeleton />;

  return (
    <div className="min-h-[70vh] w-full overflow-hidden bg-slate-50" role="status" aria-label="Loading page">
      <span className="sr-only">Loading page content</span>
      {content}
    </div>
  );
}
