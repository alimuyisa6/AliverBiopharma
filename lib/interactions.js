 /* lib/interactions.js */
import { supabase, getPlatformStats, getPlatformLeaderboard, recordPlatformActivity, computeRankTitle, computeXpProgress, computeRecallLevel, getCached, setCached, getDistributedCache, setDistributedCache } from './core.js';
import {
  parseAndValidateBody,
  requireAuth,
  requireAdmin,
  SecurityError
} from './security-middleware.js';
import { createNotification } from './notifications.js';
import { getUserCurriculumScope } from './curriculum.js';
import { getOrCreateDailyChallenge, completeDailyChallenge } from './challenge-engine.js';

const APP_TIME_ZONE = 'Africa/Kampala';

function getKampalaDate() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
}

function getWeekStart(dateString) {
  const date = new Date(`${dateString}T00:00:00Z`);
  const day = date.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  date.setUTCDate(date.getUTCDate() + diff);
  return date.toISOString().slice(0, 10);
}


export async function handler(req, res, path, ctx) {
  if (req.method === 'GET') {
    return handleGet(path, req, res, ctx);
  }

  if (req.method === 'POST') {
    requireAuth(ctx);

    const body = await parseAndValidateBody(req);
    return handlePost(path, body, req, res, ctx);
  }

  throw new SecurityError('Method not allowed', 405);
}

async function handleGet(path, req, res, ctx) {
  switch (path) {
    case 'reactions':
      return getReactions(req, res, ctx);
    case 'comments':
      return getComments(req, res, ctx);
    case 'summary':
      return getSummary(req, res, ctx);
    case 'my_bookmarks':
      requireAuth(ctx);
      return getMyBookmarks(req, res, ctx);
    case 'get_public_stats':
      return getPublicStats(req, res);
    case 'platform-stats':
      return getGlobalPlatformStats(req, res);
    case 'leaderboard':
      return getLeaderboard(req, res, ctx);
    case 'get_user_streak':
      requireAuth(ctx);
      return getUserStreak(req, res, ctx);
    case 'get_user_achievements':
      requireAuth(ctx);
      return getUserAchievements(req, res, ctx);
    case 'dashboard':
      requireAuth(ctx);
      return getUserDashboard(req, res, ctx);
    case 'daily-challenge':
      requireAuth(ctx);
      return getPersonalizedDailyChallenge(req, res, ctx);
    case 'personalized-daily-challenge':
      requireAuth(ctx);
      return getPersonalizedDailyChallenge(req, res, ctx);
    case 'weekly-challenge':
      requireAuth(ctx);
      return getWeeklyChallengeStatus(req, res, ctx);
    case 'weak-areas':
      requireAuth(ctx);
      return getWeakAreas(req, res, ctx);
    case 'learning-paths':
      return getLearningPaths(req, res, ctx);
    case 'personal-records':
      requireAuth(ctx);
      return getPersonalRecords(req, res, ctx);
    case 'continue-reading':
      requireAuth(ctx);
      return getContinueReading(req, res, ctx);
    case 'get_recent_views':
      requireAuth(ctx);
      return getRecentViews(req, res, ctx);
    default:
      throw new SecurityError('Invalid action', 400);
  }
}

async function handlePost(path, body, req, res, ctx) {
  switch (path) {
    case 'toggle_reaction':
      return toggleReaction(body, res, ctx);
    case 'submit_helpful':
      return submitHelpful(body, res, ctx);
    case 'add_comment':
      return addComment(body, res, ctx);
    case 'edit_comment':
      return editComment(body, res, ctx);
    case 'delete_comment':
      return deleteComment(body, res, ctx);
    case 'flag_comment':
      return flagComment(body, res, ctx);
    case 'pin_comment':
      requireAdmin(ctx);
      return pinComment(body, res, ctx);
    case 'hide_comment':
      requireAdmin(ctx);
      return hideComment(body, res, ctx);
    case 'toggle_favorite':
      return toggleFavorite(body, res, ctx);
    case 'record_view':
      return recordView(body, res, ctx);
    case 'record_download':
      return recordDownload(body, res, ctx);
    case 'record_daily_visit':
      return recordDailyVisit(body, res, ctx);
    case 'submit_rating':
      return submitRating(body, res, ctx);
    case 'track_event':
      return trackEvent(body, res, ctx);
    case 'complete-personalized-daily-challenge':
      return completePersonalizedDailyChallenge(body, res, ctx);
    case 'submit-weekly-challenge':
      return submitWeeklyChallenge(body, res, ctx);
    default:
      throw new SecurityError('Invalid action', 400);
  }
}

const publicStatsInFlight = new Map();

async function getPublicStats(req, res) {
  const groupId = req.query?.group_id ? String(req.query.group_id) : null;
  const cacheKey = `public:platform-stats:v3:${groupId || 'all'}`;
  const local = getCached(cacheKey);
  if (local) return res.status(200).json(local);

  const remote = await getDistributedCache(cacheKey);
  if (remote) {
    try {
      const parsed = typeof remote === 'string' ? JSON.parse(remote) : remote;
      if (parsed && typeof parsed === 'object') {
        setCached(cacheKey, parsed, 300000);
        return res.status(200).json(parsed);
      }
    } catch {}
  }

  let pending = publicStatsInFlight.get(cacheKey);
  if (!pending) {
    pending = buildPublicStats(groupId).then((stats) => {
      setCached(cacheKey, stats, 300000);
      setDistributedCache(cacheKey, stats, 300).catch(() => {});
      return stats;
    }).finally(() => {
      publicStatsInFlight.delete(cacheKey);
    });
    publicStatsInFlight.set(cacheKey, pending);
  }

  const stats = await pending;
  return res.status(200).json(stats);
}

