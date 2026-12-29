 import { supabase, getDistributedCache, setDistributedCache, getCached, setCached } from './core.js';
import {
  parseAndValidateBody,
  requireSuperAdmin,
  SecurityError
} from './security-middleware.js';
import { getLearningCountryGroupIds, assertLearningCountryGroupAccess } from './curriculum-country.js';

const GROUP_UNITS_TTL_MS = 30000;
const groupUnitsCache = new Map();

const SCOPE_TTL_MS = 8000;
const SCOPE_CACHE_MAX = 2000;
const scopeCache = new Map();

const REFERENCE_TTL_MS = 60000;
const levelReferenceCache = new Map();
const groupReferenceCache = new Map();

const LOCAL_CACHE_MAX_SECONDS = 30;
const UNITS_BASE_TTL_SECONDS = 60;

export function invalidateGroupUnitsCache() {
  groupUnitsCache.clear();
}

export function invalidateReferenceCaches() {
  levelReferenceCache.clear();
  groupReferenceCache.clear();
}

export function invalidateUserScopeCache(userId) {
  if (userId) scopeCache.delete(userId);
  else scopeCache.clear();
}

function parseCached(raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return raw;
}

async function readCache(key) {
  const local = getCached(key);
  if (local) return local;

  const remote = parseCached(await getDistributedCache(key));
  if (remote) setCached(key, remote, LOCAL_CACHE_MAX_SECONDS * 1000);
  return remote;
}

async function writeCache(key, value, ttlSeconds) {
  setCached(key, value, Math.min(ttlSeconds, LOCAL_CACHE_MAX_SECONDS) * 1000);
  try {
    await setDistributedCache(key, value, ttlSeconds);
  } catch {}
}

export async function getGroupUnits(groupId) {
  if (!groupId) return [];

  const cached = groupUnitsCache.get(groupId);

  if (cached?.rows && Date.now() < cached.expires) return cached.rows;
  if (cached?.pending) return cached.pending;

  const pending = Promise.resolve(
    supabase
      .from('curriculum_units')
      .select('id, parent_id, node_type, group_id')
      .eq('group_id', groupId)
      .eq('is_active', true)
  ).then(({ data, error }) => {
    if (error) {
      groupUnitsCache.delete(groupId);
      throw new SecurityError('Failed to resolve curriculum scope', 500);
    }

    const rows = data || [];
    groupUnitsCache.set(groupId, { rows, pending: null, expires: Date.now() + GROUP_UNITS_TTL_MS });
    return rows;
  });

  groupUnitsCache.set(groupId, { rows: null, pending, expires: 0 });

  return pending;
}

export async function getGroupUnitIds(groupId) {
  const rows = await getGroupUnits(groupId);
  return rows.map((row) => row.id);
}

export function getRequestCurriculumScope(ctx) {
  if (!ctx || !ctx.userId) return getUserCurriculumScope(ctx?.userId);
  if (ctx.adminData) return getUserCurriculumScope(ctx.userId);

  if (!ctx.__curriculumScope) {
    const promise = Promise.all([
      getUserCurriculumScope(ctx.userId),
      getLearningCountryGroupIds(ctx.userId)
    ]).then(([scope, allowedGroupIds]) => {
      if (!scope?.active_group_id || !allowedGroupIds.includes(scope.active_group_id)) {
        return { ...scope, active_group_id: null, showAll: false };
      }
      return { ...scope, showAll: false };
    }).catch((error) => {
      Object.defineProperty(ctx, '__curriculumScope', { value: null, enumerable: false, writable: true, configurable: true });
      throw error;
    });
    Object.defineProperty(ctx, '__curriculumScope', { value: promise, enumerable: false, writable: true, configurable: true });
  }

  return ctx.__curriculumScope;
}

