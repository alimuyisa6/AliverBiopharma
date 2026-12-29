import crypto from 'crypto';
import { supabase } from '../core.js';
import { requireAuth, SecurityError } from '../security-middleware.js';
import { getUserCurriculumScope } from '../curriculum.js';
import { resolveCurriculumUnitIds } from '../curriculum-tree.js';
import { getCurriculumLinkedContentIds, filterQueryByCurriculumUnit } from '../curriculum-content-links.js';
import { assertLearningCountryGroupAccess } from '../curriculum-country.js';

const QUESTION_FIELDS = 'id,question_text,option_a,option_b,option_c,option_d,difficulty,question_type,question_data,image_url,image_alt_text,concept_id,concept_name,subtopic,learning_objective,unit_id,created_at';

async function getQuestionScope(userId) {
  const scope = await getUserCurriculumScope(userId);
  if (!scope?.active_group_id) throw new SecurityError('Your curriculum context is not set.', 403);
  await assertLearningCountryGroupAccess(userId, scope.active_group_id);
  return scope;
}

export async function searchQuestionBank(req, res, ctx) {
  requireAuth(ctx);
  const scope = await getQuestionScope(ctx.userId);
  const search = String(req.query.search || '').trim().slice(0, 160);
  const difficulty = String(req.query.difficulty || '').trim();
  const questionType = String(req.query.question_type || '').trim();
  const unitId = String(req.query.unit_id || '').trim();
  const concept = String(req.query.concept || '').trim().slice(0, 100);
  const page = Math.max(0, Number.parseInt(req.query.page, 10) || 0);
  const limit = Math.min(40, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));

  if (difficulty && !['easy', 'medium', 'hard'].includes(difficulty)) {
    throw new SecurityError('Invalid difficulty filter.', 400);
  }

  const curriculumUnitIds = await getActiveGroupCurriculumUnitIds(scope.active_group_id, unitId);
  if (!curriculumUnitIds.length) return res.status(200).json({ questions: [], total: 0, page, limit, has_more: false });

  let query = supabase
    .from('quiz_questions')
    .select(QUESTION_FIELDS, { count: 'exact' })
    .eq('status', 'published')
    .eq('is_active', true)
    .eq('is_note_practice', false);

  if (unitId) {
    const linkedQuestionIds = await getCurriculumLinkedContentIds(unitId, 'quiz_question');
    query = filterQueryByCurriculumUnit(query, unitId, linkedQuestionIds);
  } else {
    const { data: links, error: linksError } = await supabase
      .from('learning_content_links')
      .select('content_id')
      .in('curriculum_unit_id', curriculumUnitIds)
      .eq('content_type', 'quiz_question');
    if (linksError) throw new SecurityError('Unable to resolve linked question resources.', 500);
    const candidateQuestionIds = [...new Set((links || [])
      .map((link) => String(link.content_id || ''))
      .filter((id) => /^[a-zA-Z0-9_-]+$/.test(id)))];
    const { data: linkedQuestions, error: linkedQuestionsError } = candidateQuestionIds.length
      ? await supabase.from('quiz_questions').select('id,unit_id').in('id', candidateQuestionIds).eq('status', 'published').eq('is_active', true).eq('is_note_practice', false)
      : { data: [], error: null };
    if (linkedQuestionsError) throw new SecurityError('Unable to validate linked question resources.', 500);
    const linkedQuestionIds = (linkedQuestions || [])
      .filter((question) => !question.unit_id || curriculumUnitIds.includes(question.unit_id))
      .map((question) => String(question.id));
    query = linkedQuestionIds.length
      ? query.or(`unit_id.in.(${curriculumUnitIds.join(',')}),id.in.(${linkedQuestionIds.join(',')})`)
      : query.in('unit_id', curriculumUnitIds);
  }
  if (search) query = query.textSearch('search_vector', search, { type: 'websearch', config: 'english' });
  if (difficulty) query = query.eq('difficulty', difficulty);
  if (questionType) query = query.eq('question_type', questionType);
  if (concept) query = query.ilike('concept_name', '%' + concept.replace(/[%_]/g, '') + '%');

  const { data, error, count } = await query
    .order('created_at', { ascending: false })
    .range(page * limit, page * limit + limit - 1);

  if (error) {
    console.error('[QUESTION_BANK_SEARCH_ERROR]', { user_id: ctx.userId, message: error.message });
    throw new SecurityError('Unable to search the question bank.', 500);
  }

  const unitIds = [...new Set((data || []).map((row) => row.unit_id).filter(Boolean))];
  const { data: units, error: unitError } = unitIds.length
    ? await supabase.from('curriculum_units').select('id,name,node_type').in('id', unitIds)
    : { data: [], error: null };
  if (unitError) throw new SecurityError('Unable to load question topics.', 500);
  const unitMap = new Map((units || []).map((unit) => [String(unit.id), unit]));

  return res.status(200).json({
    questions: (data || []).map((question) => ({
      ...question,
      curriculum_unit: unitMap.get(String(question.unit_id)) || null
    })),
    total: count || 0,
    page,
    limit,
    has_more: (page + 1) * limit < (count || 0)
  });
}


