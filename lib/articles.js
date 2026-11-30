import { supabase, getDistributedCache, setDistributedCache, deleteDistributedCache } from './core.js';
import {
  parseAndValidateBody,
  requireAuth,
  requireAdmin,
  SecurityError,
} from './security-middleware.js';
import { getRequestCurriculumScope, getGroupUnitIds } from './curriculum.js';
import { checkContentAccess, checkDownloadAccess } from './premium.js';

export async function handler(req, res, path, ctx) {
  if (req.method === 'GET') {
    switch (path) {
      case 'list':   return listArticles(req, res, ctx);
      case 'detail': return getArticle(req, res, ctx);
      default: throw new SecurityError('Invalid action', 400);
    }
  }

  if (req.method === 'POST') {
    const body = await parseAndValidateBody(req);
    if (['create', 'update', 'delete'].includes(path)) {
      requireAdmin(ctx);
    } else {
      requireAuth(ctx);
    }
    switch (path) {
      case 'create': return createArticle(body, res, ctx);
      case 'update': return updateArticle(body, res, ctx);
      case 'delete': return deleteArticle(body, res, ctx);
      default: throw new SecurityError('Invalid action', 400);
    }
  }
  throw new SecurityError('Method not allowed', 405);
}

// ---------- helpers ----------

async function getActiveUnitIds(ctx) {
  if (ctx.adminData || !ctx.authenticated) return null;
  const scope = await getRequestCurriculumScope(ctx);
  if (!scope || !scope.active_group_id) return [];
  return getGroupUnitIds(scope.active_group_id);
}

function validateUnitAccess(allowedUnitIds, unitId) {
  if (allowedUnitIds !== null && !allowedUnitIds.includes(unitId)) {
    throw new SecurityError('Article not available in your curriculum', 403);
  }
}

async function filterByScope(query, allowedUnitIds) {
  if (allowedUnitIds !== null) {
    return query.in('unit_id', allowedUnitIds);
  }
  return query;
}

// ---------- endpoints ----------

async function listArticles(req, res, ctx) {
  const allowedUnitIds = await getActiveUnitIds(ctx);
  const { unit_id, status = 'published', search, page = 1, limit = 20 } = req.query;
  const anonymousPublic = !ctx.authenticated && !ctx.adminData && status === 'published';
  const safePage = Math.max(1, parseInt(page) || 1);
  const safeLimit = Math.min(50, Math.max(1, parseInt(limit) || 20));
  const cacheKey = anonymousPublic
    ? `public:articles:list:v1:${unit_id || 'all'}:${search ? encodeURIComponent(search).slice(0,100) : 'none'}:${safePage}:${safeLimit}`
    : null;
  if (cacheKey) {
    const cached = await getDistributedCache(cacheKey);
    if (cached) {
      const cachedResult = JSON.parse(cached);
      return res.status(200).json({ ...cachedResult, articles: (cachedResult.articles || []).filter((article) => !article.unit_id) });
    }
  }
  if (allowedUnitIds !== null && allowedUnitIds.length === 0) {
    return res.status(200).json([]);
  }

  const offset = (safePage - 1) * safeLimit;

  let query = supabase
    .from('articles')
    .select('id, slug, title, excerpt, author_name, published_at, unit_id, is_premium', { count: 'exact' })
    .eq('status', status)
    .order('published_at', { ascending: false })
    .range(offset, offset + safeLimit - 1);

  if (anonymousPublic) {
    query = query.is('unit_id', null);
  } else if (unit_id) {
    validateUnitAccess(allowedUnitIds, unit_id);
    query = query.eq('unit_id', unit_id);
  } else {
    query = await filterByScope(query, allowedUnitIds);
  }

  if (search) {
    query = query.or(`title.ilike.%${search}%,excerpt.ilike.%${search}%`);
  }

  const { data, error, count } = await query;
  if (error) throw new SecurityError('Failed to fetch articles', 500);

  const result = {
    articles: data || [],
    total: count || 0,
    page: safePage,
    limit: safeLimit,
    total_pages: Math.ceil((count || 0) / safeLimit),
  };
  if (cacheKey) await setDistributedCache(cacheKey, result, 120);
  return res.status(200).json(result);
}

