/* lib/recall.js */
import {
  supabase,
  addXp,
  calculateRecallStrength,
  computeSessionReport,
  computeXpProgress,
  computeRankTitle,
  computeRecallLevel,
  computeAccuracy,
  recordSessionActivity,
  updateTopicPerformance,
  updateTopicXp,
  updateDailyChallengeProgress,
  getPlatformStats,
  recordPlatformActivity,
  getCurriculumLevelMeta,
  getMotivationalQuote,
  updateSpacedRepetition,
  getDueReviewQuestions,
  checkAndAwardAchievements,
  recordWeakConcept,
  normalizeString,
  levenshteinDistance
} from './core.js';
import {
  parseAndValidateBody,
  requireAuth,
  SecurityError
} from './security-middleware.js';
import { getUserCurriculumScope } from './curriculum.js';
import { checkUnitBlockAccess } from './premium.js';
import { requireActionAccess } from './authorization.js';
import { getCurriculumLinkedContentIds, filterQueryByCurriculumUnit } from './curriculum-content-links.js';
import { classifyActivityOutcome, buildActivityRecommendation } from './activity-outcomes.js';

const SESSION_LENGTH = 10;

export async function handler(req, res, path, ctx) {
  try {
    requireAuth(ctx);

    if (req.method === 'GET') {
      return await handleGet(path, req, res, ctx);
    }

    if (req.method === 'POST') {
      const body = await parseAndValidateBody(req);
      return await handlePost(path, body, req, res, ctx);
    }

    throw new SecurityError('Method not allowed', 405);
  } catch (err) {
    if (err instanceof SecurityError || Number.isInteger(err.statusCode)) throw err;
    throw new SecurityError('An unexpected error occurred', 500);
  }
}

async function handleGet(path, req, res, ctx) {
  switch (path) {
    case 'session':
      return getSession(req, res, ctx);
    case 'session_check':
      return checkSession(req, res, ctx);
    case 'stats':
      return getStats(req, res, ctx);
    case 'achievements':
      return getAchievements(req, res, ctx);
    case 'dashboard':
      return getDashboard(req, res, ctx);
    case 'topics':
      return getTopics(req, res, ctx);
    case 'due_reviews':
      return getDueReviews(req, res, ctx);
    case 'due_queue':
      return getDueReviewQueue(req, res, ctx);
    case 'notifications':
      return getNotifications(req, res, ctx);
    case 'notification_prefs':
      return getNotificationPrefs(req, res, ctx);
    default:
      throw new SecurityError('Invalid action', 400);
  }
}

async function handlePost(path, body, req, res, ctx) {
  switch (path) {
    case 'start':
      return startSession(body, res, ctx);
    case 'continue':
      return continueSession(body, res, ctx);
    case 'answer':
      return submitAnswer(body, res, ctx);
    case 'submit_confidence':
      return submitConfidence(body, res, ctx);
    case 'complete':
      return completeSession(body, res, ctx);
    case 'notification_read':
      return markNotificationRead(body, res, ctx);
    case 'notification_read_all':
      return markAllNotificationsRead(res, ctx);
    case 'notification_dismiss':
      return dismissNotification(body, res, ctx);
    case 'notification_prefs_update':
      return updateNotificationPrefs(body, res, ctx);
    default:
      throw new SecurityError('Invalid action', 400);
  }
}

function calculateClozeStrength(userAnswer, clozeAnswers) {
  const normalizedAnswer = normalizeString(userAnswer);

  if (!normalizedAnswer) {
    return { strength: 'developing', matched: null, xp: 3 };
  }

  const acceptedAnswers = Array.isArray(clozeAnswers) ? clozeAnswers : [];

  for (const item of acceptedAnswers) {
    const term = typeof item === 'string' ? item : item.term;
    const explanation = typeof item === 'object' ? item.explanation || null : null;

    if (!term) continue;

    const normalizedTerm = normalizeString(term);

    if (!normalizedTerm) continue;

    if (normalizedAnswer === normalizedTerm) {
      return {
        strength: 'excellent',
        matched: term,
        xp: 10,
        explanation
      };
    }

    if (normalizedTerm.length >= 5) {
      const distance = levenshteinDistance(normalizedAnswer, normalizedTerm);
      const maxLen = Math.max(normalizedAnswer.length, normalizedTerm.length);

      if (maxLen > 0) {
        const similarity = 1 - distance / maxLen;

        if (similarity >= 0.85) {
          return {
            strength: 'strong',
            matched: term,
            xp: 7,
            explanation,
            note: `The expected term is "${term}". Your spelling variation was accepted.`
          };
        }
      }
    }
  }

  return { strength: 'developing', matched: null, xp: 3 };
}

async function getActiveGroupUnits(ctx) {
  const scope = await getUserCurriculumScope(ctx.userId);

  if (!scope?.active_group_id) {
    return { level: null, group_name: null, units: [] };
  }
  const allowedGroupIds = await getLearningCountryGroupIds(ctx.userId);
  if (!allowedGroupIds.includes(scope.active_group_id)) return { level: null, group_name: null, units: [] };

  const { data: units, error: unitsError } = await supabase
    .from('curriculum_units')
    .select('id, name, group_id, node_type, curriculum_groups(level_id, curriculum_levels(id, display_name, kind, group_label, unit_label, icon, color))')
    .eq('group_id', scope.active_group_id)
    .eq('is_active', true)
    .order('display_order');

  let level = units?.[0]?.curriculum_groups?.curriculum_levels || null;
  if (!level && scope.active_level_id) {
    const { data: activeLevel } = await supabase
      .from('curriculum_levels')
      .select('id, display_name, kind, group_label, unit_label, icon, color')
      .eq('id', scope.active_level_id)
      .maybeSingle();
    level = activeLevel || null;
  }

  return { level, group_name: scope.active_group_name || scope.groupName || null, units: units || [] };
}

