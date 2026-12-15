import { supabase, getPlatformStats, getPlatformLeaderboard, recordPlatformActivity, computeRankTitle, computeXpProgress, computeRecallLevel, computeAccuracy } from './core.js';
import { requireAuth, SecurityError } from './security-middleware.js';
import { getRequestCurriculumScope, getGroupUnitIds } from './curriculum.js';

export async function handler(req, res, path, ctx) {
  requireAuth(ctx);

  if (req.method !== 'GET') {
    throw new SecurityError('Method not allowed', 405);
  }

  if (path !== 'summary') {
    throw new SecurityError('Invalid action', 400);
  }

  return getSummary(req, res, ctx);
}


async function getActiveUnitIds(ctx, scopePromise) {
  const scope = scopePromise
    ? await scopePromise
    : await getRequestCurriculumScope(ctx);

  if (!scope?.active_group_id) return [];

  return getGroupUnitIds(scope.active_group_id);
}

async function getRecallSummary(userId) {
  const { data } = await supabase
    .from('user_recall_stats')
    .select('total_xp, total_sessions, total_questions, excellent_count, strong_count, developing_count, best_mastery, mastery')
    .eq('user_id', userId)
    .maybeSingle();

  if (!data) {
    return {
      available: true,
      total_xp: 0,
      total_sessions: 0,
      total_questions: 0,
      excellent_count: 0,
      strong_count: 0,
      developing_count: 0,
      best_mastery: 0,
      topics_practiced: 0,
      accuracy: 0
    };
  }

  return {
    available: true,
    total_xp: data.total_xp || 0,
    total_sessions: data.total_sessions || 0,
    total_questions: data.total_questions || 0,
    excellent_count: data.excellent_count || 0,
    strong_count: data.strong_count || 0,
    developing_count: data.developing_count || 0,
    best_mastery: data.best_mastery || 0,
    topics_practiced: Object.keys(data.mastery || {}).length,
    accuracy: computeAccuracy(
      data.excellent_count || 0,
      data.strong_count || 0,
      data.total_questions || 0
    )
  };
}

async function getQuizSummary(userId) {
  const [
    legacyRes,
    attemptsRes,
    legacyPassedRes,
    legacyFailedRes,
    attemptsPassedRes,
    attemptsFailedRes
  ] = await Promise.all([
    supabase
      .from('user_quiz_activity')
      .select('topic, block_number, percentage, passed, time_taken, completed_at, unit_id', { count: 'exact' })
      .eq('user_id', userId)
      .order('completed_at', { ascending: false })
      .limit(50),
    supabase
      .from('quiz_attempts')
      .select('unit_id, block_number, percentage, passed, time_taken, submitted_at', { count: 'exact' })
      .eq('user_id', userId)
      .not('submitted_at', 'is', null)
      .order('submitted_at', { ascending: false })
      .limit(50),
    supabase.from('user_quiz_activity').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('passed', true),
    supabase.from('user_quiz_activity').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('passed', false),
    supabase.from('quiz_attempts').select('id', { count: 'exact', head: true }).eq('user_id', userId).not('submitted_at', 'is', null).eq('passed', true),
    supabase.from('quiz_attempts').select('id', { count: 'exact', head: true }).eq('user_id', userId).not('submitted_at', 'is', null).eq('passed', false)
  ]);

  const legacyRows = (legacyRes.data || []).map((row) => ({
    unit_key: row.unit_id || row.topic,
    topic: row.topic,
    block_number: row.block_number,
    percentage: Number(row.percentage) || 0,
    passed: !!row.passed,
    time_taken: row.time_taken || 0,
    completed_at: row.completed_at
  }));

  const attemptRows = (attemptsRes.data || []).map((row) => ({
    unit_key: row.unit_id,
    topic: null,
    unit_id: row.unit_id,
    block_number: row.block_number,
    percentage: Number(row.percentage) || 0,
    passed: !!row.passed,
    time_taken: row.time_taken || 0,
    completed_at: row.submitted_at
  }));

  const attemptUnitIds = [...new Set(attemptRows.map((row) => row.unit_id).filter(Boolean))];

  if (attemptUnitIds.length) {
    const { data: units } = await supabase
      .from('curriculum_units')
      .select('id, name')
      .in('id', attemptUnitIds);

    const unitNameMap = new Map((units || []).map((unit) => [unit.id, unit.name]));

    for (const row of attemptRows) {
      row.topic = unitNameMap.get(row.unit_id) || null;
    }
  }

  const rows = [...legacyRows, ...attemptRows].sort(
    (a, b) => new Date(b.completed_at || 0) - new Date(a.completed_at || 0)
  );

  if (!rows.length) {
    return {
      available: true,
      blocks_completed: 0,
      recent_pass_rate: 0,
      score_trend: [],
      passed_count: 0,
      failed_count: 0,
      topics_attempted: 0,
      total_attempts: (legacyRes.count || 0) + (attemptsRes.count || 0),
      average_score: 0,
      total_time_seconds: 0,
      last_activity_at: null
    };
  }

  const recentRows = rows.slice(0, 50);
  const uniqueBlocks = new Set(rows.map((row) => `${row.unit_key}:${row.block_number}`));
  const uniqueTopics = new Set(rows.map((row) => row.topic).filter(Boolean));
  const averageScore = Math.round(rows.reduce((sum, row) => sum + row.percentage, 0) / rows.length);
  const totalTime = rows.reduce((sum, row) => sum + row.time_taken, 0);

  return {
    available: true,
    blocks_completed: uniqueBlocks.size,
    recent_pass_rate: Math.round((recentRows.filter((row) => row.passed).length / recentRows.length) * 100),
    score_trend: recentRows.slice(0, 10).reverse().map((row) => ({
      score: row.percentage,
      passed: row.passed,
      topic: row.topic,
      completed_at: row.completed_at
    })),
    passed_count: (legacyPassedRes.count || 0) + (attemptsPassedRes.count || 0),
    failed_count: (legacyFailedRes.count || 0) + (attemptsFailedRes.count || 0),
    topics_attempted: uniqueTopics.size,
    total_attempts: (legacyRes.count || 0) + (attemptsRes.count || 0),
    average_score: averageScore,
    total_time_seconds: totalTime,
    last_activity_at: rows[0]?.completed_at || null
  };
}

