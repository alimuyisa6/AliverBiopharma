/* lib/quiz/session.js */

import {
  supabase,
  recordPlatformActivity,
  updateTopicXp,
  updateUserRecords,
  updateDailyChallengeProgress,
  recordWeakConcept
} from '../core.js';

import {
  requireAuth,
  SecurityError,
  rateLimiter
} from '../security-middleware.js';

import { createNotification } from '../notifications.js';
import { getCurriculumLinkedContentIds, filterQueryByCurriculumUnit } from '../curriculum-content-links.js';
import { getUserCurriculumScope } from '../curriculum.js';
import { assertLearningCountryGroupAccess, getLearningCountryGroupIds } from '../curriculum-country.js';
import { checkUnitBlockAccess } from '../premium.js';
import { requireQuizBlockAccess } from '../authorization.js';

import {
  createIdempotencyKey,
  getStoredIdempotencyResponse
} from './idempotency.js';

import crypto from 'crypto';

const SESSION_LENGTH = 10;
const BLOCK_TIME_LIMIT_SECONDS = 600;
const BLOCK_TIME_GRACE_SECONDS = 15;
const INTEGRITY_LOCK_HOURS = 48;
const MAX_TAB_SWITCHES = 3;

const NORMAL_RETRY_COOLDOWN_HOURS = 24;

function getBlockProgress(activity) {
  const passed = new Set();
  const latestByBlock = new Map();

  for (const item of activity || []) {
    const block = Number(item.block_number);
    if (!Number.isInteger(block) || block < 0) continue;

    const status = String(item.status || '').toLowerCase();
    if (status === 'passed') passed.add(block);
    if (!item.submitted_at) continue;

    const submittedAt = new Date(item.submitted_at).getTime();
    if (!Number.isFinite(submittedAt)) continue;

    const current = latestByBlock.get(block);
    if (!current || submittedAt > current.submittedAt) {
      latestByBlock.set(block, { ...item, block, status, submittedAt });
    }
  }

  const failedBlocks = [];
  const pendingReviewBlocks = [];
  const lockedBlocks = [];
  const retryAfter = {};
  const now = Date.now();

  for (const [block, attempt] of latestByBlock) {
    if (passed.has(block) || attempt.status === 'passed') continue;

    if (attempt.status === 'pending_review') {
      pendingReviewBlocks.push(block);
      lockedBlocks.push(block);
      continue;
    }

    failedBlocks.push(block);
    const cooldownHours =
      attempt.auto_submitted && attempt.auto_submit_reason === 'tab_switch'
        ? INTEGRITY_LOCK_HOURS
        : NORMAL_RETRY_COOLDOWN_HOURS;
    const retryAt = attempt.submittedAt + cooldownHours * 60 * 60 * 1000;
    retryAfter[block] = new Date(retryAt).toISOString();

    if (retryAt > now) lockedBlocks.push(block);
  }

  return {
    completed_blocks: [...passed].sort((a, b) => a - b),
    failed_blocks: failedBlocks.sort((a, b) => a - b),
    pending_review_blocks: pendingReviewBlocks.sort((a, b) => a - b),
    locked_blocks: lockedBlocks.sort((a, b) => a - b),
    retry_after: retryAfter
  };
}

const INTEGRITY_EVENTS = [
  'tab_switch_auto_submit',
  'time_limit_auto_submit'
];

export async function getQuizTopics(req, res, ctx) {
  requireAuth(ctx);

  const { unit_id, note_id, activity_scope } = req.query;

  if (!unit_id) throw new SecurityError('unit_id required', 400);

  const unit = await getUnitWithValidation(ctx, unit_id, null);
  const activityScope = note_id ? 'note' : (activity_scope || (unit.nodeType === 'lesson' ? 'lesson' : 'theme'));
  const isCustomTestScope = /^custom_test:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(activityScope);
  if (!['theme', 'lesson', 'note'].includes(activityScope) && !isCustomTestScope) throw new SecurityError('Invalid activity scope', 400);

  if (isCustomTestScope) {
    const { data: customSession, error: customSessionError } = await supabase
      .from('user_quiz_sessions')
      .select('state,status')
      .eq('user_id', ctx.userId)
      .eq('unit_id', unit.id)
      .eq('block_number', 0)
      .eq('activity_scope', activityScope)
      .maybeSingle();

    if (customSessionError || !customSession) throw new SecurityError('Custom test session not found.', 404);
    const questionIds = Array.isArray(customSession.state?.question_ids) ? customSession.state.question_ids : [];
    if (!questionIds.length) throw new SecurityError('Custom test question set is missing.', 409);
    const submitted = customSession.status === 'submitted' || customSession.state?.session_status === 'submitted';

    return res.status(200).json({
      unit_id: unit.id,
      unit_name: unit.name,
      level_id: unit.levelId,
      level: unit.level,
      topic_image_url: unit.topicImageUrl || null,
      total_questions: questionIds.length,
      total_blocks: 1,
      completed_blocks: submitted ? [0] : [],
      failed_blocks: [],
      pending_review_blocks: [],
      locked_blocks: [],
      retry_after: {},
      all_done: submitted
    });
  }

  let questionCount = 0;
  let questionCountError = null;
  if (note_id) {
    const { data: note, error: noteError } = await supabase
      .from('notes')
      .select('id, unit_id, is_active')
      .eq('id', note_id)
      .eq('is_active', true)
      .maybeSingle();
    if (noteError || !note) throw new SecurityError('Source note not found', 404);
    if (note.unit_id !== unit.id) throw new SecurityError('Source note does not belong to this curriculum node', 400);

    const { data: links, error } = await supabase
      .from('note_quiz_questions')
      .select('question_id, quiz_questions!inner(id)')
      .eq('note_id', note_id)
      .eq('quiz_questions.status', 'published')
      .eq('quiz_questions.is_active', true)
      .eq('quiz_questions.is_note_practice', false);
    questionCountError = error;
    questionCount = links?.length || 0;
  } else {
    const linkedQuestionIds = await getCurriculumLinkedContentIds(unit.id, 'quiz_question');
    const questionCountQuery = supabase
      .from('quiz_questions')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'published')
      .eq('is_active', true)
      .eq('is_note_practice', false);
    const scopedQuestionCountQuery = filterQueryByCurriculumUnit(questionCountQuery, unit.id, linkedQuestionIds);
    const result = await scopedQuestionCountQuery;
    questionCount = result.count || 0;
    questionCountError = result.error;
  }

  if (questionCountError) {
    console.error('[QUIZ_TOPICS_COUNT_ERROR]', JSON.stringify({
      user_id: ctx.userId,
      unit_id: unit.id,
      error: questionCountError.message
    }));

    throw new SecurityError('Unable to load quiz questions', 500);
  }

  const totalBlocks = questionCount ? Math.ceil(questionCount / SESSION_LENGTH) : 0;

  let activityQuery = supabase
    .from('quiz_attempts')
    .select('block_number, submitted_at, status, auto_submitted, auto_submit_reason')
    .eq('user_id', ctx.userId)
    .eq('unit_id', unit.id);
  activityQuery = note_id ? activityQuery.eq('source_note_id', note_id) : activityQuery.is('source_note_id', null);
  if (!note_id) {
    if (activityScope === 'lesson') activityQuery = activityQuery.or('activity_scope.eq.lesson,activity_scope.is.null');
    else activityQuery = activityQuery.eq('activity_scope', activityScope);
  }
  const { data: activity, error: activityError } = await activityQuery;

  if (activityError) {
    console.error('[QUIZ_TOPICS_ACTIVITY_ERROR]', JSON.stringify({
      user_id: ctx.userId,
      unit_id: unit.id,
      error: activityError.message
    }));

    throw new SecurityError('Unable to load quiz progress', 500);
  }

  const progress = getBlockProgress(activity);
  const passedBlocks = progress.completed_blocks;
  const failedBlocks = progress.failed_blocks;

  return res.status(200).json({
    unit_id: unit.id,
    unit_name: unit.name,
    level_id: unit.levelId,
    level: unit.level,
    topic_image_url: unit.topicImageUrl || null,
    total_questions: questionCount || 0,
    total_blocks: totalBlocks,
    completed_blocks: passedBlocks,
    failed_blocks: failedBlocks,
    pending_review_blocks: progress.pending_review_blocks,
    locked_blocks: progress.locked_blocks,
    retry_after: progress.retry_after,
    all_done: totalBlocks > 0 && passedBlocks.length === totalBlocks
  });
}

