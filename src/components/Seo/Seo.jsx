import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useLayout } from '../../contexts/LayoutContext';

const PAGE_METADATA = [
  { match: /^\/onboarding\/services(?:\/|$)/, title: 'Choose your services', description: 'Choose the AliverBiopharm services you want to use.' },
  { match: /^\/onboarding\/learn(?:\/|$)/, title: 'Choose your learning programme', description: 'Select your level, class or programme so we can show the right learning materials.' },
  { match: /^\/onboarding(?:\/|$)/, title: 'Set up your account', description: 'Create your AliverBiopharm account and choose how you want to use the platform.' },
  { match: /^\/referrals\/how-it-works(?:\/|$)/, title: 'How referrals work', description: 'See how the AliverBiopharm referral programme works and how rewards are earned.' },
  { match: /^\/referrals\/activity(?:\/|$)/, title: 'Your referral activity', description: 'Review your referrals, progress and available rewards.' },
  { match: /^\/tutor\/apply(?:\/|$)/, title: 'Apply to become a tutor', description: 'Share your experience and apply to support learners as an AliverBiopharm tutor.' },
  { match: /^\/tutor\/dashboard(?:\/|$)/, title: 'Tutor dashboard', description: 'Manage your tutor profile, availability and learner activity.' },
  { match: /^\/tutor\/[^/]+(?:\/|$)/, title: 'Tutor profile', description: 'View a tutor’s subjects, experience and teaching details.' },
  { match: /^\/learning\/explanation(?:\/|$)/, title: 'Lesson explanation', description: 'Work through a clear explanation of the lesson you are studying.' },
  { match: /^\/notes\/read(?:\/|$)/, title: 'Reading a study note', description: 'Read your study note and follow its linked revision and practice activities.' },
  { match: /^\/quiz\/review(?:\/|$)/, title: 'Review your answers', description: 'Review your answers, check explanations and see what to revisit.' },
  { match: /^\/quiz\/attempt(?:\/|$)/, title: 'Quiz results', description: 'Review your quiz result and see which topics need more practice.' },
  { match: /^\/terms(?:\/|$)/, title: 'Terms of service', description: 'Read the terms that apply when you use AliverBiopharm.' },
  { match: /^\/privacy(?:\/|$)/, title: 'Privacy policy', description: 'Find out how AliverBiopharm handles and protects your information.' },
  { match: /^\/advertise\/create(?:\/|$)/, title: 'Create an advert', description: 'Prepare an advert for review and publication on AliverBiopharm.' },
  { match: /^\/advertise\/payment(?:\/|$)/, title: 'Complete advert payment', description: 'Review and complete payment for your advertising campaign.' },
  { match: /^\/$/, title: 'Learn biology and pharmacy', description: 'Clear study notes, revision tools and exam practice for biology and pharmacy learners.' },
  { match: /^\/resources/, title: 'Learning resources', description: 'Find study notes, flashcards, question banks, past papers and reference materials for your course.' },
  { match: /^\/notes(?:\/|$)/, title: 'Study notes', description: 'Read clear, curriculum-linked notes and build your understanding one topic at a time.' },
  { match: /^\/pdfs(?:\/|$)/, title: 'PDF library', description: 'Browse useful PDF documents and reference materials linked to your curriculum.' },
  { match: /^\/flashcards(?:\/|$)/, title: 'Flashcards', description: 'Review important terms, facts and ideas with focused flashcard practice.' },
  { match: /^\/recall(?:\/|$)/, title: 'Recall practice', description: 'Strengthen your memory by recalling key ideas before you look at your notes.' },
  { match: /^\/question-bank(?:\/|$)/, title: 'Question bank', description: 'Practise curriculum-based questions and learn from clear answer explanations.' },
  { match: /^\/quiz(?:\/|$)/, title: 'Quiz practice', description: 'Check what you know with questions based on the topics you are studying.' },
  { match: /^\/past-papers(?:\/|$)/, title: 'Past papers', description: 'Prepare for exams with papers linked to your class, course or topic.' },
  { match: /^\/glossary(?:\/|$)/, title: 'Biology and pharmacy glossary', description: 'Look up important scientific terms and understand what they mean.' },
  { match: /^\/curriculum(?:\/|$)/, title: 'Your learning pathway', description: 'Work through your curriculum, explore each topic and open its available learning materials.' },
  { match: /^\/dashboard(?:\/|$)/, title: 'Your learning dashboard', description: 'Pick up your studies, follow your learning pathway and see what is ready next.' },
  { match: /^\/profile(?:\/|$)/, title: 'Your profile', description: 'Manage your account details and learning preferences.' },
  { match: /^\/career-hub(?:\/|$)/, title: 'Career Hub', description: 'Explore science and healthcare opportunities and manage your career profile.' },
  { match: /^\/tutors?(?:\/|$)/, title: 'Find a tutor', description: 'Explore tutor profiles and find support for the subjects you are studying.' },
  { match: /^\/classroom(?:\/|$)/, title: 'Virtual classroom', description: 'Join learning sessions and connect with tutors and other learners.' },
  { match: /^\/challenges(?:\/|$)/, title: 'Study challenges', description: 'Keep your revision active with focused learning challenges.' },
  { match: /^\/clinical-simulations(?:\/|$)/, title: 'Clinical simulations', description: 'Work through practical clinical scenarios and strengthen your decision-making.' },
  { match: /^\/advertise(?:\/|$)/, title: 'Advertise with AliverBiopharm', description: 'Reach learners and professionals through advertising on AliverBiopharm.' },
  { match: /^\/about(?:\/|$)/, title: 'About AliverBiopharm', description: 'Learn about AliverBiopharm and how we support biology and pharmacy education.' },
  { match: /^\/contact(?:\/|$)/, title: 'Contact us', description: 'Get in touch with the AliverBiopharm team.' },
  { match: /^\/faq(?:\/|$)/, title: 'Frequently asked questions', description: 'Find answers to common questions about learning and using AliverBiopharm.' },
  { match: /^\/blog(?:\/|$)/, title: 'Learning articles', description: 'Read useful articles, ideas and updates from AliverBiopharm.' },
  { match: /^\/community(?:\/|$)/, title: 'Learner community', description: 'Connect with other learners and take part in the AliverBiopharm community.' },
  { match: /^\/donate(?:\/|$)/, title: 'Support AliverBiopharm', description: 'Help us make quality biology and pharmacy learning more accessible.' },
  { match: /^\/(?:login|register)(?:\/|$)/, title: 'Your AliverBiopharm account', description: 'Sign in or create an account to continue learning with AliverBiopharm.' }
];

