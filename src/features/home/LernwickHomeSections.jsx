import { useState } from 'react';
import { Link } from 'react-router-dom';
import Card from '../../components/Card/Card';

const pathways = [
  {
    id: 'o-level',
    label: 'O-Level Biology',
    title: 'Build strong foundations',
    description: 'Explore living systems, understand essential biological processes and develop confidence with the O-Level Biology syllabus.',
    focus: ['Cell structure and organisation', 'Human and plant biology', 'Ecology, reproduction and inheritance'],
    image: '/images/illustrations/learning-journey.svg',
    imageAlt: 'Biology laboratory equipment for practical science learning'
  },
  {
    id: 'a-level',
    label: 'A-Level Biology',
    title: 'Think across biological systems',
    description: 'Connect complex processes, interpret evidence and apply biological principles to unfamiliar problems.',
    focus: ['Advanced cell biology and genetics', 'Physiology and homeostasis', 'Evolution, ecology and experimental analysis'],
    image: '/images/illustrations/knowledge-structure.svg',
    imageAlt: 'Microscope used to study cells and biological structures'
  },
  {
    id: 'pharmacy',
    label: 'Pharmacy',
    title: 'Connect science with medicines',
    description: 'Explore pharmaceutical science through course units, medicine-related concepts and their application in patient care.',
    focus: ['Pharmaceutical chemistry and formulation', 'Pharmacology and therapeutics', 'Medicines use and patient care'],
    image: '/images/illustrations/learning-resources.svg',
    imageAlt: 'Pharmaceutical medicines arranged for study'
  }
];

