import AdSlot from '../components/Advertising/AdSlot';
/* pages/PdfLibraryPage.jsx */
import { useState, useEffect } from 'react';
import { useSearchParams, useNavigate, useLocation } from 'react-router-dom';
import { useContentAccess } from '../hooks/useContentAccess';
import { useAuth } from '../contexts/AuthContext';
import { useLevelFilter } from '../hooks/useLevelFilter';
import { useLayout } from '../contexts/LayoutContext';
import { getPdfsByLevel, getPdfDownloadUrl } from '../api/client';
import { getCurriculumTree } from '../api/curriculumNavigation';
import Icon from '../components/Icon/Icon';
import Skeleton from '../components/Skeleton/Skeleton';
import EmptyState from '../components/EmptyState/EmptyState';
import EmptyComponent from '../components/ui/empty8';
import Button from '../components/Button/Button';
import DynamicActions from '../components/DynamicActions';
import Container from '../components/Container/Container';
import Breadcrumb from '../components/Breadcrumb/Breadcrumb';
import LearningJourney from '../components/LearningJourney/LearningJourney';
import RelatedResources from '../components/RelatedResources';
import { isPremiumAccessError, redirectToSubscription } from '../utils/subscriptionNavigation';
import { getCachedStale, setCache } from '../utils/cache';
import { useToast } from '../components/Toast/Toast';
import PageHeader from '../components/PageHeader/PageHeader';
import { UI } from '../design-system';
import ResourcePageShell from '../features/resources/components/ResourcePageShell';

const curriculumImageFallback = 'https://images.unsplash.com/photo-1582719471384-894fbb16e074?auto=format&fit=crop&w=900&q=85';

function getCurriculumImage(node) {
  const name = String(node?.name || '').toLowerCase();
  if (/compound|dispens|prepar/.test(name)) {
    return {
      src: 'https://images.unsplash.com/photo-1585435557343-3b092031a831?auto=format&fit=crop&w=900&q=85',
      alt: 'Pharmacy professional preparing a medicine formulation in a laboratory'
    };
  }
  if (/pharmaceut|drug|medicin|dosage|pharmacolog/.test(name)) {
    return {
      src: 'https://images.unsplash.com/photo-1576091160399-112ba8d25d1d?auto=format&fit=crop&w=900&q=85',
      alt: 'Pharmacy and medicine study materials'
    };
  }
  if (/cell|anatom|physio|biology|organ/.test(name)) {
    return {
      src: 'https://images.unsplash.com/photo-1530026405186-ed1f139313f8?auto=format&fit=crop&w=900&q=85',
      alt: 'Biology learning and scientific study'
    };
  }
  return {
    src: 'https://images.unsplash.com/photo-1584697964358-3e14ca57658b?auto=format&fit=crop&w=900&q=85',
    alt: 'Learner studying with books and learning materials'
  };
}