export async function listQuizTopics(req, res, ctx) {
  requireAuth(ctx);

  const scope = await getUserCurriculumScope(ctx.userId);

  if (!scope?.active_group_id) {
    return res.status(200).json({ level: null, topics: [] });
  }
  const allowedGroupIds = await getLearningCountryGroupIds(ctx.userId);
  if (!allowedGroupIds.includes(scope.active_group_id)) return res.status(200).json({ level: null, topics: [] });

  const { data: units, error: unitsError } = await supabase
    .from('curriculum_units')
    .select('id, name, group_id, topic_image_url')
    .eq('group_id', scope.active_group_id)
    .eq('is_active', true)
    .order('display_order');

  if (unitsError) {
    console.error('[QUIZ_LIST_UNITS_ERROR]', JSON.stringify({
      user_id: ctx.userId,
      error: unitsError.message
    }));

    throw new SecurityError('Unable to load quiz topics', 500);
  }

  if (!units?.length) {
    return res.status(200).json({ level: scope.active_level_name || null, topics: [] });
  }

  const unitIds = units.map((unit) => unit.id);

  const { data: questionRows, error: questionError } = await supabase
    .from('quiz_questions')
    .select('id, unit_id')
    .in('unit_id', unitIds)
    .eq('status', 'published')
    .eq('is_active', true)
    .eq('is_note_practice', false);

  if (questionError) {
    console.error('[QUIZ_LIST_QUESTIONS_ERROR]', JSON.stringify({
      user_id: ctx.userId,
      error: questionError.message
    }));

    throw new SecurityError('Unable to load quiz question counts', 500);
  }

  const countMap = new Map();
  const countedByUnit = new Map();

  for (const row of questionRows || []) {
    if (!countedByUnit.has(row.unit_id)) countedByUnit.set(row.unit_id, new Set());
    countedByUnit.get(row.unit_id).add(String(row.id));
  }

  // Canonical links can associate a question with a lesson even when the
  // question's legacy unit_id points at another node in the same curriculum.
  const { data: questionLinks, error: questionLinksError } = await supabase
    .from('learning_content_links')
    .select('curriculum_unit_id, content_id')
    .in('curriculum_unit_id', unitIds)
    .eq('content_type', 'quiz_question');

  if (questionLinksError) {
    console.error('[QUIZ_LIST_QUESTION_LINKS_ERROR]', JSON.stringify({
      user_id: ctx.userId,
      error: questionLinksError.message
    }));
    throw new SecurityError('Unable to load curriculum question links', 500);
  }

  const linkedQuestionIds = [...new Set((questionLinks || [])
    .map((link) => String(link.content_id))
    .filter(Boolean))];

  if (linkedQuestionIds.length) {
    const { data: linkedQuestions, error: linkedQuestionsError } = await supabase
      .from('quiz_questions')
      .select('id')
      .in('id', linkedQuestionIds)
      .eq('status', 'published')
      .eq('is_active', true)
      .eq('is_note_practice', false);

    if (linkedQuestionsError) {
      console.error('[QUIZ_LIST_LINKED_QUESTIONS_ERROR]', JSON.stringify({
        user_id: ctx.userId,
        error: linkedQuestionsError.message
      }));
      throw new SecurityError('Unable to resolve curriculum-linked questions', 500);
    }

    const validIds = new Set((linkedQuestions || []).map((question) => String(question.id)));
    for (const link of questionLinks || []) {
      const questionId = String(link.content_id);
      if (!validIds.has(questionId)) continue;
      if (!countedByUnit.has(link.curriculum_unit_id)) countedByUnit.set(link.curriculum_unit_id, new Set());
      const unitQuestionIds = countedByUnit.get(link.curriculum_unit_id);
      if (unitQuestionIds.has(questionId)) continue;
      unitQuestionIds.add(questionId);
    }
  }

  for (const [unitId, questionIdsForUnit] of countedByUnit.entries()) {
    countMap.set(unitId, questionIdsForUnit.size);
  }

  const { data: activity, error: activityError } = await supabase
    .from('quiz_attempts')
    .select('unit_id, block_number, submitted_at, status, auto_submitted, auto_submit_reason')
    .eq('user_id', ctx.userId)
    .in('unit_id', unitIds);

  if (activityError) {
    console.error('[QUIZ_LIST_ACTIVITY_ERROR]', JSON.stringify({
      user_id: ctx.userId,
      error: activityError.message
    }));

    throw new SecurityError('Unable to load quiz progress', 500);
  }

  const activityByUnit = new Map();

  for (const item of activity || []) {
    if (!activityByUnit.has(item.unit_id)) {
      activityByUnit.set(item.unit_id, []);
    }

    activityByUnit.get(item.unit_id).push(item);
  }

  const topics = [];

  for (const unit of units) {
    const questionCount = countMap.get(unit.id) || 0;
    const totalBlocks = questionCount ? Math.ceil(questionCount / SESSION_LENGTH) : 0;
    const unitActivity = activityByUnit.get(unit.id) || [];

    const progress = getBlockProgress(unitActivity);
    const completedBlocks = progress.completed_blocks;
    const failedBlocks = progress.failed_blocks;

    topics.push({
      unit_id: unit.id,
      topic_name: unit.name,
      topic_image_url: unit.topic_image_url || null,
      question_count: questionCount,
      total_blocks: totalBlocks,
      completed_blocks: completedBlocks,
      failed_blocks: failedBlocks,
      pending_review_blocks: progress.pending_review_blocks,
      locked_blocks: progress.locked_blocks,
      retry_after: progress.retry_after,
      all_done: totalBlocks > 0 && completedBlocks.length === totalBlocks
    });
  }

  return res.status(200).json({ level: scope.active_level_name || null, topics });
}