export async function handler(req, res, path, ctx) {
  if (req.method === 'GET') {
    switch (path) {
      case 'levels':
        return getLevels(req, res, ctx);
      case 'config':
        return getLevelConfig(req, res, ctx);
      case 'groups':
        return getGroups(req, res, ctx);
      case 'units':
        return getUnits(req, res, ctx);
      case 'unit':
        return getUnit(req, res, ctx);
      case 'unit_blocks':
        return getUnitBlocks(req, res, ctx);
      case 'breadcrumb':
        return getBreadcrumb(req, res, ctx);
      default:
        throw new SecurityError('Invalid action', 400);
    }
  }

  if (req.method === 'POST') {
    requireSuperAdmin(ctx);

    const body = await parseAndValidateBody(req);

    switch (path) {
      case 'create_group':
        return createGroup(body, res);
      case 'update_group':
        return updateGroup(body, res);
      case 'delete_group':
        return deleteGroup(body, res);
      case 'create_unit':
        return createUnit(body, res);
      case 'update_unit':
        return updateUnit(body, res);
      case 'delete_unit':
        return deleteUnit(body, res);
      case 'set_unit_premium':
        return setUnitPremium(body, res);
      case 'set_block_premium':
        return setBlockPremium(body, res);
      case 'ensure_blocks':
        return ensureBlocks(body, res);
      default:
        throw new SecurityError('Invalid action', 400);
    }
  }

  throw new SecurityError('Method not allowed', 405);
}

async function getLevels(req, res, ctx) {
  const key = 'public:curriculum:levels:v1';
  const cached = await readCache(key);
  if (cached) return res.status(200).json(cached);

  const { data, error } = await supabase
    .from('curriculum_levels')
    .select('*')
    .order('display_order', { ascending: true });

  if (error) {
    console.error('[CURRICULUM_LEVELS_QUERY_ERROR]', { code: error.code || null });
    throw new SecurityError('Failed to load curriculum levels', 500);
  }

  let result = data || [];
  if (ctx?.userId && !ctx?.adminData) {
    const allowedGroupIds = await getLearningCountryGroupIds(ctx.userId);
    const { data: mappedGroups, error: mappedError } = await supabase.from('curriculum_groups').select('level_id').in('id', allowedGroupIds);
    if (mappedError) throw new SecurityError('Unable to filter curriculum levels', 500);
    const allowedLevelIds = [...new Set((mappedGroups || []).map((row) => row.level_id))];
    result = result.filter((level) => allowedLevelIds.includes(level.id));
  }
  if (!ctx?.userId) await writeCache(key, result, 600);
  return res.status(200).json(result);
}

async function getLevelConfig(req, res, ctx) {
  const { level } = req.query;

  if (!level) throw new SecurityError('level required', 400);

  const allowedGroupIds = ctx?.userId && !ctx?.adminData ? await getLearningCountryGroupIds(ctx.userId) : null;
  const [levelResult, groupsResult] = await Promise.all([
    supabase.from('curriculum_levels').select('*').eq('id', level).maybeSingle(),
    supabase.from('curriculum_groups').select('id, name, description, icon, sequence_order').eq('level_id', level).eq('is_active', true).order('sequence_order')
  ]);

  if (levelResult.error || groupsResult.error) {
    console.error('[CURRICULUM_LEVEL_CONFIG_QUERY_ERROR]', {
      level_error: levelResult.error?.code || null,
      groups_error: groupsResult.error?.code || null
    });
    throw new SecurityError('Failed to load curriculum configuration', 500);
  }

  const levelData = levelResult.data;
  const groups = allowedGroupIds === null ? groupsResult.data : (groupsResult.data || []).filter((group) => allowedGroupIds.includes(group.id));
  if (!levelData) throw new SecurityError('Level not found', 404);

  return res.status(200).json({
    level: levelData,
    groups: groups || []
  });
}