async function getActiveGroupCurriculumUnitIds(groupId, selectedUnitId = '') {
  const { data, error } = await supabase
    .from('curriculum_units')
    .select('id, parent_id, node_type')
    .eq('group_id', groupId)
    .eq('is_active', true);
  if (error) throw new SecurityError('Unable to resolve your curriculum resources.', 500);

  const curriculumUnitIds = resolveCurriculumUnitIds(data || [], selectedUnitId);
  if (curriculumUnitIds === null) throw new SecurityError('The selected curriculum area is not available in your programme.', 403);
  return curriculumUnitIds;
}

export async function getTestBlueprints(req, res, ctx) {
  requireAuth(ctx);
  const { data, error } = await supabase
    .from('learning_test_blueprints')
    .select('id,title,description,filters,question_count,is_archived,created_at,updated_at')
    .eq('user_id', ctx.userId)
    .eq('is_archived', false)
    .order('updated_at', { ascending: false });
  if (error) throw new SecurityError('Unable to load saved tests.', 500);

  const ids = (data || []).map((item) => item.id);
  const { data: items, error: itemError } = ids.length
    ? await supabase.from('learning_test_blueprint_items')
        .select('blueprint_id,question_id,position')
        .in('blueprint_id', ids)
        .order('position', { ascending: true })
    : { data: [], error: null };
  if (itemError) throw new SecurityError('Unable to load saved test questions.', 500);

  const questionIds = [...new Set((items || []).map((item) => item.question_id))];
  const { data: questions, error: questionError } = questionIds.length
    ? await supabase.from('quiz_questions')
        .select('id,question_text,difficulty,question_type,concept_name,unit_id')
        .in('id', questionIds)
    : { data: [], error: null };
  if (questionError) throw new SecurityError('Unable to load saved test previews.', 500);

  const questionMap = new Map((questions || []).map((item) => [String(item.id), item]));
  const itemsByBlueprint = new Map();
  for (const item of items || []) {
    if (!itemsByBlueprint.has(item.blueprint_id)) itemsByBlueprint.set(item.blueprint_id, []);
    const question = questionMap.get(String(item.question_id));
    if (question) itemsByBlueprint.get(item.blueprint_id).push({ ...item, question });
  }

  return res.status(200).json({
    blueprints: (data || []).map((item) => ({
      ...item,
      items: itemsByBlueprint.get(item.id) || []
    }))
  });
}

export async function saveTestBlueprint(body, res, ctx) {
  requireAuth(ctx);
  const scope = await getQuestionScope(ctx.userId);
  const title = String(body.title || '').trim().slice(0, 120);
  const description = String(body.description || '').trim().slice(0, 500);
  const questionIds = [...new Set((Array.isArray(body.question_ids) ? body.question_ids : [])
    .map((id) => Number(id))
    .filter((id) => Number.isSafeInteger(id) && id > 0))];

  if (!title) throw new SecurityError('Give your custom test a title.', 400);
  if (questionIds.length < 2 || questionIds.length > 40) {
    throw new SecurityError('Select between 2 and 40 questions.', 400);
  }

  const { data: validQuestions, error: questionError } = await supabase
    .from('quiz_questions')
    .select('id,unit_id')
    .in('id', questionIds)
    .eq('status', 'published')
    .eq('is_active', true)
    .eq('is_note_practice', false);
  if (questionError) throw new SecurityError('Unable to validate selected questions.', 500);
  if ((validQuestions || []).length !== questionIds.length) {
    throw new SecurityError('Some selected questions are no longer available.', 409);
  }

  const unitIds = [...new Set((validQuestions || []).map((item) => item.unit_id).filter(Boolean))];
  const { data: units, error: unitError } = await supabase
    .from('curriculum_units')
    .select('id,group_id')
    .in('id', unitIds)
    .eq('group_id', scope.active_group_id)
    .eq('is_active', true)
    .eq('node_type', 'lesson');
  if (unitError) throw new SecurityError('Unable to validate question curriculum access.', 500);
  if ((units || []).length !== unitIds.length) {
    throw new SecurityError('Selected questions must belong to your active curriculum.', 403);
  }

  const filters = body.filters && typeof body.filters === 'object' && !Array.isArray(body.filters)
    ? body.filters : {};
  let blueprintId = body.blueprint_id || null;

  if (blueprintId) {
    const { data: owned, error: ownerError } = await supabase
      .from('learning_test_blueprints')
      .select('id')
      .eq('id', blueprintId)
      .eq('user_id', ctx.userId)
      .eq('is_archived', false)
      .maybeSingle();
    if (ownerError || !owned) throw new SecurityError('Saved test not found.', 404);

    const { error: updateError } = await supabase
      .from('learning_test_blueprints')
      .update({ title, description: description || null, filters, updated_at: new Date().toISOString() })
      .eq('id', blueprintId)
      .eq('user_id', ctx.userId);
    if (updateError) throw new SecurityError('Unable to update the saved test.', 500);

    const { error: deleteError } = await supabase
      .from('learning_test_blueprint_items')
      .delete()
      .eq('blueprint_id', blueprintId);
    if (deleteError) throw new SecurityError('Unable to replace saved test questions.', 500);
  } else {
    const { data: inserted, error: insertError } = await supabase
      .from('learning_test_blueprints')
      .insert({
        user_id: ctx.userId,
        title,
        description: description || null,
        filters,
        question_count: 0
      })
      .select('id')
      .single();
    if (insertError || !inserted) throw new SecurityError('Unable to create the saved test.', 500);
    blueprintId = inserted.id;
  }

  const rows = questionIds.map((question_id, index) => ({
    blueprint_id: blueprintId,
    question_id,
    position: index + 1
  }));
  const { error: itemsError } = await supabase
    .from('learning_test_blueprint_items')
    .insert(rows);
  if (itemsError) throw new SecurityError('Unable to save the selected test questions.', 500);

  return res.status(200).json({
    success: true,
    blueprint_id: blueprintId,
    question_count: questionIds.length
  });
}

