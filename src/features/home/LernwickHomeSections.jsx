import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getRequest } from '../../api/client';

const studios = {
  olevel: {
    title: 'Build strong foundations in Biology.',
    description: 'Choose a topic, then move through its lessons.',
    focus: ['Cell structure and organisation', 'Nutrition, transport and respiration', 'Reproduction, ecology and inheritance'],
    image: '/images/illustrations/learning-journey.svg',
    imageAlt: 'Biology laboratory glassware and equipment'
  },
  alevel: {
    title: 'Explore advanced Biology. Think critically.',
    description: 'Explore advanced topics and use what you know to solve problems.',
    focus: ['Cellular processes and molecular biology', 'Physiology and regulation', 'Genetics, evolution and ecology'],
    image: '/images/illustrations/knowledge-structure.svg',
    imageAlt: 'Microscope used for advanced biological study'
  },
  pharmacy: {
    title: 'Understand medicines. Use science in patient care.',
    description: 'Choose a course unit and build your knowledge step by step.',
    focus: ['Pharmaceutical chemistry and formulation', 'Pharmacology and pharmacokinetics', 'Therapeutics and safe medicines use'],
    image: '/images/illustrations/learning-resources.svg',
    imageAlt: 'Medicines and pharmaceutical supplies'
  }
};

