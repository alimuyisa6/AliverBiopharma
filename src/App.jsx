import Icon from './components/Icon/Icon';
 import { Routes, Route, Navigate, useLocation, useParams, useNavigationType } from 'react-router-dom';
import { lazy, Suspense, useState, useEffect, useLayoutEffect, useRef } from 'react';
import { ProtectedRoute, useAuth } from './contexts/AuthContext';
import { LayoutProvider, useLayout } from './contexts/LayoutContext';
import { ChatProvider } from './contexts/ChatContext';
import { ToastProvider } from './components/Toast/Toast';
import { NotificationProvider } from './contexts/NotificationContext';
import Layout from './components/Layout/Layout';
import ScrollToTop from './components/ScrollToTop';
import ScrollMemory from './components/ScrollMemory';
import PageSkeleton from './components/Loading/PageSkeleton';
import Seo from './components/Seo/Seo';
import { trackPageView } from './api/client';
import { RESOURCE_REGISTRY } from './features/resources/resourceRegistry';

function lazyLoad(factory) {
  return lazy(() => {
    const load = () =>
      factory().then((mod) => {
        if (!mod || !mod.default) throw new Error('Chunk failed to load');
        return mod;
      });
    return load().catch(
      () => new Promise((resolve) => setTimeout(resolve, 800)).then(load)
    );
  });
}

const CareerHubHome = lazyLoad(() => import('./features/career-hub/CareerHubHome'));
const CareerHubCandidateProfile = lazyLoad(() => import('./features/career-hub/CareerHubCandidateProfile'));
const CareerHubCandidatePortfolio = lazyLoad(() => import('./features/career-hub/CareerHubCandidatePortfolio'));
const CareerHubCandidateMatches = lazyLoad(() => import('./features/career-hub/CareerHubCandidateMatches'));
const CareerHubCandidateIntroductions = lazyLoad(() => import('./features/career-hub/CareerHubCandidateIntroductions'));
const CareerHubOpportunities = lazyLoad(() => import('./features/career-hub/CareerHubOpportunities'));
const CareerHubEmployerWorkspace = lazyLoad(() => import('./features/career-hub/CareerHubEmployerWorkspace'));
const CareerHubEmployerRegistration = lazyLoad(() => import('./features/career-hub/CareerHubEmployerRegistration'));
const CareerHubOpportunityEditor = lazyLoad(() => import('./features/career-hub/CareerHubOpportunityEditor'));
const CareerHubEmployerMatches = lazyLoad(() => import('./features/career-hub/CareerHubEmployerMatches'));
const CareerHubEmployerIntroductions = lazyLoad(() => import('./features/career-hub/CareerHubEmployerIntroductions'));
const CareerHubAdminWorkspace = lazyLoad(() => import('./features/career-hub/CareerHubAdminWorkspace'));

