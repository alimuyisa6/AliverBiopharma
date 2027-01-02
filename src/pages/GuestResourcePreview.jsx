import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { getRequest } from '../api/client';
import Icon from '../components/Icon/Icon';

const RESOURCE_TONES = {\n  notes: 'bg-violet-100 text-violet-800 ring-1 ring-violet-200',\n  question_bank: 'bg-teal-100 text-teal-800 ring-1 ring-teal-200',\n  past_papers: 'bg-amber-100 text-amber-900 ring-1 ring-amber-200'\n};\n\nconst RESOURCE_TITLES = {
  notes: 'Study notes',
  question_bank: 'Question bank',
  past_papers: 'Past papers'
};

export default function GuestResourcePreview() {
  const { resourceType } = useParams();
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setPreview(null);

    getRequest('guest-previews', 'list', { type: resourceType })
      .then((data) => {
        if (active) setPreview(data);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'Preview is temporarily unavailable.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [resourceType]);

  const title = RESOURCE_TITLES[resourceType] || 'Learning resource';

  return (
    <main className="min-h-[70vh] w-full bg-background px-4 py-8 sm:px-6 sm:py-12">
      <div className="mx-auto w-full max-w-5xl">
        <nav aria-label="Breadcrumb" className="mb-8 flex flex-wrap items-center gap-2 text-sm font-semibold text-muted">
          <Link to="/" className="text-primary-700 no-underline hover:text-primary-900">Home</Link>
          <span aria-hidden="true">/</span>
          <Link to="/resources" className="text-primary-700 no-underline hover:text-primary-900">Resources</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page" className="text-foreground">{title}</span>
        </nav>

        <header className="rounded-3xl bg-primary-900 px-6 py-8 text-white sm:px-10 sm:py-11">
          <div className="flex items-center gap-3 text-sm font-bold text-white/80">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-white/10">
              <Icon name="book-open" className="h-5 w-5" />
            </span>
            PUBLIC PREVIEW
          </div>
          <h1 className="mt-5 text-3xl font-bold leading-tight text-white sm:text-4xl">{preview?.title || title}</h1>
          <p className="mt-4 max-w-3xl text-base leading-7 text-primary-100 sm:text-lg">
            {preview?.description || 'Explore a sample of the learning experience before creating an account.'}
          </p>
        </header>

        {loading ? (
          <div className="mt-8 rounded-2xl bg-white p-8 text-center text-muted shadow-sm" role="status">Preparing your preview…</div>
        ) : error ? (
          <div className="mt-8 rounded-2xl bg-white p-8 text-center shadow-sm">
            <p className="text-sm leading-6 text-muted">{error}</p>
            <Link to="/resources" className="mt-5 inline-flex min-h-11 items-center rounded-xl bg-primary-700 px-5 py-3 text-sm font-bold text-white no-underline">Back to resources</Link>
          </div>
        ) : (
          <section className="mt-8 grid gap-6" aria-label="Sample learning content">
            {(preview?.items || []).map((item) => (
              <article key={item.id} className="rounded-2xl bg-white p-6 shadow-sm sm:p-8">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-3 py-1 text-xs font-bold ${RESOURCE_TONES[resourceType] || "bg-primary-50 text-primary-800"}`}>{item.kind}</span>
                  <span className="text-xs font-semibold text-muted">{item.subject} · {item.level}</span>
                </div>
                <h2 className="mt-4 text-2xl font-bold leading-snug text-primary-900">{item.title}</h2>
                {item.excerpt && <p className="mt-4 whitespace-pre-line text-base leading-8 text-slate-700">{item.excerpt}</p>}
                {item.learning_points?.length > 0 && (
                  <div className="mt-6 rounded-xl bg-secondary-50 p-5">
                    <h3 className="text-base font-bold text-primary-900">What you will learn</h3>
                    <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6 text-slate-700">
                      {item.learning_points.map((point) => <li key={point}>{point}</li>)}
                    </ul>
                  </div>
                )}
                {item.question && (
                  <div className="mt-6">
                    <h3 className="text-lg font-bold leading-7 text-primary-900">{item.question}</h3>
                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      {item.options.map((option) => (
                        <div key={option.label} className="flex items-start gap-3 rounded-xl border border-border p-4">
                          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-50 text-sm font-extrabold text-primary-800">{option.label}</span>
                          <span className="pt-1 text-sm leading-6 text-slate-700">{option.text}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {item.note && <p className="mt-5 rounded-lg bg-slate-50 px-4 py-3 text-xs leading-5 text-muted">{item.note}</p>}
              </article>
            ))}
          </section>
        )}

        <section className="mt-8 flex flex-col gap-5 rounded-2xl bg-secondary-50 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div className="max-w-2xl">
            <h2 className="text-xl font-bold text-primary-900 sm:text-2xl">Ready to continue learning?</h2>
            <p className="mt-2 text-sm leading-6 text-slate-700">Create an account or sign in to access your assigned curriculum, complete activities and track your progress.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link to="/onboarding" className="inline-flex min-h-11 items-center justify-center rounded-xl bg-primary-700 px-5 py-3 text-sm font-bold text-white no-underline hover:bg-primary-800">Create account</Link>
            <Link to="/login" className="inline-flex min-h-11 items-center justify-center rounded-xl border border-primary-700 bg-white px-5 py-3 text-sm font-bold text-primary-800 no-underline hover:bg-primary-50">Sign in</Link>
          </div>
        </section>
      </div>
    </main>
  );
}