const SITE_ORIGIN = 'https://aliver-biopharma.vercel.app';

const PRIVATE_ROUTE = /^\/(?:dashboard|profile|onboarding|login|register|learning|notes|pdfs|flashcards|recall|question-bank|quiz|past-papers|glossary|curriculum|career-hub|classroom|challenges|clinical-simulations|referrals|community|c|tutor\/(?:dashboard|apply)|advertise\/(?:create|payment))(?:\/|$)|^\/resources\/(?!preview(?:\/|$))[^/]+(?:\/|$)/;

export default function Seo() {
  const { platform, siteName, level } = useLayout();
  const location = useLocation();

  useEffect(() => {
    const siteTitle = platform?.site_name || siteName || 'AliverBiopharm';
    const page = PAGE_METADATA.find((entry) => entry.match.test(location.pathname));
    const title = page ? `${page.title} | ${siteTitle}` : siteTitle;
    const description = page?.description || platform?.description || 'Study biology and pharmacy with clear notes, useful revision tools and exam practice.';
    const canonicalPath = location.pathname === '/'
      ? '/'
      : location.pathname.replace(/\/+$/, '') || '/';
    const canonicalUrl = `${SITE_ORIGIN}${canonicalPath}`;
    const image = platform?.og_image_url || `${SITE_ORIGIN}/images/logo.svg`;

    document.title = title;

    const setMeta = (name, content) => {
      let element = document.querySelector(`meta[name="${name}"]`);
      if (!element) {
        element = document.createElement('meta');
        element.setAttribute('name', name);
        document.head.appendChild(element);
      }
      element.setAttribute('content', content || '');
    };

    const setProperty = (property, content) => {
      let element = document.querySelector(`meta[property="${property}"]`);
      if (!element) {
        element = document.createElement('meta');
        element.setAttribute('property', property);
        document.head.appendChild(element);
      }
      element.setAttribute('content', content || '');
    };

    let canonical = document.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      document.head.appendChild(canonical);
    }
    canonical.setAttribute('href', canonicalUrl);

    setMeta('description', description);
    setMeta('keywords', platform?.keywords || '');
    setMeta('robots', PRIVATE_ROUTE.test(location.pathname)
      ? 'noindex, nofollow'
      : 'index, follow, max-image-preview:large');
    setProperty('og:title', title);
    setProperty('og:description', description);
    setProperty('og:image', image);
    setProperty('og:url', canonicalUrl);
    setProperty('og:site_name', siteTitle);
    setProperty('og:type', 'website');
    setMeta('twitter:card', 'summary_large_image');
    setMeta('twitter:title', title);
    setMeta('twitter:description', description);
    setMeta('twitter:image', image);

    const favicon = document.querySelector('link[rel="icon"]');
    if (favicon && platform?.favicon_url) favicon.href = platform.favicon_url;
  }, [platform, siteName, level, location.pathname]);

  return null;
}