async function getNotesSummary(ctx, allowedUnitIdsPromise) {
  const [{ data: readingStats }, allowedUnitIds] = await Promise.all([
    supabase
      .from('note_reading_stats')
      .select('*')
      .eq('user_id', ctx.userId)
      .maybeSingle(),
    allowedUnitIdsPromise || getActiveUnitIds(ctx)
  ]);

  let continueReading = [];
  let readingAnalytics = { notes_started: 0, notes_completed: 0, average_progress: 0, recent_progress: [] };

  if (allowedUnitIds.length) {
    const { data: allowedNotes } = await supabase
      .from('notes')
      .select('id, title, unit_id')
      .in('unit_id', allowedUnitIds);
    const allowedNotesById = new Map((allowedNotes || []).map((note) => [note.id, note]));
    const allowedNoteIds = [...allowedNotesById.keys()];
    let progressRows = [];
    if (allowedNoteIds.length) {
      const [{ data: allProgress }, { data: recentProgressRows }] = await Promise.all([
        supabase
          .from('reading_progress')
          .select('note_id, scroll_percentage, last_accessed, completed')
          .eq('user_id', ctx.userId)
          .in('note_id', allowedNoteIds)
          .order('last_accessed', { ascending: false })
          .limit(500),
        supabase
          .from('reading_progress')
          .select('note_id, scroll_percentage, last_accessed')
          .eq('user_id', ctx.userId)
          .neq('completed', true)
          .gt('scroll_percentage', 5)
          .order('last_accessed', { ascending: false })
          .limit(10)
      ]);
      progressRows = recentProgressRows || [];
      const trackedProgressRows = allProgress || [];
      const progressByNote = new Map();
      trackedProgressRows.forEach((row) => {
        const note = allowedNotesById.get(row.note_id);
        if (!note) return;
        const percent = Math.max(0, Math.min(100, Number(row.scroll_percentage) || 0));
        const existing = progressByNote.get(row.note_id);
        if (!existing || String(row.last_accessed || '') > String(existing.last_accessed || '')) {
          progressByNote.set(row.note_id, { ...row, title: note.title, progress_percentage: percent });
        }
      });
      const tracked = [...progressByNote.values()];
      const completed = tracked.filter((row) => row.completed === true || row.progress_percentage >= 100).length;
      readingAnalytics = {
        notes_started: tracked.filter((row) => row.progress_percentage > 0).length,
        notes_completed: completed,
        average_progress: tracked.length ? Math.round(tracked.reduce((sum, row) => sum + row.progress_percentage, 0) / tracked.length) : 0,
        recent_progress: tracked.slice(0, 8).reverse().map((row) => ({ title: row.title || 'Study note', progress_percentage: row.progress_percentage, last_accessed: row.last_accessed }))
      };
    }

    const progressNoteIds = [...new Set((progressRows || []).map((row) => row.note_id))];
    const { data: progressNotes } = progressNoteIds.length
      ? await supabase
        .from('notes')
        .select('id, slug, title, unit_id')
        .in('id', progressNoteIds)
      : { data: [] };
    const progressNoteMap = new Map((progressNotes || []).map((row) => [String(row.id), row]));

    for (const progress of progressRows || []) {
      const note = progressNoteMap.get(String(progress.note_id));

      if (!note || !allowedUnitIds.includes(note.unit_id)) continue;

      continueReading.push({
        note_id: note.id,
        slug: note.slug,
        title: note.title,
        progress_percentage: progress.scroll_percentage
      });

      if (continueReading.length >= 3) break;
    }
  }

  return {
    available: true,
    reading_streak: readingStats?.current_streak || 0,
    notes_read_count: readingStats?.notes_read_count || 0,
    continue_reading: continueReading,
    reading_analytics: readingAnalytics
  };
}