async function buildPublicStats(groupId) {
  const { data: units, error: unitsError } = await supabase
    .from('curriculum_units')
    .select('id, name, group_id')
    .match(groupId ? { group_id: groupId } : {})
    .limit(10000);
  if (unitsError) throw unitsError;

  const unitIds = (units || []).map((unit) => unit.id);
  const hasScope = Boolean(groupId);
  const unitQuery = (query) => hasScope
    ? (unitIds.length ? query.in('unit_id', unitIds) : null)
    : query;

  const now = Date.now();
  const activeSince = new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString();

  const notesQuery = supabase.from('notes').select('id, unit_id', { count: 'exact' }).eq('is_active', true);
  const pdfQuery = supabase.from('pdf_resources').select('id, unit_id', { count: 'exact' }).eq('is_active', true);
  const papersQuery = supabase.from('past_papers').select('id, unit_id', { count: 'exact' }).eq('is_active', true);
  const recallQuestionsQuery = supabase.from('recall_questions_bank').select('id, unit_id', { count: 'exact', head: true }).eq('is_active', true);
  const quizAttemptsQuery = supabase.from('quiz_attempts').select('id, user_id, unit_id, passed, created_at').not('submitted_at', 'is', null).limit(10000);
  const recallSessionsQuery = supabase.from('recall_sessions').select('user_id, unit_id, is_active, created_at, group_id, user_answers, completed_at').limit(10000);

  const scopedNotes = unitQuery(notesQuery);
  const scopedPdfs = unitQuery(pdfQuery);
  const scopedPapers = unitQuery(papersQuery);
  const scopedRecallQuestions = unitQuery(recallQuestionsQuery);
  const scopedQuizAttempts = unitQuery(quizAttemptsQuery);
  const scopedRecallSessions = unitQuery(recallSessionsQuery);

  const results = await Promise.all([
    scopedNotes || Promise.resolve({ data: [], count: 0 }),
    scopedPdfs || Promise.resolve({ data: [], count: 0 }),
    scopedPapers || Promise.resolve({ data: [], count: 0 }),
    scopedRecallQuestions || Promise.resolve({ count: 0 }),
    scopedQuizAttempts || Promise.resolve({ data: [] }),
    scopedRecallSessions || Promise.resolve({ data: [] }),
    hasScope ? Promise.resolve({ count: null }) : supabase.from('user_profiles').select('user_id', { count: 'exact', head: true })
  ]);

  const [notesRes, pdfRes, papersRes, recallQuestionsRes, quizRes, recallRes, usersRes] = results;
  const notes = notesRes.data || [];
  const pdfs = pdfRes.data || [];
  const papers = papersRes.data || [];
  const unitNames = new Map((units || []).map((unit) => [unit.id, unit.name]));
  const downloadableIds = [...new Set([...notes, ...pdfs, ...papers].map((item) => item.id).filter(Boolean))];

  let downloads = [];
  if (downloadableIds.length) {
    const { data } = await supabase
      .from('user_interactions')
      .select('user_id, resource_id, created_at')
      .eq('interaction_type', 'download')
      .in('resource_id', downloadableIds)
      .limit(10000);
    downloads = data || [];
  }

  const quizAttempts = (quizRes.data || []).filter((row) => !hasScope || unitIds.includes(row.unit_id));
  const recallSessions = (recallRes.data || []).filter((row) => {
    if (!hasScope) return true;
    return unitIds.includes(row.unit_id) || String(row.group_id || '') === groupId;
  });
  const uniqueUsers = (rows) => new Set(rows.map((row) => row.user_id).filter(Boolean)).size;
  const quizPasses = quizAttempts.filter((row) => row.passed === true).length;
  const quizFailures = quizAttempts.filter((row) => row.passed === false).length;
  const activeQuizAttempts = quizAttempts.filter((row) => row.created_at && row.created_at >= activeSince);
  const activeRecallSessions = recallSessions.filter((row) => row.created_at && row.created_at >= activeSince);
  let scopedMostFailed = [];
  let scopedMostPassed = [];
  if (hasScope && unitIds.length) {
    const scopedAttemptIds = quizAttempts.map((row) => row.id).filter(Boolean);
    const [scopedAnswersRes, scopedDecksRes] = await Promise.all([
      scopedAttemptIds.length
        ? supabase.from('quiz_attempt_answers').select('attempt_id, question_id, correct').in('attempt_id', scopedAttemptIds).limit(50000)
        : Promise.resolve({ data: [] }),
      supabase.from('flashcard_decks').select('id, title, unit_id').eq('is_active', true).in('unit_id', unitIds).limit(10000)
    ]);
    const scopedAnswers = scopedAnswersRes.data || [];
    const scopedQuestionIds = [...new Set(scopedAnswers.map((row) => row.question_id).filter(Boolean))];
    const scopedDecks = scopedDecksRes.data || [];
    const scopedDeckIds = scopedDecks.map((deck) => deck.id).filter(Boolean);
    const [scopedQuestionsRes, scopedFlashcardsRes] = await Promise.all([
      scopedQuestionIds.length
        ? supabase.from('quiz_questions').select('id, concept_name, subtopic, batch_name').in('id', scopedQuestionIds).limit(50000)
        : Promise.resolve({ data: [] }),
      scopedDeckIds.length
        ? supabase.from('user_flashcard_sessions').select('deck_id, cards_correct').in('deck_id', scopedDeckIds).not('completed_at', 'is', null).limit(10000)
        : Promise.resolve({ data: [] })
    ]);
    const questionNames = new Map((scopedQuestionsRes.data || []).map((question) => [
      String(question.id),
      String(question.concept_name || question.subtopic || question.batch_name || '').trim()
    ]));
    const quizPerformance = new Map();
    for (const answer of scopedAnswers) {
      const name = questionNames.get(String(answer.question_id));
      if (!name) continue;
      const item = quizPerformance.get(name) || { key: `quiz:${name}`, name, type: 'Quiz', passed: 0, failed: 0 };
      if (answer.correct === true) item.passed += 1;
      if (answer.correct === false) item.failed += 1;
      quizPerformance.set(name, item);
    }
    const deckTitles = new Map(scopedDecks.map((deck) => [deck.id, deck.title]));
    const flashcardPerformance = new Map();
    for (const session of scopedFlashcardsRes.data || []) {
      const title = deckTitles.get(session.deck_id);
      const correctCards = Array.isArray(session.cards_correct) ? session.cards_correct.length : 0;
      if (!title || !correctCards) continue;
      const item = flashcardPerformance.get(session.deck_id) || { key: `flashcards:${session.deck_id}`, name: title, type: 'Flashcards', passed: 0 };
      item.passed += correctCards;
      flashcardPerformance.set(session.deck_id, item);
    }
    const scopedRecallAnswers = recallSessions
      .filter((session) => session.completed_at)
      .flatMap((session) => Array.isArray(session.user_answers) ? session.user_answers : []);
    const scopedRecallQuestionIds = [...new Set(scopedRecallAnswers.map((answer) => answer.question_id).filter(Boolean))];
    const scopedRecallQuestionsRes = scopedRecallQuestionIds.length
      ? await supabase.from('recall_questions_bank').select('id, question_text').in('id', scopedRecallQuestionIds).limit(50000)
      : { data: [] };
    const recallNames = new Map((scopedRecallQuestionsRes.data || []).map((question) => [String(question.id), String(question.question_text || '').trim()]));
    const recallPerformance = new Map();
    for (const answer of scopedRecallAnswers) {
      const name = recallNames.get(String(answer.question_id));
      if (!name) continue;
      const item = recallPerformance.get(String(answer.question_id)) || { key: `recall:${answer.question_id}`, name, type: 'Active Recall', passed: 0, failed: 0 };
      if (answer.strength === 'excellent' || answer.strength === 'strong') item.passed += 1;
      if (answer.strength === 'developing') item.failed += 1;
      recallPerformance.set(String(answer.question_id), item);
    }
    scopedMostFailed = [
      ...[...quizPerformance.values()].filter((item) => item.failed > 0),
      ...[...recallPerformance.values()].filter((item) => item.failed > 0)
    ].sort((a, b) => b.failed - a.failed).slice(0, 5)
      .map(({ key, name, failed, type }) => ({ key, name, count: failed, type }));
    scopedMostPassed = [
      ...[...quizPerformance.values()].filter((item) => item.passed > 0),
      ...[...flashcardPerformance.values()],
      ...[...recallPerformance.values()].filter((item) => item.passed > 0)
    ].sort((a, b) => b.passed - a.passed).slice(0, 5)
      .map(({ key, name, passed, type }) => ({ key, name, count: passed, type }));
  }
  if (hasScope) {
    return {
      scope: 'group',
      resources_count: (notesRes.count || 0) + (pdfsRes.count || 0) + (papersRes.count || 0),
      downloadable_count: downloadableIds.length,
      downloads_count: downloads.length,
      recall_questions: recallQuestionsRes.count || 0,
      recall_users: uniqueUsers(recallSessions),
      recall_active_users: uniqueUsers(activeRecallSessions),
      quiz_users: uniqueUsers(quizAttempts),
      quiz_active_users: uniqueUsers(activeQuizAttempts),
      quiz_passes: quizPasses,
      quiz_failures: quizFailures,
      most_failed: scopedMostFailed,
      most_passed: scopedMostPassed,
      users_count: null
    };
  }
  // Rankings are global across every learning level and use named content
  // from Quiz, Flashcards and Active Recall.
  const [allAttemptsRes, flashcardSessionsRes, decksRes, recallSessionsRes] = await Promise.all([
    supabase.from('quiz_attempts')
      .select('id')
      .not('submitted_at', 'is', null)
      .limit(10000),
    supabase.from('user_flashcard_sessions')
      .select('deck_id, cards_correct')
      .not('completed_at', 'is', null)
      .limit(10000),
    supabase.from('flashcard_decks')
      .select('id, title')
      .eq('is_active', true)
      .limit(10000),
    supabase.from('recall_sessions')
      .select('user_answers')
      .not('completed_at', 'is', null)
      .limit(10000)
  ]);

  const attemptIds = (allAttemptsRes.data || []).map((row) => row.id).filter(Boolean);
  const { data: answerRows } = attemptIds.length
    ? await supabase.from('quiz_attempt_answers')
        .select('question_id, correct')
        .in('attempt_id', attemptIds)
        .limit(50000)
    : { data: [] };

  const quizQuestionIds = [...new Set((answerRows || []).map((row) => row.question_id).filter(Boolean))];
  const { data: quizQuestionRows } = quizQuestionIds.length
    ? await supabase.from('quiz_questions')
        .select('id, concept_name, subtopic, batch_name')
        .in('id', quizQuestionIds)
        .limit(50000)
    : { data: [] };

  const quizQuestionNames = new Map((quizQuestionRows || []).map((question) => [
    String(question.id),
    String(question.concept_name || question.subtopic || question.batch_name || '').trim()
  ]));
  const quizPerformance = new Map();

  for (const answer of answerRows || []) {
    const name = quizQuestionNames.get(String(answer.question_id));
    if (!name) continue;
    const item = quizPerformance.get(name) || { key: `quiz:${name}`, name, type: 'Quiz', passed: 0, failed: 0 };
    if (answer.correct === true) item.passed += 1;
    if (answer.correct === false) item.failed += 1;
    quizPerformance.set(name, item);
  }

  const deckTitleMap = new Map((decksRes.data || []).map((deck) => [deck.id, deck.title]));
  const flashcardPerformance = new Map();

  for (const session of flashcardSessionsRes.data || []) {
    const title = deckTitleMap.get(session.deck_id);
    if (!title) continue;
    const correctCards = Array.isArray(session.cards_correct) ? session.cards_correct.length : 0;
    if (!correctCards) continue;
    const item = flashcardPerformance.get(session.deck_id) || {
      key: `flashcards:${session.deck_id}`,
      name: title,
      type: 'Flashcards',
      passed: 0
    };
    item.passed += correctCards;
    flashcardPerformance.set(session.deck_id, item);
  }

  const recallAnswers = (recallSessionsRes.data || []).flatMap((session) =>
    Array.isArray(session.user_answers) ? session.user_answers : []
  );
  const recallQuestionIds = [...new Set(recallAnswers.map((answer) => answer.question_id).filter(Boolean))];
  const { data: recallQuestionRows } = recallQuestionIds.length
    ? await supabase.from('recall_questions_bank')
        .select('id, question_text')
        .in('id', recallQuestionIds)
        .limit(50000)
    : { data: [] };

  const recallQuestionNames = new Map((recallQuestionRows || []).map((question) => [
    String(question.id),
    String(question.question_text || '').trim()
  ]));
  const recallPerformance = new Map();

  for (const answer of recallAnswers) {
    const name = recallQuestionNames.get(String(answer.question_id));
    if (!name) continue;
    const item = recallPerformance.get(String(answer.question_id)) || {
      key: `recall:${answer.question_id}`,
      name,
      type: 'Active Recall',
      passed: 0,
      failed: 0
    };
    if (answer.strength === 'excellent' || answer.strength === 'strong') item.passed += 1;
    if (answer.strength === 'developing') item.failed += 1;
    recallPerformance.set(String(answer.question_id), item);
  }

  const mostFailed = [
    ...[...quizPerformance.values()].filter((item) => item.failed > 0),
    ...[...recallPerformance.values()].filter((item) => item.failed > 0)
  ]
    .sort((a, b) => b.failed - a.failed)
    .slice(0, 5)
    .map(({ key, name, failed, type }) => ({ key, name, count: failed, type }));

  const mostPassed = [
    ...[...quizPerformance.values()].filter((item) => item.passed > 0),
    ...[...flashcardPerformance.values()],
    ...[...recallPerformance.values()].filter((item) => item.passed > 0)
  ]
    .sort((a, b) => b.passed - a.passed)
    .slice(0, 5)
    .map(({ key, name, type, passed }) => ({ key, name, count: passed, type }));

  return {
    scope: groupId ? 'group' : 'all',
    resources_count: (notesRes.count || 0) + (pdfRes.count || 0) + (papersRes.count || 0),
    downloadable_count: downloadableIds.length,
    downloads_count: downloads.length,
    recall_questions: recallQuestionsRes.count || 0,
    recall_users: uniqueUsers(recallSessions),
    recall_active_users: uniqueUsers(activeRecallSessions),
    quiz_users: uniqueUsers(quizAttempts),
    quiz_active_users: uniqueUsers(activeQuizAttempts),
    quiz_passes: quizPasses,
    quiz_failures: quizFailures,
    most_failed: hasScope ? [] : mostFailed,
    most_passed: hasScope ? [] : mostPassed,
    users_count: usersRes.count || 0
  };
}