export async function getQuizBlock(req, res, ctx) {
  requireAuth(ctx);

  const { unit_id, block_number, note_id, activity_scope } = req.query;

  if (!unit_id || block_number === undefined) {
    throw new SecurityError('unit_id and block_number required', 400);
  }

  const blockNum = Number.parseInt(block_number, 10);

  if (!Number.isInteger(blockNum) || blockNum < 0) {
    throw new SecurityError('Invalid block_number', 400);
  }

  const unit = await getUnitWithValidation(ctx, unit_id, blockNum);

  await requireQuizBlockAccess(ctx, {
    unitId: unit.id,
    blockNumber: blockNum
  });

  const isCustomTestScope = /^custom_test:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(activity_scope || ''));

  if (isCustomTestScope) {
    const { data: customSession, error: customSessionError } = await supabase
      .from('user_quiz_sessions')
      .select('id,state,status,auto_submitted,tab_switches,max_tab_switches,started_at,mode')
      .eq('user_id', ctx.userId)
      .eq('unit_id', unit.id)
      .eq('block_number', blockNum)
      .eq('activity_scope', activity_scope)
      .maybeSingle();

    if (customSessionError || !customSession || customSession.state?.custom_test !== true) {
      throw new SecurityError('Custom test session not found.', 404);
    }
    if (customSession.status !== 'active' || customSession.auto_submitted) {
      throw new SecurityError('This custom test is no longer active.', 409);
    }

    const elapsed = secondsElapsed(customSession);
    if (elapsed > BLOCK_TIME_LIMIT_SECONDS + BLOCK_TIME_GRACE_SECONDS) {
      await expireSession(ctx, unit, blockNum, customSession, 'time_expired');
      throw new SecurityError('This custom test has expired and was automatically submitted.', 403);
    }

    const response = {
      success: true,
      resumed: true,
      session_id: customSession.id,
      tab_switches: customSession.tab_switches || 0,
      max_allowed: customSession.max_tab_switches || MAX_TAB_SWITCHES,
      time_left: Math.max(0, BLOCK_TIME_LIMIT_SECONDS - elapsed),
      mode: 'exam'
    };

    if (idempotency_key) {
      await createIdempotencyKey(ctx.userId, 'quiz_start_session', idempotency_key, response, 200);
    }

    return res.status(200).json(response);
  }

  const integrity = await getIntegrityLock(ctx.userId, unit.id, blockNum);

  if (integrity.locked) {
    throw new SecurityError(
      `Block locked due to integrity violation. Try again in ${integrity.hoursLeft} hour(s).`,
      403
    );
  }

  const session = await getSession(ctx, unit.id, blockNum, { noteId: note_id || null, activityScope: note_id ? 'note' : activity_scope || null });

  if (!session) {
    throw new SecurityError('No active quiz session. Please start this block from the Quiz page.', 403);
  }

  if (session.auto_submitted) {
    throw new SecurityError('This block was auto-submitted due to a violation and is locked.', 403);
  }

  const elapsed = secondsElapsed(session);

  if (elapsed > BLOCK_TIME_LIMIT_SECONDS + BLOCK_TIME_GRACE_SECONDS) {
    await expireSession(ctx, unit, blockNum, session, 'time_expired');

    throw new SecurityError('This quiz block has expired and was automatically submitted.', 403);
  }

  const questionIds = getSessionQuestionIds(session);

  if (!questionIds.length) {
    throw new SecurityError('Session question set missing', 500);
  }

  const { data: questions, error } = await supabase
    .from('quiz_questions')
    .select('id, question_text, option_a, option_b, option_c, option_d, difficulty, image_url, image_alt_text, status, version, question_type, question_data')
    .in('id', questionIds)
    .eq('unit_id', unit.id)
    .eq('status', 'published')
    .eq('is_active', true)
    .eq('is_note_practice', false);

  if (error) {
    console.error('[QUIZ_BLOCK_QUESTION_ERROR]', JSON.stringify({
      user_id: ctx.userId,
      session_id: session.id,
      error: error.message
    }));

    throw new SecurityError('Unable to load quiz questions', 500);
  }

  const questionMap = new Map();

  for (const question of questions || []) {
    questionMap.set(String(question.id), question);
  }

  const orderedQuestions = questionIds
    .map((id) => questionMap.get(String(id)))
    .filter(Boolean);

  if (orderedQuestions.length !== questionIds.length) {
    throw new SecurityError('Some session questions are no longer available', 409);
  }

  const priorAnswers =
    session.state?.answers && typeof session.state.answers === 'object'
      ? session.state.answers
      : {};

  const answeredSoFar = orderedQuestions.map((question) => {
    const answer = priorAnswers[String(question.id)] || priorAnswers[question.id] || null;
    if (!answer || session.mode !== 'exam') return answer;
    return {
      selected: answer.selected,
      selected_option: answer.selected_option,
      permanent: Boolean(answer.permanent),
      answered_at: answer.answered_at
    };
  });

  const timeLeft = Math.max(0, BLOCK_TIME_LIMIT_SECONDS - elapsed);

  return res.status(200).json({
    questions: orderedQuestions,
    block_number: blockNum,
    prior_answers: answeredSoFar,
    time_left: timeLeft,
    tab_switches: session.tab_switches || 0,
    max_tab_switches: session.max_tab_switches || MAX_TAB_SWITCHES,
    monitoring_started:
      session.state?.integrity_monitoring_started === true ||
      Object.keys(
        session.state?.answers && typeof session.state.answers === 'object'
          ? session.state.answers
          : {}
      ).length > 0
  });
}