async function getAchievementsSummary(userId) {
  const [{ count: earnedCount }, { data: earned }, { count: total }, { data: allAchievements }] = await Promise.all([
    supabase
      .from('user_achievements')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId),
    supabase
      .from('user_achievements')
      .select('achievement_id, earned_at')
      .eq('user_id', userId)
      .order('earned_at', { ascending: false })
      .limit(5),
    supabase
      .from('achievements')
      .select('id', { count: 'exact', head: true }),
    supabase
      .from('achievements')
      .select('id, name, icon, description')
  ]);

  const detailMap = new Map((allAchievements || []).map((detail) => [detail.id, detail]));

  return {
    earned_count: earnedCount || 0,
    total_count: total || 0,
    achievement_list: allAchievements || [],
    recent: (earned || []).map((item) => ({
      ...(detailMap.get(item.achievement_id) || {}),
      earned_at: item.earned_at
    }))
  };
}

async function getWeakAreasSummary(userId, unitIds) {
  if (!unitIds.length) return [];

  const { data } = await supabase
    .from('user_weak_concepts_v2')
    .select('concept, incorrect_attempts, last_incorrect_at, unit_id, resolved')
    .eq('user_id', userId)
    .in('unit_id', unitIds)
    .eq('resolved', false)
    .order('incorrect_attempts', { ascending: false })
    .order('last_incorrect_at', { ascending: false })
    .limit(10);

  return (data || []).map((item) => ({
    concept: item.concept,
    incorrect_attempts: item.incorrect_attempts,
    last_incorrect_at: item.last_incorrect_at,
    unit_id: item.unit_id,
    resolved: item.resolved
  }));
}