async function getGlobalPlatformStats(req, res) {
  const { data } = await supabase
    .from('platform_stats')
    .select('*')
    .eq('id', 1)
    .maybeSingle();

  return res.status(200).json(data || {
    total_questions: 0,
    total_topics: 0,
    total_learners: 0,
    average_pass_rate: 0
  });
}

async function getLeaderboard(req, res, ctx) {
  const scope = ctx.authenticated ? await getUserCurriculumScope(ctx.userId) : null;
  const { limit } = req.query;
  const entries = await getPlatformLeaderboard(scope?.active_level_id || null, limit || 20);

  return res.status(200).json(entries);
}

async function getUserStreak(req, res, ctx) {
  const platform = await getPlatformStats(ctx.userId);

  return res.status(200).json({
    count: platform.current_streak || 0
  });
}

async function getUserAchievements(req, res, ctx) {
  const { data } = await supabase
    .from('user_achievements')
    .select('achievement_id, earned_at')
    .eq('user_id', ctx.userId);

  return res.status(200).json(data || []);
}

async function getUserDashboard(req, res, ctx) {
  const dashboardModule = await import('./dashboard.js');

  return dashboardModule.handler(req, res, 'summary', ctx);
}

async function getWeeklyChallengeStatus(req, res, ctx) {
  const scope = await getUserCurriculumScope(ctx.userId);
  const levelId = scope?.active_level_id;

  if (!levelId) {
    return res.status(200).json({
      available: false,
      challenge: null,
      progress: null
    });
  }

  const today = getKampalaDate();
  const weekStart = getWeekStart(today);

  const { data: section, error: sectionError } = await supabase
    .from('platform_sections')
    .select('id, content')
    .eq('level_id', levelId)
    .eq('section_key', 'weekly_challenge')
    .eq('is_active', true)
    .maybeSingle();

  if (sectionError) throw sectionError;

  const challenge = section?.content;
  if (!section || !challenge?.question || !Array.isArray(challenge.options)) {
    return res.status(200).json({
      available: false,
      challenge: null,
      progress: null,
      week_start: weekStart
    });
  }

  const { data: attempt, error: attemptError } = await supabase
    .from('user_weekly_challenge_attempts')
    .select('selected_option, correct, explanation, created_at')
    .eq('user_id', ctx.userId)
    .eq('week_start', weekStart)
    .eq('level_id', levelId)
    .maybeSingle();

  if (attemptError) throw attemptError;

  return res.status(200).json({
    available: true,
    challenge: {
      question: challenge.question,
      options: challenge.options,
      explanation: attempt ? attempt.explanation : null
    },
    progress: attempt
      ? {
          answered: true,
          selected_option: attempt.selected_option,
          correct: attempt.correct === true,
          explanation: attempt.explanation || challenge.explanation || '',
          submitted_at: attempt.created_at
        }
      : {
          answered: false,
          selected_option: null,
          correct: null,
          explanation: null,
          submitted_at: null
        },
    week_start: weekStart
  });
}