async function getGroups(req, res, ctx) {
  const { level_id } = req.query;
  const key = level_id ? `public:curriculum:groups:v1:${level_id}` : 'public:curriculum:groups:v1:all';
  const cached = !ctx?.userId ? await readCache(key) : null;
  if (cached) return res.status(200).json(cached);

  let query = supabase
    .from('curriculum_groups')
    .select('*')
    .eq('is_active', true)
    .order('sequence_order', { ascending: true });

  if (level_id) query = query.eq('level_id', level_id);

  const { data, error } = await query;

  if (error) {
    console.error('[CURRICULUM_GROUPS_QUERY_ERROR]', { code: error.code || null });
    throw new SecurityError('Failed to load curriculum groups', 500);
  }

  const allowedGroupIds = ctx?.userId && !ctx?.adminData ? await getLearningCountryGroupIds(ctx.userId) : null;
  const result = allowedGroupIds === null ? (data || []) : (data || []).filter((group) => allowedGroupIds.includes(group.id));
  if (!ctx?.userId) await writeCache(key, result, 300);
  return res.status(200).json(result);
}

async function getContentCounts(unitIds) {
  if (!unitIds.length) return {};
  const sortedIds = [...unitIds].sort();
  const key = `public:curriculum:counts:v1:${sortedIds.join(',')}`;
  const cached = await readCache(key);
  if (cached) return cached;

  const [quizRes, recallRes, notesRes, blocksRes] = await Promise.all([
    supabase
      .from('quiz_questions')
      .select('unit_id')
      .in('unit_id', unitIds)
      .eq('is_active', true)
      .eq('is_note_practice', false),
    supabase
      .from('recall_questions_bank')
      .select('unit_id')
      .in('unit_id', unitIds)
      .eq('is_active', true),
    supabase
      .from('notes')
      .select('id, unit_id, file_url')
      .in('unit_id', unitIds)
      .eq('is_active', true),
    supabase
      .from('curriculum_unit_blocks')
      .select('unit_id, block_number')
      .in('unit_id', unitIds)
  ]);

  const countErrors = [
    ['quiz_questions', quizRes.error],
    ['recall_questions_bank', recallRes.error],
    ['notes', notesRes.error],
    ['curriculum_unit_blocks', blocksRes.error]
  ].filter(([, error]) => error);

  if (countErrors.length) {
    console.error('[CURRICULUM_CONTENT_COUNTS_ERROR]', {
      failed_sources: countErrors.map(([source, error]) => ({ source, code: error.code || null }))
    });
    throw new SecurityError('Failed to calculate curriculum resource counts', 500);
  }

  const counts = {};

  for (const unitId of unitIds) {
    counts[unitId] = {
      quiz_question_count: 0,
      recall_question_count: 0,
      pdf_count: 0,
      total_blocks: 0,
      total_notes: 0,
      note_ids: []
    };
  }

  for (const row of quizRes.data || []) {
    if (counts[row.unit_id]) counts[row.unit_id].quiz_question_count += 1;
  }

  for (const row of recallRes.data || []) {
    if (counts[row.unit_id]) counts[row.unit_id].recall_question_count += 1;
  }

  for (const row of notesRes.data || []) {
    if (counts[row.unit_id]) {
      counts[row.unit_id].total_notes += 1;
      counts[row.unit_id].note_ids.push(row.id);
      if (row.file_url) counts[row.unit_id].pdf_count += 1;
    }
  }

  for (const row of blocksRes.data || []) {
    if (counts[row.unit_id]) counts[row.unit_id].total_blocks += 1;
  }

  await writeCache(key, counts, 300);
  return counts;
}