async function getArticle(req, res, ctx) {
  const { id, slug } = req.query;
  if (!id && !slug) throw new SecurityError('id or slug required', 400);
  const anonymousPublic = !ctx.authenticated && !ctx.adminData;
  const cacheKey = anonymousPublic ? `public:articles:detail:v1:${id ? `id:${id}` : `slug:${encodeURIComponent(slug).slice(0,160)}`}` : null;
  if (cacheKey) {
    const cached = await getDistributedCache(cacheKey);
    if (cached) {
      const cachedArticle = JSON.parse(cached);
      if (cachedArticle.unit_id) throw new SecurityError('Authentication required to view this learning article', 401);
      return res.status(200).json(cachedArticle);
    }
  }

  let query = supabase.from('articles').select('*');
  if (id) query = query.eq('id', id);
  else query = query.eq('slug', slug);

  const { data: article, error } = await query.maybeSingle();
  if (error || !article) throw new SecurityError('Article not found', 404);
  if (anonymousPublic && article.unit_id) throw new SecurityError('Authentication required to view this learning article', 401);

  if (article.status !== 'published' && !ctx.adminData) {
    throw new SecurityError('Article not available', 404);
  }

  const allowedUnitIds = await getActiveUnitIds(ctx);
  if (article.unit_id) {
    validateUnitAccess(allowedUnitIds, article.unit_id);
  }

  let access = { allowed: !article.is_premium };
  if (ctx.authenticated) {
    const email = (await supabase.auth.admin.getUserById(ctx.userId)).data?.user?.email || null;
    access = await checkContentAccess(email, ctx.userId, 'article', article.id, article.is_premium);
  }
  if (!access.allowed) {
    return res.status(200).json({
      locked: true,
      reason: access.reason || 'premium_locked',
      title: article.title,
      id: article.id,
      slug: article.slug,
      excerpt: article.excerpt,
      featured_image_url: article.featured_image_url,
      category: article.category,
      author_name: article.author_name,
      published_at: article.published_at
    });
  }

  if (cacheKey) {
    await setDistributedCache(cacheKey, article, 300);
  }
  return res.status(200).json(article);
}


async function invalidateArticleCaches(id, slug, unitId) {
  const keys = [
    id ? `public:articles:detail:v1:id:${id}` : null,
    slug ? `public:articles:detail:v1:slug:${encodeURIComponent(slug).slice(0,160)}` : null,
    unitId ? `public:articles:list:v1:${unitId}:none:1:20` : null,
    'public:articles:list:v1:all:none:1:20'
  ].filter(Boolean);
  await Promise.all(keys.map(deleteDistributedCache));
}

async function createArticle(body, res, ctx) {
  const { title, slug, excerpt, content, unit_id, author, is_premium, status } = body;
  if (!title || !slug || !unit_id) throw new SecurityError('title, slug, unit_id required', 400);

  const { data: unit } = await supabase
    .from('curriculum_units')
    .select('id')
    .eq('id', unit_id)
    .maybeSingle();
  if (!unit) throw new SecurityError('Invalid curriculum unit', 400);

  const { data, error } = await supabase
    .from('articles')
    .insert({
      title,
      slug,
      excerpt: excerpt || '',
      content: content || '',
      unit_id,
      author: author || null,
      is_premium: !!is_premium,
      status: status || 'published',
      published_at: status === 'published' ? new Date().toISOString() : null,
    })
    .select()
    .single();

  if (error) throw new SecurityError('Failed to create article', 500);
  await invalidateArticleCaches(data.id, data.slug, data.unit_id);
  return res.status(200).json({ success: true, article: data });
}

async function updateArticle(body, res, ctx) {
  const { id, ...updates } = body;
  if (!id) throw new SecurityError('id required', 400);
  const { data: existing } = await supabase.from('articles').select('id, slug, unit_id').eq('id', id).maybeSingle();

  if (updates.unit_id) {
    const { data: unit } = await supabase
      .from('curriculum_units')
      .select('id')
      .eq('id', updates.unit_id)
      .maybeSingle();
    if (!unit) throw new SecurityError('Invalid curriculum unit', 400);
  }

  if (updates.status === 'published' && !updates.published_at) {
    updates.published_at = new Date().toISOString();
  }

  updates.updated_at = new Date().toISOString();
  const { error } = await supabase.from('articles').update(updates).eq('id', id);
  if (error) throw new SecurityError('Failed to update article', 500);
  await invalidateArticleCaches(existing?.id || id, existing?.slug, existing?.unit_id);
  if (updates.slug && updates.slug !== existing?.slug) await invalidateArticleCaches(id, updates.slug, updates.unit_id || existing?.unit_id);
  return res.status(200).json({ success: true });
}

async function deleteArticle(body, res, ctx) {
  const { id } = body;
  if (!id) throw new SecurityError('id required', 400);
  const { data: existing } = await supabase.from('articles').select('id, slug, unit_id').eq('id', id).maybeSingle();
  await supabase.from('articles').update({ status: 'archived' }).eq('id', id);
  await invalidateArticleCaches(existing?.id || id, existing?.slug, existing?.unit_id);
  return res.status(200).json({ success: true });
}