function levelOf(unit) {
  return unit.curriculum_groups?.curriculum_levels || null;
}

async function validateUnitAccess(ctx, unitId) {
  const { units: allowedUnits } = await getActiveGroupUnits(ctx);
  const unit = allowedUnits.find((item) => item.id === unitId);

  if (!unit) {
    throw new SecurityError('Unit not available in your curriculum', 403);
  }

  // Central authorization is authoritative for Recall unit access.
  // Keep the existing unit/block checker during migration for compatibility
  // with legacy premium grants and established restriction behavior.
  const authorization = await requireActionAccess(ctx, {
    actionKey: 'recall_use',
    contentType: 'unit',
    contentId: unitId,
    restrictionType: 'view'
  });

  const { data: authUser } = await supabase.auth.admin.getUserById(ctx.userId);
  const access = await checkUnitBlockAccess(authUser?.user?.email || null, ctx.userId, unitId, null);

  if (!access.allowed) {
    if (access.reason === 'restricted') {
      throw new SecurityError('Your access to this content has been restricted.', 403);
    }

    throw new SecurityError('This topic requires premium access.', 403);
  }

  return { ...unit, _authorization: authorization };
}

async function fetchQuestionAt(session, index) {
  const questionIds = session.all_question_ids || session.question_ids || [];
  const snapshot = session.questions || [];

  if (snapshot[index]?.id === questionIds[index]) {
    return snapshot[index];
  }

  const questionId = questionIds[index];

  if (!questionId) return null;

  const { data } = await supabase
    .from('recall_questions_bank')
    .select('id, question_text, question_type, cloze_template')
    .eq('id', questionId)
    .maybeSingle();

  return data || null;
}

async function getSession(req, res, ctx) {
  const { unit_id, note_id, activity_scope } = req.query;

  if (!unit_id) throw new SecurityError('unit_id required', 400);

  const unit = await validateUnitAccess(ctx, unit_id);
  const level = levelOf(unit);
  let query = supabase
    .from('recall_sessions')
    .select('*')
    .eq('user_id', ctx.userId)
    .eq('level', level?.id)
    .eq('topic', unit.name)
    .eq('is_active', true);

  query = note_id ? query.eq('source_note_id', note_id) : query.is('source_note_id', null);
  if (activity_scope) query = query.eq('activity_scope', activity_scope);
  const { data: session, error } = await query.order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (error) throw new SecurityError('Unable to load recall session', 500);
  return res.status(200).json(session || null);
}

async function checkSession(req, res, ctx) {
  const { unit_id, note_id, activity_scope } = req.query;

  if (!unit_id) throw new SecurityError('unit_id required', 400);

  const unit = await validateUnitAccess(ctx, unit_id);
  const level = levelOf(unit);

  let query = supabase
    .from('recall_sessions')
    .select('session_id, is_active, current_index, all_question_ids')
    .eq('user_id', ctx.userId)
    .eq('level', level?.id)
    .eq('topic', unit.name)
    .eq('is_active', true);
  query = note_id ? query.eq('source_note_id', note_id) : query.is('source_note_id', null);
  if (activity_scope) query = query.eq('activity_scope', activity_scope);
  const { data: session, error } = await query.maybeSingle();
  if (error) throw new SecurityError('Unable to check recall session', 500);

  if (!session) {
    return res.status(200).json({ exists: false });
  }

  return res.status(200).json({
    exists: true,
    session_id: session.session_id,
    current_index: session.current_index,
    total_questions: (session.all_question_ids || []).length,
    completed: !session.is_active
  });
}