export async function getSessionStatus(req, res, ctx) {
  requireAuth(ctx);

  const { unit_id, block_number, note_id, activity_scope } = req.query;

  if (unit_id && block_number !== undefined) {
    const blockNum = Number.parseInt(block_number, 10);

    if (!Number.isInteger(blockNum) || blockNum < 0) {
      throw new SecurityError('Invalid block_number', 400);
    }

    const unit = await getUnitWithValidation(ctx, unit_id, null);
    const session = await getSession(ctx, unit.id, blockNum, { noteId: note_id || null, activityScope: note_id ? 'note' : activity_scope || null });

    if (!session) {
      return res.status(200).json({ exists: false });
    }

    return formatSessionResponse(res, session);
  }

  const scope = await getUserCurriculumScope(ctx.userId);

  if (!scope?.active_group_id) {
    return res.status(200).json({ exists: false });
  }

  await assertLearningCountryGroupAccess(ctx.userId, scope.active_group_id);

  const { data: activeUnits, error: activeUnitsError } = await supabase
    .from('curriculum_units')
    .select('id')
    .eq('group_id', scope.active_group_id)
    .eq('is_active', true);

  if (activeUnitsError) throw new SecurityError('Unable to validate active curriculum sessions', 500);
  const allowedUnitIds = (activeUnits || []).map((unit) => unit.id);
  if (!allowedUnitIds.length) return res.status(200).json({ exists: false });

  // Refresh restoration must only consider active sessions for units in the selected country curriculum.
  let sessionsQuery = supabase
    .from('user_quiz_sessions')
    .select('*')
    .eq('user_id', ctx.userId)
    .eq('status', 'active')
    .eq('auto_submitted', false)
    .in('unit_id', allowedUnitIds);
  const scopedSessionsQuery = note_id
    ? sessionsQuery.eq('source_note_id', note_id)
    : sessionsQuery.is('source_note_id', null);
  let finalSessionsQuery = unit_id ? scopedSessionsQuery.eq('unit_id', unit_id) : scopedSessionsQuery;
  if (activity_scope && activity_scope !== 'note') {
    if (activity_scope === 'lesson') finalSessionsQuery = finalSessionsQuery.or('activity_scope.eq.lesson,activity_scope.is.null');
    else finalSessionsQuery = finalSessionsQuery.eq('activity_scope', activity_scope);
  } else if (!note_id) {
    finalSessionsQuery = finalSessionsQuery.or('activity_scope.is.null,activity_scope.eq.lesson');
  }
  const { data: sessions, error } = await finalSessionsQuery.order('updated_at', { ascending: false }).limit(1);

  if (error) {
    throw new SecurityError('Unable to load quiz session', 500);
  }

  const session = sessions?.[0] || null;

  if (!session) {
    return res.status(200).json({ exists: false });
  }

  return formatSessionResponse(res, session);
}

