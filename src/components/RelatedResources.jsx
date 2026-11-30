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

  const visibleResources = resources.filter((resource) => resource.type !== currentType);
  if (!unitId || (!loading && visibleResources.length === 0)) return null;

  return (
    <section className="mt-12 w-full bg-secondary-50 px-5 py-8 sm:px-8 sm:py-10" aria-labelledby="related-resources-heading">
      <div className="mx-auto w-full max-w-7xl">
        <header className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="font-editorial text-2xl italic leading-none text-secondary-800">Keep exploring</p>
            <h2 id="related-resources-heading" className="mt-3 text-2xl font-bold tracking-tight text-primary-900 sm:text-3xl">{title}</h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">Continue with other published materials connected to this curriculum area.</p>
          </div>
          <span className="text-sm font-semibold text-secondary-900">{visibleResources.length} related {visibleResources.length === 1 ? 'resource' : 'resources'}</span>
        </header>
        {loading ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-live="polite">
            {[0, 1, 2].map((item) => <div key={item} className="h-20 animate-pulse rounded-xl bg-white/80" />)}
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visibleResources.map((resource) => {
              const presentation = RESOURCE_PRESENTATION[resource.type] || { label: 'Learning resource', icon: 'book-open' };
              return (
                <Link key={`${resource.type}-${resource.id}`} to={resource.href} className="group flex min-h-20 items-center gap-4 bg-white px-4 py-4 text-foreground no-underline transition hover:bg-white hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary-800">
                    <Icon name={presentation.icon} className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-bold uppercase tracking-wide text-muted">{presentation.label}</span>
                    <span className="mt-1 block text-sm font-bold leading-5 text-primary-900">{resource.title}</span>
                  </span>
                  <Icon name="arrow-right" className="h-5 w-5 shrink-0 text-primary-700 transition-transform group-hover:translate-x-1" />
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