async function buildKnowledgeGapInsights(userId, stats) {
  const { level, group_name, units } = await getActiveGroupUnits({ userId });
  const unitIds = units.map((unit) => unit.id).filter(Boolean);
  const isPharmacy = /pharmacy/i.test(`${level?.kind || ''} ${level?.display_name || ''}`);
  const unitLabel = isPharmacy ? 'Course Unit' : (level?.unit_label || 'Topic');
  const groupLabel = isPharmacy ? 'Program' : (level?.group_label || 'Class');

  if (!unitIds.length) {
    return {
      status: 'no_curriculum',
      level_name: level?.display_name || null,
      group_name,
      group_label: groupLabel,
      unit_label: unitLabel,
      areas: []
    };
  }

  const { data: attempts, error } = await supabase
    .from('quiz_attempts')
    .select('unit_id, percentage, score, total_questions, submitted_at, created_at')
    .eq('user_id', userId)
    .in('unit_id', unitIds)
    .not('submitted_at', 'is', null)
    .order('submitted_at', { ascending: false })
    .limit(300);

  if (error) throw new SecurityError('Unable to prepare your knowledge-gap insights', 500);

  const attemptsByUnit = new Map();
  for (const attempt of attempts || []) {
    if (!attempt.unit_id) continue;
    const rows = attemptsByUnit.get(attempt.unit_id) || [];
    rows.push(attempt);
    attemptsByUnit.set(attempt.unit_id, rows);
  }

  const recallProgress = stats?.topic_completion || {};
  const areas = units.map((unit) => {
    const rows = (attemptsByUnit.get(unit.id) || []).slice(0, 5);
    const quizScores = rows.map((attempt) => {
      if (attempt.percentage !== null && attempt.percentage !== undefined) return Number(attempt.percentage) || 0;
      const total = Number(attempt.total_questions) || 0;
      return total > 0 ? Math.round((Number(attempt.score) || 0) / total * 100) : null;
    }).filter((score) => score !== null && Number.isFinite(score));
    const recall = recallProgress[unit.name] || {};
    const recallAttempts = Math.max(0, Number(recall.attempts) || 0);
    const quizAverage = quizScores.length
      ? Math.round(quizScores.reduce((sum, score) => sum + score, 0) / quizScores.length)
      : null;
    const recallMastery = recall.mastery !== null && recall.mastery !== undefined && Number.isFinite(Number(recall.mastery)) ? Number(recall.mastery) : null;
    const score = quizAverage ?? recallMastery;
    const hasEnoughEvidence = (quizScores.length >= 2) || (recallAttempts >= 2 && recallMastery !== null);
    const status = !hasEnoughEvidence
      ? 'insufficient_evidence'
      : score < 50
        ? 'priority'
        : score < 70
          ? 'review'
          : 'on_track';

    return {
      unit_id: unit.id,
      unit_name: unit.name,
      unit_label: unitLabel,
      quiz_attempts: rows.length,
      recall_attempts: recallAttempts,
      score,
      status,
      last_assessed_at: rows[0]?.submitted_at || recall.last_practiced_at || null
    };
  });

  const priority = { priority: 0, review: 1, insufficient_evidence: 2, on_track: 3 };
  areas.sort((a, b) => priority[a.status] - priority[b.status] || (a.score ?? 101) - (b.score ?? 101));

  return {
    status: 'ready',
    level_name: level?.display_name || null,
    group_name,
    group_label: groupLabel,
    unit_label: unitLabel,
    assessed_units: areas.filter((area) => area.status !== 'insufficient_evidence').length,
    areas
  };
}

async function getStats(req, res, ctx) {
  const [{ data }, platform] = await Promise.all([
    supabase
      .from('user_recall_stats')
      .select('*')
      .eq('user_id', ctx.userId)
      .maybeSingle(),
    getPlatformStats(ctx.userId)
  ]);

  const stats = data || {
    best_streak: 0,
    best_mastery: 0,
    total_sessions: 0,
    total_questions: 0,
    excellent_count: 0,
    strong_count: 0,
    developing_count: 0,
    mastery: {}
  };
  const knowledgeGaps = await buildKnowledgeGapInsights(ctx.userId, stats);

  return res.status(200).json({
    ...stats,
    total_xp: platform.total_xp,
    recall_level: computeRecallLevel(platform.total_xp),
    current_streak: platform.current_streak,
    longest_streak: platform.longest_streak,
    accuracy: computeAccuracy(stats.excellent_count || 0, stats.strong_count || 0, stats.total_questions || 0),
    mastery_topics: stats.mastery || {},
    knowledge_gaps: knowledgeGaps
  });
}

async function getAchievements(req, res, ctx) {
  const { data } = await supabase
    .from('user_achievements')
    .select('achievement_id, earned_at')
    .eq('user_id', ctx.userId);

  const ids = (data || []).map((item) => item.achievement_id);

  const { data: achievements } = ids.length
    ? await supabase.from('achievements').select('*').in('id', ids)
    : { data: [] };

  const earnedMap = new Map((data || []).map((item) => [item.achievement_id, item.earned_at]));

  return res.status(200).json(
    (achievements || []).map((achievement) => ({
      ...achievement,
      earned_at: earnedMap.get(achievement.id)
    }))
  );
}

async function getDashboard(req, res, ctx) {
  const [statsRow, scope, platform] = await Promise.all([
    supabase.from('user_recall_stats').select('*').eq('user_id', ctx.userId).maybeSingle(),
    getUserCurriculumScope(ctx.userId),
    getPlatformStats(ctx.userId)
  ]);

  const stats = statsRow?.data || {};
  const totalXp = platform.total_xp || 0;
  const levelMeta = scope?.active_level_id ? await getCurriculumLevelMeta(scope.active_level_id) : null;

  return res.status(200).json({
    ...stats,
    total_xp: totalXp,
    current_streak: platform.current_streak,
    longest_streak: platform.longest_streak,
    rank_title: computeRankTitle(totalXp),
    xp_progress: computeXpProgress(totalXp),
    accuracy: computeAccuracy(stats.excellent_count || 0, stats.strong_count || 0, stats.total_questions || 0),
    level_meta: levelMeta
  });
}