async function getUnitProgress(userId, unitIds, unitNoteIds) {
  const emptyBlocks = {};
  const emptyNotes = {};

  for (const unitId of unitIds) {
    emptyBlocks[unitId] = 0;
    emptyNotes[unitId] = 0;
  }

  if (!userId || !unitIds.length) {
    return { completedBlocks: emptyBlocks, completedNotes: emptyNotes };
  }

  const allNoteIds = Object.values(unitNoteIds).flat();

  const [legacyRes, attemptsRes, readingRes] = await Promise.all([
    supabase
      .from('user_quiz_activity')
      .select('unit_id, block_number, passed')
      .eq('user_id', userId)
      .in('unit_id', unitIds)
      .eq('passed', true),
    supabase
      .from('quiz_attempts')
      .select('unit_id, block_number, passed')
      .eq('user_id', userId)
      .in('unit_id', unitIds)
      .eq('passed', true),
    allNoteIds.length
      ? supabase
          .from('reading_progress')
          .select('note_id')
          .eq('user_id', userId)
          .eq('completed', true)
          .in('note_id', allNoteIds)
      : Promise.resolve({ data: [] })
  ]);

  const progressErrors = [
    ['user_quiz_activity', legacyRes.error],
    ['quiz_attempts', attemptsRes.error],
    ['reading_progress', readingRes.error]
  ].filter(([, error]) => error);

  if (progressErrors.length) {
    console.error('[CURRICULUM_PROGRESS_QUERY_ERROR]', {
      user_id: userId,
      failed_sources: progressErrors.map(([source, error]) => ({ source, code: error.code || null }))
    });
    throw new SecurityError('Failed to load curriculum progress', 500);
  }

  const blockSets = {};

  for (const unitId of unitIds) {
    blockSets[unitId] = new Set();
  }

  for (const row of [...(legacyRes.data || []), ...(attemptsRes.data || [])]) {
    if (blockSets[row.unit_id]) blockSets[row.unit_id].add(row.block_number);
  }

  const completedBlocks = {};

  for (const unitId of unitIds) {
    completedBlocks[unitId] = blockSets[unitId].size;
  }

  const completedNoteIds = new Set((readingRes.data || []).map((row) => row.note_id));
  const completedNotes = {};

  for (const unitId of unitIds) {
    completedNotes[unitId] = (unitNoteIds[unitId] || []).filter((noteId) => completedNoteIds.has(noteId)).length;
  }

  return { completedBlocks, completedNotes };
}

async function getUnitsBase(groupId, levelId) {
  const key = groupId
    ? `curriculum:units:base:v2:group:${groupId}`
    : `curriculum:units:base:v2:level:${levelId}`;

  const cached = await readCache(key);
  if (cached) return cached;

  const select = groupId
    ? '*, curriculum_groups(id, name, level_id)'
    : '*, curriculum_groups!inner(id, name, level_id)';

  let query = supabase
    .from('curriculum_units')
    .select(select)
    .eq('is_active', true)
    .order('display_order', { ascending: true });

  query = groupId
    ? query.eq('group_id', groupId)
    : query.eq('curriculum_groups.level_id', levelId);

  const { data, error: unitsError } = await query;

  if (unitsError) {
    console.error('[CURRICULUM_UNITS_QUERY_ERROR]', { code: unitsError.code || null });
    throw new SecurityError('Failed to load curriculum units', 500);
  }

  const rows = data || [];
  const unitIds = rows.map((unit) => unit.id);
  const contentCounts = await getContentCounts(unitIds);

  const base = rows.map((unit) => {
    const counts = contentCounts[unit.id] || {
      quiz_question_count: 0,
      recall_question_count: 0,
      pdf_count: 0,
      total_blocks: 0,
      total_notes: 0,
      note_ids: []
    };

    return {
      id: unit.id,
      name: unit.name,
      code: unit.code,
      icon: unit.icon,
      topic_image_url: unit.topic_image_url,
      display_order: unit.display_order,
      is_hard_topic: unit.is_hard_topic,
      is_premium: unit.is_premium,
      group_id: unit.group_id,
      group_name: unit.curriculum_groups?.name || null,
      quiz_question_count: counts.quiz_question_count,
      recall_question_count: counts.recall_question_count,
      pdf_count: counts.pdf_count,
      total_blocks: counts.total_blocks,
      total_notes: counts.total_notes,
      note_ids: counts.note_ids || []
    };
  });

  await writeCache(key, base, UNITS_BASE_TTL_SECONDS);
  return base;
}