async function submitWeeklyChallenge(body, res, ctx) {
  const scope = await getUserCurriculumScope(ctx.userId);
  const levelId = scope?.active_level_id;
  if (!levelId) {
    throw new SecurityError('Select a learning level before answering the weekly challenge', 400);
  }

  const today = getKampalaDate();
  const weekStart = getWeekStart(today);
  if (body.week_start && body.week_start !== weekStart) {
    throw new SecurityError('This weekly challenge has expired. Reload the current challenge.', 409);
  }

  const selectedOption = Number(body.selected_option);
  if (!Number.isInteger(selectedOption) || selectedOption < 0 || selectedOption > 3) {
    throw new SecurityError('selected_option must be an option index from 0 to 3', 400);
  }

  const { data: section, error: sectionError } = await supabase
    .from('platform_sections')
    .select('id, content')
    .eq('level_id', levelId)
    .eq('section_key', 'weekly_challenge')
    .eq('is_active', true)
    .maybeSingle();

  if (sectionError) throw sectionError;
  const challenge = section?.content;
  if (!section || !challenge?.question || !Array.isArray(challenge.options) || challenge.options.length !== 4) {
    throw new SecurityError('No valid weekly challenge is available for your learning level', 404);
  }

  const { data: existing, error: existingError } = await supabase
    .from('user_weekly_challenge_attempts')
    .select('selected_option, correct, explanation, created_at')
    .eq('user_id', ctx.userId)
    .eq('week_start', weekStart)
    .eq('level_id', levelId)
    .maybeSingle();

  if (existingError) throw existingError;
  if (existing) {
    return res.status(200).json({
      success: true,
      already_answered: true,
      correct: existing.correct === true,
      selected_option: existing.selected_option,
      explanation: existing.explanation || challenge.explanation || '',
      submitted_at: existing.created_at
    });
  }

  const correctIndex = Number(challenge.correct_index);
  if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= challenge.options.length) {
    throw new SecurityError('Weekly challenge answer key is not configured correctly', 503);
  }

  const isCorrect = selectedOption === correctIndex;
  const explanation = String(challenge.explanation || '');
  const { data: attempt, error: insertError } = await supabase
    .from('user_weekly_challenge_attempts')
    .insert({
      user_id: ctx.userId,
      week_start: weekStart,
      level_id: levelId,
      section_id: section.id,
      selected_option: selectedOption,
      correct: isCorrect,
      explanation
    })
    .select('selected_option, correct, explanation, created_at')
    .single();

  if (insertError) {
    // A concurrent second submission can win the unique user/week constraint.
    if (insertError.code === '23505') {
      const { data: racedAttempt, error: racedError } = await supabase
        .from('user_weekly_challenge_attempts')
        .select('selected_option, correct, explanation, created_at')
        .eq('user_id', ctx.userId)
        .eq('week_start', weekStart)
        .eq('level_id', levelId)
        .maybeSingle();
      if (racedError) throw racedError;
      if (racedAttempt) {
        return res.status(200).json({
          success: true,
          already_answered: true,
          correct: racedAttempt.correct === true,
          selected_option: racedAttempt.selected_option,
          explanation: racedAttempt.explanation || explanation,
          submitted_at: racedAttempt.created_at
        });
      }
    }
    throw insertError;
  }

  return res.status(200).json({
    success: true,
    already_answered: false,
    correct: attempt.correct === true,
    selected_option: attempt.selected_option,
    explanation: attempt.explanation || '',
    submitted_at: attempt.created_at
  });
}

