 import { supabase, getPlatformStats, getPlatformLeaderboard, recordPlatformActivity, computeRankTitle, computeXpProgress, computeRecallLevel, getCached, setCached, getDistributedCache, setDistributedCache } from './core.js';
import {
  parseAndValidateBody,
  requireAuth,
  requireAdmin,
  SecurityError
} from './security-middleware.js';
import { createNotification } from './notifications.js';
import { getUserCurriculumScope } from './curriculum.js';
import { requireActionAccess } from './authorization.js';
import { getOrCreateDailyChallenge, completeDailyChallenge } from './challenge-engine.js';

const APP_TIME_ZONE = 'Africa/Kampala';
const CURRICULUM_INTERACTION_TYPES = new Set(['unit', 'block', 'note', 'pdf', 'past_paper', 'article', 'video']);

async function assertCurriculumInteractionAccess(ctx, contentType, contentId) {
  if (!CURRICULUM_INTERACTION_TYPES.has(contentType)) return;
  await requireActionAccess(ctx, {
    actionKey: `interaction_${contentType}`,
    contentType,
    contentId,
    requiresAuth: true,
    restrictionType: 'view'
  });
}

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
  const cacheKey = `public:platform-stats:v5:${groupId || 'all'}`;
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

async function fetchInChunks(buildQuery, ids, size = 150) {
  if (!ids.length) return [];
  const chunks = [];
  for (let index = 0; index < ids.length; index += size) {
    chunks.push(ids.slice(index, index + size));
  }
  const results = await Promise.all(chunks.map((chunk) => buildQuery(chunk)));
  return results.flatMap((result) => result?.data || []);
}

function quizQuestionName(question) {
  return String(question.concept_name || question.subtopic || question.batch_name || '').trim();
}

function tallyQuizPerformance(answers, questions) {
  const names = new Map((questions || []).map((question) => [String(question.id), quizQuestionName(question)]));
  const performance = new Map();
  for (const answer of answers || []) {
    const name = names.get(String(answer.question_id));
    if (!name) continue;
    const item = performance.get(name) || { key: `quiz:${name}`, name, type: 'Quiz', passed: 0, failed: 0 };
    if (answer.correct === true) item.passed += 1;
    if (answer.correct === false) item.failed += 1;
    performance.set(name, item);
  }
  return performance;
}

function tallyFlashcardPerformance(sessions, decks) {
  const titles = new Map((decks || []).map((deck) => [deck.id, deck.title]));
  const performance = new Map();
  for (const session of sessions || []) {
    const title = titles.get(session.deck_id);
    const correctCards = Array.isArray(session.cards_correct) ? session.cards_correct.length : 0;
    if (!title || !correctCards) continue;
    const item = performance.get(session.deck_id) || { key: `flashcards:${session.deck_id}`, name: title, type: 'Flashcards', passed: 0 };
    item.passed += correctCards;
    performance.set(session.deck_id, item);
  }
  return performance;
}

function tallyRecallPerformance(answers, questions) {
  const names = new Map((questions || []).map((question) => [String(question.id), String(question.question_text || '').trim()]));
  const performance = new Map();
  for (const answer of answers || []) {
    const questionId = String(answer.question_id);
    const name = names.get(questionId);
    if (!name) continue;
    const item = performance.get(questionId) || { key: `recall:${answer.question_id}`, name, type: 'Active Recall', passed: 0, failed: 0 };
    if (answer.strength === 'excellent' || answer.strength === 'strong') item.passed += 1;
    if (answer.strength === 'developing') item.failed += 1;
    performance.set(questionId, item);
  }
  return performance;
}

function rankPerformance(quiz, flashcards, recall) {
  const mostFailed = [
    ...[...quiz.values()].filter((item) => item.failed > 0),
    ...[...recall.values()].filter((item) => item.failed > 0)
  ]
    .sort((a, b) => b.failed - a.failed)
    .slice(0, 5)
    .map(({ key, name, failed, type }) => ({ key, name, count: failed, type }));

  const mostPassed = [
    ...[...quiz.values()].filter((item) => item.passed > 0),
    ...[...flashcards.values()],
    ...[...recall.values()].filter((item) => item.passed > 0)
  ]
    .sort((a, b) => b.passed - a.passed)
    .slice(0, 5)
    .map(({ key, name, passed, type }) => ({ key, name, count: passed, type }));

  return { mostFailed, mostPassed };
}