async function getUnits(req, res, ctx) {
  const { group_id, level_id } = req.query;

  if (!group_id && !level_id) {
    throw new SecurityError('group_id or level_id required', 400);
  }

  let allowedGroupIds = null;
  if (ctx?.userId && !ctx?.adminData) {
    allowedGroupIds = await getLearningCountryGroupIds(ctx.userId);
    if (group_id) {
      if (!allowedGroupIds.includes(group_id)) await assertLearningCountryGroupAccess(ctx.userId, group_id);
    } else {
      const { data: groups, error: groupError } = await supabase.from('curriculum_groups').select('id').eq('level_id', level_id).in('id', allowedGroupIds);
      if (groupError) throw new SecurityError('Unable to resolve country curriculum groups', 500);
      if (!groups?.length) return res.status(200).json([]);
    }
  }
  let baseUnits = await getUnitsBase(group_id, level_id);
  if (allowedGroupIds !== null) baseUnits = baseUnits.filter((unit) => allowedGroupIds.includes(unit.group_id));

  if (!baseUnits.length) return res.status(200).json([]);

  if (!ctx?.authenticated) {
    const result = baseUnits.map(({ total_blocks, total_notes, note_ids, ...unit }) => ({ ...unit, progress_percent: 0 }));
    return res.status(200).json(result);
  }

  const unitIds = baseUnits.map((unit) => unit.id);
  const unitNoteIds = {};
  for (const unit of baseUnits) {
    unitNoteIds[unit.id] = unit.note_ids || [];
  }

  const { completedBlocks, completedNotes } = await getUnitProgress(ctx.userId, unitIds, unitNoteIds);

  const units = baseUnits.map((unit) => {
    const doneItems = (completedBlocks[unit.id] || 0) + (completedNotes[unit.id] || 0);
    const totalItems = unit.total_blocks + unit.total_notes;
    const progressPercent = totalItems > 0 ? Math.round((doneItems / totalItems) * 100) : 0;

    return {
      id: unit.id,
      name: unit.name,
      code: unit.code,
      icon: unit.icon,
      topic_image_url: unit.topic_image_url,
      display_order: unit.display_order,
      is_hard_topic: unit.is_hard_topic,
      is_premium: unit.is_premium,
      group_id: unit.group_id,
      group_name: unit.group_name,
      quiz_question_count: unit.quiz_question_count,
      recall_question_count: unit.recall_question_count,
      pdf_count: unit.pdf_count,
      progress_percent: progressPercent
    };
  });

  return res.status(200).json(units);
}

async function getUnit(req, res, ctx) {
  const { id } = req.query;

  if (!id) throw new SecurityError('id required', 400);

  const { data, error } = await supabase
    .from('curriculum_units')
    .select('*, curriculum_groups(id, name, level_id, curriculum_levels(id, display_name, group_label, unit_label, kind))')
    .eq('id', id)
    .maybeSingle();

  if (error) {
    console.error('[CURRICULUM_UNIT_QUERY_ERROR]', { code: error.code || null });
    throw new SecurityError('Failed to load curriculum unit', 500);
  }
  if (!data) throw new SecurityError('Unit not found', 404);

  const group = data.curriculum_groups;
  if (ctx?.userId && !ctx?.adminData) await assertLearningCountryGroupAccess(ctx.userId, group?.id);
  const level = group?.curriculum_levels;

  return res.status(200).json({
    id: data.id,
    name: data.name,
    code: data.code,
    icon: data.icon,
    is_hard_topic: data.is_hard_topic,
    is_premium: data.is_premium,
    group: group ? { id: group.id, name: group.name } : null,
    level: level ? {
      id: level.id,
      display_name: level.display_name,
      group_label: level.group_label,
      unit_label: level.unit_label,
      kind: level.kind
    } : null
  });
}

async function getUnitBlocks(req, res, ctx) {
  const { unit_id } = req.query;

  if (!unit_id) throw new SecurityError('unit_id required', 400);

  const { data: unit, error: unitError } = await supabase.from('curriculum_units').select('group_id').eq('id', unit_id).maybeSingle();
  if (unitError) throw new SecurityError('Unable to validate curriculum unit', 500);
  if (!unit) throw new SecurityError('Unit not found', 404);
  if (ctx?.userId && !ctx?.adminData) await assertLearningCountryGroupAccess(ctx.userId, unit.group_id);

  const { data, error } = await supabase
    .from('curriculum_unit_blocks')
    .select('*')
    .eq('unit_id', unit_id)
    .order('block_number', { ascending: true });

  if (error) {
    console.error('[CURRICULUM_UNIT_BLOCKS_QUERY_ERROR]', { code: error.code || null });
    throw new SecurityError('Failed to load curriculum unit blocks', 500);
  }

  return res.status(200).json(data || []);
}