const studios = {
  olevel: {
    title: 'Build strong foundations in Biology.',
    description: 'Explore the O-Level curriculum from topic to subtopic, theme and lesson. Each stage connects to the materials available for that part of the syllabus.',
    focus: ['Cell structure and organisation', 'Nutrition, transport and respiration', 'Reproduction, ecology and inheritance'],
    image: '/images/illustrations/learning-journey.svg',
    imageAlt: 'Biology laboratory glassware and equipment'
  },
  alevel: {
    title: 'Connect biological concepts. Think critically.',
    description: 'Explore advanced Biology through connected topics, detailed explanations and curriculum-linked activities.',
    focus: ['Cellular processes and molecular biology', 'Physiology and regulation', 'Genetics, evolution and ecology'],
    image: '/images/illustrations/knowledge-structure.svg',
    imageAlt: 'Microscope used for advanced biological study'
  },
  pharmacy: {
    title: 'Understand medicines. Apply pharmaceutical science.',
    description: 'Explore Pharmacy through its programme and course-unit structure, with learning content connected to each area of study.',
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

function PublicPathways() {
  const [selectedId, setSelectedId] = useState(pathways[0].id);
  const selected = pathways.find((item) => item.id === selectedId) || pathways[0];

  return (
    <section className="ab-home-card-section w-full overflow-hidden bg-[#FFF3E9] py-10 sm:py-14" id="pathways" aria-labelledby="lernwick-pathways-title">
      <div className="mx-auto w-full max-w-7xl px-5 sm:px-8 lg:px-12">
        <header className="mx-auto max-w-4xl text-center">
          <h2 id="lernwick-pathways-title" className="text-3xl font-extrabold leading-tight tracking-tight text-primary-900 sm:text-4xl lg:text-5xl">
            Find a programme that moves you forward.
          </h2>
          <p className="mx-auto mt-4 max-w-2xl text-base leading-7 text-slate-700 sm:text-lg">
            Whether you are studying Biology or Pharmacy, start with learning that makes sense for your course and your next step.
          </p>
        </header>

        <div className="mt-8 overflow-hidden rounded-2xl bg-primary-100 shadow-sm">
          <img
            src="https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&w=1800&q=85"
            alt="Students working together in a learning environment"
            className="block h-56 w-full object-cover sm:h-72 lg:h-80"
            width="1800"
            height="900"
            loading="eager"
            fetchPriority="high"
            decoding="async"
          />
        </div>

        <div className="ab-card-rail mt-7" role="group" aria-label="Available learning programmes">
          {pathways.map((pathway) => {
            const active = selectedId === pathway.id;
            return (
              <Card
                key={pathway.id}
                variant="illustrated"
                title={pathway.label}
                description={pathway.title}
                illustration={pathway.image}
                illustrationAlt={pathway.imageAlt}
                onClick={() => setSelectedId(pathway.id)}
                role="button"
                tabIndex={0}
                aria-pressed={active}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    setSelectedId(pathway.id);
                  }
                }}
                className={active ? 'is-selected' : ''}
              />
            );
          })}
        </div>

        <div className="mt-5 grid gap-5 rounded-2xl border border-secondary-200 bg-white p-5 shadow-sm sm:p-7 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
          <div>
            <h3 className="text-2xl font-extrabold text-primary-900">{selected.title}</h3>
            <p className="mt-3 max-w-3xl text-sm leading-7 text-slate-700">{selected.description}</p>
            <ul className="mt-5 grid gap-3 sm:grid-cols-3">
              {selected.focus.map((item) => (
                <li key={item} className="flex items-start gap-2 text-sm font-semibold leading-6 text-primary-900">
                  <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-secondary-700" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
          <Link to="/register" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary-700 px-5 py-3 text-sm font-bold text-white transition hover:bg-primary-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500">
            Get started
          </Link>
        </div>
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
          <img src={studio.image} alt={studio.imageAlt} className="h-56 w-full rounded-2xl object-cover shadow-sm sm:h-64 lg:h-72" width="1000" height="700" loading="eager" decoding="async" />
        </div>
        <p className="mt-3 text-sm font-semibold text-primary-800">Your assigned class: {activeGroupName}</p>
        <div className="mt-4">
          <Link to={destination} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-primary-700 px-5 py-3 text-sm font-bold text-white transition hover:bg-primary-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500">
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
    description: 'Build understanding with structured notes and supporting documents.',
    destination: '/notes',
    action: 'Open study notes',
    image: '/images/illustrations/knowledge-structure.svg',
    imageAlt: 'Open study books and learning materials'
  },
  {
    number: '02',
    title: 'Practise',
    description: 'Test your understanding with curriculum questions and custom assessments.',
    destination: '/question-bank',
    action: 'Explore question bank',
    image: '/images/illustrations/practice-process.svg',
    imageAlt: 'Learner writing and practising study questions'
  },
  {
    number: '03',
    title: 'Apply',
    description: 'Work with examination questions and apply knowledge under exam conditions.',
    destination: '/past-papers',
    action: 'View past papers',
    image: '/images/illustrations/achievement-journey.svg',
    imageAlt: 'Notebook used for applying and organising knowledge'
  },
  {
    number: '04',
    title: 'Review',
    description: 'Use your learning history and feedback to decide what to strengthen next.',
    destination: '/dashboard',
    action: 'View learning progress',
    image: '/images/illustrations/performance-insight.svg',
    imageAlt: 'Learners reviewing progress together'
  }
];

export function LearningPathways({ activeLevelName = "", activeGroupName = "" }) {
  const scope = `${activeLevelName} ${activeGroupName}`.toLowerCase();
  const isPharmacy = /pharmacy|pharmaceut/.test(scope);
  const isALevel = /a[ -]?level|advanced level|form 5|form 6/.test(scope);
  const hasScope = Boolean(activeLevelName || activeGroupName);
  const copy = isPharmacy
    ? ["Study pharmaceutical concepts and course-unit materials.", "Practise with questions relevant to your Pharmacy programme.", "Apply pharmaceutical knowledge to medicines and patient-care scenarios.", "Review your progress across your Pharmacy course units."]
    : isALevel
      ? ["Study advanced Biology topics and explanations.", "Practise with questions aligned to your A-Level topics.", "Apply knowledge to structured examination questions.", "Review your performance across A-Level topics."]
      : hasScope
        ? ["Study Biology topics and explanations for your class.", "Practise with questions aligned to your O-Level topics.", "Apply knowledge to class-appropriate examination questions.", "Review your progress across your class topics."]
        : ["Explore structured learning materials.", "Practise with questions and assessments.", "Apply what you learn through guided activities.", "Review your activity and learning progress."];
  const stages = learningStages.map((stage, index) => ({ ...stage, description: copy[index] }));
  return (
    <section className="w-full bg-[#EBEBF5] py-10 sm:py-12" id="learning-pathways" aria-labelledby="lernwick-learning-title">
      <div className="mx-auto w-full max-w-7xl px-5 sm:px-8 lg:px-12">
        <div className="mb-6 max-w-3xl">
          
          <h2 id="lernwick-learning-title" className="mt-3 text-3xl font-extrabold text-primary-900 sm:text-4xl">Learn, practise, apply and review</h2>
          <p className="mt-3 text-sm leading-6 text-slate-700">{hasScope ? "Each stage opens a tool aligned with your assigned programme and class." : "Explore the tools available across the platform, then choose the programme that matches your studies."}</p>
        </div>
        <ol className="ab-learning-stage-grid" aria-label="Learning stages">
          {stages.map((stage) => (
            <li key={stage.number} className="min-w-0">
              <article className="ab-learning-stage-card">
                <div className="ab-learning-stage-card__top">
                  <span className="ab-learning-stage-card__ribbon">{stage.title}</span>
                  <span className="ab-learning-stage-card__number">{stage.number}</span>
                  <img src={stage.image} alt={stage.imageAlt} className="ab-learning-stage-card__image" loading="lazy" decoding="async" />
                </div>
                <div className="ab-learning-stage-card__detail">
                  <p>{stage.description}</p>
                  <Link to={stage.destination} className="ab-learning-stage-card__action">
                    {stage.action}<span aria-hidden="true">↗</span>
                  </Link>
                </div>
                <div className="ab-learning-stage-card__footer" aria-hidden="true">
                  <span>ALIVER BIOPHARMA</span><span>{stage.number} / 04</span>
                </div>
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
        <div className="mx-auto max-w-7xl rounded-lg border border-secondary-200 bg-white p-4 sm:p-5">
          <h2 className="text-xl font-extrabold text-primary-900">Complete your learning assignment</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">Your programme and class must be confirmed before we can show the correct learning content.</p>
          <Link to="/settings/scope" className="mt-3 inline-flex min-h-10 items-center rounded-lg bg-primary-700 px-4 py-2 text-sm font-bold text-white">Review learning assignment</Link>
        </div>
      </section>
    );
  }
  return <PublicPathways />;
}