async function getRecentActivity(userId, unitIds = [], activeLevelId = null) {
  const recallQuery = supabase
    .from('recall_sessions')
    .select('created_at, level, topic, session_id, question_ids, questions, user_answers')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(20);

  if (activeLevelId) recallQuery.eq('level', activeLevelId);

  const quizQuery = supabase
    .from('quiz_attempts')
    .select('submitted_at, level_id, unit_id, block_number, percentage')
    .eq('user_id', userId)
    .not('submitted_at', 'is', null)
    .order('submitted_at', { ascending: false })
    .limit(20);

  if (unitIds.length) {
    quizQuery.in('unit_id', unitIds);
  }

  const readingQuery = supabase
    .from('reading_progress')
    .select('last_accessed, note_id, scroll_percentage')
    .eq('user_id', userId)
    .order('last_accessed', { ascending: false })
    .limit(20);

  let flashcardActs = { data: [] };
  if (unitIds.length) {
    const { data: decks } = await supabase.from('flashcard_decks').select('id, title, unit_id').in('unit_id', unitIds);
    const deckRows = decks || [];
    const deckIds = deckRows.map((deck) => deck.id);
    if (deckIds.length) {
      const result = await supabase
        .from('user_flashcard_sessions')
        .select('completed_at, started_at, deck_id, cards_seen, cards_correct, cards_incorrect')
        .eq('user_id', userId)
        .eq('is_complete', true)
        .in('deck_id', deckIds)
        .order('completed_at', { ascending: false })
        .limit(20);
      flashcardActs = result;
      const deckMap = new Map(deckRows.map((deck) => [deck.id, deck]));
      flashcardActs.data = (result.data || []).map((row) => ({ ...row, deck_title: deckMap.get(row.deck_id)?.title || 'Flashcard practice' }));
    }
  }

  const [recallActs, quizActs, readingActs] = await Promise.all([
    recallQuery,
    unitIds.length ? quizQuery : Promise.resolve({ data: [] }),
    readingQuery
  ]);

  const feed = [];

  for (const row of recallActs.data || []) {
    const questionCount = Array.isArray(row.question_ids)
      ? row.question_ids.length
      : Array.isArray(row.questions)
        ? row.questions.length
        : 0;
    const answers = row.user_answers;
    const answeredCount = Array.isArray(answers)
      ? answers.filter((answer) => answer !== null && answer !== undefined && answer !== '').length
      : answers && typeof answers === 'object'
        ? Object.values(answers).filter((answer) => answer !== null && answer !== undefined && answer !== '').length
        : 0;
    const recallProgress = questionCount
      ? Math.round((Math.min(answeredCount, questionCount) / questionCount) * 100)
      : 0;

    feed.push({
      type: 'recall',
      date: row.created_at,
      details: row.topic || 'Recall session',
      progress_percentage: recallProgress
    });
  }
  const activityUnitIds = [...new Set([
    ...unitIds,
    ...(quizActs.data || []).map((row) => row.unit_id).filter(Boolean)
  ])];

  let quizUnitMap = new Map();

  if (activityUnitIds.length) {
    const { data: units } = await supabase
      .from('curriculum_units')
      .select('id, name, slug, group_id')
      .in('id', activityUnitIds);

    quizUnitMap = new Map((units || []).map((unit) => [unit.id, unit]));
  }

  for (const row of quizActs.data || []) {
    feed.push({
      type: 'quiz',
      date: row.submitted_at,
      details: `${quizUnitMap.get(row.unit_id)?.name || 'Quiz'} block ${Number(row.block_number) + 1}`,
      unit_id: row.unit_id || null,
      group_id: quizUnitMap.get(row.unit_id)?.group_id || null,
      slug: quizUnitMap.get(row.unit_id)?.slug || null,
      progress_percentage: Number(row.percentage) || 0
    });
  }

  const readingNoteIds = [...new Set((readingActs.data || []).map((row) => row.note_id).filter(Boolean))];
  let readingNoteNameMap = new Map();

  if (readingNoteIds.length) {
    const { data: notes } = await supabase
      .from('notes')
      .select('id, title, unit_id')
      .in('id', readingNoteIds);

    const allowedNotes = (notes || []).filter((note) => unitIds.includes(note.unit_id));
    readingNoteNameMap = new Map(allowedNotes.map((note) => [note.id, note.title]));
  }

  for (const row of readingActs.data || []) {
    if (!readingNoteNameMap.has(row.note_id)) continue;

    feed.push({
      type: 'reading',
      date: row.last_accessed,
      details: readingNoteNameMap.get(row.note_id),
      note_id: row.note_id,
      progress_percentage: Number(row.scroll_percentage) || 0
    });
  }
  for (const row of flashcardActs.data || []) {
    const seen = Array.isArray(row.cards_seen) ? row.cards_seen.length : 0;
    const correct = Array.isArray(row.cards_correct) ? row.cards_correct.length : 0;
    feed.push({
      type: 'flashcards',
      date: row.completed_at || row.started_at,
      details: row.deck_title || 'Flashcard practice',
      progress_percentage: seen ? Math.round((correct / seen) * 100) : 0
    });
  }

  feed.sort((a, b) => new Date(b.date) - new Date(a.date));

  return feed.slice(0, 10);
}

async function getPerUnitXp(userId, unitIds) {
  if (!unitIds.length) return [];

  const { data } = await supabase
    .from('user_topic_stats')
    .select('unit_id, topic, xp')
    .eq('user_id', userId)
    .in('unit_id', unitIds);

  const unitXp = {};

  for (const row of data || []) {
    if (!unitXp[row.unit_id]) unitXp[row.unit_id] = 0;
    unitXp[row.unit_id] += row.xp || 0;
  }

  const { data: units } = await supabase
    .from('curriculum_units')
    .select('id, name, slug, group_id')
    .in('id', Object.keys(unitXp));

  const unitMap = new Map((units || []).map((unit) => [unit.id, unit]));

  return Object.entries(unitXp).map(([unit_id, xp]) => ({
    unit_id,
    unit_name: unitMap.get(unit_id)?.name || 'Unit',
    slug: unitMap.get(unit_id)?.slug || null,
    group_id: unitMap.get(unit_id)?.group_id || null,
    xp
  }));
}

