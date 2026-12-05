import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../../components/Icon/Icon';
import Breadcrumb from '../../components/Breadcrumb/Breadcrumb';
import Button from '../../components/Button/Button';
import { useLayout } from '../../contexts/LayoutContext';
import DynamicActions from '../../components/DynamicActions';
import { getCurriculumTree } from '../../api/curriculumNavigation';

import {
  RESOURCE_CATEGORIES,
  RESOURCE_CATEGORY_PRESENTATION,
  filterResourceRegistry,
  getAvailableResourceTypes,
  getResourceCount,
  getResourceCountLabel
} from './resourceRegistry';

const resourcesHeroImage = 'https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&w=1400&q=85';
const resourcesHeroFallback = 'https://images.unsplash.com/photo-1524178232363-1fb2b075b655?auto=format&fit=crop&w=1400&q=85';

const resourceCardImages = {
  notes: {
    src: 'https://images.unsplash.com/photo-1455390582262-044cbaa277a9?auto=format&fit=crop&w=900&q=80',
    alt: 'Student writing and organising study notes'
  },
  flashcards: {
    src: 'https://images.unsplash.com/photo-1517842645767-c639042777db?auto=format&fit=crop&w=900&q=80',
    alt: 'Study cards and stationery arranged for revision'
  },
  pdfs: {
    src: 'https://images.unsplash.com/photo-1501504905252-473c47e087f8?auto=format&fit=crop&w=900&q=80',
    alt: 'Printed study documents and reference materials'
  },
  question_bank: {
    src: 'https://images.unsplash.com/photo-1434030216411-0b793f4b4173?auto=format&fit=crop&w=900&q=80',
    alt: 'Learner working through written study questions'
  },
  quizzes: {
    src: 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?auto=format&fit=crop&w=900&q=80',
    alt: 'Students using a laptop for interactive learning'
  },
  past_papers: {
    src: 'https://images.unsplash.com/photo-1434030216411-0b793f4b4173?auto=format&fit=crop&w=900&q=80',
    alt: 'Exam preparation papers and written practice'
  },
  recall: {
    src: 'https://images.unsplash.com/photo-1432958576632-8a39f6b97dc7?auto=format&fit=crop&w=900&q=80',
    alt: 'Student reviewing learning materials'
  }
};