const PlatformOnboarding = lazyLoad(() => import('./features/onboarding/PlatformOnboarding'));
const PlatformServiceSelection = lazyLoad(() => import('./features/onboarding/PlatformServiceSelection'));
const LearningSetup = lazyLoad(() => import('./features/learning/LearningSetup'));
const Home = lazyLoad(() => import('./pages/Home'));
const SubscriptionPlans = lazyLoad(() => import('./pages/SubscriptionPlans'));
const ReferralHowItWorks = lazyLoad(() => import('./features/home/ReferralProgramme').then((mod) => ({ default: mod.ReferralHowItWorks })));
const ReferralActivity = lazyLoad(() => import('./features/home/ReferralProgramme').then((mod) => ({ default: mod.ReferralActivity })));
const AIAssistant = lazyLoad(() => import('./features/chat/AIAssistant'));
const Dashboard = lazyLoad(() => import('./pages/Dashboard'));
const Profile = lazyLoad(() => import('./pages/Profile'));
const Quiz = lazyLoad(() => import('./pages/Quiz'));
const QuestionBankPage = lazyLoad(() => import('./pages/QuestionBankPage'));
const ClinicalSimulationsPage = lazyLoad(() => import('./pages/ClinicalSimulationsPage'));
const QuizReview = lazyLoad(() => import('./pages/QuizReview'));
const QuizAttemptResult = lazyLoad(() => import('./pages/QuizAttemptResult'));
const Challenges = lazyLoad(() => import('./pages/Challenges'));
const ChallengeRunner = lazyLoad(() => import('./pages/ChallengeRunner'));
const QuizChallengePage = lazyLoad(() => import('./pages/challenges/QuizChallengePage'));
const FlashcardsPage = lazyLoad(() => import('./pages/FlashcardsPage'));
const Classroom = lazyLoad(() => import('./pages/Classroom'));
const ClassroomRoom = lazyLoad(() => import('./pages/ClassroomRoom'));
const PastPapers = lazyLoad(() => import('./pages/PastPapers'));
const NoteDetail = lazyLoad(() => import('./pages/NoteDetail'));
const NoteLearningExplanation = lazyLoad(() => import('./pages/NoteLearningExplanation'));
const NotesPage = lazyLoad(() => import('./pages/NotesPage'));
const PdfLibraryPage = lazyLoad(() => import('./pages/PdfLibraryPage'));
const Glossary = lazyLoad(() => import('./pages/Glossary'));
const Recall = lazyLoad(() => import('./pages/Recall'));
const AboutPage = lazyLoad(() => import('./pages/AboutPage'));
const LegalPage = lazyLoad(() => import('./pages/LegalPage'));
const Auth = lazyLoad(() => import('./pages/Auth'));
const TutorApply = lazyLoad(() => import('./pages/TutorApply'));
const TutorDashboard = lazyLoad(() => import('./pages/TutorDashboard'));
const TutorMarketplace = lazyLoad(() => import('./pages/TutorMarketplace'));
const TutorProfile = lazyLoad(() => import('./pages/TutorProfile'));
const FaqPage = lazyLoad(() => import('./pages/FaqPage'));
const BlogPage = lazyLoad(() => import('./pages/BlogPage'));
const ContactPage = lazyLoad(() => import('./pages/ContactPage'));
const CommunityPage = lazyLoad(() => import('./pages/CommunityPage'));
const Resources = lazyLoad(() => import('./pages/Resources'));
const GuestResourcePreview = lazyLoad(() => import('./pages/GuestResourcePreview'));
const Advertise = lazyLoad(() => import('./pages/Advertise'));
const AdvertiseCreate = lazyLoad(() => import('./pages/AdvertiseCreate'));
const AdvertisePayment = lazyLoad(() => import('./pages/AdvertisePayment'));
const CurriculumNodePage = lazyLoad(() => import('./pages/CurriculumNodePage'));
const Donate = lazyLoad(() => import('./pages/Donate'));
const SecureNavigationResolver = lazyLoad(() => import('./pages/SecureNavigationResolver'));

const RESOURCE_PAGE_COMPONENTS = {
  notes: NotesPage,
  flashcards: FlashcardsPage,
  pdfs: PdfLibraryPage,
  questionBank: QuestionBankPage,
  quiz: Quiz,
  pastPapers: PastPapers,
  recall: Recall
};

const DYNAMIC_RESOURCE_ROUTES = Object.fromEntries(
  RESOURCE_REGISTRY.map((resource) => [
    resource.key,
    {
      component: RESOURCE_PAGE_COMPONENTS[resource.componentKey],
      feature: resource.feature
    }
  ])
);

function ResourcePageRoute({ resourceType: routeResourceType }) {
  const { resourceType: parameterResourceType } = useParams();
  const resourceType = routeResourceType || parameterResourceType;
  const resource = DYNAMIC_RESOURCE_ROUTES[resourceType];

  if (!resource?.component) return <NotFoundPage />;

  const ResourcePage = resource.component;
  const page = <ResourcePage />;

  return resource.feature
    ? <FeatureRoute feature={resource.feature}>{page}</FeatureRoute>
    : page;
}
import CookieConsent from './components/CookieConsent/CookieConsent';
import MaintenanceGate, { MaintenanceBoundary } from './components/Maintenance/MaintenanceGate';

const NotFoundPage = lazyLoad(() => import('./components/NotFoundPage'));

function LearningSetupEntryRedirect() {
  const { user, loading } = useAuth();

  if (loading) return <PageSkeleton variant="compact" />;

  const destination = user
    ? user.profile?.account_pathway === 'learn' && user.profile?.learning_setup_required
      ? '/learning/setup'
      : '/dashboard'
    : '/register?journey=learn';

  return <Navigate to={destination} replace />;
}

