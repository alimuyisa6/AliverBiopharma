import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getRequest } from '../../api/client';

function PublicPathways({ user }) {
  const navigate = useNavigate();
  const [levels, setLevels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    getRequest('onboarding', 'learning_entry_options')
      .then((result) => {
        if (active) setLevels(Array.isArray(result?.levels) ? result.levels : []);
      })
      .catch(() => {
        if (active) setError('Learning programmes are temporarily unavailable. Please try again shortly.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function beginLearning(levelId) {
    const query = `level_id=${encodeURIComponent(levelId)}`;
    navigate(user ? `/learning/setup?${query}` : `/register?journey=learn&${query}`);
  }

  return (
    <section className="ab-home-card-section w-full overflow-hidden ab-section-surface-accent py-10 sm:py-14" id="pathways" aria-labelledby="lernwick-pathways-title">
      <div className="mx-auto w-full max-w-7xl px-5 sm:px-8 lg:px-12">
        <header className="mx-auto max-w-4xl text-center">
          <h2 id="lernwick-pathways-title" className="text-3xl font-extrabold leading-tight tracking-tight text-primary-900 sm:text-4xl lg:text-5xl">
            Choose your learning area
          </h2>
          <p className="mx-auto mt-4 max-w-2xl text-base leading-7 text-slate-700 sm:text-lg">
            Select a programme to get started. We will guide you through the right curriculum and class before opening your resources.
          </p>
        </header>

        {loading && <p className="mt-8 text-center text-sm text-muted" role="status">Loading learning programmes…</p>}
        {error && <p className="mt-8 text-center text-sm text-red-700" role="alert">{error}</p>}
        {!loading && !error && levels.length === 0 && <p className="mt-8 text-center text-sm text-muted" role="status">No learning programmes are available at the moment.</p>}

        {!loading && !error && levels.length > 0 && (
          <div className="mt-9 grid gap-5 md:grid-cols-3" aria-label="Learning programmes">
            {levels.map((level) => {
              const title = level.card_title || level.display_name;
              return (
                <article key={level.id} className={level.cover_image_path ? 'relative z-10 min-w-0 rounded-2xl border border-border bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-md' : 'flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-md'}>
                  {level.cover_image_path ? (
                    <div className="relative aspect-[4/3] w-full">
                      <img
                        src={level.cover_image_path}
                        alt={`${title} learning programme at Aliver Biopharm`}
                        className="absolute inset-0 h-full w-full object-cover"
                        loading="lazy"
                        decoding="async"
                      />
                      <h3 className="sr-only">{title}</h3>
                      <button
                        type="button"
                        onClick={() => beginLearning(level.id)}
                        aria-label={`Select ${title} level`}
                        className="absolute bottom-[5.2%] left-[48.7%] z-20 inline-flex h-[10.2%] w-[40%] -translate-x-1/2 items-center justify-center gap-1 rounded-full border border-primary-900 bg-primary-900 px-2 text-[clamp(0.58rem,1.05vw,0.9rem)] font-bold leading-tight text-white shadow-sm transition hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-700 sm:gap-2"
                      >
                        Select this level <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-4 w-4 shrink-0"><path d="M3.5 10h12m-5-5 5 5-5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-1 flex-col p-5 sm:p-6">
                      <h3 className="text-xl font-extrabold text-primary-900">{title}</h3>
                      <p className="mt-2 flex-1 text-sm leading-6 text-slate-700">{level.branding?.tagline || `Explore ${level.display_name} learning resources.`}</p>
                      <button
                        type="button"
                        onClick={() => beginLearning(level.id)}
                        className="ab-home-action ab-btn-primary mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border px-5 py-3 text-sm font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
                      >
                        Choose this programme
                        <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-4 w-4 shrink-0"><path d="M3.5 10h12m-5-5 5 5-5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
const learningStages = [
  {
    number: '01',
    title: 'Learn',
    description: 'Study the topics and course units in your curriculum.',
    destination: '/notes',
    action: 'Open study notes',
    image: '/images/geometric/learning-learn.svg',
  },
  {
    number: '02',
    title: 'Practise',
    description: 'Practise with questions linked to your learning.',
    destination: '/question-bank',
    action: 'Explore question bank',
    image: '/images/geometric/learning-practise.svg',
  },
  {
    number: '03',
    title: 'Apply',
    description: 'Apply what you have learned to practical and real-life situations.',
    destination: '/past-papers',
    action: 'View past papers',
    image: '/images/geometric/learning-apply.svg',
  },
  {
    number: '04',
    title: 'Review',
    description: 'Review your progress and strengthen your understanding.',
    destination: '/dashboard',
    action: 'View learning progress',
    image: '/images/geometric/learning-review.svg',
  }
];

export function LearningPathways() {
  const stageStyles = [
    'border-violet-200 bg-violet-50',
    'border-teal-200 bg-teal-50',
    'border-amber-200 bg-amber-50',
    'border-secondary-200 bg-secondary-50'
  ];
  const stageNumberStyles = ['text-violet-700', 'text-teal-700', 'text-amber-700', 'text-secondary-700'];
  const stages = learningStages;
  return (
    <section className="w-full ab-section-surface-primary py-10 sm:py-12" id="learning-pathways" aria-labelledby="lernwick-learning-title">
      <div className="mx-auto w-full max-w-7xl px-5 sm:px-8 lg:px-12">
        <div className="mb-6 max-w-3xl">
          <h2 id="lernwick-learning-title" className="mt-3 text-3xl font-extrabold text-primary-900 sm:text-4xl">Learn. Practise. Improve.</h2>
          <p className="mt-3 text-sm leading-6 text-slate-700">Your selected country, programme and class determine the curriculum resources available at each step.</p>
        </div>
        <ol className="grid grid-cols-1 gap-x-7 sm:grid-cols-2 lg:grid-cols-4" aria-label="Learning stages">
          {stages.map((stage) => (
            <li key={stage.number} className={`min-w-0 border-t-2 py-5 ${stageStyles[Number(stage.number) - 1]}`}>
              <article className="flex h-full flex-col">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className={`text-sm font-extrabold tabular-nums ${stageNumberStyles[Number(stage.number) - 1]}`}>{stage.number}</span>
                    <h3 className="mt-2 text-xl font-extrabold text-primary-900">{stage.title}</h3>
                  </div>
                  <img src={stage.image} alt="" aria-hidden="true" className="h-16 w-16 shrink-0 object-contain" loading="lazy" decoding="async" />
                </div>
                <p className="mt-4 text-sm leading-6 text-slate-700">{stage.description}</p>
                <Link to={stage.destination} className="ab-home-action mt-5 inline-flex w-fit items-center gap-2 text-sm font-bold">
                  {stage.action}<svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-4 w-4 shrink-0"><path d="M6 14 14 6M7 6h7v7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </Link>
              </article>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function ProgrammeDiscovery({ user }) {
  return <PublicPathways user={user} />;
}