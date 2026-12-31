 /* lib/resources.js */
import { supabase } from './core.js';
import {
  parseAndValidateBody,
  requireAuth,
  SecurityError
} from './security-middleware.js';
import { getUserCurriculumScope } from './curriculum.js';
import { assertLearningCountryGroupAccess } from './curriculum-country.js';
import { getCurriculumResourceCounts } from './curriculum-navigation.js';

export async function handler(req, res, path, ctx) {
  if (req.method === 'GET' && path === 'overview') {
    return getResourcesOverview(req, res, ctx);
  }

  if (req.method === 'POST' && path === 'submit_resource') {
    requireAuth(ctx);

    const body = await parseAndValidateBody(req);
    return submitResource(body, res, ctx);
  }

  throw new SecurityError('Invalid action', 400);
}


async function getResourcesOverview(req, res, ctx) {
  const requestedCategory = String(req.query?.category || 'all').trim().slice(0, 80).toLowerCase();
  const search = String(req.query?.query || '').trim().slice(0, 120).toLocaleLowerCase();
  const [categoriesResult, typesResult] = await Promise.all([
    supabase.from('platform_resource_categories').select('category_key, label, presentation_key, display_order').eq('is_active', true).order('display_order', { ascending: true }),
    supabase.from('platform_resource_types').select('resource_key, label, description, icon_key, route, guest_route, category_key, count_key, count_singular_label, count_plural_label, action_label, display_order, image_url, image_alt').eq('is_active', true).order('display_order', { ascending: true }),
  ]);

  if (categoriesResult.error || typesResult.error) {
    throw new SecurityError('Unable to load learning resources', 500);
  }

  const categories = categoriesResult.data || [];
  const categoryKeys = new Set(categories.map((item) => item.category_key));
  if (!categoryKeys.has(requestedCategory)) {
    throw new SecurityError('Invalid resource category', 400);
  }

  const authenticated = Boolean(ctx?.userId);
  let activeGroupId = null;
  let levelName = '';
  let counts = {};

  if (authenticated) {
    const scope = await getUserCurriculumScope(ctx.userId);
    activeGroupId = scope?.active_group_id || null;
    levelName = scope?.active_level_name || scope?.level || '';
    if (activeGroupId) {
      await assertLearningCountryGroupAccess(ctx.userId, activeGroupId);
      counts = await getCurriculumResourceCounts(activeGroupId);
    }
  }

  const audienceKey = !authenticated ? 'guest' : /pharmacy/i.test(String(levelName)) ? 'pharmacy' : 'general';
  const { data: contentRows, error: contentError } = await supabase
    .from('platform_resource_page_content')
    .select('content_key, audience_key, title, description, image_url, fallback_image_url, image_alt')
    .in('audience_key', ['all', audienceKey])
    .eq('is_active', true)
    .order('display_order', { ascending: true });
  if (contentError) throw new SecurityError('Unable to load resource page content', 500);

  const pageContent = Object.fromEntries((contentRows || []).map((item) => [item.content_key, item]));
  const categoryByKey = new Map(categories.map((item) => [item.category_key, item]));
  const allResources = (typesResult.data || []).map((resource) => {
    const count = Number(counts[resource.count_key] || 0);
    return {
      ...resource,
      resource_count: count,
      availability_text: !authenticated
        ? pageContent.guest_availability?.title || ''
        : count > 0
          ? `${count} ${count === 1 ? resource.count_singular_label : resource.count_plural_label} available`
          : pageContent.empty_availability?.title || '',
      browse_route: authenticated ? resource.route : resource.guest_route,
      category_label: categoryByKey.get(resource.category_key)?.label || '',
      category_presentation_key: categoryByKey.get(resource.category_key)?.presentation_key || 'all',
    };
  });

  const resources = allResources.filter((resource) => {
    const matchesCategory = requestedCategory === 'all' || resource.category_key === requestedCategory;
    const matchesSearch = !search
      || resource.label.toLocaleLowerCase().includes(search)
      || resource.description.toLocaleLowerCase().includes(search);
    return matchesCategory && matchesSearch;
  });

  const availableTypeCount = authenticated
    ? allResources.filter((resource) => resource.resource_count > 0).length
    : resources.length;

  return res.status(200).json({
    categories,
    resources,
    page_content: pageContent,
    is_authenticated: authenticated,
    active_group_id: activeGroupId,
    curriculum_path: activeGroupId ? `/curriculum/${encodeURIComponent(activeGroupId)}` : null,
    available_type_count: availableTypeCount,
    available_type_label: authenticated
      ? pageContent.member_count?.title || ''
      : pageContent.guest_count?.title || '',
    resource_count_label: resources.length === 1
      ? pageContent.grid_count_singular?.title || ''
      : pageContent.grid_count_plural?.title || '',
  });
}

async function submitResource(body, res, ctx) {
  const { payload } = body;

  if (!payload) throw new SecurityError('payload required', 400);

  const scope = await getUserCurriculumScope(ctx.userId);
  const groupId = scope?.active_group_id;

  if (!groupId) throw new SecurityError('Your curriculum context is not set.', 400);
  await assertLearningCountryGroupAccess(ctx.userId, groupId);

  if (payload.unit_id) {
    const { data: unit } = await supabase
      .from('curriculum_units')
      .select('id, group_id')
      .eq('id', payload.unit_id)
      .eq('group_id', groupId)
      .eq('is_active', true)
      .maybeSingle();

    if (!unit) throw new SecurityError('Unit not found or not available in your programme', 400);
  }

  const submission = {
    title: payload.title,
    description: payload.description,
    author: payload.author || null,
    level: payload.level || null,
    category: payload.category || null,
    tag: payload.tag || null,
    section_type: payload.section_type || null,
    file_url: payload.file_url || null,
    file_size: payload.file_size || null,
    class_name: payload.class_name || null,
    unit_id: payload.unit_id || null,
    submitted_by: ctx.userId,
    status: 'pending'
  };

  const { error } = await supabase.from('resource_submissions').insert(submission);

  if (error) throw new SecurityError('Failed to submit resource', 500);

  return res.status(200).json({ success: true });
}
