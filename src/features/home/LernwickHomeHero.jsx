import { Link } from 'react-router-dom';

const defaultBenefits = [
  { title: 'Learn with clarity', detail: 'Follow structured lessons, topic explanations and guided study steps.', icon: 'learn' },
  { title: 'Test your understanding', detail: 'Practise with quizzes and questions, then learn from your results.', icon: 'test' },
  { title: 'Track your progress', detail: 'See completed work, learning activity and areas that need more practice.', icon: 'track' },
  { title: 'Reach your goals', detail: 'Build steady study habits and move towards your academic targets.', icon: 'reach' }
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
        className="absolute inset-0 -z-20 h-full w-full object-cover"
        style={{ objectPosition: 'center 42%' }}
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
            return (
              <div className="flex min-w-0 flex-col items-center rounded-2xl border border-white/20 bg-slate-950/45 p-3 text-center sm:p-4" key={benefit.id || benefit.title || index}>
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