async function getTopics(req, res, ctx) {
  const { level, units: allowedUnits } = await getActiveGroupUnits(ctx);

  if (!allowedUnits.length) {
    return res.status(200).json({ level, units: [] });
  }

  const { note_id } = req.query;
  if (note_id) {
    const { data: note, error: noteError } = await supabase
      .from('notes')
      .select('id, title, unit_id, is_active')
      .eq('id', note_id)
      .eq('is_active', true)
      .maybeSingle();
    if (noteError) throw new SecurityError('Unable to validate source note', 500);
    if (!note) throw new SecurityError('Note not found', 404);
    const noteUnit = allowedUnits.find((unit) => unit.id === note.unit_id);
    if (!noteUnit) throw new SecurityError('Note not available in your curriculum', 403);

    const { data: links, error: linksError } = await supabase
      .from('note_recall_questions')
      .select('question_id, recall_questions_bank!inner(id)')
      .eq('note_id', note_id)
      .eq('recall_questions_bank.is_active', true);
    if (linksError) throw new SecurityError('Unable to load note recall questions', 500);

    return res.status(200).json({
      level,
      units: links?.length ? [{
        unit_id: note.unit_id,
        note_id: note.id,
        topic_name: note.title,
        question_count: links.length
      }] : []
    });
  }

  const units = [];

  for (const unit of allowedUnits) {
    const linkedIds = await getCurriculumLinkedContentIds(unit.id, 'recall_question');
    const questionQuery = supabase
      .from('recall_questions_bank')
      .select('id', { count: 'exact', head: true })
      .eq('is_active', true);
    const scopedQuestionQuery = filterQueryByCurriculumUnit(questionQuery, unit.id, linkedIds);
    const { count, error } = await scopedQuestionQuery;

    if (error) throw new SecurityError('Unable to load recall topics', 500);

    if (count) {
      units.push({
        unit_id: unit.id,
        topic_name: unit.name,
        question_count: count
      });
    }
  }

  return res.status(200).json({ level, units });
}

async function getDueReviews(req, res, ctx) {
  const limit = req.query.limit || 10;
  const due = await getDueReviewQuestions(ctx.userId, limit);

  return res.status(200).json(due);
}

async function getDueReviewQueue(req, res, ctx) {
  const limit = parseInt(req.query.limit, 10) || 20;

  const { data, error } = await supabase.rpc('get_due_review_queue', {
    p_user_id: ctx.userId,
    p_limit: limit
  });

  if (error) {
    console.error('[RECALL_DUE_QUEUE_ERROR]', JSON.stringify({
      user_id: ctx.userId,
      error: error.message
    }));
    throw new SecurityError('Failed to fetch review queue', 500);
  }

  return res.status(200).json(data);
}

async function startSession(body, res, ctx) {
  const { unit_id, challenge_id = null, note_id = null, activity_scope = null } = body;

  let challenge = null;
  if (challenge_id) {
    const { data: challengeRow, error: challengeError } = await supabase
      .from('user_daily_challenges')
      .select('id, user_id, challenge_type, unit_id, group_id, level_id, status')
      .eq('id', challenge_id)
      .eq('user_id', ctx.userId)
      .maybeSingle();

    if (challengeError) throw new SecurityError('Unable to validate challenge', 500);
    if (!challengeRow) throw new SecurityError('Challenge not found', 404);
    if (challengeRow.challenge_type !== 'recall') throw new SecurityError('This challenge is not a recall challenge', 400);
    if (challengeRow.unit_id !== unit_id) throw new SecurityError('Recall unit does not match challenge', 400);
    if (!['available', 'in_progress'].includes(challengeRow.status)) throw new SecurityError('Challenge is no longer available', 409);
    challenge = challengeRow;
  }

  if (!unit_id) throw new SecurityError('unit_id required', 400);

  const unit = await validateUnitAccess(ctx, unit_id);
  const level = levelOf(unit);
  const levelName = level?.id;
  const groupId = unit.group_id || null;
  const resolvedScope = note_id ? 'note' : (activity_scope || (unit.node_type === 'lesson' ? 'lesson' : 'theme'));
  if (!['theme', 'lesson', 'note'].includes(resolvedScope)) throw new SecurityError('Invalid activity scope', 400);
  if (note_id && activity_scope && activity_scope !== 'note') throw new SecurityError('Source note requires note activity scope', 400);
  let noteQuestionIds = null;
  if (note_id) {
    const { data: sourceNote, error: sourceNoteError } = await supabase
      .from('notes')
      .select('id, unit_id, is_active')
      .eq('id', note_id)
      .eq('is_active', true)
      .maybeSingle();
    if (sourceNoteError || !sourceNote) throw new SecurityError('Source note not found', 404);
    if (sourceNote.unit_id !== unit.id) throw new SecurityError('Source note does not belong to the selected curriculum lesson', 400);
    const { data: noteLinks, error: noteLinksError } = await supabase
      .from('note_recall_questions')
      .select('question_id, display_order')
      .eq('note_id', note_id)
      .order('display_order', { ascending: true });
    if (noteLinksError) throw new SecurityError('Unable to load note recall questions', 500);
    noteQuestionIds = (noteLinks || []).map((row) => row.question_id);
  }

  let existingQuery = supabase
    .from('recall_sessions')
    .select('*')
    .eq('user_id', ctx.userId)
    .eq('level', levelName)
    .eq('topic', unit.name)
    .eq('is_active', true);
  existingQuery = note_id ? existingQuery.eq('source_note_id', note_id) : existingQuery.is('source_note_id', null);
  if (resolvedScope) existingQuery = existingQuery.eq('activity_scope', resolvedScope);
  const { data: existing, error: existingError } = await existingQuery.maybeSingle();
  if (existingError) throw new SecurityError('Unable to resolve an active recall session', 500);

  if (existing) {
    if (challenge?.id && existing.challenge_id !== challenge.id) {
      throw new SecurityError('An active recall session already exists outside this challenge. Finish that session before starting the challenge.', 409);
    }

    await supabase
      .from('recall_sessions')
      .update({ updated_at: new Date().toISOString() })
      .eq('session_id', existing.session_id);

    const currentQuestion = await fetchQuestionAt(existing, existing.current_index);

    return res.status(200).json({
      session_id: existing.session_id,
      resumed: true,
      current_index: existing.current_index,
      total_questions: (existing.all_question_ids || []).length,
      current_question: currentQuestion,
      level,
      quote: await getMotivationalQuote(level?.id, unit.id)
    });
  }

  let questions = [];
  let questionsError = null;
  if (note_id) {
    if (!noteQuestionIds?.length) throw new SecurityError('No recall questions are linked to this note yet', 404);
    const { data, error } = await supabase
      .from('recall_questions_bank')
      .select('id, question_text, question_type, cloze_template')
      .in('id', noteQuestionIds)
      .eq('is_active', true);
    questionsError = error;
    const questionMap = new Map((data || []).map((question) => [String(question.id), question]));
    questions = noteQuestionIds.map((id) => questionMap.get(String(id))).filter(Boolean);
  } else {
    const linkedQuestionIds = await getCurriculumLinkedContentIds(unit.id, 'recall_question');
    const questionsQuery = supabase
      .from('recall_questions_bank')
      .select('id, question_text, question_type, cloze_template')
      .eq('is_active', true);
    const scopedQuestionsQuery = filterQueryByCurriculumUnit(questionsQuery, unit.id, linkedQuestionIds);
    const result = await scopedQuestionsQuery;
    questions = result.data || [];
    questionsError = result.error;
  }

  if (!questions?.length) {
    throw new SecurityError('No questions available for this topic', 404);
  }

  const shuffled = [...questions].sort(() => Math.random() - 0.5);
  const selected = shuffled.slice(0, Math.min(SESSION_LENGTH, shuffled.length));
  const questionIds = selected.map((question) => question.id);

  const { data: inserted, error: insertError } = await supabase
    .from('recall_sessions')
    .insert({
      user_id: ctx.userId,
      level: levelName,
      topic: unit.name,
      unit_id: unit.id,
      group_id: groupId,
      question_ids: questionIds,
      all_question_ids: questionIds,
      questions: selected,
      current_index: 0,
      user_answers: [],
      is_active: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      version: 0,
      challenge_id: challenge?.id || null,
      activity_scope: resolvedScope,
      source_note_id: note_id || null
    })
    .select()
    .single();

  if (insertError) {
    throw new SecurityError('Failed to start session', 500);
  }

  return res.status(200).json({
    session_id: inserted.session_id,
    resumed: false,
    current_index: 0,
    total_questions: questionIds.length,
    current_question: selected[0],
    level,
    quote: await getMotivationalQuote(level?.id, unit.id)
  });
}