async function getDueReviewCount(userId) {
  const { count } = await supabase
    .from('user_spaced_repetition')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .lte('next_review_date', new Date().toISOString());

  return count || 0;
}

function getLocalActivityDate(value, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(value);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function getLocalActivityDate(value, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(value);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

async function getDailyLearningGoalSummary(userId) {
  const { data: profile, error: profileError } = await supabase
    .from('user_profiles')
    .select('timezone, preferences')
    .eq('user_id', userId)
    .maybeSingle();

  if (profileError) {
    console.error('[DASHBOARD_DAILY_GOAL_PROFILE_ERROR]', profileError.message);
    return { available: false };
  }

  let timeZone = profile?.timezone || 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone }).format(new Date());
  } catch {
    timeZone = 'UTC';
  }

  const now = new Date();
  const today = getLocalActivityDate(now, timeZone);
  const since = new Date(now.getTime() - 48 * 60 * 60 * 1000).toISOString();

  const [quizResult, recallResult, flashcardResult, readingResult] = await Promise.all([
    supabase
      .from('quiz_attempts')
      .select('submitted_at')
      .eq('user_id', userId)
      .in('status', ['passed', 'failed'])
      .eq('auto_submitted', false)
      .not('submitted_at', 'is', null)
      .gte('submitted_at', since),
    supabase
      .from('recall_sessions')
      .select('completed_at, all_question_ids, question_ids, user_answers')
      .eq('user_id', userId)
      .eq('is_active', false)
      .not('completed_at', 'is', null)
      .gte('completed_at', since),
    supabase
      .from('user_flashcard_sessions')
      .select('completed_at, deck_id')
      .eq('user_id', userId)
      .eq('is_complete', true)
      .not('completed_at', 'is', null)
      .gte('completed_at', since),
    supabase
      .from('reading_progress')
      .select('completed_at')
      .eq('user_id', userId)
      .eq('completed', true)
      .not('completed_at', 'is', null)
      .gte('completed_at', since)
  ]);

  const results = [quizResult, recallResult, flashcardResult, readingResult];
  const failedResult = results.find((result) => result.error);
  if (failedResult) {
    console.error('[DASHBOARD_DAILY_GOAL_QUERY_ERROR]', failedResult.error.message);
    return { available: false };
  }

  const isToday = (value) => value && getLocalActivityDate(new Date(value), timeZone) === today;
  const quizzes = (quizResult.data || []).filter((item) => isToday(item.submitted_at)).length;
  const recall = (recallResult.data || []).filter((session) => {
    const questionIds = session.all_question_ids?.length
      ? session.all_question_ids
      : session.question_ids || [];
    const answers = Array.isArray(session.user_answers) ? session.user_answers : [];
    return isToday(session.completed_at) && questionIds.length > 0 && answers.length >= questionIds.length;
  }).length;

  const todaysFlashcardSessions = (flashcardResult.data || []).filter((session) => isToday(session.completed_at));
  const deckIds = [...new Set(todaysFlashcardSessions.map((session) => session.deck_id).filter(Boolean))];
  let flashcardCardCounts = new Map();
  if (deckIds.length) {
    const { data: deckSessions, error: deckSessionsError } = await supabase
      .from('user_flashcard_sessions')
      .select('deck_id, deck_complete, completed_at')
      .eq('user_id', userId)
      .eq('is_complete', true)
      .eq('deck_complete', true)
      .in('deck_id', deckIds)
      .gte('completed_at', since);
    if (deckSessionsError) {
      console.error('[DASHBOARD_DAILY_GOAL_FLASHCARD_ERROR]', deckSessionsError.message);
      return { available: false };
    }
    const completedSessionIds = new Set((deckSessions || [])
      .filter((session) => isToday(session.completed_at))
      .map((session) => session.deck_id));
    flashcardCardCounts = completedSessionIds;
  }
  const flashcards = todaysFlashcardSessions.filter((session) =>
    flashcardCardCounts.has(session.deck_id)
  ).length;

  const readings = (readingResult.data || []).filter((item) => isToday(item.completed_at)).length;
  const completedCount = quizzes + recall + flashcards + readings;
  const preferenceTarget = Number(profile?.preferences?.daily_learning_goal);
  const targetCount = Number.isInteger(preferenceTarget) && preferenceTarget >= 1 && preferenceTarget <= 100
    ? preferenceTarget
    : null;
  const progressPercent = targetCount
    ? Math.min(100, Math.round((completedCount / targetCount) * 100))
    : null;
  const remainingCount = targetCount ? Math.max(0, targetCount - completedCount) : null;
  const goalReached = targetCount ? completedCount >= targetCount : null;

  return {
    available: true,
    activity_date: today,
    timezone: timeZone,
    completed_count: completedCount,
    target_count: targetCount,
    chart_value: targetCount ? Math.min(completedCount, targetCount) : 0,
    chart_domain_max: targetCount || 1,
    progress_percent: progressPercent,
    remaining_count: remainingCount,
    goal_reached: goalReached,
    breakdown: { quizzes, recall, flashcards, readings },
    status_message: targetCount
      ? goalReached
        ? 'Daily learning goal reached. Keep up the steady progress.'
        : `${remainingCount} more completed learning ${remainingCount === 1 ? 'activity' : 'activities'} to reach your daily goal.`
      : 'Your completed learning activities are recorded. Set a daily learning target in your preferences to track goal progress.'
  };
}