export async function startSession(body, res, ctx) {
  requireAuth(ctx);

  const { unit_id, block_number, mode = 'study', idempotency_key, note_id = null, activity_scope = null } = body;

  if (!unit_id || block_number === undefined) {
    throw new SecurityError('unit_id and block_number required', 400);
  }

  const blockNum = Number.parseInt(block_number, 10);

  if (!Number.isInteger(blockNum) || blockNum < 0) {
    throw new SecurityError('Invalid block_number', 400);
  }

  if (!['study', 'exam'].includes(mode)) {
    throw new SecurityError('Invalid quiz mode', 400);
  }

  const ip = ctx.clientIp || 'unknown';

  if (!(await rateLimiter.check(ip, ctx.userId, 'quiz_start_session'))) {
    throw new SecurityError('Too many quiz start requests', 429);
  }

  if (idempotency_key) {
    const stored = await getStoredIdempotencyResponse(
      ctx.userId,
      'quiz_start_session',
      idempotency_key
    );

    if (stored) {
      return res.status(200).json(stored);
    }
  }

  const unit = await getUnitWithValidation(ctx, unit_id, blockNum);
  const resolvedScope = note_id ? 'note' : (activity_scope || (unit.nodeType === 'lesson' ? 'lesson' : 'theme'));
  const isCustomTestScope = /^custom_test:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(resolvedScope);
  if (!['theme', 'lesson', 'note'].includes(resolvedScope) && !isCustomTestScope) throw new SecurityError('Invalid activity scope', 400);
  if (isCustomTestScope) {
    if (mode !== 'exam' || note_id) throw new SecurityError('Custom tests must run in exam mode.', 400);
    const { data: customSession, error: customSessionError } = await supabase
      .from('user_quiz_sessions')
      .select('id,state,status,auto_submitted,tab_switches,max_tab_switches,started_at')
      .eq('user_id', ctx.userId)
      .eq('unit_id', unit.id)
      .eq('block_number', blockNum)
      .eq('activity_scope', resolvedScope)
      .maybeSingle();

    if (customSessionError || !customSession || customSession.state?.custom_test !== true) {
      throw new SecurityError('Custom test session not found.', 404);
    }
    if (customSession.status !== 'active' || customSession.auto_submitted) {
      throw new SecurityError('This custom test is no longer active.', 409);
    }

    const elapsed = secondsElapsed(customSession);
    if (elapsed > BLOCK_TIME_LIMIT_SECONDS + BLOCK_TIME_GRACE_SECONDS) {
      await expireSession(ctx, unit, blockNum, customSession, 'time_expired');
      throw new SecurityError('This custom test has expired and was automatically submitted.', 403);
    }

    const response = {
      success: true,
      resumed: true,
      session_id: customSession.id,
      tab_switches: customSession.tab_switches || 0,
      max_allowed: customSession.max_tab_switches || MAX_TAB_SWITCHES,
      time_left: Math.max(0, BLOCK_TIME_LIMIT_SECONDS - elapsed),
      mode: 'exam'
    };
    if (idempotency_key) await createIdempotencyKey(ctx.userId, 'quiz_start_session', idempotency_key, response, 200);
    return res.status(200).json(response);
  }
  if (note_id && activity_scope && activity_scope !== 'note') throw new SecurityError('Source note requires note activity scope', 400);
  if (resolvedScope === 'lesson' && unit.nodeType !== 'lesson') throw new SecurityError('Lesson scope requires a lesson node', 400);
  // Theme-scoped quizzes can start from any curriculum container above a lesson.
  // The Quiz page lists Pharmacy course units and school topics as selectable roots;
  // their descendants provide the questions for the selected block.
  const themeScopeNodeTypes = ['program', 'unit', 'topic', 'sub_course_unit', 'subtopic', 'theme'];
  if (resolvedScope === 'theme' && !themeScopeNodeTypes.includes(unit.nodeType)) {
    throw new SecurityError('Theme scope requires a curriculum unit, topic, subtopic, or theme node', 400);
  }
  if (note_id) {
    const { data: sourceNote, error: sourceNoteError } = await supabase
      .from('notes')
      .select('id, unit_id, is_active')
      .eq('id', note_id)
      .eq('is_active', true)
      .maybeSingle();
    if (sourceNoteError || !sourceNote) throw new SecurityError('Source note not found', 404);
    if (sourceNote.unit_id !== unit.id) throw new SecurityError('Source note does not belong to this curriculum node', 400);
  }

  const integrity = await getIntegrityLock(ctx.userId, unit.id, blockNum);

  if (integrity.locked) {
    throw new SecurityError(
      `Block locked due to integrity violation. Try again in ${integrity.hoursLeft} hour(s).`,
      403
    );
  }

  let submittedAttemptsQuery = supabase
    .from('quiz_attempts')
    .select('id, status, submitted_at, auto_submitted, auto_submit_reason')
    .eq('user_id', ctx.userId)
    .eq('unit_id', unit.id)
    .eq('block_number', blockNum);
  submittedAttemptsQuery = note_id ? submittedAttemptsQuery.eq('source_note_id', note_id) : submittedAttemptsQuery.is('source_note_id', null);
  if (!note_id) {
    if (resolvedScope === 'lesson') submittedAttemptsQuery = submittedAttemptsQuery.or('activity_scope.eq.lesson,activity_scope.is.null');
    else submittedAttemptsQuery = submittedAttemptsQuery.eq('activity_scope', resolvedScope);
  }
  const { data: submittedAttempts, error: submittedAttemptError } = await submittedAttemptsQuery
    .not('submitted_at', 'is', null)
    .order('submitted_at', { ascending: false });

  const submittedAttempt = submittedAttempts?.[0] || null;

  if (submittedAttemptError) {
    console.error('[QUIZ_START_ATTEMPT_LOOKUP_ERROR]', JSON.stringify({
      user_id: ctx.userId,
      unit_id: unit.id,
      block_number: blockNum,
      error: submittedAttemptError.message
    }));
    throw new SecurityError('Unable to verify quiz block completion', 500);
  }

  if (submittedAttempt) {
    const hasPassedAttempt = (submittedAttempts || []).some(
      (attempt) => String(attempt.status || '').toLowerCase() === 'passed'
    );

    if (hasPassedAttempt) {
      throw new SecurityError(
        'This quiz block has already been passed and cannot be entered again.',
        409
      );
    }

    const cooldownHours =
      submittedAttempt.auto_submitted &&
      submittedAttempt.auto_submit_reason === 'tab_switch'
        ? INTEGRITY_LOCK_HOURS
        : NORMAL_RETRY_COOLDOWN_HOURS;
    const submittedAt = new Date(submittedAttempt.submitted_at).getTime();
    const remainingMs = submittedAt + cooldownHours * 60 * 60 * 1000 - Date.now();

    if (Number.isFinite(submittedAt) && remainingMs > 0) {
      const remainingMinutes = Math.ceil(remainingMs / 60000);
      const remainingHours = Math.floor(remainingMinutes / 60);
      const minutes = remainingMinutes % 60;
      const remaining = remainingHours > 0
        ? remainingHours + 'h ' + minutes + 'm'
        : minutes + ' minute(s)';
      throw new SecurityError(
        'This block was not passed. You can retry in ' + remaining + '.',
        403
      );
    }
  }

  const existing = await getSession(ctx, unit.id, blockNum, { noteId: note_id, activityScope: resolvedScope });

  if (existing) {
    if (
      existing.auto_submitted ||
      String(existing.status).toLowerCase() === 'submitted'
    ) {
      // A failed attempt becomes retryable when its cooldown expires.
      if (!submittedAttempt) {
        throw new SecurityError(
          'This block has already been submitted. Please refresh your quiz topics.',
          409
        );
      }

      const { error: deleteSubmittedSessionError } = await supabase
        .from('user_quiz_sessions')
        .delete()
        .eq('id', existing.id)
        .eq('user_id', ctx.userId);

      if (deleteSubmittedSessionError) {
        throw new SecurityError('Unable to prepare this block for a retry.', 500);
      }
    } else if (String(existing.status).toLowerCase() === 'active') {
      const elapsed = secondsElapsed(existing);

      if (elapsed > BLOCK_TIME_LIMIT_SECONDS + BLOCK_TIME_GRACE_SECONDS) {
        await expireSession(ctx, unit, blockNum, existing, 'time_expired');

        throw new SecurityError('This quiz block has expired and was automatically submitted.', 403);
      }

      const response = {
        success: true,
        resumed: true,
        session_id: existing.id,
        tab_switches: existing.tab_switches || 0,
        max_allowed: existing.max_tab_switches || MAX_TAB_SWITCHES,
        time_left: Math.max(0, BLOCK_TIME_LIMIT_SECONDS - elapsed),
        mode: existing.mode || mode
      };

      if (idempotency_key) {
        await createIdempotencyKey(
          ctx.userId,
          'quiz_start_session',
          idempotency_key,
          response,
          200
        );
      }

      return res.status(200).json(response);
    } else {
      await supabase
        .from('user_quiz_sessions')
        .delete()
        .eq('id', existing.id)
        .eq('user_id', ctx.userId);
    }
  }

  // Normal quiz sessions must use only the normal quiz question bank.
  // Challenge question selection belongs exclusively to the dedicated
  // challenge session architecture and must never enter /quiz.
  const questionIds = await selectBlockQuestionIds(
    unit.id,
    blockNum,
    mode,
    null,
    note_id
  );

  if (!questionIds.length) {
    throw new SecurityError('No questions found for this block', 404);
  }

  const questionSetHash = hashQuestionSet(questionIds);
  const nowIso = new Date().toISOString();

  const sessionState = {
    question_ids: questionIds,
    answers: {},
    current_question: 0,
    answered_questions: [],
    question_started_at: {},
    tab_switch_timestamps: [],
    // Tab-switch integrity monitoring activates only after the first answer
    // is successfully persisted by the answer endpoint.
    integrity_monitoring_started: false,
    last_heartbeat: null,
    autosave_version: 0,
    session_version: 1,
    mode,
    started_at: nowIso,
    session_status: 'active',
    question_set_hash: questionSetHash
  };

  const { data: insertedSession, error: insertError } = await supabase
    .from('user_quiz_sessions')
    .insert({
      user_id: ctx.userId,
      unit_id: unit.id,
      group_id: unit.groupId,
      block_number: blockNum,
      level: unit.levelName,
      topic: unit.name,
      state: sessionState,
      tab_switches: 0,
      max_tab_switches: MAX_TAB_SWITCHES,
      auto_submitted: false,
      status: 'active',
      mode,
      question_set_hash: questionSetHash,
      started_at: nowIso,
      activity_scope: resolvedScope,
      source_note_id: note_id || null
    })
    .select()
    .single();

  if (insertError) {
    console.error('[QUIZ_START_SESSION_INSERT_ERROR]', JSON.stringify({
      user_id: ctx.userId,
      unit_id: unit.id,
      block_number: blockNum,
      error: insertError.message
    }));

    throw new SecurityError('Failed to create quiz session', 500);
  }

  const attemptNumber = await getNextAttemptNumber(ctx.userId, unit.id, blockNum);

  const { data: attemptId, error: attemptError } = await supabase.rpc('atomic_create_quiz_attempt_with_context', {
    p_user_id: ctx.userId,
    p_unit_id: unit.id,
    p_group_id: unit.groupId,
    p_level_id: unit.levelId || null,
    p_session_id: insertedSession.id,
    p_block_number: blockNum,
    p_attempt_number: attemptNumber,
    p_status: 'active',
    p_started_at: nowIso,
    p_question_set_hash: questionSetHash,
    p_total_questions: questionIds.length,
    p_activity_scope: resolvedScope,
    p_source_note_id: note_id || null
  });

  if (attemptError) {
    console.error('[QUIZ_START_ATTEMPT_CREATE_ERROR]', JSON.stringify({
      user_id: ctx.userId,
      session_id: insertedSession.id,
      error: attemptError.message
    }));

    await supabase
      .from('user_quiz_sessions')
      .delete()
      .eq('id', insertedSession.id)
      .eq('user_id', ctx.userId);

    throw new SecurityError('Failed to create quiz attempt', 500);
  }

  const response = {
    success: true,
    resumed: false,
    session_id: insertedSession.id,
    tab_switches: 0,
    max_allowed: MAX_TAB_SWITCHES,
    time_left: BLOCK_TIME_LIMIT_SECONDS,
    mode
  };

  if (idempotency_key) {
    await createIdempotencyKey(
      ctx.userId,
      'quiz_start_session',
      idempotency_key,
      response,
      200
    );
  }

  return res.status(200).json(response);
}