async function continueSession(body, res, ctx) {
  const { session_id } = body;

  if (!session_id) throw new SecurityError('session_id required', 400);

  const { data: session } = await supabase
    .from('recall_sessions')
    .select('*')
    .eq('session_id', session_id)
    .eq('user_id', ctx.userId)
    .eq('is_active', true)
    .maybeSingle();

  if (!session) throw new SecurityError('Session not found', 404);

  const questionIds = session.all_question_ids || session.question_ids || [];
  const currentQuestion = await fetchQuestionAt(session, session.current_index);

  await supabase
    .from('recall_sessions')
    .update({ updated_at: new Date().toISOString() })
    .eq('session_id', session_id);

  return res.status(200).json({
    session_id: session.session_id,
    current_index: session.current_index,
    total_questions: questionIds.length,
    current_question: currentQuestion,
    user_answers: session.user_answers || [],
    level: session.level,
    topic: session.topic
  });
}

async function submitAnswer(body, res, ctx) {
  const { session_id, question_id, user_answer } = body;

  if (!session_id || !question_id || user_answer === undefined) {
    throw new SecurityError('session_id, question_id, user_answer required', 400);
  }

  const { data: session } = await supabase
    .from('recall_sessions')
    .select('*')
    .eq('session_id', session_id)
    .eq('user_id', ctx.userId)
    .eq('is_active', true)
    .maybeSingle();

  if (!session) throw new SecurityError('Session not found', 404);

  const questionIds = session.all_question_ids || session.question_ids || [];
  const expectedQuestionId = questionIds[session.current_index];

  if (!expectedQuestionId || question_id !== expectedQuestionId) {
    throw new SecurityError('question_id does not match the current question in this session', 400);
  }

  const existingAnswers = Array.isArray(session.user_answers) ? session.user_answers : [];
  const alreadyAnswered = existingAnswers.some((answer) => answer?.question_id === question_id);

  if (alreadyAnswered) {
    throw new SecurityError('This question has already been answered', 409);
  }

  const { data: question } = await supabase
    .from('recall_questions_bank')
    .select('*')
    .eq('id', question_id)
    .maybeSingle();

  if (!question) throw new SecurityError('Question not found', 404);

  const startedAt = session.updated_at || session.created_at;
  const timeTakenSeconds = Math.max(0, Math.round((Date.now() - new Date(startedAt).getTime()) / 1000));

  const isCloze = question.question_type === 'cloze';

  const strength = isCloze
    ? calculateClozeStrength(user_answer, question.cloze_answers || [])
    : calculateRecallStrength(
        user_answer,
        question.correct_answer,
        question.alternate_answers || [],
        question.common_mistakes || []
      );

  const userAnswers = [
    ...existingAnswers,
    {
      question_id,
      topic: session.topic,
      user_answer,
      strength: strength.strength,
      correct_answer: question.correct_answer,
      explanation: strength.explanation || question.correct_explanation || question.explanation || '',
      xp_earned: strength.xp,
      time_taken_seconds: timeTakenSeconds,
      question_type: question.question_type || 'open_ended'
    }
  ];

  const newIndex = (session.current_index || 0) + 1;
  const isComplete = newIndex >= questionIds.length;

  const { data: updatedSession, error: updateError } = await supabase
    .from('recall_sessions')
    .update({
      user_answers: userAnswers,
      current_index: newIndex,
      is_active: !isComplete,
      completed_at: isComplete ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
      version: (session.version || 0) + 1
    })
    .eq('session_id', session_id)
    .eq('version', session.version || 0)
    .select()
    .single();

  if (updateError || !updatedSession) {
    throw new SecurityError('Failed to submit answer. Please try again.', 409);
  }

  await supabase
    .from('recall_questions_bank')
    .update({
      times_answered: (question.times_answered || 0) + 1,
      times_correct: (question.times_correct || 0) + (strength.strength === 'excellent' || strength.strength === 'strong' ? 1 : 0)
    })
    .eq('id', question_id);

  const newTotalXp = strength.xp > 0
    ? await addXp(
        ctx.userId,
        strength.xp,
        'recall_answer',
        'recall',
        { session_id, question_id },
        session.unit_id,
        session.group_id,
        session.level
      )
    : null;

  await updateSpacedRepetition(ctx.userId, question_id, session.level, session.topic, strength.strength);

  if (strength.strength === 'developing') {
    await recordWeakConcept(
      ctx.userId,
      'recall',
      session.unit_id,
      session.group_id,
      session.level,
      strength.matched || question.correct_answer,
      false,
      question_id
    );
  }

  return res.status(200).json({
    question_type: question.question_type || 'open_ended',
    strength: strength.strength,
    matched_term: strength.matched || null,
    note: strength.note || null,
    xp_earned: strength.xp,
    total_xp: newTotalXp,
    correct_answer: question.correct_answer,
    explanation: strength.explanation || question.correct_explanation || question.explanation || '',
    is_complete: isComplete,
    current_index: newIndex,
    total_questions: questionIds.length
  });
}