async function getStudyHeatmap(userId) {
  const { data } = await supabase
    .from('user_daily_activity')
    .select('activity_date, count')
    .eq('user_id', userId)
    .order('activity_date', { ascending: false })
    .limit(90);

  return data || [];
}

async function getPersonalRecords(userId) {
  const { data } = await supabase
    .from('user_records')
    .select('highest_score, fastest_completion, perfect_blocks')
    .eq('user_id', userId)
    .maybeSingle();

  return data || {
    highest_score: 0,
    fastest_completion: 0,
    perfect_blocks: 0
  };
}

async function getPlanner(userId, unitIds) {
  const [platform, due, weak, topicStats] = await Promise.all([
    getPlatformStats(userId),
    supabase
      .from('user_spaced_repetition')
      .select('id')
      .eq('user_id', userId)
      .lte('next_review_date', new Date().toISOString()),
    supabase
      .from('user_weak_concepts_v2')
      .select('id')
      .eq('user_id', userId)
      .eq('resolved', false),
    supabase
      .from('user_topic_stats')
      .select('topic, xp, streak')
      .eq('user_id', userId)
      .in('unit_id', unitIds)
      .order('xp', { ascending: false })
      .limit(5)
  ]);

  return {
    total_xp: platform.total_xp || 0,
    current_streak: platform.current_streak || 0,
    due_reviews: due.data?.length || 0,
    weak_concepts: weak.data?.length || 0,
    strongest_topics: topicStats.data || []
  };
}

async function getRecommendations(userId, unitIds) {
  if (!unitIds.length) return [];

  const [weakConcepts, dueReviews, topicStats] = await Promise.all([
    supabase
      .from('user_weak_concepts_v2')
      .select('concept, incorrect_attempts, unit_id')
      .eq('user_id', userId)
      .in('unit_id', unitIds)
      .eq('resolved', false)
      .order('incorrect_attempts', { ascending: false })
      .limit(5),
    supabase
      .from('user_spaced_repetition')
      .select('question_id, topic, next_review_date')
      .eq('user_id', userId)
      .lte('next_review_date', new Date().toISOString())
      .order('next_review_date', { ascending: true })
      .limit(5),
    supabase
      .from('user_topic_stats')
      .select('topic, xp, unit_id')
      .eq('user_id', userId)
      .in('unit_id', unitIds)
      .order('xp', { ascending: false })
      .limit(5)
  ]);

  const recommendations = [];

  const dueQuestionIds = [...new Set((dueReviews.data || []).map((review) => review.question_id).filter(Boolean))];
  let dueQuestionUnitMap = new Map();

  if (dueQuestionIds.length) {
    const { data: questions } = await supabase
      .from('quiz_questions')
      .select('id, unit_id')
      .in('id', dueQuestionIds)
    .eq('is_note_practice', false);

    dueQuestionUnitMap = new Map((questions || []).map((question) => [question.id, question.unit_id]));
  }

  for (const weak of weakConcepts.data || []) {
    recommendations.push({
      type: 'weak_topic',
      title: weak.concept,
      reason: `Because you struggled with ${weak.concept}`,
      unit_id: weak.unit_id || null,
      priority: 'high'
    });
  }

  for (const review of dueReviews.data || []) {
    const unitId = dueQuestionUnitMap.get(review.question_id) || null;
    if (!unitId || !unitIds.includes(unitId)) continue;

    recommendations.push({
      type: 'due_review',
      title: review.topic,
      reason: 'Review due now',
      unit_id: unitId,
      priority: 'medium'
    });
  }

  for (const topic of topicStats.data || []) {
    recommendations.push({
      type: 'strong_topic',
      title: topic.topic,
      reason: `Similar to your strongest topic: ${topic.topic}`,
      unit_id: topic.unit_id || null,
      priority: 'low'
    });
  }

  return recommendations.slice(0, 10);
}


