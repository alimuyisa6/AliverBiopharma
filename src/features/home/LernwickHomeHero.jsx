import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../../design-system.jsx';

const defaultBenefits = [
  { title: 'Learn with clarity', detail: 'Follow structured lessons, topic explanations and guided study steps.', icon: 'learn' },
  { title: 'Test your understanding', detail: 'Practise with quizzes and questions, then learn from your results.', icon: 'test' },
  { title: 'Track your progress', detail: 'See completed work, learning activity and areas that need more practice.', icon: 'track' },
  { title: 'Reach your goals', detail: 'Build steady study habits and move towards your academic targets.', icon: 'reach' }
];

const pharmacyAnimations = [
  '/animations/study-medicines.json',
  '/animations/practise-application.json',
  '/animations/monitor-learning.json',
  '/animations/professional-confidence.json'
];

function BenefitIcon({ name }) {
  const paths = {
    learn: <><path d="M7 9.5A3.5 3.5 0 0 1 10.5 6H22v29H10.5A3.5 3.5 0 0 0 7 38.5z" /><path d="M41 9.5A3.5 3.5 0 0 0 37.5 6H26v29h11.5a3.5 3.5 0 0 1 3.5 3.5z" /><path d="M13 13h5m-5 6h5m12-6h5m-5 6h5" /></>,
    test: <><rect x="10" y="6" width="28" height="36" rx="4" /><path d="M18 6V4h12v2M16 17h7m-7 8 4 4 9-9m-13 15h16" /></>,
    track: <><path d="M7 39V25m11 14V15m11 24V8m11 31H4" /><path d="m7 19 10-8 10 3 12-9" /></>,
    reach: <><circle cx="24" cy="24" r="18" /><circle cx="24" cy="24" r="10" /><circle cx="24" cy="24" r="3" /><path d="m25 23 13-13" /><path d="M31 10h7v7" /></>
  };
  return <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6" aria-hidden="true">{paths[name] || paths.learn}</svg>;
}

function LottieBenefit({ path, title, fallbackIcon }) {
  const containerRef = useRef(null);
  const animationRef = useRef(null);
  const visibleRef = useRef(false);
  const scrollingRef = useRef(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    let disposed = false;
    let loading = false;
    let scrollTimer;
    let observer;
    let mediaQuery;
    let mediaListener;

    const canPlay = () => (
      !disposed
      && visibleRef.current
      && !scrollingRef.current
      && !document.hidden
      && !mediaQuery?.matches
    );

    const syncPlayback = () => {
      const animation = animationRef.current;
      if (!animation) return;
      if (canPlay()) animation.play();
      else animation.pause();
    };

    const loadAnimation = async () => {
      if (loading || animationRef.current || disposed) return;
      loading = true;

      try {
        const module = await import('lottie-web');
        if (disposed || !containerRef.current) return;

        const lottie = module.default || module;
        const animation = lottie.loadAnimation({
          container,
          renderer: 'svg',
          loop: true,
          autoplay: false,
          path,
          rendererSettings: {
            progressiveLoad: true,
            preserveAspectRatio: 'xMidYMid meet',
            hideOnTransparent: true
          }
        });

        animationRef.current = animation;
        animation.setSubframe(false);
        animation.addEventListener('DOMLoaded', () => {
          if (disposed) return;
          setLoaded(true);
          syncPlayback();
        });
        animation.addEventListener('data_failed', () => {
          if (!disposed) setLoaded(false);
        });
      } catch {
        if (!disposed) setLoaded(false);
      } finally {
        loading = false;
      }
    };

    const onScroll = () => {
      scrollingRef.current = true;
      syncPlayback();
      window.clearTimeout(scrollTimer);
      scrollTimer = window.setTimeout(() => {
        scrollingRef.current = false;
        syncPlayback();
      }, 180);
    };

    const onVisibilityChange = () => syncPlayback();

    mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    mediaListener = () => syncPlayback();
    mediaQuery.addEventListener?.('change', mediaListener);

    observer = new IntersectionObserver((entries) => {
      const entry = entries[0];
      visibleRef.current = Boolean(entry?.isIntersecting);
      if (visibleRef.current) loadAnimation();
      syncPlayback();
    }, { rootMargin: '80px 0px', threshold: 0.01 });

    observer.observe(container);
    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      disposed = true;
      window.clearTimeout(scrollTimer);
      observer?.disconnect();
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      mediaQuery?.removeEventListener?.('change', mediaListener);
      animationRef.current?.destroy();
      animationRef.current = null;
    };
  }, [path]);

  return (
    <div className="relative mx-auto flex h-32 w-full max-w-[150px] items-center justify-center sm:h-36" role="img" aria-label={title}>
      {!loaded && (
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-secondary-400 text-primary-950">
          <BenefitIcon name={fallbackIcon} />
        </span>
      )}
      <div ref={containerRef} className={`absolute inset-0 h-full w-full transition-opacity duration-300 ${loaded ? 'opacity-100' : 'opacity-0'}`} />
    </div>
  );
}