async function submitConfidence(body, res, ctx) {
  const { session_id, question_id, confidence } = body;

  if (!session_id || !question_id || !confidence) {
    throw new SecurityError('session_id, question_id, confidence required', 400);
  }

  if (!['again', 'hard', 'good', 'easy'].includes(confidence)) {
    throw new SecurityError('Invalid confidence level', 400);
  }

  const { data: session } = await supabase
    .from('recall_sessions')
    .select('level, topic, user_id')
    .eq('session_id', session_id)
    .eq('user_id', ctx.userId)
    .maybeSingle();

  if (!session) {
    throw new SecurityError('Session not found', 404);
  }

  const { data, error } = await supabase.rpc('atomic_update_recall_confidence', {
    p_user_id: ctx.userId,
    p_question_id: parseInt(question_id, 10),
    p_session_id: session_id,
    p_confidence: confidence,
    p_level: session.level,
    p_topic: session.topic
  });

  if (error) {
    console.error('[RECALL_CONFIDENCE_ERROR]', JSON.stringify({
      user_id: ctx.userId,
      question_id,
      confidence,
      error: error.message
    }));
    throw new SecurityError('Failed to update confidence', 500);
  }

  return res.status(200).json(data);
}

async function completeSession(body, res, ctx) {
  const { session_id } = body;

  const { data: session } = await supabase
    .from('recall_sessions')
    .select('*')
    .eq('session_id', session_id)
    .eq('user_id', ctx.userId)
    .maybeSingle();

  if (!session) throw new SecurityError('Session not found', 404);

  if (!session.is_active) {
    const questionIds = session.all_question_ids || session.question_ids || [];
    const userAnswers = session.user_answers || [];
    const report = computeSessionReport(userAnswers, questionIds.length);
    const sessionComplete = questionIds.length > 0 && userAnswers.length >= questionIds.length;
    const activityOutcome = await classifyActivityOutcome('recall', sessionComplete, report.mastery_score ?? null);
    const recommendation = buildActivityRecommendation({
      activityType: 'recall',
      outcome: activityOutcome,
      sourceNoteId: session.source_note_id || null
    });

    return res.status(200).json({
      success: true,
      already_completed: true,
      report,
      activity_outcome: activityOutcome,
      source_note_id: session.source_note_id || null,
      recommendation
    });
  }

  const { data: completedSession, error: completeError } = await supabase
    .from('recall_sessions')
    .update({
      is_active: false,
      completed_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    })
    .eq('session_id', session_id)
    .eq('is_active', true)
    .select()
    .single();

  if (completeError || !completedSession) {
    throw new SecurityError('Failed to complete session', 409);
  }

  const questionIds = completedSession.all_question_ids || completedSession.question_ids || [];
  const userAnswers = completedSession.user_answers || [];
  const report = computeSessionReport(userAnswers, questionIds.length);
  const sessionComplete = questionIds.length > 0 && userAnswers.length >= questionIds.length;
  const activityOutcome = await classifyActivityOutcome('recall', sessionComplete, report.mastery_score ?? null);
  const recommendation = buildActivityRecommendation({
    activityType: 'recall',
    outcome: activityOutcome,
    sourceNoteId: completedSession.source_note_id || null
  });
  const sessionXpEarned = userAnswers.reduce((sum, answer) => sum + (answer.xp_earned || 0), 0);

  await Promise.all([
    updateTopicPerformance(ctx.userId, completedSession.level, completedSession.topic, report.mastery_score),
    recordSessionActivity(ctx.userId, userAnswers),
    recordPlatformActivity(ctx.userId),
    sessionXpEarned > 0
      ? updateTopicXp(ctx.userId, completedSession.unit_id, completedSession.topic, sessionXpEarned)
      : Promise.resolve(null)
  ]);

  const scope = await getUserCurriculumScope(ctx.userId);

  await updateDailyChallengeProgress(
    ctx.userId,
    scope?.active_group_id,
    'sessions_completed',
    1
  ).catch(() => null);

  const [{ data: freshRecallStats }, freshPlatformStats] = await Promise.all([
    supabase.from('user_recall_stats').select('*').eq('user_id', ctx.userId).maybeSingle(),
    getPlatformStats(ctx.userId)
  ]);

  const mergedStats = {
    ...(freshRecallStats || {}),
    ...freshPlatformStats
  };

  const newlyAwarded = await checkAndAwardAchievements(ctx.userId, mergedStats);

  if (completedSession.challenge_id) {
    try {
      const { completeDailyChallenge } = await import('./challenge-engine.js');
      await completeDailyChallenge(ctx.userId, completedSession.challenge_id, completedSession.session_id);
    } catch (err) {
      console.error('[RECALL_DAILY_CHALLENGE_COMPLETION_ERROR]', JSON.stringify({
        user_id: ctx.userId,
        challenge_id: completedSession.challenge_id,
        session_id: completedSession.session_id,
        error: err.message
      }));
    }
  }

  return res.status(200).json({
    success: true,
    report,
    activity_outcome: activityOutcome,
    source_note_id: completedSession.source_note_id || null,
    recommendation,
    streak_info: null,
    newly_awarded: newlyAwarded.map((achievement) => ({
      id: achievement.id,
      name: achievement.name,
      icon: achievement.icon,
      description: achievement.description
    }))
  });
}