export default function PdfLibraryPage() {
  const access = useContentAccess();
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const addToast = useToast();
  const { level, class_name, displayName } = useLevelFilter();
  const activeGroupId = user?.profile?.active_group_id || null;
  const { bootstrap } = useLayout();
  const [searchParams] = useSearchParams();
  const curriculumUnitId = searchParams.get('unit_id') || null;
  const pdfScopeKey = activeGroupId || `${level || ''}:${class_name || ''}`;
  const pdfCacheKey = `pdfs_page_${user?.id || 'guest'}:${pdfScopeKey}:${curriculumUnitId || 'all'}`;
  const initialPdfs = getCachedStale(pdfCacheKey);
  const [pdfs, setPdfs] = useState(() => curriculumUnitId ? initialPdfs || [] : []);
  const [loading, setLoading] = useState(() => Boolean(curriculumUnitId && !initialPdfs));
  const [curriculumNodes, setCurriculumNodes] = useState([]);
  const [curriculumLoading, setCurriculumLoading] = useState(true);
  const [error, setError] = useState(null);
  const [sortBy, setSortBy] = useState('title');

  useEffect(() => {
    if (access.loading || !access.canAccess) return undefined;
    let mounted = true;

    if (!curriculumUnitId) {
      setPdfs([]);
      setLoading(false);
      setError(null);
      return () => { mounted = false; };
    }

    const cached = initialPdfs;
    if (cached) {
      setPdfs(cached);
      setLoading(false);
    } else {
      setPdfs([]);
      setLoading(true);
    }
    setError(null);
    loadPdfs(() => mounted, !cached);

    return () => { mounted = false; };
  }, [access.loading, access.canAccess, user?.id, level, class_name, activeGroupId, curriculumUnitId]);

  useEffect(() => {
    if (access.loading || !access.canAccess || !activeGroupId) {
      setCurriculumNodes([]);
      setCurriculumLoading(false);
      return undefined;
    }

    let mounted = true;
    setCurriculumLoading(true);
    getCurriculumTree(activeGroupId)
      .then((tree) => {
        if (mounted) setCurriculumNodes(Array.isArray(tree) ? tree : []);
      })
      .catch(() => {
        if (mounted) setCurriculumNodes([]);
      })
      .finally(() => {
        if (mounted) setCurriculumLoading(false);
      });

    return () => { mounted = false; };
  }, [access.loading, access.canAccess, activeGroupId]);

  async function loadPdfs(isMounted = () => true, showLoading = true) {
    if (showLoading) setLoading(true);
    setError(null);
    try {
      const requestScope = activeGroupId || `${level || ''}:${class_name || ''}`;
      const data = await getPdfsByLevel(curriculumUnitId, activeGroupId, requestScope);
      const nextPdfs = Array.isArray(data) ? data : [];
      const cacheKey = `pdfs_page_${user?.id || 'guest'}:${requestScope}:${curriculumUnitId || 'all'}`;
      setCache(cacheKey, nextPdfs);
      if (isMounted()) setPdfs(nextPdfs);
    } catch {
      if (isMounted()) setError("We couldn't load the PDF resources. Please try again.");
    } finally {
      if (isMounted()) setLoading(false);
    }
  }

  function getEmptyStateImage(key) {
    const uiComponents = bootstrap?.ui_components || [];
    const component = uiComponents.find((item) => item.component_key === `empty_state_${key}`);
    return component?.properties?.image_url || null;
  }

  async function handlePremiumPdfDownload(pdf) {
    try {
      const result = await getPdfDownloadUrl(pdf.id);
      if (!result?.url) throw new Error('A download link was not returned.');
      window.open(result.url, '_blank', 'noopener,noreferrer');
    } catch (downloadError) {
      if (isPremiumAccessError(downloadError)) {
        redirectToSubscription(navigate, location, { preserveCurrent: true, reason: 'premium' });
        return;
      }
      addToast(downloadError?.message || "We couldn't download this PDF. Please try again.", 'error');
    }
  }

  function sortPdfs(items) {
    return [...items].sort((a, b) => {
      if (sortBy === 'author') return String(a.author || '').localeCompare(String(b.author || ''));
      if (sortBy === 'size') return String(a.file_size || '').localeCompare(String(b.file_size || ''));
      return String(a.title || '').localeCompare(String(b.title || ''));
    });
  }

  if (access.loading) {
    return (
      <main className="min-h-screen w-full bg-background text-foreground">
        <Container className="py-8 sm:py-10">
          <div className="w-full min-w-0 text-foreground">
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
              <Skeleton height={160} />
              <Skeleton height={160} />
              <Skeleton height={160} />
            </div>
          </div>
        </Container>
      </main>
    );
  }

  if (!access.canAccess) {
    return (
      <main className="min-h-screen w-full bg-background text-foreground">
        <Container className="py-8 sm:py-10">
          <EmptyState image={getEmptyStateImage('pdfs')} title="Access unavailable" description="Your account cannot view these PDFs." />
        </Container>
      </main>
    );
  }

  const levelName = displayName || level || '';
  const classLabel = class_name || '';
  const sortedPdfs = sortPdfs(pdfs);
  const isPharmacy = /pharmacy/i.test(String(levelName));
  const programNodeIds = new Set(curriculumNodes.filter((node) => node.node_type === 'program').map((node) => String(node.id)));
  const pharmacyCourseUnits = curriculumNodes.filter((node) =>
    ['unit', 'sub_course_unit'].includes(node.node_type)
    && (!node.parent_id || programNodeIds.has(String(node.parent_id)))
    && Number(node.resource_counts?.pdf_resources || 0) > 0
  );
  const rootCurriculumNodes = (isPharmacy && pharmacyCourseUnits.length
    ? pharmacyCourseUnits
    : curriculumNodes.filter((node) => !node.parent_id && Number(node.depth || 0) === 0 && Number(node.resource_counts?.pdf_resources || 0) > 0))
    .sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0) || String(a.name || '').localeCompare(String(b.name || '')));
  const selectedCurriculumNode = curriculumNodes.find((node) => String(node.id) === String(curriculumUnitId)) || null;
  const totalAvailablePdfs = rootCurriculumNodes.reduce((total, node) => total + Number(node.resource_counts?.pdf_resources || 0), 0);

  return (
    <ResourcePageShell mainClassName="min-h-screen w-full bg-background text-foreground" contentClassName="w-full">
      <Container className="py-8 sm:py-10">
        <div className="w-full min-w-0 text-foreground">
          <Breadcrumb className="mb-6" items={[{ label: 'Home', href: '/' }, { label: 'Resources', href: '/resources' }, { label: 'PDF library', href: '/pdfs' }, ...(selectedCurriculumNode ? [{ label: selectedCurriculumNode.name }] : [])]} />
          <div className="mt-8 grid items-center gap-5 border-b border-border pb-6 sm:grid-cols-[minmax(0,1fr)_minmax(220px,34%)]">
            <PageHeader
              title="PDF library"
              subtitle={selectedCurriculumNode ? `Published PDF documents connected to ${selectedCurriculumNode.name}.` : 'Choose a topic or course unit to browse its available PDF documents.'}
              className="bg-background px-0 py-3"
            />
            <img
              src={selectedCurriculumNode ? getCurriculumImage(selectedCurriculumNode).src : "https://images.unsplash.com/photo-1507842217343-583bb7270b66?auto=format&fit=crop&w=1000&q=85"}
              alt={selectedCurriculumNode ? getCurriculumImage(selectedCurriculumNode).alt : "A welcoming library with shelves of books and study resources"}
              className="h-40 w-full rounded-2xl object-cover sm:h-44"
              width="1000"
              height="600"
              loading="eager"
              fetchPriority="high"
              onError={(event) => { event.currentTarget.src = curriculumImageFallback; }}
            />
          </div>
          <AdSlot placement="pdf_library" pageContext="pdf_library" className="my-5" />
          {(levelName || classLabel) && <p className="mt-4 text-sm font-semibold text-muted">{levelName}{levelName && classLabel ? ' · ' : ''}{classLabel}</p>}

          {!curriculumUnitId ? (
            <section className="mt-8 bg-primary-50 px-5 py-8 sm:px-8 sm:py-10" aria-labelledby="pdf-curriculum-heading">
              <div className="mb-7 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="font-editorial text-2xl italic leading-none text-secondary-800">Find the right reference</p>
                  <h2 id="pdf-curriculum-heading" className="mt-3 text-2xl font-bold text-primary-900 sm:text-3xl">Browse by topic or course unit</h2>
                  <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">Choose an area of your curriculum to explore the reference documents available for it.</p>
                </div>
                <span className="w-fit rounded-xl bg-white px-4 py-3 text-sm font-semibold text-primary-900 shadow-sm">{totalAvailablePdfs} available PDFs</span>
              </div>
              {curriculumLoading ? (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><Skeleton height={220} /><Skeleton height={220} /><Skeleton height={220} /></div>
              ) : rootCurriculumNodes.length ? (
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {rootCurriculumNodes.map((node) => {
                    const image = getCurriculumImage(node);
                    return (
                      <button key={node.id} type="button" onClick={() => navigate(`/pdfs?unit_id=${encodeURIComponent(node.id)}`)} className="group flex min-w-0 flex-col overflow-hidden rounded-2xl bg-white text-left shadow-sm transition duration-200 hover:-translate-y-1 hover:shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600">
                        <span className="relative block aspect-[16/9] w-full overflow-hidden bg-primary-100">
                          <img
                            src={image.src}
                            alt={image.alt}
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                            width="900"
                            height="506"
                            loading="lazy"
                            decoding="async"
                            onError={(event) => { event.currentTarget.src = curriculumImageFallback; }}
                          />
                          <span className="absolute right-3 top-3 rounded-full bg-white/95 px-3 py-1.5 text-xs font-bold text-primary-900 shadow-sm">{node.resource_counts.pdf_resources} PDFs</span>
                        </span>
                        <span className="flex flex-1 items-center justify-between gap-3 p-5 sm:p-6">
                          <span className="min-w-0">
                            <span className="block text-xs font-bold uppercase tracking-wide text-muted">{isPharmacy ? 'Course unit' : 'Topic'}</span>
                            <span className="mt-1 block text-lg font-bold leading-6 text-primary-900">{node.name}</span>
                          </span>
                          <Icon name="arrow-right" className="h-5 w-5 shrink-0 text-primary-700 transition-transform group-hover:translate-x-1" />
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <EmptyState image={getEmptyStateImage('pdfs')} title="No PDF resources are available yet" description="PDF collections will appear here when documents are published for your curriculum." />
              )}
            </section>
          ) : (
            <>
              <div className="mt-8 flex flex-wrap items-center justify-between gap-4 bg-primary-900 px-5 py-5 text-white sm:px-6">
                <div><h2 className="text-xl font-bold text-white">{selectedCurriculumNode?.name || 'Selected curriculum area'}</h2><p className="mt-1 text-sm leading-6 text-primary-100">Browse the PDFs available for this part of your curriculum.</p></div>
                <Button variant="secondary" onClick={() => navigate('/pdfs')}><Icon name="arrow-left" /> All PDF topics</Button>
              </div>
              <section className="mt-5 flex flex-wrap items-center justify-between gap-4 bg-secondary-50 px-5 py-4 sm:px-6" aria-labelledby="pdf-library-controls-title">
                <div className="max-w-xl">
                  <h2 id="pdf-library-controls-title" className="text-xl font-bold text-primary-900">Find a document</h2>
                  <p className="mt-2 text-sm leading-6 text-muted">Sort by title, author, or file size.</p>
                </div>
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                  <div className="inline-flex items-center gap-3 rounded-xl bg-white px-4 py-3 text-sm text-primary-900 shadow-sm" aria-live="polite">
                    <span className="font-semibold">PDFs available</span><strong className="text-lg">{pdfs.length}</strong><span>{pdfs.length === 1 ? 'PDF' : 'PDFs'}</span>
                  </div>
                  <label className="flex w-full flex-col gap-2 text-sm font-semibold text-primary-900 sm:w-auto sm:flex-row sm:items-center" htmlFor="sortSelect">
                    <span>Sort by:</span>
                    <select className={`${UI.selectBase} border-white bg-white text-primary-900 sm:min-w-44`} id="sortSelect" value={sortBy} onChange={(event) => setSortBy(event.target.value)}>
                      <option value="title">Title</option><option value="author">Author</option><option value="size">File size</option>
                    </select>
                  </label>
                </div>
              </section>

              <section className="mt-8 rounded-2xl bg-background p-0" aria-label="Available PDF documents">
                {curriculumUnitId && <p className="mb-5 text-sm font-semibold text-secondary-950">Showing documents for this topic.</p>}
                {loading ? (
                  <div className="grid grid-cols-1 gap-5 py-6 sm:grid-cols-2 xl:grid-cols-3"><Skeleton height={160} /><Skeleton height={160} /><Skeleton height={160} /></div>
                ) : error ? (
                  typeof navigator !== 'undefined' && !navigator.onLine ? (
                    <EmptyComponent title="No internet connection" description="We couldn’t load your PDFs. Check your internet connection and try again." onRetry={() => loadPdfs(() => true, true)} />
                  ) : (
                    <EmptyState image={getEmptyStateImage('error')} title="We couldn’t load your PDFs" description={error} action={<Button onClick={() => loadPdfs(() => true, true)}>Try again</Button>} />
                  )
                ) : pdfs.length === 0 ? (
                  <EmptyState image={getEmptyStateImage('pdfs')} title="No PDFs are available for this selection yet." />
                ) : (
                  <div className="grid grid-cols-1 gap-5 py-6 sm:grid-cols-2 xl:grid-cols-3">
                    {sortedPdfs.map((pdf) => (
                      <article key={pdf.id} className="flex h-full min-w-0 flex-col overflow-hidden rounded-2xl bg-white shadow-sm transition duration-200 hover:-translate-y-1 hover:shadow-lg">
                        <span className={`inline-flex w-fit rounded-full px-3 py-1 text-xs font-bold ${pdf.is_premium ? 'bg-secondary-100 text-secondary-900' : 'bg-secondary-100 text-secondary-900'}`} aria-label={pdf.is_premium ? 'Premium PDF' : 'Free PDF'}>{pdf.is_premium ? 'Premium' : 'Free'}</span>
                        <div className="relative aspect-[16/10] w-full overflow-hidden bg-primary-50">
                          <img className="h-full w-full object-cover" src={pdf.cover_image_url || pdf.thumbnail_url || pdf.image_url || 'https://images.pexels.com/photos/7972795/pexels-photo-7972795.jpeg?auto=compress&cs=tinysrgb&w=900&h=600&fit=crop'} alt={pdf.title} loading="lazy" width="900" height="600" onError={(event) => { event.currentTarget.src = curriculumImageFallback; }} />
                          <span className="absolute bottom-3 left-3 rounded-lg bg-primary-900/90 px-3 py-1.5 text-xs font-bold text-white">PDF resource</span>
                        </div>
                        <div className="flex flex-1 flex-col gap-2 p-5">
                          <h3 className="text-lg font-bold leading-6 text-primary-900">{pdf.title}</h3>
                          {pdf.author && !/^(aliverbiopharm|aliver biopharm|aliver-biopharma|aliverbiopharm\.com|aliver-biopharma\.vercel\.app)$/i.test(String(pdf.author).trim()) && <p className="text-sm text-muted">{pdf.author}</p>}
                          {pdf.file_size && <span className="text-xs font-semibold text-muted">{pdf.file_size}</span>}
                        </div>
                        <div className="mt-auto p-5 pt-2">
                          {pdf.is_premium ? <Button type="button" variant="primary" onClick={() => handlePremiumPdfDownload(pdf)}><Icon name="lock" /> Access premium PDF</Button> : <DynamicActions pageId="pdf-library" contentType="pdf" contentId={pdf.id} />}
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>
              {curriculumUnitId && <LearningJourney unitId={curriculumUnitId} excludeStages={['pdfs']} returnTo={'/pdfs?unit_id=' + encodeURIComponent(curriculumUnitId)} />}
              <RelatedResources unitId={curriculumUnitId} currentType="pdfs" />
            </>
          )}
        </div>
      </Container>
    </ResourcePageShell>
  );
}