async function getMasteryMap(userId, unitIds) {
  if (!unitIds.length) return [];

  const [{ data: units }, { data: attempts }, { data: weakAreas }] = await Promise.all([
    supabase
      .from('curriculum_units')
      .select('id, name, slug, group_id')
      .in('id', unitIds)
      .eq('is_active', true),
    supabase
      .from('quiz_attempts')
      .select('unit_id, percentage, submitted_at')
      .eq('user_id', userId)
      .in('unit_id', unitIds)
      .not('submitted_at', 'is', null)
      .order('submitted_at', { ascending: false })
      .limit(500),
    supabase
      .from('user_weak_concepts_v2')
      .select('unit_id, incorrect_attempts')
      .eq('user_id', userId)
      .in('unit_id', unitIds)
      .eq('resolved', false)
      .limit(500)
  ]);

  const weakMap = new Map();
  for (const row of weakAreas || []) {
    weakMap.set(row.unit_id, (weakMap.get(row.unit_id) || 0) + (Number(row.incorrect_attempts) || 0));
  }

  const attemptMap = new Map();
  for (const row of attempts || []) {
    if (!attemptMap.has(row.unit_id)) attemptMap.set(row.unit_id, []);
    attemptMap.get(row.unit_id).push(Number(row.percentage) || 0);
  }

  return (units || []).map((unit) => {
    const scores = attemptMap.get(unit.id) || [];
    const assessmentCount = scores.length;

    if (!assessmentCount) {
      return {
        unit_id: unit.id,
        unit_name: unit.name,
        slug: unit.slug,
        group_id: unit.group_id,
        mastery: 0,
        assessed: false,
        assessment_count: 0,
        status: 'Not assessed'
      };
    }

    const average = Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length);
    const weaknessPenalty = Math.min(25, (weakMap.get(unit.id) || 0) * 2);
    const mastery = Math.max(0, Math.min(100, average - weaknessPenalty));

    return {
      unit_id: unit.id,
      unit_name: unit.name,
      slug: unit.slug,
      group_id: unit.group_id,
      mastery,
      assessed: true,
      assessment_count: assessmentCount,
      status: mastery >= 80 ? 'Strong' : mastery >= 60 ? 'Developing' : 'Needs attention'
    };
  }).sort((a, b) => {
    if (a.assessed !== b.assessed) return a.assessed ? -1 : 1;
    return a.mastery - b.mastery;
  });
}

async function getLevelUserCounts() {
  const { data, error } = await supabase
    .from('user_profiles')
    .select('user_id, track, is_active')
    .in('track', ['O-Level', 'A-Level', 'Pharmacy']);

  if (error) {
    console.error('[DASHBOARD_LEVEL_USER_COUNTS_ERROR]', error.message);
    return { o_level: 0, a_level: 0, pharmacy: 0, total: 0, available: false };
  }

  const byLevel = {
    'O-Level': new Set(),
    'A-Level': new Set(),
    Pharmacy: new Set()
  };

  for (const profile of data || []) {
    if (profile.is_active === false || !byLevel[profile.track]) continue;
    byLevel[profile.track].add(profile.user_id);
  }

  const oLevel = byLevel['O-Level'].size;
  const aLevel = byLevel['A-Level'].size;
  const pharmacy = byLevel.Pharmacy.size;

  return {
    o_level: oLevel,
    a_level: aLevel,
    pharmacy,
    total: new Set([
      ...byLevel['O-Level'],
      ...byLevel['A-Level'],
      ...byLevel.Pharmacy
    ]).size,
    available: true
  };
}