async function getUnitWithValidation(ctx, unitId, blockNumber) {
  const scope = await getUserCurriculumScope(ctx.userId);

  if (!scope?.active_group_id) {
    throw new SecurityError('Your curriculum context is not set.', 403);
  }
  await assertLearningCountryGroupAccess(ctx.userId, scope.active_group_id);

  const { data: unit, error } = await supabase
    .from('curriculum_units')
    .select('id, name, group_id, node_type, topic_image_url, curriculum_groups!inner(level_id, name, curriculum_levels(id, display_name, unit_label, group_label, icon, color))')
    .eq('id', unitId)
    .eq('group_id', scope.active_group_id)
    .eq('is_active', true)
    .maybeSingle();

  if (error) {
    console.error('[QUIZ_UNIT_LOOKUP_ERROR]', JSON.stringify({
      user_id: ctx.userId,
      unit_id: unitId,
      error: error.message
    }));

    throw new SecurityError('Unable to validate quiz unit', 500);
  }

  if (!unit) {
    throw new SecurityError('Unit not found or not available in your curriculum.', 404);
  }

  if (blockNumber !== null) {
    const { data: authUser } = await supabase.auth.admin.getUserById(ctx.userId);
    const access = await checkUnitBlockAccess(
      authUser?.user?.email || null,
      ctx.userId,
      unit.id,
      blockNumber
    );

    if (!access.allowed) {
      if (access.reason === 'restricted') {
        throw new SecurityError('Your access to this content has been restricted.', 403);
      }

      throw new SecurityError('This block requires premium access.', 403);
    }
  }

  const group = unit.curriculum_groups;
  const level = group?.curriculum_levels || null;

  return {
    id: unit.id,
    name: unit.name,
    groupId: unit.group_id,
    groupName: group?.name || null,
    levelId: level?.id || null,
    levelName: level?.display_name || null,
    topicImageUrl: unit.topic_image_url || null,
    nodeType: unit.node_type,
    level
  };
}

async function getSession(ctx, unitId, blockNumber, context = {}) {
  let query = supabase
    .from('user_quiz_sessions')
    .select('*')
    .eq('user_id', ctx.userId)
    .eq('unit_id', unitId)
    .eq('block_number', blockNumber);
  query = context.noteId ? query.eq('source_note_id', context.noteId) : query.is('source_note_id', null);
  if (context.activityScope) {
    if (context.activityScope === 'lesson') query = query.or('activity_scope.eq.lesson,activity_scope.is.null');
    else query = query.eq('activity_scope', context.activityScope);
  } else {
    query = query.or('activity_scope.is.null,activity_scope.eq.lesson');
  }
  const { data, error } = await query.maybeSingle();

  if (error) {
    console.error('[QUIZ_SESSION_LOOKUP_ERROR]', JSON.stringify({
      user_id: ctx.userId,
      unit_id: unitId,
      block_number: blockNumber,
      error: error.message
    }));

    throw new SecurityError('Unable to load quiz session', 500);
  }

  return data || null;
}