export default function ResourcesView({ navigate, user }) {
  const { level, groups } = useLayout();
  const activeGroupId = user?.profile?.active_group_id || null;
  const activeGroup = (groups || []).find((group) => group.id === activeGroupId) || null;
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [resourceCounts, setResourceCounts] = useState({});
  const [countsLoading, setCountsLoading] = useState(Boolean(activeGroupId));

  useEffect(() => {
    if (!activeGroupId) {
      setResourceCounts({});
      setCountsLoading(false);
      return undefined;
    }

    let mounted = true;
    setResourceCounts({});
    setCountsLoading(true);
    getCurriculumTree(activeGroupId)
      .then((tree) => {
        if (!mounted) return;
        const rootNodes = (Array.isArray(tree) ? tree : []).filter((node) => !node.parent_id && Number(node.depth || 0) === 0);
        const totals = {};
        for (const node of rootNodes) {
          for (const [key, count] of Object.entries(node.resource_counts || {})) {
            totals[key] = (totals[key] || 0) + Number(count || 0);
          }
        }
        setResourceCounts(totals);
      })
      .catch(() => {
        if (mounted) setResourceCounts({});
      })
      .finally(() => {
        if (mounted) setCountsLoading(false);
      });

    return () => { mounted = false; };
  }, [activeGroupId]);

  const filteredTypes = useMemo(
    () => filterResourceRegistry({ category: filter, query }),
    [filter, query]
  );

  const levelName = user
    ? level?.display_name || level?.name || level?.title || 'Your level'
    : 'Explore before joining';
  const availableTypeCount = user
    ? getAvailableResourceTypes(resourceCounts).length
    : filteredTypes.length;
  const isPharmacy = /pharmacy/i.test(String(levelName));
  const subtitle = !user
    ? 'Explore the study tools available on AliverBiopharm. Create an account to open your learning pathway and continue with your selected level.'
    : isPharmacy
      ? 'Learn pharmaceutical science, practise key concepts, apply your knowledge and review what needs strengthening.'
      : 'Learn core Biology concepts, practise questions, apply your knowledge and review what needs strengthening.';

  function getBrowseHref(type) {
    if (user) return type.route;
    const previewType = type.key === 'quizzes' ? 'question_bank' : type.key;
    return ['notes', 'question_bank', 'past_papers'].includes(previewType)
      ? `/resources/preview/${previewType}`
      : type.route;
  }

  return (
    <div className="min-h-screen w-full bg-background">
      <main className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
        <DynamicActions pageId="resources" className="mb-6" />
        <Breadcrumb items={[{ label: 'Home', href: '/' }, { label: 'Resources' }]} />

        <header className="mt-8 grid grid-cols-1 items-center gap-7 rounded-3xl bg-primary-50 p-5 sm:p-8 lg:grid-cols-[minmax(0,1fr)_minmax(320px,0.9fr)] lg:gap-10 lg:p-10">
          <div className="max-w-3xl">
            <h1 className="text-4xl font-bold leading-tight tracking-tight text-primary-900 sm:text-5xl">Explore your study tools</h1>
            <p className="mt-4 max-w-2xl text-base leading-7 text-muted sm:text-lg">{subtitle}</p>
            <div className="mt-6 inline-flex items-center rounded-xl bg-white px-4 py-3 text-sm font-semibold text-primary-800 shadow-sm">
              <span className="mr-2 text-xl font-bold">{countsLoading ? '…' : availableTypeCount}</span> {user ? 'resource types available' : 'learning tools to explore'}
            </div>
          </div>
          <div className="relative min-h-[220px] overflow-hidden rounded-2xl bg-secondary-100 sm:min-h-[300px] lg:min-h-[340px]">
            <img
              src={resourcesHeroImage}
              alt="Students studying together with books and digital learning tools"
              width="1400"
              height="900"
              loading="eager"
              fetchPriority="high"
              decoding="async"
              className="absolute inset-0 h-full w-full object-cover"
              onError={(event) => {
                event.currentTarget.onerror = null;
                event.currentTarget.src = resourcesHeroFallback;
              }}
            />
          </div>
        </header>

        {user && activeGroupId && (
          <section className="mt-8 flex flex-col gap-5 rounded-2xl bg-primary-50 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8" aria-labelledby="resources-curriculum-heading">
            <div className="max-w-2xl">
              <span className="text-xs font-bold uppercase tracking-[0.16em] text-primary-700">Start with your syllabus</span>
              <h2 id="resources-curriculum-heading" className="mt-2 text-2xl font-bold text-primary-900 sm:text-3xl">Browse the curriculum</h2>
              <p className="mt-2 text-sm leading-6 text-primary-800 sm:text-base">
                {isPharmacy ? 'Browse your programme and open the learning materials linked to each course unit and lesson.' : 'Browse your syllabus and open the learning materials linked to each topic and lesson.'}
              </p>
            </div>
            <Button size="sm" variant="primary" onClick={() => navigate(`/curriculum/${encodeURIComponent(activeGroupId)}`)}>
              Browse curriculum <Icon name="arrow-right" />
            </Button>
          </section>
        )}

        <section className="mt-10 w-full bg-secondary-50 px-4 py-6 sm:px-6" aria-label="Resource filters">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filter resources">
              {RESOURCE_CATEGORIES.map((item) => {
                const active = filter === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 ${active ? 'bg-primary-700 text-white shadow-sm' : 'bg-white text-slate-700 hover:bg-primary-50 hover:text-primary-800'}`}
                    onClick={() => setFilter(item.key)}
                    aria-pressed={active}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            <label className="flex min-h-12 w-full items-center gap-3 rounded-xl bg-white px-4 shadow-sm transition focus-within:ring-2 focus-within:ring-primary-200 lg:max-w-sm">
              <Icon name="search" className="shrink-0 text-muted" />
              <span className="sr-only">Search resources</span>
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search resources…"
                aria-label="Search resources"
                className="block min-h-11 w-full min-w-0 flex-1 border-0 bg-transparent px-0 py-2 text-sm leading-6 text-foreground outline-none placeholder:text-slate-400 focus:ring-0 disabled:cursor-not-allowed disabled:text-slate-500"
              />
            </label>
          </div>
        </section>

        <section className="mt-10 w-full bg-primary-50 px-4 py-7 sm:px-6 sm:py-9" aria-labelledby="resources-grid-heading">
          <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <span className="text-xs font-bold uppercase tracking-[0.16em] text-secondary-700">Learn · Practise · Apply · Review</span>
              <h2 id="resources-grid-heading" className="mt-2 text-2xl font-bold text-primary-900 sm:text-3xl">Browse resources</h2>
            </div>
            <span className="text-sm font-semibold text-muted">{filteredTypes.length} {filteredTypes.length === 1 ? 'resource' : 'resources'}</span>
          </div>

          {filteredTypes.length > 0 ? (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {filteredTypes.map((type) => (
                <article key={type.key} className="group flex min-h-[390px] flex-col rounded-2xl bg-white p-5 shadow-sm transition duration-200 hover:-translate-y-1 hover:shadow-lg sm:p-6">
                  <div className="flex items-center justify-between gap-3">
                    <span className={`inline-flex rounded-full px-3 py-1 text-xs font-bold ${RESOURCE_CATEGORY_PRESENTATION[type.category].badge}`}>
                      {RESOURCE_CATEGORIES.find((category) => category.key === type.category)?.label}
                    </span>
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Study tool</span>
                  </div>

                  <div className="mt-6 flex flex-1 flex-col">
                    <div className="relative mt-5 aspect-[16/9] w-full overflow-hidden rounded-xl bg-secondary-100">
                      <img
                        src={resourceCardImages[type.key]?.src || resourcesHeroImage}
                        alt={resourceCardImages[type.key]?.alt || `${type.label} study resource`}
                        width="900"
                        height="506"
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        onError={(event) => {
                          event.currentTarget.onerror = null;
                          event.currentTarget.src = resourcesHeroFallback;
                        }}
                      />
                    </div>
                    <h3 className="mt-5 text-xl font-bold text-primary-900">{type.label}</h3>
                    <p className="mt-2 flex-1 text-sm leading-6 text-muted">{type.description}</p>
                    <p className="mt-4 text-sm font-semibold text-primary-800" aria-live="polite">{!user ? 'Explore this learning tool' : countsLoading ? 'Checking availability…' : getResourceCount(type, resourceCounts) > 0 ? `${getResourceCount(type, resourceCounts)} ${getResourceCountLabel(type, getResourceCount(type, resourceCounts))} available` : 'No published items yet'}</p>
                  </div>

                  <div className="mt-6 pt-2">
                    <Link
                      to={getBrowseHref(type)}
                      className="inline-flex min-h-11 items-center gap-3 rounded-xl bg-primary-700 px-4 py-2.5 text-sm font-bold text-white no-underline transition hover:bg-primary-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
                      aria-label={user ? `Explore ${type.label} in your learning pathway` : `View access options for ${type.label}`}
                    >
                      {user ? 'Open resource' : 'Explore resource'}
                      <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true" focusable="false">
                        <path d="M4.5 12h14m-6-6 6 6-6 6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="mx-auto flex max-w-xl flex-col items-center rounded-2xl bg-white px-6 py-12 text-center shadow-sm">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary-50 text-primary-700">
                <Icon name="search" className="h-8 w-8" />
              </div>
              <h3 className="mt-5 text-xl font-bold text-primary-900">No matching resources</h3>
              <p className="mt-2 max-w-md text-sm leading-6 text-muted">Change your search term and select a category to narrow the results.</p>
              <Button variant="secondary" size="sm" className="mt-5" onClick={() => { setQuery(''); setFilter('all'); }}>
                <Icon name="refresh" /> Reset search and filters
              </Button>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
