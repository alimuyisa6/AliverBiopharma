 /* src/pages/Home.jsx */
import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useLayout } from '../contexts/LayoutContext';
import {
  getPublicStats,
  getSubscriptionPlans,
  subscribeNewsletter,
  requestChat,
  getChatMessages,
  sendChatMessage,
  deleteChatMessage,
  getRecentViews,
  getUnits,
  getRecallDashboard,
  getPastPapers,
  getCurriculumTree,
  getPersonalizedDailyChallenge,
  checkAdminOnline,
  submitMood
} from '../api/cachedClient';
import { getSections } from '../api/sections';
import HomeView from '../features/home/HomeView';
import { useChat } from '../contexts/ChatContext';
import { getCachedStale } from '../utils/cache';

function mapContinueLearning(rawList) {
  if (!Array.isArray(rawList)) return [];
  return rawList.map((item) => {
    // The recent-views endpoint returns note_id (not id/content_id) and does
    // not provide a route. Map its actual response shape to the note reader.
    const noteId = item.note_id ?? item.id ?? item.content_id;
    const route = item.route ?? item.url ?? (
      noteId
        ? `/notes/read?id=${encodeURIComponent(noteId)}&return_to=${encodeURIComponent('/')}`
        : '/resources'
    );

    return {
      id: noteId ?? item.slug ?? item.title,
      type: 'note',
      title: item.title || 'Continue reading',
      description: item.description ?? item.excerpt ?? item.summary ?? '',
      subject: item.subject,
      thumbnail_url: item.thumbnail_url ?? item.cover_image_url ?? null,
      progress_percent: item.progress_percent ?? item.percent ?? 0,
      progress_color: (item.progress_percent ?? 0) >= 80 ? 'emerald' : (item.progress_percent ?? 0) >= 40 ? 'blue' : 'mint',
      progress_label: item.progress_label ?? (item.progress_percent != null ? `${item.progress_percent}% complete` : 'Recently opened'),
      cta_label: 'Continue reading',
      route
    };
  });
}

function mapCurriculumUnits(rawUnits) {
  if (!Array.isArray(rawUnits)) return [];
  return rawUnits.map((unit) => ({
    id: unit.id,
    name: unit.name,
    icon: unit.icon,
    topic_image_url: unit.topic_image_url,
    is_premium: !!unit.is_premium,
    is_hard_topic: !!unit.is_hard_topic,
    quiz_question_count: unit.quiz_question_count ?? 0,
    recall_question_count: unit.recall_question_count ?? 0,
    pdf_count: unit.pdf_count ?? 0,
    progress_percent: unit.progress_percent ?? 0
  }));
}

function mapCanonicalCurriculumTree(rawTree, progressUnits) {
  if (!Array.isArray(rawTree)) return [];

  const progressById = new Map((progressUnits || []).map((unit) => [unit.id, unit]));

  return rawTree.map((node) => {
    const progress = progressById.get(node.id) || {};
    return {
      id: node.id,
      parent_id: node.parent_id || null,
      group_id: node.group_id,
      name: node.name,
      slug: node.slug,
      node_type: node.node_type,
      display_order: node.display_order,
      icon: node.icon,
      is_premium: !!node.is_premium,
      is_hard_topic: !!node.is_hard_topic,
      topic_image_url: node.topic_image_url,
      depth: Number(node.depth ?? 0),
      quiz_question_count: progress.quiz_question_count ?? 0,
      recall_question_count: progress.recall_question_count ?? 0,
      pdf_count: progress.pdf_count ?? 0,
      progress_percent: progress.progress_percent ?? 0
    };
  });
}

function mapDailyRecall(raw) {
  if (!raw) return null;
  const question = raw.today_question ?? raw.question ?? null;
  const score = raw.today_score ?? raw.score ?? null;
  if (!question) return null;
  return {
    question_text: question.question_text ?? question.text,
    meta: raw.meta ?? `TODAY'S RECALL · ${(raw.subject || 'BIOLOGY').toUpperCase()}`,
    score: score ? {
      completed: score.completed ?? score.answered ?? 0,
      total: score.total ?? score.target ?? 10,
      xp_earned: score.xp_earned ?? score.xp ?? 0
    } : null
  };
}

function mapPastPapers(raw) {
  const list = Array.isArray(raw) ? raw : raw?.papers;
  if (!Array.isArray(list)) return [];
  return list.slice(0, 3).map((paper) => ({
    id: paper.id,
    title: paper.title,
    exam_board: paper.exam_board,
    subject: paper.subject,
    year: paper.year,
    paper_type: paper.paper_type,
    paper_type_short: paper.paper_type?.toLowerCase().includes('full') ? 'FP' : (paper.paper_type?.match(/\d/)?.[0] ? `P${paper.paper_type.match(/\d/)[0]}` : '—')
  }));
}