async function getBreadcrumb(req, res, ctx) {
  const { unit_id } = req.query;

  if (!unit_id) throw new SecurityError('unit_id required', 400);

  const { data: unit, error: unitError } = await supabase.from('curriculum_units').select('group_id').eq('id', unit_id).maybeSingle();
  if (unitError) throw new SecurityError('Unable to validate curriculum unit', 500);
  if (!unit) throw new SecurityError('Unit not found', 404);
  if (ctx?.userId && !ctx?.adminData) await assertLearningCountryGroupAccess(ctx.userId, unit.group_id);
  const path = await resolveBreadcrumb(unit_id);

  if (!path) throw new SecurityError('Unit not found', 404);

  return res.status(200).json(path);
}

export async function resolveBreadcrumb(unitId) {
  const { data, error } = await supabase
    .from('curriculum_units')
    .select('id, name, curriculum_groups(id, name, curriculum_levels(id, display_name, group_label, unit_label))')
    .eq('id', unitId)
    .maybeSingle();

  if (error) {
    console.error('[CURRICULUM_BREADCRUMB_QUERY_ERROR]', { code: error.code || null });
    throw new SecurityError('Failed to load curriculum breadcrumb', 500);
  }
  if (!data) return null;

  const group = data.curriculum_groups;
  const level = group?.curriculum_levels;

  return [
    { label: 'Home', href: '/' },
    level ? { label: level.display_name, href: `/level/${level.id}` } : null,
    group ? { label: group.name, href: `/level/${level?.id}/group/${group.id}` } : null,
    { label: data.name, href: null }
  ].filter(Boolean);
}

export async function resolveUnitTitle(unitId) {
  const { data } = await supabase
    .from('curriculum_units')
    .select('name, curriculum_groups(name, curriculum_levels(group_label, unit_label))')
    .eq('id', unitId)
    .maybeSingle();

  if (!data) return null;

  const group = data.curriculum_groups;
  const level = group?.curriculum_levels;

  return {
    unit_name: data.name,
    group_name: group?.name || null,
    unit_label: level?.unit_label || 'Topic',
    group_label: level?.group_label || 'Class',
    full_title: level
      ? `${group?.name || ''} — ${level.unit_label}: ${data.name}`
      : data.name
  };
}

async function getReference(cache, table, columns, id) {
  const hit = cache.get(id);
  if (hit && hit.expires > Date.now()) return { data: hit.data, error: null };

  const { data, error } = await supabase
    .from(table)
    .select(columns)
    .eq('id', id)
    .maybeSingle();

  if (!error && data) {
    cache.set(id, { data, expires: Date.now() + REFERENCE_TTL_MS });
  }

  return { data: data || null, error: error || null };
}