async function getIntegrityLock(userId, unitId, blockNumber) {
  const { data, error } = await supabase
    .from('quiz_security_logs')
    .select('id, event_type, details, created_at')
    .eq('user_id', userId)
    .in('event_type', INTEGRITY_EVENTS)
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) {
    console.error('[QUIZ_INTEGRITY_LOCK_LOOKUP_ERROR]', JSON.stringify({
      user_id: userId,
      unit_id: unitId,
      block_number: blockNumber,
      error: error.message
    }));

    throw new SecurityError('Unable to verify quiz integrity status', 500);
  }

  const now = Date.now();
  let latestViolation = null;

  for (const row of data || []) {
    const details = row.details && typeof row.details === 'object' ? row.details : {};

    if (row.event_type === 'time_limit_auto_submit' && details.no_lock === true) {
      continue;
    }

    const loggedUnitId = details.unit_id || details.unitId || null;
    const loggedBlock = details.block_number ?? details.blockNumber ?? null;

    if (!loggedUnitId || !loggedBlock) {
      continue;
    }

    if (String(loggedUnitId) !== String(unitId)) {
      continue;
    }

    if (Number(loggedBlock) !== Number(blockNumber)) {
      continue;
    }

    const created = new Date(row.created_at).getTime();

    if (!Number.isFinite(created)) {
      continue;
    }

    if (now - created >= INTEGRITY_LOCK_HOURS * 60 * 60 * 1000) {
      continue;
    }

    latestViolation = { ...row, createdMs: created };
    break;
  }

  if (!latestViolation) {
    return { locked: false, hoursLeft: 0, locked_until: null };
  }

  const lockedUntilMs = latestViolation.createdMs + INTEGRITY_LOCK_HOURS * 60 * 60 * 1000;
  const remainingMs = Math.max(0, lockedUntilMs - now);
  const hoursLeft = Math.max(1, Math.ceil(remainingMs / (60 * 60 * 1000)));

  return {
    locked: true,
    hoursLeft,
    locked_until: new Date(lockedUntilMs).toISOString(),
    event_type: latestViolation.event_type,
    violation_id: latestViolation.id
  };
}

function secondsElapsed(session) {
  const startedStr =
    session.state?.started_at ||
    session.started_at ||
    session.created_at ||
    session.updated_at;

  const started = new Date(startedStr).getTime();

  if (!Number.isFinite(started)) {
    return 0;
  }

  return Math.max(0, Math.floor((Date.now() - started) / 1000));
}

function getSessionQuestionIds(session) {
  if (Array.isArray(session.state?.question_ids) && session.state.question_ids.length) {
    return session.state.question_ids.map((id) => Number(id)).filter(Number.isInteger);
  }

  if (Array.isArray(session.question_ids) && session.question_ids.length) {
    return session.question_ids.map((id) => Number(id)).filter(Number.isInteger);
  }

  if (Array.isArray(session.all_question_ids) && session.all_question_ids.length) {
    return session.all_question_ids.map((id) => Number(id)).filter(Number.isInteger);
  }

  return [];
}

async function expireSession(ctx, unit, blockNumber, session, reason) {
  const now = new Date().toISOString();

  const updatedState = {
    ...(session.state && typeof session.state === 'object' ? session.state : {}),
    auto_submitted_at: now,
    auto_submit_reason: reason,
    session_status: 'auto_submitted'
  };

  const { error: sessionError } = await supabase
    .from('user_quiz_sessions')
    .update({
      auto_submitted: true,
      status: 'submitted',
      state: updatedState,
      updated_at: now
    })
    .eq('id', session.id)
    .eq('user_id', ctx.userId);

  if (sessionError) {
    console.error('[QUIZ_EXPIRE_SESSION_ERROR]', JSON.stringify({
      user_id: ctx.userId,
      session_id: session.id,
      error: sessionError.message
    }));

    throw new SecurityError('Unable to expire quiz session', 500);
  }

  const { data: activeAttempt } = await supabase
    .from('quiz_attempts')
    .select('id')
    .eq('user_id', ctx.userId)
    .eq('session_id', session.id)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (activeAttempt) {
    const { error: finalizeError } = await supabase.rpc('atomic_finalize_quiz_attempt', {
      p_attempt_id: activeAttempt.id,
      p_user_id: ctx.userId,
      p_score: 0,
      p_total_questions: getSessionQuestionIds(session).length,
      p_percentage: 0,
      p_passed: false,
      p_xp_earned: 0,
      p_time_taken: secondsElapsed(session),
      p_auto_submitted: true,
      p_auto_submit_reason: reason,
      p_tab_switches: session.tab_switches || 0
    });

    if (finalizeError) {
      console.error('[QUIZ_EXPIRE_ATTEMPT_ERROR]', JSON.stringify({
        user_id: ctx.userId,
        attempt_id: activeAttempt.id,
        error: finalizeError.message
      }));
    }
  }

  if (reason === 'tab_switch') {
    const { error: securityError } = await supabase
      .from('quiz_security_logs')
      .insert({
        user_id: ctx.userId,
        event_type: 'tab_switch_auto_submit',
        details: {
          unit_id: unit.id,
          block_number: blockNumber,
          reason,
          session_id: session.id,
          max_allowed: MAX_TAB_SWITCHES,
          created_at: now
        }
      });

    if (securityError) {
      console.error('[QUIZ_SECURITY_LOG_ERROR]', JSON.stringify({
        user_id: ctx.userId,
        session_id: session.id,
        error: securityError.message
      }));
    }
  } else {
    const { error: securityError } = await supabase
      .from('quiz_security_logs')
      .insert({
        user_id: ctx.userId,
        event_type: 'time_limit_auto_submit',
        details: {
          unit_id: unit.id,
          block_number: blockNumber,
          reason,
          session_id: session.id,
          max_allowed: MAX_TAB_SWITCHES,
          created_at: now,
          no_lock: true
        }
      });

    if (securityError) {
      console.error('[QUIZ_SECURITY_LOG_ERROR]', JSON.stringify({
        user_id: ctx.userId,
        session_id: session.id,
        error: securityError.message
      }));
    }
  }

  const { error: eventError } = await supabase
    .from('quiz_session_events')
    .insert({
      session_id: session.id,
      user_id: ctx.userId,
      event_type: 'session_expired',
      metadata: {
        reason,
        unit_id: unit.id,
        block_number: blockNumber
      }
    });

  if (eventError) {
    console.error('[QUIZ_SESSION_EVENT_ERROR]', JSON.stringify({
      user_id: ctx.userId,
      session_id: session.id,
      error: eventError.message
    }));
  }

  try {
    await createNotification(ctx.userId, 'quiz_auto_submitted', {
      topic_name: unit.name,
      block_number: blockNumber + 1
    });
  } catch (err) {
    console.error('[QUIZ_AUTO_SUBMIT_NOTIFICATION_ERROR]', JSON.stringify({
      user_id: ctx.userId,
      error: err.message
    }));
  }
}