function resolveStudio(activeLevelName, activeGroupName) {
  const value = `${activeLevelName || ''} ${activeGroupName || ''}`.toLowerCase();
  if (/pharmacy|pharmaceut/.test(value)) return studios.pharmacy;
  if (/a[ -]?level|advanced level|form 5|form 6/.test(value)) return studios.alevel;
  if (/o[ -]?level|ordinary level|form 1|form 2|form 3|form 4/.test(value)) return studios.olevel;
  return null;
}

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
            {levels.map((level) => (
              <article key={level.id} className="flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-md">
                {level.cover_image_path && (
                  <img
                    src={level.cover_image_path}
                    alt=""
                    aria-hidden="true"
                    className="h-48 w-full object-cover sm:h-52"
                    loading="lazy"
                    decoding="async"
                  />
                )}
                <div className="flex flex-1 flex-col p-5 sm:p-6">
                  <h3 className="text-xl font-extrabold text-primary-900">{level.branding?.site_name || level.display_name}</h3>
                  <p className="mt-2 flex-1 text-sm leading-6 text-slate-700">{level.branding?.tagline || `Explore ${level.display_name} learning resources.`}</p>
                  <button
                    type="button"
                    onClick={() => beginLearning(level.id)}
                    className="ab-home-action ab-btn-primary mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border px-5 py-3 text-sm font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
                  >
                    Choose this programme
                    <span aria-hidden="true">→</span>
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
function ProgrammeStudio({ studio, activeGroupId, activeGroupName }) {
  const destination = activeGroupId ? `/curriculum/${encodeURIComponent(activeGroupId)}` : '/resources';

  return (
    <section className="w-full bg-primary-50 py-10 sm:py-12" id="pathways" aria-labelledby="programme-studio-title">
      <div className="mx-auto w-full max-w-7xl px-5 sm:px-8 lg:px-12">
        <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(280px,420px)]">
          <div className="max-w-3xl">
            <h2 id="programme-studio-title" className="text-3xl font-extrabold text-primary-900 sm:text-4xl">{studio.title}</h2>
            <p className="mt-3 text-sm leading-6 text-slate-700">{studio.description}</p>
          </div>
          <img src={studio.image} alt={studio.imageAlt} className="h-56 w-full object-cover sm:h-64 lg:h-72" width="1000" height="700" loading="eager" decoding="async" />
        </div>
        <p className="mt-3 text-sm font-semibold text-primary-800">Your assigned class: {activeGroupName}</p>
        <div className="mt-4">
          <Link to={destination} className="ab-home-action ab-btn-primary inline-flex min-h-12 items-center gap-2 rounded-xl border px-5 py-3 text-sm font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500">
            Explore your curriculum
          </Link>
        </div>
      </div>
    </section>
  );
}

const learningStages = [
  {
    number: '01',
    title: 'Learn',
    description: 'Read your notes.',
    destination: '/notes',
    action: 'Open study notes',
    image: '/images/geometric/learning-learn.svg',
  },
  {
    number: '02',
    title: 'Practise',
    description: 'Try a few questions.',
    destination: '/question-bank',
    action: 'Explore question bank',
    image: '/images/geometric/learning-practise.svg',
  },
  {
    number: '03',
    title: 'Apply',
    description: 'Try past exam questions.',
    destination: '/past-papers',
    action: 'View past papers',
    image: '/images/geometric/learning-apply.svg',
  },
  {
    number: '04',
    title: 'Review',
    description: 'Check your progress.',
    destination: '/dashboard',
    action: 'View learning progress',
    image: '/images/geometric/learning-review.svg',
  }
];

export function LearningPathways({ activeLevelName = "", activeGroupName = "" }) {
  const scope = `${activeLevelName} ${activeGroupName}`.toLowerCase();
  const isPharmacy = /pharmacy|pharmaceut/.test(scope);
  const isALevel = /a[ -]?level|advanced level|form 5|form 6/.test(scope);
  const hasScope = Boolean(activeLevelName || activeGroupName);
  const copy = isPharmacy
    ? ["Study your Pharmacy course units.", "Try Pharmacy questions.", "Apply what you know to patient care.", "Check your course progress."]
    : isALevel
      ? ["Study A-Level Biology topics.", "Try A-Level questions.", "Try exam-style questions.", "Check your progress."]
      : hasScope
        ? ["Study your Biology topics.", "Try O-Level questions.", "Try questions from your class.", "Check your progress."]
        : ["Choose what to study.", "Try some questions.", "Put your knowledge to work.", "See how you're doing."];
  const stages = learningStages.map((stage, index) => ({ ...stage, description: copy[index] }));
  return (
    <section className="w-full ab-section-surface-primary py-10 sm:py-12" id="learning-pathways" aria-labelledby="lernwick-learning-title">
      <div className="mx-auto w-full max-w-7xl px-5 sm:px-8 lg:px-12">
        <div className="mb-6 max-w-3xl">
          
          <h2 id="lernwick-learning-title" className="mt-3 text-3xl font-extrabold text-primary-900 sm:text-4xl">Learn. Practise. Improve.</h2>
          <p className="mt-3 text-sm leading-6 text-slate-700">{hasScope ? "Your programme and class shape what you study at each step." : "Choose a programme to see the learning tools available."}</p>
        </div>
        <ol className="grid grid-cols-1 gap-x-7 sm:grid-cols-2 lg:grid-cols-4" aria-label="Learning stages">
          {stages.map((stage) => (
            <li key={stage.number} className="min-w-0 border-t border-secondary-200 py-5">
              <article className="flex h-full flex-col">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="text-sm font-semibold tabular-nums text-muted">{stage.number}</span>
                    <h3 className="mt-2 text-xl font-extrabold text-primary-900">{stage.title}</h3>
                  </div>
                  <img src={stage.image} alt="" aria-hidden="true" className="h-16 w-16 shrink-0 object-contain" loading="lazy" decoding="async" />
                </div>
                <p className="mt-4 text-sm leading-6 text-slate-700">{stage.description}</p>
                <Link to={stage.destination} className="ab-home-action mt-5 inline-flex w-fit items-center gap-2 text-sm font-bold">
                  {stage.action}<span aria-hidden="true">↗</span>
                </Link>
              </article>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function ProgrammeDiscovery({ activeLevelName, activeGroupName, activeGroupId, user }) {
  const studio = resolveStudio(activeLevelName, activeGroupName);
  if (user) {
    if (studio && activeGroupId) return <ProgrammeStudio studio={studio} activeGroupId={activeGroupId} activeGroupName={activeGroupName} />;
    return (
      <section className="w-full bg-primary-50 px-5 py-8 sm:px-8 lg:px-12" id="pathways">
        <div className="mx-auto max-w-7xl border-y border-secondary-200 py-5 sm:py-6">
          <h2 className="text-xl font-extrabold text-primary-900">Complete your learning assignment</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">Your programme and class must be confirmed before we can show the correct learning content.</p>
          <Link to="/settings/scope" className="ab-home-action ab-btn-primary mt-3 inline-flex min-h-10 items-center rounded-lg border px-4 py-2 text-sm font-bold">Review learning assignment</Link>
        </div>
      </section>
    );
  }
  return <PublicPathways user={user} />;
}