async function getPersonalizedDailyChallenge(req, res, ctx) {
  const result = await getOrCreateDailyChallenge(ctx.userId);

  if (!result.challenge) {
    return res.status(200).json({
      available: false,
      challenge: null,
      scope: result.scope || null,
      challenge_date: result.challenge_date || null
    });
  }

  const challenge = result.challenge;

  if (challenge.status === 'expired') {
    return res.status(200).json({
      available: false,
      challenge: null,
      scope: result.scope || null,
      challenge_date: result.challenge_date || null
    });
  }

  return res.status(200).json({
    available: true,
    challenge: {
      id: challenge.id,
      date: challenge.challenge_date,
      // Keep the canonical database names and frontend compatibility aliases.
      type: challenge.challenge_type,
      challenge_type: challenge.challenge_type,
      title: challenge.title,
      description: challenge.description,
      level_id: challenge.level_id,
      group_id: challenge.group_id,
      unit_id: challenge.unit_id,
      target: challenge.target_count,
      target_count: challenge.target_count,
      unit_name: challenge.content_config?.unit_name || challenge.content_config?.unitName || null,
      passing_score: challenge.passing_score,
      reward_xp: challenge.reward_xp,
      status: challenge.status,
      progress: challenge.progress,
      score: challenge.score,
      passed: challenge.passed,
      started_at: challenge.started_at,
      completed_at: challenge.completed_at
    },
    scope: {
      level_id: result.scope?.active_level_id || null,
      level_name: result.scope?.active_level_name || null,
      group_id: result.scope?.active_group_id || null,
      group_name: result.scope?.active_group_name || null
    },
    challenge_date: result.challenge_date
  });
}
async function completePersonalizedDailyChallenge(body, res, ctx) {
  const { challenge_id, source_id } = body;

  if (!challenge_id || !source_id) {
    throw new SecurityError('challenge_id and source_id required', 400);
  }

  const result = await completeDailyChallenge(ctx.userId, challenge_id, source_id);

  return res.status(200).json(result);
}


