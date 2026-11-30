import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getCurriculumRelatedResources } from '../api/client';
import Icon from './Icon/Icon';

const RESOURCE_PRESENTATION = {
  note: { label: 'Study notes', icon: 'book-open' },
  article: { label: 'Articles', icon: 'file-lines' },
  pdfs: { label: 'PDF library', icon: 'file-pdf' },
  flashcards: { label: 'Flashcards', icon: 'layer-group' },
  question_bank: { label: 'Question bank', icon: 'clipboard-check' },
  quizzes: { label: 'Quizzes', icon: 'clipboard-check' },
  recall: { label: 'Recall practice', icon: 'brain' },
  past_papers: { label: 'Past papers', icon: 'file-lines' }
};

export default function RelatedResources({ unitId, currentType, title = 'You may also want' }) {
  const [resources, setResources] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!unitId) {
      setResources([]);
      return undefined;
    }

    let active = true;
    setLoading(true);
    getCurriculumRelatedResources(unitId)
      .then((result) => {
        if (active) setResources(Array.isArray(result?.resources) ? result.resources : []);
      })
      .catch(() => {
        if (active) setResources([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [unitId]);

  const visibleResources = resources.filter((resource) => resource.type !== currentType && resource.href);
  if (!unitId || (!loading && visibleResources.length === 0)) return null;

  return (
    <section className="mt-10 w-full overflow-hidden rounded-2xl bg-secondary-100 px-5 py-8 sm:px-7 sm:py-10 lg:px-9" aria-labelledby="related-resources-heading" aria-busy={loading}>
      <div className="mx-auto w-full">
        <header className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-3xl">
            <p className="font-editorial text-xl italic leading-none text-secondary-900">Keep exploring</p>
            <h2 id="related-resources-heading" className="mt-3 text-2xl font-extrabold leading-tight tracking-tight text-primary-950 sm:text-3xl">{title}</h2>
            <p className="mt-3 max-w-2xl text-sm leading-7 text-slate-700 sm:text-base">Explore other published learning materials linked to this same curriculum area.</p>
          </div>
          {!loading && <span className="inline-flex w-fit shrink-0 items-center rounded-full bg-white px-3 py-2 text-xs font-bold text-primary-900">{visibleResources.length} {visibleResources.length === 1 ? 'resource' : 'resources'}</span>}
        </header>
        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-live="polite">
            {[0, 1, 2].map((item) => <div key={item} className="h-24 animate-pulse rounded-xl bg-white" />)}
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visibleResources.map((resource) => {
              const presentation = RESOURCE_PRESENTATION[resource.type] || { label: 'Learning resource', icon: 'book-open' };
              return (
                <Link key={`${resource.type}-${resource.id}`} to={resource.href} className="group flex min-h-24 items-center gap-4 rounded-xl bg-white px-4 py-5 text-foreground no-underline transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-700 sm:px-5">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary-800 text-white">
                    <Icon name={presentation.icon} className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-bold uppercase tracking-wide text-slate-500">{presentation.label}</span>
                    <span className="mt-1 block text-base font-extrabold leading-6 text-primary-950">{resource.title}</span>
                  </span>
                  <Icon name="arrow-right" className="h-5 w-5 shrink-0 text-primary-800 transition-transform group-hover:translate-x-1" />
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