async function loadUserCurriculumScope(userId) {
  const { data: profile, error: profileError } = await supabase
    .from('user_profiles')
    .select('role, track, class_name, is_approved_teacher, approved_track, active_level_id, active_group_id, level_approval_status')
    .eq('user_id', userId)
    .maybeSingle();

  if (profileError) {
    console.error('[CURRICULUM_PROFILE_SCOPE_QUERY_ERROR]', { code: profileError.code || null });
    throw new SecurityError('Failed to verify curriculum scope', 500);
  }
  if (!profile) return null;

  const isTeacher = profile.role === 'teacher';
  const isApproved = profile.is_approved_teacher;
  const approvedAll = profile.approved_track === 'ALL';

  if (profile.level_approval_status !== 'approved') {
    return {
      level: null,
      groupName: null,
      active_level_id: null,
      active_group_id: null,
      active_level_name: null,
      active_group_name: null,
      showAll: false,
      pending: profile.level_approval_status === 'pending'
    };
  }

  if (isTeacher && !isApproved) {
    return {
      level: null,
      groupName: null,
      active_level_id: null,
      active_group_id: null,
      active_level_name: null,
      active_group_name: null,
      showAll: false,
      pending: true
    };
  }

  if (isTeacher && approvedAll) {
    return {
      level: null,
      groupName: null,
      active_level_id: null,
      active_group_id: null,
      active_level_name: null,
      active_group_name: null,
      showAll: true,
      pending: false
    };
  }

  const activeLevelId = profile.active_level_id;
  const activeGroupId = profile.active_group_id;

  if (activeLevelId && activeGroupId) {
    const [levelResult, groupResult] = await Promise.all([
      getReference(levelReferenceCache, 'curriculum_levels', 'id, display_name', activeLevelId),
      getReference(groupReferenceCache, 'curriculum_groups', 'id, name, level_id, is_active', activeGroupId)
    ]);

    if (levelResult.error || groupResult.error) {
      console.error('[CURRICULUM_ACTIVE_SCOPE_LOOKUP_ERROR]', {
        level_error: levelResult.error?.code || null,
        group_error: groupResult.error?.code || null
      });
      throw new SecurityError('Failed to verify curriculum scope', 500);
    }

    const levelData = levelResult.data;
    const groupData = groupResult.data;

    if (!levelData || !groupData || groupData.level_id !== levelData.id || groupData.is_active === false) {
      return {
        level: profile.track || null,
        groupName: profile.class_name || null,
        active_level_id: null,
        active_group_id: null,
        active_level_name: null,
        active_group_name: null,
        showAll: false,
        pending: false
      };
    }

    return {
      level: levelData.display_name || profile.track || null,
      groupName: groupData.name || profile.class_name || null,
      active_level_id: levelData.id,
      active_group_id: groupData.id,
      active_level_name: levelData.display_name || null,
      active_group_name: groupData.name || null,
      showAll: false,
      pending: false
    };
  }

  return {
    level: profile.track || null,
    groupName: profile.class_name || null,
    active_level_id: null,
    active_group_id: null,
    active_level_name: null,
    active_group_name: null,
    showAll: false,
    pending: false
  };
}

export async function getUserCurriculumScope(userId) {
  if (!userId) return null;

  const cached = scopeCache.get(userId);
  if (cached) {
    if (cached.pending) {
      const shared = await cached.pending;
      return shared ? { ...shared } : shared;
    }
    if (cached.expires > Date.now()) {
      return cached.value ? { ...cached.value } : cached.value;
    }
  }

  if (scopeCache.size >= SCOPE_CACHE_MAX) {
    const now = Date.now();
    for (const [key, entry] of scopeCache.entries()) {
      if (!entry.pending && entry.expires <= now) scopeCache.delete(key);
    }
    if (scopeCache.size >= SCOPE_CACHE_MAX) scopeCache.clear();
  }

  const pending = loadUserCurriculumScope(userId).then(
    (value) => {
      if (SCOPE_TTL_MS > 0) {
        scopeCache.set(userId, { value, pending: null, expires: Date.now() + SCOPE_TTL_MS });
      } else {
        scopeCache.delete(userId);
      }
      return value;
    },
    (error) => {
      scopeCache.delete(userId);
      throw error;
    }
  );

  scopeCache.set(userId, { value: null, pending, expires: 0 });

  const result = await pending;
  return result ? { ...result } : result;
}

export async function getUnitAccessInfo(unitId) {
  const { data, error } = await supabase
    .from('curriculum_units')
    .select('id, is_premium, group_id, curriculum_groups(level_id)')
    .eq('id', unitId)
    .maybeSingle();

  if (error) {
    console.error('[CURRICULUM_UNIT_ACCESS_LOOKUP_ERROR]', { code: error.code || null });
    throw new SecurityError('Failed to verify curriculum access', 500);
  }
  if (!data) return null;

  return {
    unit_id: data.id,
    is_premium: data.is_premium,
    level_id: data.curriculum_groups?.level_id || null
  };
}

async function createGroup(body, res) {
  const { id, level_id, name, description, icon, sequence_order } = body;

  if (!id || !level_id || !name || sequence_order === undefined) {
    throw new SecurityError('id, level_id, name, sequence_order required', 400);
  }

  await supabase.from('curriculum_groups').insert({
    id,
    level_id,
    name,
    description,
    icon,
    sequence_order
  });
  invalidateReferenceCaches();

  return res.status(200).json({ success: true });
}

