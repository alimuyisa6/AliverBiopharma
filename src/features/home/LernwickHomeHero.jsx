import { Link } from 'react-router-dom';
import { Ribbon } from '../../components/ShapeLibrary';

const defaultBenefits = [
  { title: 'Learn with clarity', detail: 'Clear lessons, notes and study guides.', icon: 'learn' },
  { title: 'Test your understanding', detail: 'Practise with questions and learn from your results.', icon: 'test' },
  { title: 'Track your progress', detail: 'See your progress and the topics to revisit.', icon: 'track' },
  { title: 'Reach your goals', detail: 'Keep a steady routine and work towards your goals.', icon: 'reach' }
];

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
  const headingLead = heroContent.headingLead || (isPharmacy ? 'Study Pharmacy with confidence.' : isALevel ? 'Explore advanced Biology.' : isOLevel ? 'Build a strong Biology foundation.' : user && !hasAssignedScope ? 'Let’s set up your learning.' : 'Find the right place to start.');
  const headingAccent = heroContent.headingAccent || (isPharmacy ? 'Understand medicines and their uses.' : isALevel ? 'Think beyond the syllabus.' : isOLevel ? 'Grow your confidence.' : user && !hasAssignedScope ? 'Your class will guide what you study.' : '');
  const description = heroContent.description
    || (isPharmacy ? 'Study Pharmacy course units, understand medicines and practise what you learn.' : isALevel ? 'Explore advanced Biology, test your understanding and prepare for exams.' : isOLevel ? 'Build your Biology knowledge, one topic and question at a time.' : user ? 'Your class determines the topics and study tools shown here.' : 'Explore our programmes and choose the learning path that suits you.');
  const hasCustomBenefits = Array.isArray(heroContent.benefits) && heroContent.benefits.length > 0;
  const benefits = hasCustomBenefits
    ? heroContent.benefits
    : isPharmacy ? [
      { title: 'Study medicines science', detail: 'Understand medicines and their uses.', icon: 'learn' },
      { title: 'Practise application', detail: 'Work through questions and practical cases.', icon: 'test' },
      { title: 'Monitor your learning', detail: 'See what you know and what to revisit.', icon: 'track' },
      { title: 'Build professional confidence', detail: 'Build your knowledge one step at a time.', icon: 'reach' }
    ] : isALevel ? [
      { title: 'Study advanced Biology', detail: 'Understand advanced topics with clear explanations.', icon: 'learn' },
      { title: 'Practise exam thinking', detail: 'Use questions to put your knowledge to work.', icon: 'test' },
      { title: 'Monitor your progress', detail: 'See what you know and what to work on next.', icon: 'track' },
      { title: 'Work towards your goals', detail: 'Keep practising and build your confidence.', icon: 'reach' }
    ] : defaultBenefits;
  const primaryLabel = heroContent.primaryLabel || (user && activeGroupId ? 'Continue learning' : 'Explore curriculum');
  const secondaryLabel = heroContent.secondaryLabel || (user && activeGroupId ? 'Explore curriculum' : 'Browse resources');
  const primaryHref = heroContent.primaryHref || (user && activeGroupId ? continueItem?.route || '/notes' : curriculumHref);
  const secondaryHref = heroContent.secondaryHref || (user && activeGroupId ? curriculumHref : '/resources');

  return (
    <section
      className="relative isolate w-full overflow-hidden bg-[var(--color-section-deep)]"
      aria-labelledby="ab-home-hero-title"
    >
      <img
        src="https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&w=1600&q=75"
        srcSet="https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&w=640&q=75 640w, https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&w=960&q=75 960w, https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&w=1280&q=75 1280w, https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&w=1600&q=75 1600w"
        sizes="100vw"
        alt="Students collaborating while studying together"
        width="1600"
        height="900"
        fetchPriority="high"
        loading="eager"
        decoding="async"
        className="ab-home-hero-image absolute inset-0 -z-20 h-full w-full object-cover"
      />
      <div className="absolute inset-0 -z-10 bg-black/65" aria-hidden="true" />

      <div className="mx-auto flex min-h-[680px] w-full max-w-7xl flex-col justify-center px-5 py-16 sm:min-h-[720px] sm:px-8 sm:py-20 lg:min-h-[760px] lg:px-12 lg:py-24">
        <div className="mb-5">
          <Ribbon variant="horizontal" tone="cyan">LEARN · PRACTISE · PROGRESS</Ribbon>
        </div>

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
          {headingAccent && <span className="mt-2 block text-accent">{headingAccent}</span>}
        </h1>

        <p className="mt-6 max-w-3xl text-base leading-8 text-white/90 sm:text-lg">
          {description}
        </p>

        <div className="mt-8 flex flex-col items-start gap-3 sm:flex-row">
          <Link
            className="ab-home-action ab-btn-primary inline-flex w-auto max-w-full min-h-12 items-center justify-center gap-2 rounded-xl border px-5 py-3 text-sm font-bold shadow-lg transition hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
            to={primaryHref}
          >
            {primaryLabel}
          </Link>
          <Link
            className="ab-home-action ab-btn-outline inline-flex w-auto max-w-full min-h-12 items-center justify-center gap-2 rounded-xl border px-5 py-3 text-sm font-bold shadow-lg transition hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
            to={secondaryHref}
          >
            {secondaryLabel}
          </Link>
        </div>

        {user && activeGroupId && continueItem?.title && <p className="mt-3 text-sm font-semibold text-white/90">Pick up where you left off: <span className="text-white">{continueItem.title}</span></p>}

        <div
          className="mt-10 grid max-w-5xl grid-cols-2 gap-x-5 gap-y-6 border-t border-white/35 pt-6 sm:grid-cols-4 sm:gap-x-6"
          aria-label="Learning benefits"
        >
          {benefits.map((benefit, index) => (
            <div
              className="flex min-w-0 flex-col border-t border-white/30 pt-3 text-left first:border-t-0 first:pt-0 sm:border-l sm:border-t-0 sm:pl-5 sm:pt-0 sm:first:border-l-0 sm:first:pl-0"
              key={benefit.id || benefit.title || index}
            >
              <strong className="block text-sm font-extrabold leading-5 text-white sm:text-base">{benefit.title}</strong>
              <span className="mt-2 block text-sm leading-6 text-white/85">{benefit.detail}</span>
            </div>
          ))}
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