function PlatformOnboardingEntry() {
  const { user, loading } = useAuth();

  if (loading) return <PageSkeleton variant="compact" />;
  if (!user) return <PlatformOnboarding />;

  const profile = user.profile || {};
  const destination = profile.account_pathway === 'learn'
    ? profile.learning_setup_required ? '/learning/setup' : '/dashboard'
    : '/dashboard';

  return <Navigate to={destination} replace />;
}

function FeatureRoute({ feature, children }) {
  const { features } = useLayout();
  const enabled = features[feature] ?? true;

  if (!enabled) {
    return (
      <section className="flex min-h-[60vh] w-full items-center justify-center bg-primary-50 px-4 py-12">
        <div className="grid w-full max-w-xl justify-items-center gap-4 rounded-2xl border border-border bg-white p-7 text-center shadow-sm sm:p-9">
          <span className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-secondary-100 text-secondary-800"><Icon name="lock" size="xl" /></span>
          <h2 className="text-2xl font-extrabold text-primary-900">Feature Unavailable</h2>
          <p className="text-sm leading-7 text-muted">This feature is not currently available for your level. Please check back later.</p>
        </div>
      </section>
    );
  }

  return <MaintenanceBoundary boundaryKey={feature}>{children}</MaintenanceBoundary>;
}