async function updateGroup(body, res) {
  const { id, ...updates } = body;

  if (!id) throw new SecurityError('id required', 400);

  await supabase.from('curriculum_groups').update(updates).eq('id', id);
  invalidateReferenceCaches();
  invalidateUserScopeCache();

  return res.status(200).json({ success: true });
}

async function deleteGroup(body, res) {
  const { id } = body;

  if (!id) throw new SecurityError('id required', 400);

  await supabase.from('curriculum_groups').delete().eq('id', id);
  invalidateReferenceCaches();
  invalidateUserScopeCache();

  return res.status(200).json({ success: true });
}

async function createUnit(body, res) {
  const {
    group_id,
    name,
    code,
    icon,
    display_order,
    is_hard_topic,
    parent_id = null,
    node_type = 'unit',
    slug = null,
    is_active = true
  } = body;

  if (!group_id || !name) {
    throw new SecurityError('group_id and name required', 400);
  }

  const allowedNodeTypes = new Set([
    'unit', 'topic', 'subtopic', 'sub_course_unit', 'theme', 'lesson', 'module', 'concept'
  ]);
  if (!allowedNodeTypes.has(node_type)) {
    throw new SecurityError('Invalid curriculum node type', 400);
  }

  const { data, error } = await supabase
    .from('curriculum_units')
    .insert({
      group_id,
      name,
      code,
      icon,
      display_order,
      parent_id,
      node_type,
      slug,
      is_active,
      is_hard_topic: !!is_hard_topic
    })
    .select('id, group_id, parent_id, name, slug, node_type, display_order, is_active')
    .single();

  if (error) throw error;
  invalidateGroupUnitsCache();
  return res.status(200).json({ success: true, unit: data });
}

async function updateUnit(body, res) {
  const { id, ...updates } = body;

  if (!id) throw new SecurityError('id required', 400);

  await supabase.from('curriculum_units').update(updates).eq('id', id);
  invalidateGroupUnitsCache();

  return res.status(200).json({ success: true });
}

async function deleteUnit(body, res) {
  const { id } = body;

  if (!id) throw new SecurityError('id required', 400);

  await supabase.from('curriculum_units').delete().eq('id', id);
  invalidateGroupUnitsCache();

  return res.status(200).json({ success: true });
}

async function setUnitPremium(body, res) {
  const { unit_id, is_premium } = body;

  if (!unit_id || is_premium === undefined) {
    throw new SecurityError('unit_id and is_premium required', 400);
  }

  await supabase.from('curriculum_units').update({ is_premium }).eq('id', unit_id);

  return res.status(200).json({ success: true });
}

async function setBlockPremium(body, res) {
  const { unit_id, block_number, is_premium } = body;

  if (!unit_id || block_number === undefined || is_premium === undefined) {
    throw new SecurityError('unit_id, block_number, is_premium required', 400);
  }

  await supabase
    .from('curriculum_unit_blocks')
    .update({ is_premium })
    .eq('unit_id', unit_id)
    .eq('block_number', block_number);

  return res.status(200).json({ success: true });
}

async function ensureBlocks(body, res) {
  const { unit_id, total_blocks } = body;

  if (!unit_id || !total_blocks) {
    throw new SecurityError('unit_id and total_blocks required', 400);
  }

  const { data: existing } = await supabase
    .from('curriculum_unit_blocks')
    .select('block_number')
    .eq('unit_id', unit_id);

  const existingNumbers = new Set((existing || []).map((block) => block.block_number));
  const rows = [];

  for (let i = 0; i < total_blocks; i += 1) {
    if (!existingNumbers.has(i)) {
      rows.push({ unit_id, block_number: i, is_premium: false });
    }
  }

  if (rows.length) {
    await supabase.from('curriculum_unit_blocks').insert(rows);
  }

  return res.status(200).json({
    success: true,
    created: rows.length
  });
}
