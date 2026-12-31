import { supabase } from './core.js';
import { assertLearningCountryGroupAccess } from './curriculum-country.js';
import { SecurityError, requireAuth } from './security-middleware.js';
import { getRequestCurriculumScope, getGroupUnitIds } from './curriculum.js';
import { checkUnitBlocksAccess } from './premium.js';

function slugify(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

async function assertCurriculumGroupAccess(groupId, ctx) {
  requireAuth(ctx);
  if (ctx?.adminData) return;
  await assertLearningCountryGroupAccess(ctx.userId, groupId);

  const scope = await getRequestCurriculumScope(ctx);
  if (scope?.showAll) return;

  if (!scope?.active_group_id || String(scope.active_group_id) !== String(groupId)) {
    throw new SecurityError('This curriculum is outside your active learning level', 403);
  }
}

export async function handler(req, res, path, ctx) {
  if (req.method !== 'GET') {
    throw new SecurityError('Method not allowed', 405);
  }

  const requestedAction = String(path || '').trim().toLowerCase();
  const query = req.query || {};
  const action = requestedAction || (
    query.unit_id ? 'node' :
    query.group_id && (query.node_path || query.path) ? 'node_by_path' :
    query.group_id ? 'tree' :
    ''
  );

  switch (action) {
    case 'node':
      return getNode(req, res, ctx);
    case 'node_by_path':
      return getNodeByPath(req, res, ctx);
    case 'tree':
      return getTree(req, res, ctx);
    case 'related_resources':
      requireAuth(ctx);
      return getRelatedResources(req, res, ctx);
    default:
      throw new SecurityError('Invalid action', 400);
  }
}


async function getRelatedResources(req, res, ctx) {
  const unitId = String(req.query.unit_id || '').trim();
  if (!unitId) throw new SecurityError('unit_id required', 400);

  const { data: unit, error: unitError } = await supabase
    .from('curriculum_units')
    .select('id, group_id, name, node_type')
    .eq('id', unitId)
    .eq('is_active', true)
    .maybeSingle();

  if (unitError) throw unitError;
  if (!unit) throw new SecurityError('Curriculum node not found', 404);

  if (!ctx?.adminData) {
    await assertLearningCountryGroupAccess(ctx.userId, unit.group_id);
    const scope = await getRequestCurriculumScope(ctx);
    if (!scope?.active_group_id || scope.active_group_id !== unit.group_id) {
      throw new SecurityError('Resource recommendations are not available for this curriculum', 403);
    }
  }

  const allowedUnitIds = ctx?.adminData ? null : await getGroupUnitIds(unit.group_id);
  const { data: descendants, error: descendantsError } = await supabase
    .rpc('get_curriculum_descendant_ids', { p_unit_id: unitId });
  if (descendantsError) throw descendantsError;
  const scopedUnitIds = [...new Set([unitId, ...(descendants || [])
    .map((row) => row.unit_id)
    .filter((id) => allowedUnitIds === null || allowedUnitIds.includes(id))])];
  const { data: scopedUnits, error: scopedUnitsError } = await supabase
    .from('curriculum_units')
    .select('id, name')
    .in('id', scopedUnitIds);
  if (scopedUnitsError) throw scopedUnitsError;
  const unitNameById = new Map((scopedUnits || []).map((item) => [String(item.id), item.name]));
  const { data: links, error: linksError } = await supabase
    .from('learning_content_links')
    .select('content_type, content_id, relationship_type')
    .in('curriculum_unit_id', scopedUnitIds);

  if (linksError) throw linksError;

  const resourceTypes = {
    note: { table: 'notes', fields: 'id, title, unit_id', active: 'is_active', href: (item) => `/notes/read?id=${encodeURIComponent(item.id)}` },
    article: { table: 'articles', fields: 'id, title, slug, unit_id, status', active: 'status', activeValue: 'published', href: (item) => item.slug ? `/blog/${encodeURIComponent(item.slug)}` : '/blog' },
    pdf_resource: { table: 'pdf_resources', fields: 'id, title, unit_id', active: 'is_active', href: (item) => `/pdfs?unit_id=${encodeURIComponent(item.unit_id || unitId)}` },
    flashcard_deck: { table: 'flashcard_decks', fields: 'id, title, unit_id', active: 'is_active', href: (item) => `/flashcards?unit_id=${encodeURIComponent(unitId)}&deck_id=${encodeURIComponent(item.id)}` },
    quiz_question: { table: 'quiz_questions', fields: 'id, unit_id, status, is_note_practice', active: 'is_active', href: () => `/quiz?unit_id=${encodeURIComponent(unitId)}` },
    recall_question: { table: 'recall_questions_bank', fields: 'id, unit_id', active: 'is_active', href: () => `/recall?unit_id=${encodeURIComponent(unitId)}` },
    past_paper: { table: 'past_papers', fields: 'id, title, unit_id', active: 'is_active', href: (item) => `/past-papers?unit_id=${encodeURIComponent(item.unit_id || unitId)}` }
  };

  const linkedIdsByType = new Map();
  for (const link of links || []) {
    if (!resourceTypes[link.content_type] || !link.content_id) continue;
    if (!linkedIdsByType.has(link.content_type)) linkedIdsByType.set(link.content_type, new Set());
    linkedIdsByType.get(link.content_type).add(String(link.content_id));
  }

  const results = await Promise.all(Object.entries(resourceTypes).map(async ([type, config]) => {
    const linkedIds = [...(linkedIdsByType.get(type) || [])];
    const buildQuery = () => {
      let query = supabase.from(config.table).select(config.fields).eq(config.active, config.activeValue ?? true);
      if (type === 'quiz_question') query = query.eq('status', 'published').eq('is_note_practice', false);
      return query;
    };
    const queries = [buildQuery().in('unit_id', scopedUnitIds)];
    if (linkedIds.length) queries.push(buildQuery().in('id', linkedIds));
    const fetched = await Promise.all(queries);
    const failed = fetched.find((result) => result.error);
    if (failed) throw failed.error;
    const visible = fetched.flatMap((result) => result.data || []).filter((item) => allowedUnitIds === null || (item.unit_id && allowedUnitIds.includes(item.unit_id)) || (type === 'article' && !item.unit_id));
    const unique = [...new Map(visible.map((item) => [String(item.id), item])).values()];
    if (!unique.length) return [];
    if (type === 'quiz_question') {
      return [
        { type: 'question_bank', id: `questions-${unitId}`, title: `${unique.length} practice questions`, count: unique.length, href: `/question-bank?unit_id=${encodeURIComponent(unitId)}` },
        { type: 'quizzes', id: `quizzes-${unitId}`, title: 'Start a focused quiz', href: `/quiz?unit_id=${encodeURIComponent(unitId)}` }
      ];
    }
    if (type === 'recall_question') {
      return [...new Set(unique.map((item) => item.unit_id).filter(Boolean))].map((resourceUnitId) => {
        const count = unique.filter((item) => String(item.unit_id) === String(resourceUnitId)).length;
        return { type: 'recall', id: `recall-${resourceUnitId}`, title: `${count} recall questions · ${unitNameById.get(String(resourceUnitId)) || 'Curriculum area'}`, count, href: `/recall?unit_id=${encodeURIComponent(resourceUnitId)}` };
      });
    }
    if (type === 'pdf_resource') {
      return [...new Set(unique.map((item) => item.unit_id).filter(Boolean))].map((resourceUnitId) => {
        const count = unique.filter((item) => String(item.unit_id) === String(resourceUnitId)).length;
        return { type: 'pdfs', id: `pdfs-${resourceUnitId}`, title: `${count} PDFs · ${unitNameById.get(String(resourceUnitId)) || 'Curriculum area'}`, count, href: `/pdfs?unit_id=${encodeURIComponent(resourceUnitId)}` };
      });
    }
    if (type === 'past_paper') {
      return [...new Set(unique.map((item) => item.unit_id).filter(Boolean))].map((resourceUnitId) => {
        const count = unique.filter((item) => String(item.unit_id) === String(resourceUnitId)).length;
        return { type: 'past_papers', id: `papers-${resourceUnitId}`, title: `${count} past papers · ${unitNameById.get(String(resourceUnitId)) || 'Curriculum area'}`, count, href: `/past-papers?unit_id=${encodeURIComponent(resourceUnitId)}` };
      });
    }
    return unique.slice(0, 4).map((item) => ({
      type: type === 'flashcard_deck' ? 'flashcards' : type,
      id: item.id,
      title: item.title || (type === 'flashcard_deck' ? 'Flashcard collection' : 'Study resource'),
      href: type === 'flashcard_deck' ? `/flashcards?unit_id=${encodeURIComponent(item.unit_id || unitId)}&deck_id=${encodeURIComponent(item.id)}` : config.href(item)
    }));
  }));

  const resources = results.flat().map((resource) => {
    const resourceType = resource.type === 'flashcards' ? 'flashcard_deck'
      : ['pdfs', 'recall', 'past_papers', 'question_bank', 'quizzes'].includes(resource.type) ? 'curriculum_unit'
      : resource.type;
    const resourceId = resourceType === 'curriculum_unit'
      ? (resource.href.match(/[?&]unit_id=([^&]+)/)?.[1] || unitId)
      : resource.id;
    return {
      ...resource,
      href: undefined,
      secure_navigation: {
        resource_type: resourceType,
        resource_id: decodeURIComponent(resourceId),
        destination_path: resource.href
      }
    };
  });

  return res.status(200).json({
    unit: { id: unit.id, name: unit.name, node_type: unit.node_type },
    resources
  });
}

async function getNode(req, res, ctx) {
  requireAuth(ctx);
  const { unit_id } = req.query;

  if (!unit_id) throw new SecurityError('unit_id required', 400);

  const { data: unit, error: unitError } = await supabase
    .from('curriculum_units')
    .select('group_id')
    .eq('id', unit_id)
    .eq('is_active', true)
    .maybeSingle();

  if (unitError) throw unitError;
  if (!unit) throw new SecurityError('Curriculum node not found', 404);

  await assertCurriculumGroupAccess(unit.group_id, ctx);

  const { data, error } = await supabase.rpc('get_curriculum_node', {
    p_unit_id: unit_id
  });

  if (error) throw error;
  if (!data) throw new SecurityError('Curriculum node not found', 404);

  return res.status(200).json(await attachBlocks(data, ctx));
}

async function getTree(req, res, ctx) {
  const { group_id } = req.query;

  if (!group_id) throw new SecurityError('group_id required', 400);
  await assertCurriculumGroupAccess(group_id, ctx);

  const { data, error } = await supabase.rpc('get_curriculum_tree', {
    p_group_id: group_id
  });

  if (error) throw error;

  return res.status(200).json(await attachTreeResourceCounts(data || []));
}

async function attachTreeResourceCounts(tree) {
  if (!Array.isArray(tree) || tree.length === 0) return [];

  const unitIds = tree.map((node) => node.id).filter(Boolean);
  if (unitIds.length === 0) return tree;

  const { data: descriptions, error: descriptionsError } = await supabase
    .from('curriculum_units')
    .select('id, description')
    .in('id', unitIds);

  if (descriptionsError) throw descriptionsError;
  const descriptionById = new Map((descriptions || []).map((item) => [item.id, item.description]));

  const { data: links, error } = await supabase
    .from('learning_content_links')
    .select('curriculum_unit_id, content_type, content_id')
    .in('curriculum_unit_id', unitIds);

  if (error) throw error;

  const countKeyByType = {
    note: 'notes',
    flashcard_deck: 'flashcards',
    quiz_question: 'quiz_questions',
    recall_question: 'recall_questions_bank',
    glossary_term: 'glossary_terms',
    pdf_resource: 'pdf_resources',
    past_paper: 'past_papers',
    article: 'articles',
    video: 'videos',
    curriculum_unit_block: 'curriculum_unit_blocks'
  };
  const resourceConfigs = {
    note: { table: 'notes', activeColumn: 'is_active' },
    flashcard_deck: { table: 'flashcard_decks', activeColumn: 'is_active' },
    quiz_question: { table: 'quiz_questions', activeColumn: 'is_active', filters: [['status', 'published'], ['is_note_practice', false]] },
    recall_question: { table: 'recall_questions_bank', activeColumn: 'is_active' },
    pdf_resource: { table: 'pdf_resources', activeColumn: 'is_active' },
    past_paper: { table: 'past_papers', activeColumn: 'is_active' },
    article: { table: 'articles', activeColumn: 'status', activeValue: 'published' }
  };
  const resourceIdsByUnit = new Map();
  const resourceTypes = Object.entries(resourceConfigs);
  const resourceResults = await Promise.all(resourceTypes.map(async ([type, config]) => {
    const linkedIds = [...new Set((links || [])
      .filter((link) => link.content_type === type && link.content_id != null)
      .map((link) => String(link.content_id)))]
      .filter((id) => /^[a-zA-Z0-9_-]+$/.test(id));
    let query = supabase.from(config.table).select('id, unit_id').eq(config.activeColumn, config.activeValue ?? true);
    for (const [column, value] of config.filters || []) query = query.eq(column, value);
    query = linkedIds.length
      ? query.or(`unit_id.in.(${unitIds.join(',')}),id.in.(${linkedIds.join(',')})`)
      : query.in('unit_id', unitIds);
    const { data, error: resourceError } = await query;
    if (resourceError) throw resourceError;
    const records = (data || []).filter((record) => !record.unit_id || unitIds.includes(record.unit_id));
    return { type, records };
  }));

  for (const result of resourceResults) {
    const recordMap = new Map(result.records.map((record) => [String(record.id), record]));
    for (const record of result.records) {
      if (!record.unit_id) continue;
      const key = `${result.type}:${record.unit_id}`;
      if (!resourceIdsByUnit.has(key)) resourceIdsByUnit.set(key, new Set());
      resourceIdsByUnit.get(key).add(String(record.id));
    }
    for (const link of links || []) {
      if (link.content_type !== result.type || link.content_id == null) continue;
      const record = recordMap.get(String(link.content_id));
      if (!record) continue;
      const key = `${result.type}:${link.curriculum_unit_id}`;
      if (!resourceIdsByUnit.has(key)) resourceIdsByUnit.set(key, new Set());
      resourceIdsByUnit.get(key).add(String(record.id));
    }
  }

  const childrenByParent = new Map();
  const linksByUnit = new Map();

  for (const node of tree) {
    const parentId = node.parent_id || null;
    if (!childrenByParent.has(parentId)) childrenByParent.set(parentId, []);
    childrenByParent.get(parentId).push(node.id);
  }

  for (const link of links || []) {
    if (!linksByUnit.has(link.curriculum_unit_id)) {
      linksByUnit.set(link.curriculum_unit_id, []);
    }
    linksByUnit.get(link.curriculum_unit_id).push(link);
  }

  return tree.map((node) => {
    const pending = [node.id];
    const visitedUnits = new Set();
    const uniqueContent = new Set();
    const resourceCounts = {};

    while (pending.length) {
      const currentId = pending.pop();
      if (!currentId || visitedUnits.has(currentId)) continue;
      visitedUnits.add(currentId);

      for (const childId of childrenByParent.get(currentId) || []) {
        pending.push(childId);
      }

      for (const link of linksByUnit.get(currentId) || []) {
        const key = countKeyByType[link.content_type];
        if (!key || link.content_id == null || resourceConfigs[link.content_type]) continue;
        const uniqueKey = `${key}:${link.content_id}`;
        if (uniqueContent.has(uniqueKey)) continue;
        uniqueContent.add(uniqueKey);
        resourceCounts[key] = (resourceCounts[key] || 0) + 1;
      }

      for (const [type, key] of Object.entries(countKeyByType)) {
        if (!resourceConfigs[type]) continue;
        for (const resourceId of resourceIdsByUnit.get(`${type}:${currentId}`) || []) {
          const uniqueKey = `${key}:${resourceId}`;
          if (uniqueContent.has(uniqueKey)) continue;
          uniqueContent.add(uniqueKey);
          resourceCounts[key] = (resourceCounts[key] || 0) + 1;
        }
      }
    }

    return { ...node, description: descriptionById.get(node.id) || node.description || null, resource_counts: resourceCounts };
  });
}


export async function getCurriculumResourceCounts(groupId) {
  const { data, error } = await supabase.rpc('get_curriculum_tree', {
    p_group_id: groupId
  });
  if (error) throw error;
  const tree = await attachTreeResourceCounts(data || []);
  const roots = tree.filter((node) => !node.parent_id && Number(node.depth || 0) === 0);
  return roots.reduce((totals, node) => {
    for (const [key, count] of Object.entries(node.resource_counts || {})) {
      totals[key] = (totals[key] || 0) + Number(count || 0);
    }
    return totals;
  }, {});
}

async function getNodeByPath(req, res, ctx) {
  requireAuth(ctx);
  const { group_id } = req.query;
  const nodePath = req.query.node_path || req.query.path;

  if (!group_id || !nodePath) {
    throw new SecurityError('group_id and path required', 400);
  }

  const segments = String(nodePath)
    .split('/')
    .map((segment) => slugify(decodeURIComponent(segment)))
    .filter(Boolean);

  if (!segments.length) throw new SecurityError('path required', 400);

  await assertCurriculumGroupAccess(group_id, ctx);

  const { data: units, error } = await supabase
    .from('curriculum_units')
    .select('id, name, slug, parent_id, node_type, display_order, is_active')
    .eq('group_id', group_id)
    .eq('is_active', true)
    .order('display_order', { ascending: true });

  if (error) throw error;

  let parentId = null;
  let current = null;

  for (const segment of segments) {
    const matches = (units || []).filter((unit) => {
      if (unit.parent_id !== parentId) return false;
      return slugify(unit.slug || unit.name) === segment;
    });

    if (matches.length !== 1) {
      throw new SecurityError('Curriculum path not found', 404);
    }

    current = matches[0];
    parentId = current.id;
  }

  const { data: node, error: nodeError } = await supabase.rpc('get_curriculum_node', {
    p_unit_id: current.id
  });

  if (nodeError) throw nodeError;
  if (!node) throw new SecurityError('Curriculum node not found', 404);

  return res.status(200).json(await attachBlocks(node, ctx));
}

async function attachBlocks(data, ctx) {
  const node = data?.node || data;
  const unitId = node?.id;

  if (!unitId) return data;

  const descriptionIds = [unitId, ...(data?.ancestors || []).map((item) => item.id)].filter(Boolean);
  const { data: curriculumDescriptions, error: descriptionsError } = await supabase
    .from('curriculum_units')
    .select('id, description')
    .in('id', descriptionIds);

  if (descriptionsError) throw descriptionsError;
  const descriptionById = new Map((curriculumDescriptions || []).map((item) => [item.id, item.description]));

  const { data: blocks, error } = await supabase
    .from('curriculum_unit_blocks')
    .select('id, unit_id, block_number, is_premium, title, content_type, content, media_url, interactive_config, created_at, updated_at')
    .eq('unit_id', unitId)
    .order('block_number', { ascending: true });

  if (error) throw error;

  const accessResults = ctx?.adminData
    ? (blocks || []).map((block) => ({ ...block, allowed: true }))
    : ctx?.userId
      ? await checkUnitBlocksAccess(ctx.userId, unitId, blocks || [])
      : (blocks || []).map((block) => ({ ...block, allowed: !block.is_premium }));

  const protectedBlocks = accessResults.map(({ allowed, ...block }) => {
    if (allowed) return { ...block, locked: false };

    return {
      ...block,
      content: '',
      media_url: null,
      locked: true
    };
  });

  const { data: links, error: linksError } = await supabase
    .from('learning_content_links')
    .select('id, curriculum_unit_id, content_type, content_id, relationship_type, is_primary, link_origin')
    .eq('curriculum_unit_id', unitId)
    .order('content_type', { ascending: true })
    .order('content_id', { ascending: true });

  if (linksError) throw linksError;

  const linksByType = {};
  for (const link of links || []) {
    if (!linksByType[link.content_type]) linksByType[link.content_type] = [];
    linksByType[link.content_type].push(link.content_id);
  }

  const tableConfig = {
    note: { table: 'notes', id: 'id', title: 'title', slug: 'slug', activeField: 'is_active' },
    article: { table: 'articles', id: 'id', title: 'title', slug: 'slug', extraFields: ['excerpt', 'featured_image_url', 'author_name', 'published_at'], statusField: 'status', statusValue: 'published' },
    video: { table: 'videos', id: 'id', title: 'title', slug: 'slug', extraFields: ['description', 'video_url', 'embed_url', 'thumbnail_url'], activeField: 'is_active' },
    flashcard_deck: { table: 'flashcard_decks', id: 'id', title: 'title', activeField: 'is_active' },
    quiz_question: { table: 'quiz_questions', id: 'id', title: 'question_text', activeField: 'is_active' },
    recall_question: { table: 'recall_questions_bank', id: 'id', title: 'question_text', activeField: 'is_active' },
    past_paper: { table: 'past_papers', id: 'id', title: 'title', activeField: 'is_active' },
    pdf_resource: { table: 'pdf_resources', id: 'id', title: 'title', activeField: 'is_active' },
    glossary_term: { table: 'glossary_terms', id: 'id', title: 'term', slug: 'slug' },
    curriculum_unit_block: { table: 'curriculum_unit_blocks', id: 'id', title: 'title' }
  };

  const detailResults = await Promise.all(
    Object.entries(linksByType).map(async ([type, ids]) => {
      const config = tableConfig[type];
      if (!config) return [type, []];

      let itemQuery = supabase
        .from(config.table)
        .select([config.id, config.title, ...(config.slug ? [config.slug] : []), ...(config.extraFields || [])].join(', '))
        .in(config.id, ids);

      if (config.activeField) itemQuery = itemQuery.eq(config.activeField, true);
      if (config.statusField) itemQuery = itemQuery.eq(config.statusField, config.statusValue);

      const { data: items, error: itemError } = await itemQuery;

      if (itemError) throw itemError;
      return [type, items || []];
    })
  );

  const itemMap = new Map();
  for (const [type, items] of detailResults) {
    for (const item of items) itemMap.set(`${type}:${item.id}`, item);
  }

  const linkedContent = (links || []).map((link) => {
    const item = itemMap.get(`${link.content_type}:${link.content_id}`) || null;
    return {
      ...link,
      title: item?.title || item?.question_text || (item ? 'Untitled resource' : 'Resource details unavailable'),
      slug: item?.slug || null
    };
  });

  const { data: curriculumGroup, error: groupError } = await supabase
    .from('curriculum_groups')
    .select('id, level_id, name')
    .eq('id', node.group_id)
    .maybeSingle();

  if (groupError) throw groupError;

  const describedNode = { ...node, description: descriptionById.get(unitId) || node.description || null };
  const describedAncestors = (data?.ancestors || []).map((ancestor) => ({
    ...ancestor,
    description: descriptionById.get(ancestor.id) || ancestor.description || null
  }));

  return {
    ...data,
    node: data?.node ? describedNode : data?.node,
    ancestors: describedAncestors,
    curriculum_group: curriculumGroup || null,
    blocks: protectedBlocks,
    linked_content: linkedContent
  };
}