export async function archiveTestBlueprint(body, res, ctx) {
  requireAuth(ctx);
  if (!body.blueprint_id) throw new SecurityError('blueprint_id required.', 400);
  const { data, error } = await supabase
    .from('learning_test_blueprints')
    .update({ is_archived: true, updated_at: new Date().toISOString() })
    .eq('id', body.blueprint_id)
    .eq('user_id', ctx.userId)
    .select('id')
    .maybeSingle();
  if (error || !data) throw new SecurityError('Saved test not found.', 404);
  return res.status(200).json({ success: true });
}



async function cleanupCustomTestSession(sessionId, userId) {
  const { error } = await supabase
    .from('user_quiz_sessions')
    .delete()
    .eq('id', sessionId)
    .eq('user_id', userId);
  if (error) {
    console.error('[CUSTOM_TEST_SESSION_CLEANUP_ERROR]', JSON.stringify({
      code: error.code || null,
      message: error.message
    }));
  }
}

async function cleanupCustomTestAttempt(attemptId, userId) {
  const { error } = await supabase
    .from('quiz_attempts')
    .delete()
    .eq('id', attemptId)
    .eq('user_id', userId);
  if (error) {
    console.error('[CUSTOM_TEST_ATTEMPT_CLEANUP_ERROR]', JSON.stringify({
      code: error.code || null,
      message: error.message
    }));
  }
}

