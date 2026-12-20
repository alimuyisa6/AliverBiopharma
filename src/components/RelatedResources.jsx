import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { createSecureNavigationToken, getCurriculumRelatedResources } from '../api/client';
import Icon from './Icon/Icon';

const RELATED_IMAGES = {
  note: 'https://images.unsplash.com/photo-1455390582262-044cajno?auto=format&fit=crop&w=900&q=85',
  article: 'https://images.unsplash.com/photo-1507842217343-583bb7270b66?auto=format&fit=crop&w=900&q=85',
  pdfs: 'https://images.unsplash.com/photo-1507842217343-583bb7270b66?auto=format&fit=crop&w=900&q=85',
  flashcards: 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?auto=format&fit=crop&w=900&q=85',
  question_bank: 'https://images.unsplash.com/photo-1434030216411-0b793f4b4173?auto=format&fit=crop&w=900&q=85',
  quizzes: 'https://images.unsplash.com/photo-1434030216411-0b793f4b4173?auto=format&fit=crop&w=900&q=85',
  recall: 'https://images.unsplash.com/photo-1501504905252-473c47e087f8?auto=format&fit=crop&w=900&q=85',
  past_papers: 'https://images.unsplash.com/photo-1513258496099-48168024aec0?auto=format&fit=crop&w=900&q=85'
};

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

export default function RelatedResources({ unitId, currentType, title = 'More to explore' }) {
  const [resources, setResources] = useState([]);
  const [loading, setLoading] = useState(false);
  const [openingResource, setOpeningResource] = useState(null);
  const [navigationError, setNavigationError] = useState('');
  const navigate = useNavigate();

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

  const visibleResources = resources.filter((resource) => resource.type !== currentType && resource.secure_navigation);
  if (!unitId || (!loading && visibleResources.length === 0)) return null;

  async function openResource(resource) {
    const key = `${resource.type}-${resource.id}`;
    if (openingResource) return;
    setOpeningResource(key);
    setNavigationError('');
    try {
      const result = await createSecureNavigationToken(resource.secure_navigation);
      if (!result?.navigation_path) throw new Error('This resource link could not be secured. Please try again.');
      navigate(result.navigation_path);
    } catch (error) {
      setNavigationError(error?.message || 'This resource is temporarily unavailable. Please try again.');
    } finally {
      setOpeningResource(null);
    }
  }

  return (
    <section className="mt-10 w-full overflow-hidden rounded-2xl bg-primary-50 px-5 py-8 sm:px-7 sm:py-10 lg:px-9" aria-labelledby="related-resources-heading" aria-busy={loading}>
      <div className="mx-auto w-full">
        <header className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-3xl">
            <p className="font-editorial text-xl italic leading-none text-primary-ink">A little more to help you learn</p>
            <h2 id="related-resources-heading" className="mt-3 text-2xl font-extrabold leading-tight tracking-tight text-primary-950 sm:text-3xl">{title}</h2>
            <p className="mt-3 max-w-2xl text-sm leading-7 text-slate-700 sm:text-base">Find other notes, PDFs and practice materials for this part of your course.</p>
          </div>
          {!loading && <span className="inline-flex w-fit shrink-0 items-center rounded-full bg-white px-3 py-2 text-xs font-bold text-primary-900">{visibleResources.length} {visibleResources.length === 1 ? 'resource' : 'resources'}</span>}
        </header>
        {navigationError && <p role="alert" className="mb-5 rounded-xl bg-white px-4 py-3 text-sm font-semibold text-red-700">{navigationError}</p>}
        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-live="polite">
            {[0, 1, 2].map((item) => <div key={item} className="h-24 animate-pulse rounded-xl bg-white" />)}
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visibleResources.map((resource) => {
              const presentation = RESOURCE_PRESENTATION[resource.type] || { label: 'Learning material', icon: 'book-open' };
              return (
                <button key={`${resource.type}-${resource.id}`} type="button" onClick={() => openResource(resource)} disabled={Boolean(openingResource)} aria-busy={openingResource === `${resource.type}-${resource.id}`} className="group flex min-w-0 w-full flex-col overflow-hidden rounded-xl bg-white text-left text-foreground shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-700 disabled:cursor-wait disabled:opacity-70">
                  <span className="block aspect-[16/9] w-full overflow-hidden bg-primary-100">
                    <img src={RELATED_IMAGES[resource.type] || RELATED_IMAGES.note} alt="" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105" width="900" height="506" loading="lazy" decoding="async" onError={(event) => { event.currentTarget.src = RELATED_IMAGES.note; }} />
                  </span>
                  <span className="flex w-full items-center gap-3 p-4 sm:p-5">
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-bold uppercase tracking-wide text-slate-500">{presentation.label}</span>
                      <span className="mt-1 block text-base font-extrabold leading-6 text-primary-950">{resource.title}</span>
                      {openingResource === `${resource.type}-${resource.id}` && <span className="mt-1 block text-xs font-semibold text-primary-700">Securing link…</span>}
                    </span>
                    <Icon name="arrow-right" className="h-5 w-5 shrink-0 text-primary-800 transition-transform group-hover:translate-x-1" />
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