async function getWeakAreas(req, res, ctx) {
  const scope = await getUserCurriculumScope(ctx.userId);
  const groupId = scope?.active_group_id;

  if (!groupId) {
    return res.status(200).json({
      weak_topics: [],
      recommended_block: null
    });
  }

  const { data: units } = await supabase
    .from('curriculum_units')
    .select('id')
    .eq('group_id', groupId)
    .eq('is_active', true);

  const unitIds = (units || []).map((unit) => unit.id);

  if (!unitIds.length) {
    return res.status(200).json({
      weak_topics: [],
      recommended_block: null
    });
  }

  const { data } = await supabase
    .from('user_weak_concepts_v2')
    .select('concept, incorrect_attempts, unit_id')
    .eq('user_id', ctx.userId)
    .in('unit_id', unitIds)
    .eq('resolved', false)
    .order('incorrect_attempts', { ascending: false })
    .limit(5);

  const weakTopics = (data || []).map((item) => item.concept);
  const recommendedBlock = data?.[0] ? {
    topic: data[0].concept,
    block: 1
  } : null;

  return res.status(200).json({
    weak_topics: weakTopics,
    recommended_block: recommendedBlock
  });
}

async function getLearningPaths(req, res, ctx) {
  const scope = ctx.authenticated ? await getUserCurriculumScope(ctx.userId) : null;
  const levelId = scope?.active_level_id || null;

  if (!levelId) {
    return res.status(200).json([]);
  }

  const { data } = await supabase
    .from('learning_paths')
    .select('*')
    .eq('level_id', levelId)
    .order('display_order');

  return res.status(200).json(data || []);
}

async function getPersonalRecords(req, res, ctx) {
  const { data } = await supabase
    .from('user_records')
    .select('*')
    .eq('user_id', ctx.userId)
    .maybeSingle();

  return res.status(200).json(data || {
    highest_score: 0,
    fastest_completion: 0,
    perfect_blocks: 0
  });
}

async function getContinueReading(req, res, ctx) {
  const limit = Math.min(parseInt(req.query.limit, 10) || 5, 20);

  const scope = await getUserCurriculumScope(ctx.userId);
  const groupId = scope?.active_group_id;

  if (!groupId) return res.status(200).json([]);

  const { data: units } = await supabase
    .from('curriculum_units')
    .select('id')
    .eq('group_id', groupId)
    .eq('is_active', true);

  const unitIds = (units || []).map((unit) => unit.id);

  if (!unitIds.length) return res.status(200).json([]);

  const { data } = await supabase
    .from('reading_progress')
    .select('note_id, scroll_percentage, last_accessed')
    .eq('user_id', ctx.userId)
    .neq('completed', true)
    .gt('scroll_percentage', 5)
    .order('last_accessed', { ascending: false })
    .limit(limit * 2);

  const results = [];

  for (const progress of data || []) {
    const { data: note } = await supabase
      .from('notes')
      .select('id, slug, title, unit_id')
      .eq('id', progress.note_id)
      .maybeSingle();

    if (!note || !unitIds.includes(note.unit_id)) continue;

    results.push({
      note_id: note.id,
      slug: note.slug,
      title: note.title,
      progress_percentage: progress.scroll_percentage,
      last_accessed: progress.last_accessed
    });

    if (results.length >= limit) break;
  }

  return res.status(200).json(results);
}