async function getNotifications(req, res, ctx) {
  const requestedLimit = Number.parseInt(req.query.limit, 10);
  const requestedOffset = Number.parseInt(req.query.offset, 10);
  const limit = Number.isFinite(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 100) : 50;
  const offset = Number.isFinite(requestedOffset) ? Math.max(requestedOffset, 0) : 0;
  const notificationModule = req.query.notification_module || null;
  const unreadOnly = req.query.unreadOnly === 'true';
  const now = new Date().toISOString();
  const startedAt = Date.now();
  const requestId = String(
    req.headers?.['x-vercel-id'] ||
    req.headers?.['x-request-id'] ||
    req.headers?.['x-correlation-id'] ||
    'notification-' + Date.now() + '-' + Math.random().toString(36).slice(2, 9)
  ).slice(0, 160);
  const diagnosticContext = {
    request_id: requestId,
    user_id: ctx.userId,
    notification_module: notificationModule,
    unread_only: unreadOnly,
    limit,
    offset,
    expiry_filter: 'expires_at IS NULL OR expires_at > request_time'
  };
  const describeError = (error) => error ? {
    code: error.code || null,
    message: error.message || 'Unknown database error',
    details: error.details || null,
    hint: error.hint || null
  } : null;
  const logDiagnostic = (event, details, level = 'error') => {
    const payload = JSON.stringify({
      ...diagnosticContext,
      ...details,
      elapsed_ms: Date.now() - startedAt
    });
    const label = '[NOTIFICATIONS_DIAGNOSTIC][' + event + ']';
    if (level === 'warn') console.warn(label, payload);
    else console.error(label, payload);
  };

  const applyFilters = (query, includeExpiry) => {
    let next = query
      .eq('user_id', ctx.userId)
      .eq('is_dismissed', false);

    if (includeExpiry) {
      next = next.or('expires_at.is.null,expires_at.gt.' + now);
    }
    if (notificationModule) next = next.eq('module', notificationModule);
    if (unreadOnly) next = next.eq('is_read', false);
    return next;
  };

  let listResult;
  let unreadResult;
  try {
    [listResult, unreadResult] = await Promise.all([
      applyFilters(supabase.from('notifications').select('*', { count: 'exact' }), true)
        .order('created_at', { ascending: false })
        .range(offset, offset + limit - 1),
      supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', ctx.userId)
        .eq('is_read', false)
        .eq('is_dismissed', false)
        .or('expires_at.is.null,expires_at.gt.' + now)
    ]);
  } catch (error) {
    logDiagnostic('QUERY_REJECTED', {
      error: describeError(error),
      phase: 'parallel_list_and_unread_count'
    });
    throw new SecurityError('Notification retrieval failed. Diagnostic reference: ' + requestId, 500);
  }

  if (listResult.error || unreadResult.error) {
    logDiagnostic('QUERY_ERROR', {
      list_error: describeError(listResult.error),
      unread_count_error: describeError(unreadResult.error),
      list_rows: Array.isArray(listResult.data) ? listResult.data.length : null,
      list_count: listResult.count ?? null,
      unread_count: unreadResult.count ?? null
    });
    throw new SecurityError('Notification retrieval failed. Diagnostic reference: ' + requestId, 500);
  }

  let notifications = listResult.data || [];
  let total = listResult.count || 0;

  if (notifications.length === 0 && (unreadResult.count || 0) > 0 && offset === 0 && !notificationModule) {
    let fallbackResult;
    try {
      fallbackResult = await applyFilters(
        supabase.from('notifications').select('*', { count: 'exact' }),
        false
      )
        .order('created_at', { ascending: false })
        .range(0, limit - 1);
    } catch (error) {
      logDiagnostic('FALLBACK_REJECTED', {
        error: describeError(error),
        primary_list_count: listResult.count ?? null,
        unread_count: unreadResult.count || 0
      });
      throw new SecurityError('Notification details could not be retrieved. Diagnostic reference: ' + requestId, 500);
    }

    if (fallbackResult.error) {
      logDiagnostic('FALLBACK_QUERY_ERROR', {
        error: describeError(fallbackResult.error),
        primary_list_count: listResult.count ?? null,
        unread_count: unreadResult.count || 0,
        fallback_rows: Array.isArray(fallbackResult.data) ? fallbackResult.data.length : null,
        fallback_count: fallbackResult.count ?? null
      });
      throw new SecurityError('Notification details could not be retrieved. Diagnostic reference: ' + requestId, 500);
    }

    const fallbackRows = Array.isArray(fallbackResult.data) ? fallbackResult.data : [];
    notifications = fallbackRows.filter((item) =>
      !item.expires_at || new Date(item.expires_at).getTime() > Date.now()
    );
    total = fallbackResult.count || notifications.length;

    logDiagnostic('LIST_COUNT_MISMATCH', {
      primary_rows: Array.isArray(listResult.data) ? listResult.data.length : null,
      primary_count: listResult.count ?? null,
      unread_count: unreadResult.count || 0,
      fallback_rows: fallbackRows.length,
      fallback_visible_rows: notifications.length,
      fallback_count: fallbackResult.count ?? null,
      fallback_error: null
    }, 'warn');
  }

  if (notifications.length === 0 && (unreadResult.count || 0) > 0) {
    logDiagnostic('EMPTY_LIST_WITH_UNREAD', {
      list_rows: notifications.length,
      list_count: total,
      unread_count: unreadResult.count || 0,
      fallback_attempted: offset === 0 && !notificationModule,
      filters: { notification_module: notificationModule, unread_only: unreadOnly }
    });
  }

  return res.status(200).json({
    notifications,
    total,
    unread_count: unreadResult.count || 0,
    limit,
    offset,
    diagnostic_id: requestId
  });
}