async function getFlashcardAnalytics(userId, unitIds = []) {
  if (!unitIds.length) {
    return { session_count: 0, cards_seen: 0, cards_correct: 0, cards_incorrect: 0, accuracy: 0, recent_sessions: [] };
  }

  const { data: decks } = await supabase
    .from('flashcard_decks')
    .select('id')
    .in('unit_id', unitIds);
  const deckIds = (decks || []).map((deck) => deck.id);
  if (!deckIds.length) {
    return { session_count: 0, cards_seen: 0, cards_correct: 0, cards_incorrect: 0, accuracy: 0, recent_sessions: [] };
  }

  const { data: sessions } = await supabase
    .from('user_flashcard_sessions')
    .select('id, cards_seen, cards_correct, cards_incorrect, started_at, completed_at, is_complete')
    .eq('user_id', userId)
    .in('deck_id', deckIds)
    .eq('is_complete', true)
    .order('completed_at', { ascending: false })
    .limit(100);

  const rows = sessions || [];
  const countCards = (value) => Array.isArray(value) ? value.length : 0;
  const cardsSeen = rows.reduce((sum, row) => sum + countCards(row.cards_seen), 0);
  const cardsCorrect = rows.reduce((sum, row) => sum + countCards(row.cards_correct), 0);
  const cardsIncorrect = rows.reduce((sum, row) => sum + countCards(row.cards_incorrect), 0);

  return {
    session_count: rows.length,
    cards_seen: cardsSeen,
    cards_correct: cardsCorrect,
    cards_incorrect: cardsIncorrect,
    accuracy: cardsCorrect + cardsIncorrect > 0
      ? Math.round((cardsCorrect / (cardsCorrect + cardsIncorrect)) * 100)
      : 0,
    recent_sessions: rows.slice(0, 14).reverse().map((row) => ({
      date: row.completed_at || row.started_at,
      cards_seen: countCards(row.cards_seen),
      cards_correct: countCards(row.cards_correct),
      cards_incorrect: countCards(row.cards_incorrect)
    }))
  };
}

async function getSummary(req, res, ctx) {
  const scopePromise = getRequestCurriculumScope(ctx);
  const unitIdsPromise = scopePromise.then((scope) =>
    scope?.active_group_id ? getGroupUnitIds(scope.active_group_id) : []
  );
  const [
    platform,
    recall,
    quiz,
    notes,
    achievements,
    scope,
    dueReviewCount,
    heatmap,
    personalRecords,
    levelUserCounts,
    dailyLearningGoal
  ] = await Promise.all([
    getPlatformStats(ctx.userId),
    getRecallSummary(ctx.userId),
    getQuizSummary(ctx.userId),
    getNotesSummary(ctx, unitIdsPromise),
    getAchievementsSummary(ctx.userId),
    scopePromise,
    getDueReviewCount(ctx.userId),
    getStudyHeatmap(ctx.userId),
    getPersonalRecords(ctx.userId),
    getLevelUserCounts(),
    getDailyLearningGoalSummary(ctx.userId)
  ]);

  const totalXp = platform.total_xp || 0;
  const unitIds = await unitIdsPromise;

  const [
    weakAreas,
    recentActivity,
    unitXp,
    planner,
    recommendations,
    masteryMap,
    flashcardAnalytics
  ] = await Promise.all([
    getWeakAreasSummary(ctx.userId, unitIds),
    getRecentActivity(ctx.userId, unitIds, scope?.active_level_id || null),
    getPerUnitXp(ctx.userId, unitIds),
    getPlanner(ctx.userId, unitIds),
    getRecommendations(ctx.userId, unitIds),
    getMasteryMap(ctx.userId, unitIds),
    getFlashcardAnalytics(ctx.userId, unitIds)
  ]);

  return res.status(200).json({
    platform: {
      total_xp: totalXp,
      level: computeRecallLevel(totalXp),
      rank_title: computeRankTitle(totalXp),
      xp_progress: computeXpProgress(totalXp),
      current_streak: platform.current_streak || 0,
      longest_streak: platform.longest_streak || 0
    },
    level_id: scope?.active_level_id || null,
    group_id: scope?.active_group_id || null,
    level_user_counts: levelUserCounts,
    daily_learning_goal: dailyLearningGoal,
    recall,
    quiz,
    notes,
    flashcards: {
      available: true,
      due_review_count: dueReviewCount,
      ...flashcardAnalytics
    },
    achievements,
    weak_areas: weakAreas,
    recent_activity: recentActivity,
    unit_xp: unitXp,
    analytics: {
      heatmap,
      personal_records: personalRecords,
      planner,
      recommendations,
      mastery_map: masteryMap
    }
  });
}