function AppRoutes() {
  const location = useLocation();
  const navigationType = useNavigationType();
  const { user } = useAuth();
  const [assistantReady, setAssistantReady] = useState(false);
  const [renderedLocation, setRenderedLocation] = useState(location);
  const [transitionPhase, setTransitionPhase] = useState('idle');
  const [transitionDirection, setTransitionDirection] = useState('forward');
  const previousLocationKey = useRef(location.key);

  useLayoutEffect(() => {
    if (previousLocationKey.current === location.key) return undefined;
    previousLocationKey.current = location.key;

    const direction = navigationType === 'POP' ? 'back' : 'forward';
    const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    setTransitionDirection(direction);
    setRenderedLocation(location);

    if (prefersReducedMotion) {
      setTransitionPhase('idle');
      return undefined;
    }

    setTransitionPhase('enter-start');
    let enterTimer;
    const enterFrame = window.requestAnimationFrame(() => {
      setTransitionPhase('enter');
      enterTimer = window.setTimeout(() => setTransitionPhase('idle'), 280);
    });

    return () => {
      window.cancelAnimationFrame(enterFrame);
      window.clearTimeout(enterTimer);
    };
  }, [location, navigationType]);

  useEffect(() => {
    if (!user?.id) return;
    trackPageView(location.pathname).catch(() => {});
  }, [location.pathname, user?.id]);

  useEffect(() => {
    if (!user?.id) setAssistantReady(false);
  }, [user?.id]);
  return (
    <>
      <ScrollMemory />
      <ScrollToTop />
      <Seo />
      <Layout>
        <Suspense fallback={<PageSkeleton pathname={location.pathname} />}>
          {(
            <div
              className={`w-full min-w-0 transform-gpu ${
                transitionPhase === 'exit-left'
                  ? 'translate-x-[-100%] transition-transform duration-[280ms] ease-in-out'
                  : transitionPhase === 'exit-right'
                    ? 'translate-x-full transition-transform duration-[280ms] ease-in-out'
                    : transitionPhase === 'enter-start'
                      ? transitionDirection === 'back'
                        ? '-translate-x-full transition-none'
                        : 'translate-x-full transition-none'
                      : transitionPhase === 'enter'
                        ? 'translate-x-0 transition-transform duration-[280ms] ease-in-out'
                        : 'translate-x-0'
              } motion-reduce:transition-none`}
              aria-busy={transitionPhase !== 'idle'}
            >
          <Routes location={renderedLocation}>
            <Route path="/" element={<Home />} />
            <Route path="/subscriptions" element={<SubscriptionPlans />} />
            <Route path="/onboarding" element={<PlatformOnboardingEntry />} />
            <Route path="/onboarding/services" element={<PlatformServiceSelection />} />
            <Route path="/onboarding/learn" element={<LearningSetupEntryRedirect />} />
            <Route path="/learning/setup" element={<ProtectedRoute><LearningSetup /></ProtectedRoute>} />
            <Route path="/referrals/how-it-works" element={<ReferralHowItWorks />} />
            <Route path="/referrals/activity" element={<ReferralActivity />} />
            <Route path="/c/:token" element={<ProtectedRoute><SecureNavigationResolver /></ProtectedRoute>} />
            <Route path="/login" element={<Auth />} />
            <Route path="/register" element={<Auth />} />

            <Route
              path="/advertise"
              element={<Advertise />}
            />

            <Route
              path="/advertise/create"
              element={
                <ProtectedRoute>
                  <AdvertiseCreate />
                </ProtectedRoute>
              }
            />

            <Route
              path="/advertise/payment"
              element={
                <ProtectedRoute>
                  <AdvertisePayment />
                </ProtectedRoute>
              }
            />

            <Route path="/career-hub" element={<ProtectedRoute><CareerHubHome /></ProtectedRoute>} />
            <Route path="/career-hub/candidate/profile" element={<ProtectedRoute><CareerHubCandidateProfile /></ProtectedRoute>} />
            <Route path="/career-hub/candidate/portfolio" element={<ProtectedRoute><CareerHubCandidatePortfolio /></ProtectedRoute>} />
            <Route path="/career-hub/candidate/opportunities" element={<ProtectedRoute><CareerHubOpportunities /></ProtectedRoute>} />
            <Route path="/career-hub/candidate/matches" element={<ProtectedRoute><CareerHubCandidateMatches /></ProtectedRoute>} />
            <Route path="/career-hub/candidate/introductions" element={<ProtectedRoute><CareerHubCandidateIntroductions /></ProtectedRoute>} />
            <Route path="/career-hub/employer" element={<ProtectedRoute><CareerHubEmployerWorkspace /></ProtectedRoute>} />
            <Route path="/career-hub/employer/register" element={<ProtectedRoute><CareerHubEmployerRegistration /></ProtectedRoute>} />
            <Route path="/career-hub/employer/opportunities/new" element={<ProtectedRoute><CareerHubOpportunityEditor /></ProtectedRoute>} />
            <Route path="/career-hub/employer/opportunities/:opportunityId" element={<ProtectedRoute><CareerHubOpportunityEditor /></ProtectedRoute>} />
            <Route path="/career-hub/employer/matches/:opportunityId" element={<ProtectedRoute><CareerHubEmployerMatches /></ProtectedRoute>} />
            <Route path="/career-hub/employer/introductions" element={<ProtectedRoute><CareerHubEmployerIntroductions /></ProtectedRoute>} />
            <Route path="/career-hub/admin" element={<ProtectedRoute><CareerHubAdminWorkspace /></ProtectedRoute>} />
            <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
            <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
            <Route path="/resources" element={<Resources />} />
            <Route path="/resources/preview/:resourceType" element={<GuestResourcePreview />} />
            <Route path="/resources/:resourceType" element={<ProtectedRoute><ResourcePageRoute /></ProtectedRoute>} />
            <Route path="/curriculum/:groupId/*" element={<ProtectedRoute><CurriculumNodePage /></ProtectedRoute>} />
            <Route path="/question-bank" element={<ProtectedRoute><ResourcePageRoute resourceType="question_bank" /></ProtectedRoute>} />
            <Route path="/clinical-simulations" element={<ProtectedRoute><ClinicalSimulationsPage /></ProtectedRoute>} />
            <Route path="/clinical-simulations/:caseId" element={<ProtectedRoute><ClinicalSimulationsPage /></ProtectedRoute>} />
            <Route path="/quiz" element={<ProtectedRoute><ResourcePageRoute resourceType="quizzes" /></ProtectedRoute>} />
            <Route path="/quiz/blocks" element={<ProtectedRoute><FeatureRoute feature="quizzes"><Quiz /></FeatureRoute></ProtectedRoute>} />
            <Route path="/quiz/review" element={<ProtectedRoute><QuizReview /></ProtectedRoute>} />
            <Route path="/quiz/attempt/:attemptId" element={<ProtectedRoute><QuizAttemptResult /></ProtectedRoute>} />
            <Route path="/challenges" element={<ProtectedRoute><Challenges /></ProtectedRoute>} />
            <Route path="/challenges/recall" element={<ProtectedRoute><FeatureRoute feature="recall"><ChallengeRunner forcedType="recall" /></FeatureRoute></ProtectedRoute>} />
            <Route path="/challenges/flashcards" element={<ProtectedRoute><FeatureRoute feature="flashcards"><ChallengeRunner forcedType="flashcards" /></FeatureRoute></ProtectedRoute>} />
            <Route path="/challenges/quiz" element={<ProtectedRoute><FeatureRoute feature="quizzes"><QuizChallengePage /></FeatureRoute></ProtectedRoute>} />
            <Route path="/recall" element={<ProtectedRoute><ResourcePageRoute resourceType="recall" /></ProtectedRoute>} />
            <Route path="/flashcards" element={<ProtectedRoute><ResourcePageRoute resourceType="flashcards" /></ProtectedRoute>} />
            <Route path="/classroom" element={<ProtectedRoute><FeatureRoute feature="classrooms"><Classroom /></FeatureRoute></ProtectedRoute>} />
            <Route path="/classroom/:roomId" element={<ProtectedRoute><FeatureRoute feature="classrooms"><ClassroomRoom /></FeatureRoute></ProtectedRoute>} />
            <Route path="/past-papers" element={<ProtectedRoute><ResourcePageRoute resourceType="past_papers" /></ProtectedRoute>} />
            <Route path="/notes" element={<ProtectedRoute><ResourcePageRoute resourceType="notes" /></ProtectedRoute>} />
            <Route path="/notes/read" element={<ProtectedRoute><NoteDetail key={location.search} /></ProtectedRoute>} />
            <Route path="/learning/explanation" element={<ProtectedRoute><NoteLearningExplanation key={location.search} /></ProtectedRoute>} />
            <Route path="/pdfs" element={<ProtectedRoute><ResourcePageRoute resourceType="pdfs" /></ProtectedRoute>} />
            <Route path="/glossary/:slug" element={<ProtectedRoute><FeatureRoute feature="glossary"><Glossary /></FeatureRoute></ProtectedRoute>} />
            <Route path="/glossary" element={<ProtectedRoute><FeatureRoute feature="glossary"><Glossary /></FeatureRoute></ProtectedRoute>} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/terms" element={<LegalPage type="terms" />} />
            <Route path="/privacy" element={<LegalPage type="privacy" />} />
            <Route path="/faq" element={<FaqPage />} />
            <Route path="/blog" element={<BlogPage />} />
            <Route path="/blog/:slug" element={<BlogPage />} />
            <Route path="/contact" element={<ContactPage />} />
            <Route path="/donate" element={<Donate />} />
            <Route path="/community" element={<ProtectedRoute><CommunityPage /></ProtectedRoute>} />
            <Route path="/tutor/apply" element={<ProtectedRoute><TutorApply /></ProtectedRoute>} />
            <Route path="/tutor/dashboard" element={<ProtectedRoute><TutorDashboard /></ProtectedRoute>} />
            <Route path="/tutors" element={<TutorMarketplace />} />
            <Route path="/tutor/:profileId" element={<TutorProfile />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
            </div>
          )}
        </Suspense>
        <CookieConsent />
        <MaintenanceGate />
      </Layout>
      {user?.id && !assistantReady && (
        <div className="fixed bottom-4 right-4 z-[60]">
          <button
            type="button"
            className="inline-flex min-h-12 items-center gap-2 rounded-full border border-primary-600 bg-primary-800 px-4 py-3 text-sm font-extrabold text-white shadow-xl shadow-primary-900/20 transition hover:-translate-y-0.5 hover:bg-primary-900"
            onClick={() => setAssistantReady(true)}
            aria-label="Open AliverBiopharm AI Tutor"
          >
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/15 text-white" aria-hidden="true">
              <Icon name="brain" size="lg" />
            </span>
            <span>AI Tutor</span>
          </button>
        </div>
      )}
      {assistantReady && <Suspense fallback={null}><AIAssistant initialOpen /></Suspense>}
    </>
  );
}

export default function App() {
  return (
    <LayoutProvider>
        <ChatProvider>
          <ToastProvider>
          <NotificationProvider>
            <AppRoutes />
          </NotificationProvider>
          </ToastProvider>
        </ChatProvider>
      </LayoutProvider>
  );
}