async function selectBlockQuestionIds(unitId, blockNumber, mode, challengeQuestionIds = null, noteId = null) {
  if (Array.isArray(challengeQuestionIds) && challengeQuestionIds.length) {
    const normalized = challengeQuestionIds
      .map((id) => Number(id))
      .filter(Number.isInteger);

    const { data: challengeQuestions, error: challengeQuestionError } = await supabase
      .from('quiz_questions')
      .select('id, version')
      .in('id', normalized)
      .eq('unit_id', unitId)
      .eq('status', 'published')
      .eq('is_active', true)
    .eq('is_note_practice', false);

    if (challengeQuestionError) {
      console.error('[QUIZ_CHALLENGE_QUESTION_SELECTION_ERROR]', JSON.stringify({
        unit_id: unitId,
        block_number: blockNumber,
        error: challengeQuestionError.message
      }));

      throw new SecurityError('Unable to load challenge questions', 500);
    }

    const availableIds = new Set((challengeQuestions || []).map((item) => Number(item.id)));
    const selected = normalized.filter((id) => availableIds.has(id));

    if (!selected.length || selected.length !== normalized.length) {
      throw new SecurityError('Challenge question set is no longer available', 409);
    }

    return selected;
  }

  if (noteId) {
    const { data: noteLinks, error: noteLinksError } = await supabase
      .from('note_quiz_questions')
      .select('question_id, display_order')
      .eq('note_id', noteId)
      .order('display_order', { ascending: true });
    if (noteLinksError) throw new SecurityError('Unable to load note quiz questions', 500);
    const linkedIds = (noteLinks || []).map((row) => Number(row.question_id));
    if (!linkedIds.length) return [];
    const { data: noteQuestions, error: noteQuestionsError } = await supabase
      .from('quiz_questions')
      .select('id, version')
      .in('id', linkedIds)
      .eq('status', 'published')
      .eq('is_active', true)
      .eq('is_note_practice', false);
    if (noteQuestionsError) throw new SecurityError('Unable to load note quiz questions', 500);
    const questionMap = new Map((noteQuestions || []).map((row) => [Number(row.id), row]));
    const ordered = linkedIds.map((id) => questionMap.get(id)).filter(Boolean);
    const offset = blockNumber * SESSION_LENGTH;
    const selected = ordered.slice(offset, offset + SESSION_LENGTH);
    if (mode === 'exam') {
      for (let i = selected.length - 1; i > 0; i--) {
        const j = crypto.randomInt(0, i + 1);
        [selected[i], selected[j]] = [selected[j], selected[i]];
      }
    }
    return selected.map((item) => Number(item.id));
  }

  const linkedQuestionIds = await getCurriculumLinkedContentIds(unitId, 'quiz_question');
  const questionQuery = supabase
    .from('quiz_questions')
    .select('id, version')
    .eq('status', 'published')
    .eq('is_active', true)
    .order('id', { ascending: true })
    .eq('is_note_practice', false);
  const scopedQuestionQuery = filterQueryByCurriculumUnit(questionQuery, unitId, linkedQuestionIds);
  const { data, error } = await scopedQuestionQuery;

  if (error) {
    console.error('[QUIZ_QUESTION_SELECTION_ERROR]', JSON.stringify({
      unit_id: unitId,
      block_number: blockNumber,
      error: error.message
    }));

    throw new SecurityError('Unable to load quiz questions', 500);
  }

  if (!data?.length) {
    return [];
  }

  const offset = blockNumber * SESSION_LENGTH;
  const selected = data.slice(offset, offset + SESSION_LENGTH);

  if (mode === 'exam') {
    for (let i = selected.length - 1; i > 0; i--) {
      const j = crypto.randomInt(0, i + 1);

      [selected[i], selected[j]] = [selected[j], selected[i]];
    }
  }

  return selected.map((item) => Number(item.id));
}

function hashQuestionSet(questionIds) {
  const normalized = questionIds
    .map((id) => Number(id))
    .sort((a, b) => a - b);

  return crypto
    .createHash('sha256')
    .update(normalized.join(','))
    .digest('hex');
}

async function getNextAttemptNumber(userId, unitId, blockNumber) {
  const { count, error } = await supabase
    .from('quiz_attempts')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('unit_id', unitId)
    .eq('block_number', blockNumber);

  if (error) {
    console.error('[QUIZ_ATTEMPT_NUMBER_ERROR]', JSON.stringify({
      user_id: userId,
      unit_id: unitId,
      block_number: blockNumber,
      error: error.message
    }));

    throw new SecurityError('Unable to determine quiz attempt number', 500);
  }

  return (count || 0) + 1;
}

function formatSessionResponse(res, session) {
  const elapsed = secondsElapsed(session);

  return res.status(200).json({
    exists: true,
    session: {
      session_id: session.id,
      unit_id: session.unit_id,
      level: session.level,
      topic: session.topic,
      block_number: session.block_number,
      tab_switches: session.tab_switches || 0,
      max_allowed: session.max_tab_switches || MAX_TAB_SWITCHES,
      remaining: Math.max(
        0,
        (session.max_tab_switches || MAX_TAB_SWITCHES) - (session.tab_switches || 0)
      ),
      auto_submitted: session.auto_submitted || false,
      time_left: Math.max(0, BLOCK_TIME_LIMIT_SECONDS - elapsed),
      updated_at: session.updated_at,
      mode: session.mode || 'study',
      monitoring_started: session.state?.integrity_monitoring_started === true ||
        (session.state?.answers && Object.keys(session.state.answers).length > 0)
    }
  });
}