async function loadQuizAnswers(attemptIds) {
  const answers = await fetchInChunks(
    (chunk) => supabase
      .from('quiz_attempt_answers')
      .select('attempt_id, question_id, correct')
      .in('attempt_id', chunk)
      .limit(50000),
    attemptIds
  );
  const questionIds = [...new Set(answers.map((row) => row.question_id).filter(Boolean))];
  const questions = await fetchInChunks(
    (chunk) => supabase
      .from('quiz_questions')
      .select('id, concept_name, subtopic, batch_name')
      .in('id', chunk)
      .limit(50000),
    questionIds
  );
  return { answers, questions };
}

async function buildPublicStats(groupId) {
  const hasScope = Boolean(groupId);
  const activeSince = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

  let unitIds = [];
  if (hasScope) {
    const { data: units, error: unitsError } = await supabase
      .from('curriculum_units')
      .select('id')
      .eq('group_id', groupId)
      .limit(10000);
    if (unitsError) throw unitsError;
    unitIds = (units || []).map((unit) => unit.id);
  }
  const unitIdSet = new Set(unitIds);

  const scoped = (query) => {
    if (!hasScope) return query;
    return unitIds.length ? query.in('unit_id', unitIds) : null;
  };
  const withFallback = (query, fallback) => query || Promise.resolve(fallback);

  const decksBase = supabase.from('flashcard_decks').select('id, title, unit_id').eq('is_active', true);
  const decksQuery = hasScope
    ? (unitIds.length ? decksBase.in('unit_id', unitIds).limit(10000) : null)
    : decksBase.limit(10000);

  const [
    notesRes,
    pdfRes,
    papersRes,
    recallQuestionsRes,
    quizRes,
    recallRes,
    usersRes,
    decksRes,
    globalFlashcardRes,
    lessonCountRes,
    subscriptionsRes
  ] = await Promise.all([
    withFallback(scoped(supabase.from('notes').select('id, unit_id', { count: 'exact' }).eq('is_active', true)), { data: [], count: 0 }),
    withFallback(scoped(supabase.from('pdf_resources').select('id, unit_id', { count: 'exact' }).eq('is_active', true)), { data: [], count: 0 }),
    withFallback(scoped(supabase.from('past_papers').select('id, unit_id', { count: 'exact' }).eq('is_active', true)), { data: [], count: 0 }),
    withFallback(scoped(supabase.from('recall_questions_bank').select('id, unit_id', { count: 'exact', head: true }).eq('is_active', true)), { count: 0 }),
    withFallback(scoped(supabase.from('quiz_attempts').select('id, user_id, unit_id, passed, created_at').not('submitted_at', 'is', null).limit(10000)), { data: [] }),
    withFallback(scoped(supabase.from('recall_sessions').select('user_id, unit_id, is_active, created_at, group_id, user_answers, completed_at').limit(10000)), { data: [] }),
    hasScope ? Promise.resolve({ count: null }) : supabase.from('user_profiles').select('user_id', { count: 'exact', head: true }),
    withFallback(decksQuery, { data: [] }),
    hasScope
      ? Promise.resolve({ data: [] })
      : supabase.from('user_flashcard_sessions').select('deck_id, cards_correct').not('completed_at', 'is', null).limit(10000),
    (() => {
      let query = supabase.from('curriculum_units').select('id', { count: 'exact', head: true }).eq('node_type', 'lesson').eq('is_active', true);
      if (hasScope) query = query.eq('group_id', groupId);
      return query;
    })(),
    supabase.from('user_subscriptions').select('id', { count: 'exact', head: true }).eq('status', 'active').or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
  ]);

  const notes = notesRes.data || [];
  const pdfs = pdfRes.data || [];
  const papers = papersRes.data || [];
  const decks = decksRes.data || [];
  const downloadableIds = [...new Set([...notes, ...pdfs, ...papers].map((item) => item.id).filter(Boolean))];

  const quizAttempts = (quizRes.data || []).filter((row) => !hasScope || unitIdSet.has(row.unit_id));
  const recallSessions = (recallRes.data || []).filter((row) => {
    if (!hasScope) return true;
    return unitIdSet.has(row.unit_id) || String(row.group_id || '') === groupId;
  });

  const completedRecallAnswers = recallSessions
    .filter((session) => session.completed_at)
    .flatMap((session) => Array.isArray(session.user_answers) ? session.user_answers : []);
  const recallQuestionIds = [...new Set(completedRecallAnswers.map((answer) => answer.question_id).filter(Boolean))];
  const attemptIds = quizAttempts.map((row) => row.id).filter(Boolean);
  const deckIds = decks.map((deck) => deck.id).filter(Boolean);

  const [downloads, quizData, recallQuestionRows, flashcardSessions] = await Promise.all([
    fetchInChunks(
      (chunk) => supabase
        .from('user_interactions')
        .select('user_id, resource_id, created_at')
        .eq('interaction_type', 'download')
        .gte('created_at', activeSince)
        .in('resource_id', chunk)
        .limit(10000),
      downloadableIds
    ),
    loadQuizAnswers(attemptIds),
    fetchInChunks(
      (chunk) => supabase
        .from('recall_questions_bank')
        .select('id, question_text')
        .in('id', chunk)
        .limit(50000),
      recallQuestionIds
    ),
    hasScope
      ? fetchInChunks(
          (chunk) => supabase
            .from('user_flashcard_sessions')
            .select('deck_id, cards_correct')
            .in('deck_id', chunk)
            .not('completed_at', 'is', null)
            .limit(10000),
          deckIds
        )
      : Promise.resolve(globalFlashcardRes.data || [])
  ]);

  const uniqueUsers = (rows) => new Set(rows.map((row) => row.user_id).filter(Boolean)).size;
  const quizPasses = quizAttempts.filter((row) => row.passed === true).length;
  const quizFailures = quizAttempts.filter((row) => row.passed === false).length;
  const activeQuizAttempts = quizAttempts.filter((row) => row.created_at && row.created_at >= activeSince);
  const activeRecallSessions = recallSessions.filter((row) => row.created_at && row.created_at >= activeSince);

  const { mostFailed, mostPassed } = rankPerformance(
    tallyQuizPerformance(quizData.answers, quizData.questions),
    tallyFlashcardPerformance(flashcardSessions, decks),
    tallyRecallPerformance(completedRecallAnswers, recallQuestionRows)
  );

  return {
    scope: hasScope ? 'group' : 'all',
    resources_count: (notesRes.count || 0) + (pdfRes.count || 0) + (papersRes.count || 0),
    pdf_resources_count: pdfRes.count || 0,
    lesson_count: lessonCountRes.count || 0,
    active_subscriptions: subscriptionsRes.count || 0,
    downloadable_count: downloadableIds.length,
    downloads_count: downloads.length,
    recall_questions: recallQuestionsRes.count || 0,
    recall_users: uniqueUsers(recallSessions),
    recall_active_users: uniqueUsers(activeRecallSessions),
    quiz_users: uniqueUsers(quizAttempts),
    quiz_active_users: uniqueUsers(activeQuizAttempts),
    quiz_passes: quizPasses,
    quiz_failures: quizFailures,
    most_failed: mostFailed,
    most_passed: mostPassed,
    users_count: hasScope ? null : (usersRes.count || 0)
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

  const [sectionResult, attemptResult] = await Promise.all([
    supabase
      .from('platform_sections')
      .select('id, content')
      .eq('level_id', levelId)
      .eq('section_key', 'weekly_challenge')
      .eq('is_active', true)
      .maybeSingle(),
    supabase
      .from('user_weekly_challenge_attempts')
      .select('selected_option, correct, explanation, created_at')
      .eq('user_id', ctx.userId)
      .eq('week_start', weekStart)
      .eq('level_id', levelId)
      .maybeSingle()
  ]);

  const { data: section, error: sectionError } = sectionResult;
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

  const { data: attempt, error: attemptError } = attemptResult;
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

  const [unitsResult, progressResult] = await Promise.all([
    supabase
      .from('curriculum_units')
      .select('id')
      .eq('group_id', groupId)
      .eq('is_active', true),
    supabase
      .from('reading_progress')
      .select('note_id, scroll_percentage, last_accessed')
      .eq('user_id', ctx.userId)
      .neq('completed', true)
      .gt('scroll_percentage', 5)
      .order('last_accessed', { ascending: false })
      .limit(limit * 2)
  ]);

  const unitIds = new Set((unitsResult.data || []).map((unit) => unit.id));
  if (!unitIds.size) return res.status(200).json([]);

  const progressRows = progressResult.data || [];
  const noteIds = [...new Set(progressRows.map((row) => row.note_id).filter(Boolean))];
  if (!noteIds.length) return res.status(200).json([]);

  const { data: notes } = await supabase
    .from('notes')
    .select('id, slug, title, unit_id')
    .in('id', noteIds);

  const notesById = new Map((notes || []).map((note) => [note.id, note]));
  const results = [];

  for (const progress of progressRows) {
    const note = notesById.get(progress.note_id);
    if (!note || !unitIds.has(note.unit_id)) continue;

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

  const [unitsResult, viewsResult, progressResult] = await Promise.all([
    supabase
      .from('curriculum_units')
      .select('id')
      .eq('group_id', groupId)
      .eq('is_active', true),
    supabase
      .from('user_interactions')
      .select('resource_id, metadata, created_at')
      .eq('user_id', ctx.userId)
      .eq('interaction_type', 'view')
      .order('created_at', { ascending: false })
      .limit(limit * 3),
    supabase
      .from('reading_progress')
      .select('note_id, scroll_percentage, last_accessed')
      .eq('user_id', ctx.userId)
      .neq('completed', true)
      .order('last_accessed', { ascending: false })
      .limit(limit * 20)
  ]);

  if (unitsResult.error) throw unitsResult.error;
  if (viewsResult.error) throw viewsResult.error;
  if (progressResult.error) throw progressResult.error;

  const unitIds = new Set((unitsResult.data || []).map((unit) => unit.id));
  if (!unitIds.size) return res.status(200).json([]);

  const uniqueViews = [];
  const seenResourceIds = new Set();
  for (const view of viewsResult.data || []) {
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

  const eligibleNotes = (notes || []).filter((note) => unitIds.has(note.unit_id));
  const noteIds = eligibleNotes.map((note) => note.id);
  const { data: progressRows, error: progressError } = noteIds.length
    ? await supabase
      .from('reading_progress')
      .select('note_id, scroll_percentage')
      .eq('user_id', ctx.userId)
      .in('note_id', noteIds)
    : { data: [], error: null };
  if (progressError) throw progressError;

  const notesById = new Map(eligibleNotes.map((note) => [note.id, note]));
  const progressByNoteId = new Map((progressRows || []).map((row) => [row.note_id, row]));
  const results = [];
  for (const view of uniqueViews) {
    const note = notesById.get(view.resource_id);
    if (!note) continue;
    const progress = progressByNoteId.get(note.id);
    const progressPercent = Math.min(100, Math.max(0, Number(progress?.scroll_percentage) || 0));
    results.push({
      id: note.id,
      note_id: note.id,
      type: 'note',
      slug: note.slug,
      title: note.title,
      content_type: view.metadata?.content_type || 'note',
      viewed_at: view.created_at,
      progress_percent: progressPercent,
      route: `/notes/read?id=${encodeURIComponent(note.id)}&return_to=${encodeURIComponent('/')}`,
      cta_label: 'Continue reading',
      progress_label: progress ? `${progressPercent}% complete` : 'Recently opened'
    });
    if (results.length >= limit) break;
  }

  return res.status(200).json(results);
}

async function getReactions(req, res, ctx) {
  const { content_type, content_id } = req.query;

  if (!content_type || !content_id) {
    throw new SecurityError('content_type and content_id required', 400);
  }

  await assertCurriculumInteractionAccess(ctx, content_type, content_id);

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

  await assertCurriculumInteractionAccess(ctx, content_type, content_id);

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

  await assertCurriculumInteractionAccess(ctx, content_type, content_id);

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

  await assertCurriculumInteractionAccess(ctx, content_type, content_id);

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

  await assertCurriculumInteractionAccess(ctx, content_type, content_id);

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
    .select('user_id, content_type, content_id')
    .eq('id', id)
    .maybeSingle();

  if (!existing || existing.user_id !== ctx.userId) {
    throw new SecurityError('Access denied', 403);
  }
  await assertCurriculumInteractionAccess(ctx, existing.content_type, existing.content_id);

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
    .select('user_id, content_type, content_id')
    .eq('id', id)
    .maybeSingle();

  if (!existing) throw new SecurityError('Comment not found', 404);

  if (existing.user_id !== ctx.userId && !ctx.adminData) {
    throw new SecurityError('Access denied', 403);
  }
  await assertCurriculumInteractionAccess(ctx, existing.content_type, existing.content_id);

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
  await assertCurriculumInteractionAccess(ctx, 'note', resource_id);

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
  if (!resource_id) throw new SecurityError('resource_id required', 400);
  await assertCurriculumInteractionAccess(ctx, content_type, resource_id);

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
  if (!resource_id) throw new SecurityError('resource_id required', 400);
  await assertCurriculumInteractionAccess(ctx, content_type, resource_id);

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
  await assertCurriculumInteractionAccess(ctx, 'note', resource_id);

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