async function getRecentViews(req, res, ctx) {
  const limit = Math.min(parseInt(req.query.limit, 10) || 5, 20);
  const scope = await getUserCurriculumScope(ctx.userId);
  const groupId = scope?.active_group_id;
  if (!groupId) return res.status(200).json([]);

  const { data: units, error: unitsError } = await supabase
    .from('curriculum_units')
    .select('id')
    .eq('group_id', groupId)
    .eq('is_active', true);
  if (unitsError) throw unitsError;
  const unitIds = (units || []).map((unit) => unit.id);
  if (!unitIds.length) return res.status(200).json([]);

  const { data: views, error: viewsError } = await supabase
    .from('user_interactions')
    .select('resource_id, metadata, created_at')
    .eq('user_id', ctx.userId)
    .eq('interaction_type', 'view')
    .order('created_at', { ascending: false })
    .limit(limit * 3);
  if (viewsError) throw viewsError;

  const uniqueViews = [];
  const seenResourceIds = new Set();
  for (const view of views || []) {
    if (!view.resource_id || seenResourceIds.has(view.resource_id)) continue;
    seenResourceIds.add(view.resource_id);
    uniqueViews.push(view);
  }
  if (!uniqueViews.length) return res.status(200).json([]);

  const { data: notes, error: notesError } = await supabase
    .from('notes')
    .select('id, slug, title, unit_id')
    .in('id', uniqueViews.map((view) => view.resource_id));
  if (notesError) throw notesError;

  const notesById = new Map((notes || []).map((note) => [note.id, note]));
  const results = [];
  for (const view of uniqueViews) {
    const note = notesById.get(view.resource_id);
    if (!note || !unitIds.includes(note.unit_id)) continue;
    results.push({
      note_id: note.id,
      slug: note.slug,
      title: note.title,
      content_type: view.metadata?.content_type || 'note',
      viewed_at: view.created_at
    });
    if (results.length >= limit) break;
  }

  return res.status(200).json(results);
}async function getReactions(req, res, ctx) {
  const { content_type, content_id } = req.query;

  if (!content_type || !content_id) {
    throw new SecurityError('content_type and content_id required', 400);
  }

  const { data } = await supabase
    .from('content_reactions')
    .select('reaction_type, user_id')
    .eq('content_type', content_type)
    .eq('content_id', content_id);

  const counts = {};
  const userReactions = [];

  for (const reaction of data || []) {
    counts[reaction.reaction_type] = (counts[reaction.reaction_type] || 0) + 1;

    if (ctx.authenticated && reaction.user_id === ctx.userId) {
      userReactions.push(reaction.reaction_type);
    }
  }

  return res.status(200).json({
    counts,
    user_reactions: userReactions,
    total: (data || []).length
  });
}

async function getComments(req, res, ctx) {
  const { content_type, content_id } = req.query;

  if (!content_type || !content_id) {
    throw new SecurityError('content_type and content_id required', 400);
  }

  const { data } = await supabase
    .from('content_comments')
    .select('*')
    .eq('content_type', content_type)
    .eq('content_id', content_id)
    .eq('is_hidden', false)
    .order('created_at', { ascending: false });

  return res.status(200).json({
    comments: data || [],
    total: (data || []).length
  });
}

async function getSummary(req, res, ctx) {
  return getReactions(req, res, ctx);
}

async function getMyBookmarks(req, res, ctx) {
  const { data } = await supabase
    .from('content_reactions')
    .select('content_type, content_id, created_at')
    .eq('user_id', ctx.userId)
    .eq('reaction_type', 'bookmark')
    .order('created_at', { ascending: false })
    .limit(50);

  return res.status(200).json(data || []);
}

async function toggleReaction(body, res, ctx) {
  const { content_type, content_id, reaction_type } = body;

  if (!content_type || !content_id || !reaction_type) {
    throw new SecurityError('content_type, content_id, reaction_type required', 400);
  }

  const allowedReactions = ['like', 'love', 'helpful', 'bookmark', 'helpful_yes', 'helpful_no'];

  if (!allowedReactions.includes(reaction_type)) {
    throw new SecurityError('Invalid reaction_type', 400);
  }

  const { data: existing } = await supabase
    .from('content_reactions')
    .select('id')
    .eq('user_id', ctx.userId)
    .eq('content_type', content_type)
    .eq('content_id', content_id)
    .eq('reaction_type', reaction_type)
    .maybeSingle();

  let active = false;

  if (existing) {
    await supabase
      .from('content_reactions')
      .delete()
      .eq('id', existing.id);
  } else {
    await supabase
      .from('content_reactions')
      .insert({
        user_id: ctx.userId,
        content_type,
        content_id,
        reaction_type
      });

    active = true;
  }

  return res.status(200).json({ success: true, active });
}

async function submitHelpful(body, res, ctx) {
  const { content_type, content_id, is_helpful } = body;

  if (!content_type || !content_id || is_helpful === undefined) {
    throw new SecurityError('content_type, content_id, is_helpful required', 400);
  }

  const reactionType = is_helpful ? 'helpful_yes' : 'helpful_no';
  const oppositeType = is_helpful ? 'helpful_no' : 'helpful_yes';

  await supabase
    .from('content_reactions')
    .delete()
    .eq('user_id', ctx.userId)
    .eq('content_type', content_type)
    .eq('content_id', content_id)
    .in('reaction_type', [reactionType, oppositeType]);

  await supabase
    .from('content_reactions')
    .insert({
      user_id: ctx.userId,
      content_type,
      content_id,
      reaction_type: reactionType
    });

  return res.status(200).json({ success: true });
}