const heroBackgroundImage = 'https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&w=2400&q=85';

export default function LernwickHomeHero({
  user,
  activeLevelName,
  activeGroupName,
  activeGroupId,
  continueItem = null,
  heroContent = {}
}) {
  const name = user?.user_metadata?.full_name || user?.profile?.full_name || user?.email?.split('@')[0];
  const learningPath = [activeLevelName, activeGroupName].filter(Boolean).join(' · ');
  const curriculumHref = activeGroupId
    ? `/curriculum/${encodeURIComponent(activeGroupId)}`
    : '/resources';

  const scope = `${activeLevelName || ''} ${activeGroupName || ''}`.toLowerCase();
  const isPharmacy = /pharmacy|pharmaceut/.test(scope);
  const isALevel = /a[ -]?level|advanced level|form 5|form 6/.test(scope);
  const isOLevel = /o[ -]?level|ordinary level|form 1|form 2|form 3|form 4/.test(scope);
  const hasAssignedScope = Boolean(activeGroupId);
  const headingLead = heroContent.headingLead || (isPharmacy ? 'Understand medicines.' : isALevel ? 'Explore advanced Biology.' : isOLevel ? 'Build Biology foundations.' : user && !hasAssignedScope ? 'Complete your learning assignment.' : 'Find your learning path.');
  const headingAccent = heroContent.headingAccent || (isPharmacy ? 'Apply science with confidence.' : isALevel ? 'Think beyond the syllabus.' : isOLevel ? 'Grow your confidence.' : user && !hasAssignedScope ? 'Your programme comes first.' : 'Choose where to begin.');
  const description = heroContent.description
    || (isPharmacy ? 'Explore your Pharmacy programme through course units, pharmaceutical concepts, applied practice and progress tools.' : isALevel ? 'Study advanced Biology topics with structured explanations, challenging questions and focused revision.' : isOLevel ? 'Study Biology topics for your class with clear explanations, practice questions and focused revision.' : user ? 'Your assigned programme and class will determine the learning content and tools shown across your homepage.' : 'Discover a learning environment with structured programmes, useful study tools and opportunities to grow.');
  const hasCustomBenefits = Array.isArray(heroContent.benefits) && heroContent.benefits.length > 0;
  const benefits = hasCustomBenefits
    ? heroContent.benefits
    : isPharmacy ? [
      { title: 'Study medicines science', detail: 'Work through your course units and core pharmaceutical concepts.', icon: 'learn' },
      { title: 'Practise application', detail: 'Use questions and case-based activities to apply what you learn.', icon: 'test' },
      { title: 'Monitor your learning', detail: 'Review completed activities and identify topics to revisit.', icon: 'track' },
      { title: 'Build professional confidence', detail: 'Strengthen your knowledge step by step across your programme.', icon: 'reach' }
    ] : isALevel ? [
      { title: 'Study advanced Biology', detail: 'Explore demanding topics through clear, structured explanations.', icon: 'learn' },
      { title: 'Practise exam thinking', detail: 'Answer challenging questions and improve how you apply concepts.', icon: 'test' },
      { title: 'Monitor your progress', detail: 'Identify strengths and topics that need further revision.', icon: 'track' },
      { title: 'Work towards your goals', detail: 'Build confidence through consistent study and focused practice.', icon: 'reach' }
    ] : defaultBenefits;
  const primaryLabel = heroContent.primaryLabel || (user && activeGroupId ? 'Continue learning' : 'Explore curriculum');
  const secondaryLabel = heroContent.secondaryLabel || (user && activeGroupId ? 'Explore curriculum' : 'Browse resources');
  const primaryHref = heroContent.primaryHref || (user && activeGroupId ? continueItem?.route || '/notes' : curriculumHref);
  const secondaryHref = heroContent.secondaryHref || (user && activeGroupId ? curriculumHref : '/resources');

  return (
    <section
      className="relative isolate w-full overflow-hidden bg-slate-950"
      aria-labelledby="ab-home-hero-title"
    >
      <div
        className="absolute inset-0 -z-20 bg-cover bg-center"
        style={{ backgroundImage: `url("${heroBackgroundImage}")`, backgroundPosition: 'center 42%' }}
        role="img"
        aria-label="Students collaborating while studying together"
      />
      <div className="absolute inset-0 -z-10 bg-slate-950/65" aria-hidden="true" />

      <div className="mx-auto flex min-h-[680px] w-full max-w-7xl flex-col justify-center px-5 py-16 sm:min-h-[720px] sm:px-8 sm:py-20 lg:min-h-[760px] lg:px-12 lg:py-24">
        {name && (
          <p className="mb-4 text-sm font-semibold text-white/90">
            Welcome back, {name}
          </p>
        )}

        <h1
          id="ab-home-hero-title"
          className="max-w-4xl text-4xl font-extrabold leading-[1.02] tracking-[-0.04em] text-white sm:text-5xl lg:text-6xl xl:text-7xl"
        >
          {headingLead}
          <span className="mt-2 block text-secondary-300">{headingAccent}</span>
        </h1>

        <p className="mt-6 max-w-3xl text-base leading-8 text-white/90 sm:text-lg">
          {description}
        </p>

        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Link
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-primary-700 bg-primary-700 px-5 py-3 text-sm font-bold text-white shadow-lg transition hover:-translate-y-0.5 hover:bg-primary-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
            to={primaryHref}
          >
            {primaryLabel}
            <Icon name="arrowUpRight" size="sm" aria-hidden="true" />
          </Link>
          <Link
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/80 bg-white px-5 py-3 text-sm font-bold text-primary-900 transition hover:-translate-y-0.5 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
            to={secondaryHref}
          >
            {secondaryLabel}
          </Link>
        </div>

        {user && activeGroupId && continueItem?.title && <p className="mt-3 text-sm font-semibold text-white/90">Pick up where you left off: <span className="text-white">{continueItem.title}</span></p>}

        <div
          className="mt-10 grid max-w-5xl grid-cols-2 gap-4 border-t border-white/35 pt-6 sm:grid-cols-4 sm:gap-5"
          aria-label="Learning benefits"
        >
          {benefits.map((benefit, index) => {
            const iconName = benefit.icon || ['learn', 'test', 'track', 'reach'][index % 4];
            const animationPath = isPharmacy && !hasCustomBenefits ? pharmacyAnimations[index] : null;
            return (
              <div className="flex min-w-0 flex-col items-center rounded-2xl border border-white/20 bg-slate-950/45 p-3 text-center sm:p-4" key={benefit.id || benefit.title || index}>
                {animationPath ? (
                  <LottieBenefit path={animationPath} title={benefit.title} fallbackIcon={iconName} />
                ) : (
                  <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-secondary-400 text-primary-950">
                    <BenefitIcon name={iconName} />
                  </span>
                )}
                <strong className="block text-sm font-extrabold leading-5 text-white">{benefit.title}</strong>
                <span className="mt-2 block text-xs leading-5 text-white/85">{benefit.detail}</span>
              </div>
            );
          })}
        </div>

        {learningPath && (
          <div className="mt-6 flex flex-col gap-1 text-sm text-white/85 sm:flex-row sm:flex-wrap sm:items-baseline sm:gap-x-2">
            <span className="font-medium">Your current programme</span>
            <strong className="max-w-full break-words text-base font-extrabold leading-6 text-white">{learningPath}</strong>
          </div>
        )}
      </div>
    </section>
  );
}