export async function startCustomTest(body, res, ctx) {
  requireAuth(ctx);
  const scope = await getQuestionScope(ctx.userId);
  const blueprintId = String(body.blueprint_id || '');
  if (!blueprintId) throw new SecurityError('Choose a saved test before starting.', 400);

  const { data: blueprint, error: blueprintError } = await supabase
    .from('learning_test_blueprints')
    .select('id,title,filters')
    .eq('id', blueprintId)
    .eq('user_id', ctx.userId)
    .eq('is_archived', false)
    .maybeSingle();
  if (blueprintError || !blueprint) throw new SecurityError('Saved test not found.', 404);

  const { data: items, error: itemError } = await supabase
    .from('learning_test_blueprint_items')
    .select('question_id,position')
    .eq('blueprint_id', blueprintId)
    .order('position', { ascending: true });
  if (itemError) throw new SecurityError('Unable to load your saved test.', 500);
  const ids = (items || []).map((item) => Number(item.question_id));
  if (ids.length < 2 || ids.length > 40) throw new SecurityError('A custom test must contain between 2 and 40 questions.', 400);

  const { data: questions, error: questionError } = await supabase
    .from('quiz_questions')
    .select('id,unit_id,version')
    .in('id', ids)
    .eq('status', 'published')
    .eq('is_active', true)
    .eq('is_note_practice', false);
  if (questionError || (questions || []).length !== ids.length) {
    throw new SecurityError('Some questions in this saved test are no longer available.', 409);
  }

  const unitIds = [...new Set((questions || []).map((item) => item.unit_id))];
  if (unitIds.length !== 1) throw new SecurityError('Custom tests must currently use questions from one lesson.', 400);

  const { data: unit, error: unitError } = await supabase
    .from('curriculum_units')
    .select('id,name,group_id,node_type,curriculum_groups!inner(level_id,name,curriculum_levels(id,display_name))')
    .eq('id', unitIds[0])
    .eq('group_id', scope.active_group_id)
    .eq('node_type', 'lesson')
    .eq('is_active', true)
    .maybeSingle();
  if (unitError || !unit) throw new SecurityError('This test is not available in your active curriculum.', 403);

  const questionMap = new Map((questions || []).map((item) => [Number(item.id), item]));
  const orderedQuestions = ids.map((id) => questionMap.get(id));
  const questionSetHash = crypto.createHash('sha256').update(ids.join('|')).digest('hex');
  const now = new Date().toISOString();
  const runScope = 'custom_test:' + crypto.randomUUID();
  const { data: session, error: sessionError } = await supabase
    .from('user_quiz_sessions')
    .insert({
      user_id: ctx.userId,
      unit_id: unit.id,
      group_id: unit.group_id,
      block_number: 0,
      level: unit.curriculum_groups?.curriculum_levels?.display_name || null,
      topic: unit.name,
      state: {
        question_ids: ids,
        answers: {},
        current_question: 0,
        answered_questions: [],
        question_started_at: {},
        tab_switch_timestamps: [],
        integrity_monitoring_started: false,
        last_heartbeat: null,
        autosave_version: 0,
        session_version: 1,
        mode: 'exam',
        started_at: now,
        session_status: 'active',
        question_set_hash: questionSetHash,
        custom_test: true,
        blueprint_id: blueprintId
      },
      tab_switches: 0,
      max_tab_switches: 3,
      auto_submitted: false,
      status: 'active',
      mode: 'exam',
      question_set_hash: questionSetHash,
      started_at: now,
      activity_scope: runScope,
      source_note_id: null
    })
    .select('id')
    .single();
  if (sessionError || !session) throw new SecurityError('Unable to start your custom test.', 500);

  const { data: latest, error: latestError } = await supabase
    .from('quiz_attempts')
    .select('attempt_number')
    .eq('user_id', ctx.userId)
    .eq('unit_id', unit.id)
    .eq('block_number', 0)
    .order('attempt_number', { ascending: false })
    .limit(1);
  if (latestError) {
    await cleanupCustomTestSession(session.id, ctx.userId);
    throw new SecurityError('Unable to prepare your test attempt.', 500);
  }
  const attemptNumber = Number(latest?.[0]?.attempt_number || 0) + 1;

  const { data: attemptId, error: attemptError } = await supabase.rpc('atomic_create_quiz_attempt_with_context', {
    p_user_id: ctx.userId,
    p_unit_id: unit.id,
    p_group_id: unit.group_id,
    p_level_id: unit.curriculum_groups?.level_id || null,
    p_session_id: session.id,
    p_block_number: 0,
    p_attempt_number: attemptNumber,
    p_status: 'active',
    p_started_at: now,
    p_question_set_hash: questionSetHash,
    p_total_questions: ids.length,
    p_activity_scope: runScope,
    p_source_note_id: null
  });
  if (attemptError || !attemptId) {
    console.error('[CUSTOM_TEST_ATTEMPT_RPC_ERROR]', JSON.stringify({
      code: attemptError?.code || null,
      message: attemptError?.message || 'No attempt ID returned'
    }));
    await cleanupCustomTestSession(session.id, ctx.userId);
    throw new SecurityError('Unable to create your test attempt.', 500);
  }

  const { error: runError } = await supabase
    .from('learning_test_runs')
    .insert({
      user_id: ctx.userId,
      blueprint_id: blueprintId,
      attempt_id: attemptId,
      question_snapshot: orderedQuestions.map((item) => ({ id: item.id, version: item.version })),
      filters: blueprint.filters || {},
      status: 'in_progress',
      started_at: now
    });
  if (runError) {
    console.error('[CUSTOM_TEST_RUN_INSERT_ERROR]', JSON.stringify({
      code: runError.code || null,
      message: runError.message
    }));
    await cleanupCustomTestAttempt(attemptId, ctx.userId);
    await cleanupCustomTestSession(session.id, ctx.userId);
    throw new SecurityError('Unable to save your test run.', 500);
  }

  return res.status(200).json({
    success: true,
    session_id: session.id,
    attempt_id: attemptId,
    unit_id: unit.id,
    unit_name: unit.name,
    block_number: 0,
    activity_scope: runScope,
    mode: 'exam',
    time_left: 600
  });
}