async function addComment(body, res, ctx) {
  const { content_type, content_id, body: commentBody, parent_comment_id } = body;

  if (!content_type || !content_id || !commentBody?.trim()) {
    throw new SecurityError('content_type, content_id, body required', 400);
  }

  if (commentBody.length > 2000) {
    throw new SecurityError('Comment too long', 400);
  }

  const { data } = await supabase
    .from('content_comments')
    .insert({
      user_id: ctx.userId,
      content_type,
      content_id,
      parent_comment_id: parent_comment_id || null,
      body: commentBody.trim()
    })
    .select()
    .single();

  return res.status(200).json({ success: true, comment: data });
}

async function editComment(body, res, ctx) {
  const { id, body: newBody } = body;

  if (!id || !newBody?.trim()) {
    throw new SecurityError('id and body required', 400);
  }

  const { data: existing } = await supabase
    .from('content_comments')
    .select('user_id')
    .eq('id', id)
    .maybeSingle();

  if (!existing || existing.user_id !== ctx.userId) {
    throw new SecurityError('Access denied', 403);
  }

  await supabase
    .from('content_comments')
    .update({ body: newBody.trim(), updated_at: new Date().toISOString() })
    .eq('id', id);

  return res.status(200).json({ success: true });
}

async function deleteComment(body, res, ctx) {
  const { id } = body;

  if (!id) throw new SecurityError('id required', 400);

  const { data: existing } = await supabase
    .from('content_comments')
    .select('user_id')
    .eq('id', id)
    .maybeSingle();

  if (!existing) throw new SecurityError('Comment not found', 404);

  if (existing.user_id !== ctx.userId && !ctx.adminData) {
    throw new SecurityError('Access denied', 403);
  }

  await supabase
    .from('content_comments')
    .delete()
    .eq('id', id);

  return res.status(200).json({ success: true });
}

async function flagComment(body, res, ctx) {
  const { id } = body;

  if (!id) throw new SecurityError('id required', 400);

  await supabase
    .from('content_comments')
    .update({ is_flagged: true })
    .eq('id', id);

  return res.status(200).json({ success: true });
}

async function pinComment(body, res, ctx) {
  const { id, is_pinned } = body;

  if (!id || is_pinned === undefined) {
    throw new SecurityError('id and is_pinned required', 400);
  }

  await supabase
    .from('content_comments')
    .update({ is_pinned: !!is_pinned })
    .eq('id', id);

  return res.status(200).json({ success: true });
}

async function hideComment(body, res, ctx) {
  const { id, is_hidden } = body;

  if (!id || is_hidden === undefined) {
    throw new SecurityError('id and is_hidden required', 400);
  }

  await supabase
    .from('content_comments')
    .update({ is_hidden: !!is_hidden, is_flagged: false })
    .eq('id', id);

  return res.status(200).json({ success: true });
}

async function toggleFavorite(body, res, ctx) {
  const { resource_id } = body;

  if (!resource_id) throw new SecurityError('resource_id required', 400);

  const { data: existing } = await supabase
    .from('content_reactions')
    .select('id')
    .eq('user_id', ctx.userId)
    .eq('content_type', 'note')
    .eq('content_id', resource_id)
    .eq('reaction_type', 'bookmark')
    .maybeSingle();

  if (existing) {
    await supabase
      .from('content_reactions')
      .delete()
      .eq('id', existing.id);
  } else {
    await supabase
      .from('content_reactions')
      .insert({
        user_id: ctx.userId,
        content_type: 'note',
        content_id: resource_id,
        reaction_type: 'bookmark'
      });
  }

  return res.status(200).json({ success: true });
}

async function recordView(body, res, ctx) {
  const { resource_id, content_type = 'note' } = body;

  await supabase.from('user_interactions').insert({
    user_id: ctx.userId,
    interaction_type: 'view',
    resource_id,
    metadata: { content_type }
  });

  return res.status(200).json({ success: true });
}

async function recordDownload(body, res, ctx) {
  const { resource_id, content_type = 'note' } = body;

  await supabase.from('user_interactions').insert({
    user_id: ctx.userId,
    interaction_type: 'download',
    resource_id,
    metadata: { content_type }
  });

  return res.status(200).json({ success: true });
}

async function recordDailyVisit(body, res, ctx) {
  await recordPlatformActivity(ctx.userId);

  return res.status(200).json({ success: true });
}

async function submitRating(body, res, ctx) {
  const { resource_id, rating } = body;

  if (!resource_id || rating === undefined) {
    throw new SecurityError('resource_id and rating required', 400);
  }

  await supabase.from('user_interactions').insert({
    user_id: ctx.userId,
    interaction_type: 'rating',
    resource_id,
    value: rating
  });

  return res.status(200).json({ success: true });
}

async function trackEvent(body, res, ctx) {
  const { event_name, event_data } = body;

  if (!event_name) throw new SecurityError('event_name required', 400);

  await supabase.from('user_analytics').insert({
    user_id: ctx.userId,
    event_name,
    event_data: event_data || {}
  });

  return res.status(200).json({ success: true });
}