export default function Home() {
  const { user } = useAuth();
  const { level, groups } = useLayout();
  const navigate = useNavigate();
  const { registerChatOpener } = useChat();
  const chatBodyRef = useRef(null);

  const [sections, setSections] = useState({});
  const [publicStats, setPublicStats] = useState(null);
  const [subscriptionPlans, setSubscriptionPlans] = useState([]);
  const [chatRoomId, setChatRoomId] = useState(null);
  const [chatMessages, setChatMessages] = useState([]);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [adminOnline, setAdminOnline] = useState(false);
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterStatus, setNewsletterStatus] = useState(null);
  const [continueLearning, setContinueLearning] = useState([]);
  const [curriculumUnits, setCurriculumUnits] = useState([]);
  const [dailyRecall, setDailyRecall] = useState(null);
  const [pastPapers, setPastPapers] = useState([]);
  const [dailyChallenge, setDailyChallenge] = useState(null);
  const [moodSelected, setMoodSelected] = useState(null);
  const [moodMessage, setMoodMessage] = useState('');
  const [moodSubmitted, setMoodSubmitted] = useState(false);
  const [moodSubmitting, setMoodSubmitting] = useState(false);
  const [newsletterLoading, setNewsletterLoading] = useState(false);
  const [chatRequestLoading, setChatRequestLoading] = useState(false);
  const [chatSending, setChatSending] = useState(false);
  const [chatDeletingId, setChatDeletingId] = useState(null);

  const currentYear = new Date().getFullYear();
  const activeGroupId = user?.profile?.active_group_id || null;

  const activeGroupName = useMemo(() => {
    if (!activeGroupId || !groups?.length) return null;
    const found = groups.find((group) => group.id === activeGroupId);
    return found ? found.name : null;
  }, [activeGroupId, groups]);

  useEffect(() => {
    let cancelled = false;
    if (user && !activeGroupId) {
      setPublicStats(null);
      return () => { cancelled = true; };
    }
    const cachedStats = getCachedStale(`public_stats_v3_${activeGroupId || 'all'}`);
    if (cachedStats) setPublicStats(cachedStats);
    getPublicStats(activeGroupId).then((stats) => {
      if (!cancelled) setPublicStats(stats);
    }).catch(() => {
      if (!cancelled) setPublicStats(null);
    });
    return () => { cancelled = true; };
  }, [activeGroupId, user]);

  useEffect(() => {
    let cancelled = false;
    const cachedPlans = getCachedStale('subscription_plans');
    if (Array.isArray(cachedPlans)) setSubscriptionPlans(cachedPlans);
    getSubscriptionPlans().then((plans) => {
      if (!cancelled) setSubscriptionPlans(Array.isArray(plans) ? plans : []);
    }).catch(() => {
      if (!cancelled) setSubscriptionPlans([]);
    });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!level?.id) {
      setSections({});
      return () => { cancelled = true; };
    }

    // Clear the previous programme's section configuration and guard against
    // late responses when the user switches learning levels.
    setSections({});
    getSections(level.id)
      .then((nextSections) => {
        if (!cancelled) setSections(nextSections && typeof nextSections === 'object' ? nextSections : {});
      })
      .catch(() => {
        if (!cancelled) setSections({});
      });

    return () => { cancelled = true; };
  }, [level?.id]);

  useEffect(() => {
    if (!user || !activeGroupId) {
      setContinueLearning([]);
      setCurriculumUnits([]);
      setDailyRecall(null);
      setPastPapers([]);
      setDailyChallenge(null);
      return;
    }

    let cancelled = false;
    getRecentViews(3)
      .then((recentViews) => {
        if (!cancelled) setContinueLearning(mapContinueLearning(recentViews));
      })
      .catch(() => {
        if (!cancelled) setContinueLearning([]);
      });

    Promise.all([
      getUnits({ group_id: activeGroupId }),
      getCurriculumTree(activeGroupId)
    ]).then(([units, curriculumTree]) => {
      if (cancelled) return;
      const mappedUnits = mapCurriculumUnits(units);
      setCurriculumUnits(mapCanonicalCurriculumTree(curriculumTree, mappedUnits));
    }).catch(() => {
      if (!cancelled) setCurriculumUnits([]);
    });

    getPersonalizedDailyChallenge()
      .then((challengeData) => {
        if (!cancelled) setDailyChallenge(challengeData?.challenge || null);
      })
      .catch(() => {
        if (!cancelled) setDailyChallenge(null);
      });

    const loadSecondaryHomeData = () => {
      getRecallDashboard()
        .then((recall) => {
          if (!cancelled) setDailyRecall(mapDailyRecall(recall));
        })
        .catch(() => {
          if (!cancelled) setDailyRecall(null);
        });

      getPastPapers({ group_id: activeGroupId })
        .then((papers) => {
          if (!cancelled) setPastPapers(mapPastPapers(papers));
        })
        .catch(() => {
          if (!cancelled) setPastPapers([]);
        });
    };

    let idleId;
    let timeoutId;
    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      idleId = window.requestIdleCallback(loadSecondaryHomeData, { timeout: 2000 });
    } else {
      timeoutId = setTimeout(loadSecondaryHomeData, 0);
    }

    return () => {
      cancelled = true;
      if (idleId !== undefined && typeof window !== 'undefined' && 'cancelIdleCallback' in window) {
        window.cancelIdleCallback(idleId);
      }
      clearTimeout(timeoutId);
    };
  }, [user, activeGroupId]);

  const handleNewsletterSubmit = useCallback(async (event) => {
    event.preventDefault();
    if (!newsletterEmail) return;
    setNewsletterLoading(true);
    try {
      await subscribeNewsletter(newsletterEmail);
      setNewsletterStatus({ success: true, message: 'Subscribed!' });
      setNewsletterEmail('');
    } catch (error) {
      setNewsletterStatus({ success: false, message: error.message });
    } finally {
      setNewsletterLoading(false);
    }
  }, [newsletterEmail]);

  const handleRequestChat = useCallback(async () => {
    if (!user) return;
    setChatRequestLoading(true);
    try {
      const [res, online] = await Promise.all([
        requestChat(),
        checkAdminOnline()
      ]);
      setAdminOnline(!!online?.online);
      setChatRoomId(res?.room_id);
      setChatOpen(true);
      if (res?.room_id) {
        const messages = await getChatMessages(res.room_id);
        setChatMessages(Array.isArray(messages) ? messages : []);
      }
    } catch {} finally {
      setChatRequestLoading(false);
    }
  }, [user]);

  useEffect(() => registerChatOpener(handleRequestChat), [registerChatOpener, handleRequestChat]);

  const handleSendChat = useCallback(async () => {
    if (!chatInput.trim() || !chatRoomId) return;
    setChatSending(true);
    try {
      await sendChatMessage(chatRoomId, chatInput);
      setChatInput('');
      const messages = await getChatMessages(chatRoomId);
      setChatMessages(Array.isArray(messages) ? messages : []);
    } catch {} finally {
      setChatSending(false);
    }
  }, [chatInput, chatRoomId]);

  const handleDeleteChatMsg = useCallback(async (messageId) => {
    setChatDeletingId(messageId);
    try {
      await deleteChatMessage(messageId);
      const messages = await getChatMessages(chatRoomId);
      setChatMessages(Array.isArray(messages) ? messages : []);
    } catch {} finally {
      setChatDeletingId(null);
    }
  }, [chatRoomId]);

  const handleMoodSubmit = useCallback(async () => {
    if (!moodSelected || moodSubmitting) return;
    setMoodSubmitting(true);
    try {
      await submitMood(moodSelected, moodMessage);
      setMoodSubmitted(true);
    } catch {
      setMoodSubmitted(false);
    } finally {
      setMoodSubmitting(false);
    }
  }, [moodSelected, moodMessage, moodSubmitting]);

  const handleSwitchScope = useCallback(() => navigate('/settings/scope'), [navigate]);
  const handleRevealRecall = useCallback(() => navigate('/recall?reveal=1'), [navigate]);
  const handleStartRecall = useCallback(() => navigate('/recall'), [navigate]);

  return (
    <HomeView
      sections={sections}
      user={user}
      navigate={navigate}
      activeLevelName={level?.display_name || user?.profile?.track || ''}
      activeLevelId={level?.id || null}
      activeGroupName={activeGroupName}
      activeGroupId={activeGroupId}
      publicStats={publicStats}
      subscriptionPlans={subscriptionPlans}
      chatRoomId={chatRoomId}
      chatMessages={chatMessages}
      chatOpen={chatOpen}
      chatInput={chatInput}
      adminOnline={adminOnline}
      newsletterEmail={newsletterEmail}
      newsletterStatus={newsletterStatus}
      newsletterLoading={newsletterLoading}
      chatRequestLoading={chatRequestLoading}
      chatSending={chatSending}
      chatDeletingId={chatDeletingId}
      currentYear={currentYear}
      handleNewsletterSubmit={handleNewsletterSubmit}
      requestChatRoom={handleRequestChat}
      sendChat={handleSendChat}
      deleteChatMsg={handleDeleteChatMsg}
      setChatOpen={setChatOpen}
      setChatInput={setChatInput}
      setNewsletterEmail={setNewsletterEmail}
      chatBodyRef={chatBodyRef}
      continueLearning={continueLearning}
      curriculumUnits={curriculumUnits}
      dailyRecall={dailyRecall}
      onSwitchScope={handleSwitchScope}
      onRevealRecall={handleRevealRecall}
      onStartRecall={handleStartRecall}
      pastPapers={pastPapers}
      dailyChallenge={dailyChallenge}
      moodSelected={moodSelected}
      moodMessage={moodMessage}
      moodSubmitted={moodSubmitted}
      moodSubmitting={moodSubmitting}
      onMoodSelect={(mood) => { setMoodSelected(mood); setMoodSubmitted(false); }}
      onMoodMessageChange={setMoodMessage}
      onMoodSubmit={handleMoodSubmit}
      onOpenChallenge={() => navigate('/challenges')}
    />
  );
}