async function markNotificationRead(body, res, ctx) {
  if (!body.notification_id) throw new SecurityError('notification_id required', 400);
  const { error } = await supabase
    .from('notifications')
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq('id', body.notification_id)
    .eq('user_id', ctx.userId);

  if (error) throw new SecurityError('Unable to update notification', 500);
  return res.status(200).json({ success: true });
}

async function markAllNotificationsRead(res, ctx) {
  const { error } = await supabase
    .from('notifications')
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq('user_id', ctx.userId)
    .eq('is_read', false)
    .eq('is_dismissed', false);

  if (error) throw new SecurityError('Unable to update notifications', 500);
  return res.status(200).json({ success: true });
}

async function dismissNotification(body, res, ctx) {
  if (!body.notification_id) throw new SecurityError('notification_id required', 400);
  const { error } = await supabase
    .from('notifications')
    .update({ is_dismissed: true, dismissed_at: new Date().toISOString() })
    .eq('id', body.notification_id)
    .eq('user_id', ctx.userId);

  if (error) throw new SecurityError('Unable to dismiss notification', 500);
  return res.status(200).json({ success: true });
}

async function getNotificationPrefs(req, res, ctx) {
  const { data, error } = await supabase
    .from('notification_preferences')
    .select('module, in_app, email, push, updated_at')
    .eq('user_id', ctx.userId);

  if (error) throw new SecurityError('Unable to load notification preferences', 500);
  return res.status(200).json(data || []);
}

async function updateNotificationPrefs(body, res, ctx) {
  const preferences = body.preferences && typeof body.preferences === 'object' ? body.preferences : {};
  const entries = Object.entries(preferences).map(([module, settings]) => ({
    user_id: ctx.userId,
    module,
    in_app: settings.in_app !== undefined ? Boolean(settings.in_app) : true,
    email: settings.email !== undefined ? Boolean(settings.email) : false,
    push: settings.push !== undefined ? Boolean(settings.push) : false,
    updated_at: new Date().toISOString()
  }));

  if (!entries.length) throw new SecurityError('At least one notification preference is required', 400);
  const { error } = await supabase
    .from('notification_preferences')
    .upsert(entries, { onConflict: 'user_id,module' });

  if (error) throw new SecurityError('Unable to save notification preferences', 500);
  return res.status(200).json({ success: true });
}
