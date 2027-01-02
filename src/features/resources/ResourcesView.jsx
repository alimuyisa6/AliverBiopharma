import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../../components/Icon/Icon';
import SearchEmptyIllustration from '../../components/EmptyState/SearchEmptyIllustration';
import Breadcrumb from '../../components/Breadcrumb/Breadcrumb';
import Button from '../../components/Button/Button';
import DynamicActions from '../../components/DynamicActions';
import { getResourceOverview } from '../../api/client';

const CATEGORY_PRESENTATION = {
  all: {
    badge: 'bg-violet-100 text-violet-800 ring-1 ring-violet-200',
  },
  learn: {
    badge: 'bg-violet-100 text-violet-800 ring-1 ring-violet-200',
  },
  practise: {
    badge: 'bg-teal-100 text-teal-800 ring-1 ring-teal-200',
  },
  apply: {
    badge: 'bg-amber-100 text-amber-800 ring-1 ring-amber-200',
  },
  review: {
    badge: 'bg-secondary-100 text-secondary-800 ring-1 ring-secondary-200',
  },
};

export default function ResourcesView({ navigate }) {
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState({
    categories: [],
    resources: [],
    page_content: {},
    available_type_count: 0,
    available_type_label: '',
    resource_count_label: '',
  });

  useEffect(() => {
    let active = true;
    setLoading(true);
    getResourceOverview({ category: filter, query })
      .then((result) => {
        if (active) {
          setOverview({
            categories: result?.categories || [],
            resources: result?.resources || [],
            page_content: result?.page_content || {},
            available_type_count: result?.available_type_count || 0,
            available_type_label: result?.available_type_label || '',
            resource_count_label: result?.resource_count_label || '',
            active_group_id: result?.active_group_id || null,
            curriculum_path: result?.curriculum_path || null,
            is_authenticated: Boolean(result?.is_authenticated),
          });
        }
      })
      .catch(() => {
        if (active) {
          setOverview((current) => ({
            ...current,
            resources: [],
          }));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filter, query]);

  const pageContent = overview.page_content || {};
  const heroImage = pageContent.hero_image || {};
  const hero = pageContent.hero || {};
  const curriculum = pageContent.curriculum || {};
  const grid = pageContent.grid || {};
  const empty = pageContent.empty || {};
  const activeGroupId = overview.active_group_id;

  return (
    <div className="min-h-screen w-full bg-background">
      <main className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
        <DynamicActions pageId="resources" className="mb-6" />
        <Breadcrumb items={[{ label: pageContent.breadcrumb_home?.title || '', href: '/' }, { label: pageContent.breadcrumb_resources?.title || '' }]} />

        <header className="mt-8 grid grid-cols-1 items-center gap-7 rounded-3xl bg-primary-50 p-5 sm:p-8 lg:grid-cols-[minmax(0,1fr)_minmax(320px,0.9fr)] lg:gap-10 lg:p-10">
          <div className="max-w-3xl">
            <h1 className="text-4xl font-bold leading-tight tracking-tight text-primary-900 sm:text-5xl">{hero.title}</h1>
            <p className="mt-4 max-w-2xl text-base leading-7 text-muted sm:text-lg">{hero.description}</p>
            <div className="mt-6 inline-flex items-center rounded-xl bg-white px-4 py-3 text-sm font-semibold text-primary-800">
              <span className="mr-2 text-xl font-bold">{loading ? pageContent.loading?.title || '…' : overview.available_type_count}</span>
              {overview.available_type_label}
            </div>
          </div>
          {heroImage.image_url && (
            <div className="relative min-h-[220px] overflow-hidden rounded-2xl bg-secondary-100 sm:min-h-[300px] lg:min-h-[340px]">
              <img
                src={heroImage.image_url}
                alt={heroImage.image_alt || ''}
                width="1400"
                height="900"
                loading="eager"
                fetchPriority="high"
                decoding="async"
                className="absolute inset-0 h-full w-full object-cover"
                onError={(event) => {
                  if (heroImage.fallback_image_url) {
                    event.currentTarget.onerror = null;
                    event.currentTarget.src = heroImage.fallback_image_url;
                  }
                }}
              />
            </div>
          )}
        </header>

        {activeGroupId && curriculum.title && (
          <section className="mt-8 flex flex-col gap-5 rounded-2xl bg-primary-50 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8" aria-labelledby="resources-curriculum-heading">
            <div className="max-w-2xl">
              <h2 id="resources-curriculum-heading" className="text-2xl font-bold text-primary-900 sm:text-3xl">{curriculum.title}</h2>
              <p className="mt-2 text-sm leading-6 text-primary-800 sm:text-base">{curriculum.description}</p>
            </div>
            {overview.curriculum_path && (
              <Button size="sm" variant="primary" onClick={() => navigate(overview.curriculum_path)}>
                {pageContent.curriculum_action?.title} <Icon name="arrow-right" />
              </Button>
            )}
          </section>
        )}

        <section className="mt-10 w-full bg-secondary-50 px-4 py-6 sm:px-6" aria-label={pageContent.filter_label?.title || ''}>
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap gap-2" role="group" aria-label={pageContent.filter_label?.title || ''}>
              {overview.categories.map((item) => {
                const active = filter === item.category_key;
                return (
                  <button
                    key={item.category_key}
                    type="button"
                    className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 ${active ? 'bg-primary-700 text-white' : 'bg-white text-slate-700 hover:bg-primary-50 hover:text-primary-800'}`}
                    onClick={() => setFilter(item.category_key)}
                    aria-pressed={active}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            <label className="flex min-h-12 w-full items-center gap-3 rounded-xl bg-white px-4 transition focus-within:ring-2 focus-within:ring-primary-200 lg:max-w-sm">
              <Icon name="search" className="shrink-0 text-muted" />
              <span className="sr-only">{pageContent.search_placeholder?.title}</span>
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={pageContent.search_placeholder?.title || ''}
                aria-label={pageContent.search_placeholder?.title || ''}
                className="block min-h-11 w-full min-w-0 flex-1 border-0 bg-transparent px-0 py-2 text-sm leading-6 text-foreground outline-none placeholder:text-slate-400 focus:ring-0 disabled:cursor-not-allowed disabled:text-slate-500"
              />
            </label>
          </div>
        </section>

        <section className="mt-10 w-full bg-primary-50 px-4 py-7 sm:px-6 sm:py-9" aria-labelledby="resources-grid-heading">
          <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <span className="text-xs font-bold uppercase tracking-[0.16em] text-secondary-700">{grid.description}</span>
              <h2 id="resources-grid-heading" className="mt-2 text-2xl font-bold text-primary-900 sm:text-3xl">{grid.title}</h2>
            </div>
            <span className="text-sm font-semibold text-muted">{overview.resources.length} {overview.resource_count_label}</span>
          </div>

          {overview.resources.length > 0 ? (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {overview.resources.map((resource) => (
                <article key={resource.resource_key} className="group flex min-h-[390px] flex-col rounded-2xl bg-white p-5 transition duration-200 sm:p-6">
                  <div className="flex items-center justify-between gap-3">
                    <span className={`inline-flex rounded-full px-3 py-1 text-xs font-bold ${CATEGORY_PRESENTATION[resource.category_presentation_key]?.badge || CATEGORY_PRESENTATION.all.badge}`}>
                      {resource.category_label}
                    </span>
                  </div>

                  <div className="mt-6 flex flex-1 flex-col">
                    <div className="relative mt-5 aspect-[16/9] w-full overflow-hidden rounded-xl bg-secondary-100">
                      <img
                        src={resource.image_url}
                        alt={resource.image_alt || ''}
                        width="900"
                        height="506"
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    </div>
                    <div className="mt-5 flex items-center gap-3">
                      <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-primary-50 text-primary-700"><Icon name={resource.icon_key} /></span>
                      <h3 className="text-xl font-bold text-primary-900">{resource.label}</h3>
                    </div>
                    <p className="mt-2 flex-1 text-sm leading-6 text-muted">{resource.description}</p>
                    <p className="mt-4 text-sm font-semibold text-primary-800" aria-live="polite">{loading ? pageContent.loading?.title : resource.availability_text}</p>
                  </div>

                  <div className="mt-6 pt-2">
                    <Link
                      to={resource.browse_route}
                      className="inline-flex min-h-11 items-center gap-3 rounded-xl bg-primary-700 px-4 py-2.5 text-sm font-bold text-white no-underline transition hover:bg-primary-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
                      aria-label={`${resource.action_label} ${resource.label}`}
                    >
                      {resource.action_label}
                      <Icon name="arrowRight" size="sm" />
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="mx-auto flex max-w-xl flex-col items-center rounded-2xl bg-white px-6 py-12 text-center">
              <SearchEmptyIllustration />
              <h3 className="mt-5 text-xl font-bold text-primary-900">{empty.title}</h3>
              <p className="mt-2 max-w-md text-sm leading-6 text-muted">{empty.description}</p>
              <Button variant="secondary" size="sm" className="mt-5" onClick={() => { setQuery(''); setFilter('all'); }}>
                <Icon name="refresh" /> {pageContent.clear_filters?.title}
              </Button>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
