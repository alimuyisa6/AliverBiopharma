 import { supabase } from './core.js';
import {
  parseAndValidateBody,
  requireSuperAdmin,
  SecurityError,
} from './security-middleware.js';
import { getUserCurriculumScope } from './curriculum.js';

const PUBLIC_CACHE = 'public, s-maxage=300, stale-while-revalidate=600';
const PUBLIC_CACHE_VERSIONED = 'public, s-maxage=31536000, immutable';
const VERSION_CHECK_CACHE = 'public, s-maxage=10, stale-while-revalidate=30';
const PRIVATE_NO_STORE = 'private, no-store';

const LEVEL_CONFIG_TTL_MS = 30000;
const FIRST_LEVEL_TTL_MS = 60000;

const levelConfigCache = new Map();
let firstLevelCache = { id: null, expires: 0 };

function clearLocalCaches() {
  levelConfigCache.clear();
  firstLevelCache = { id: null, expires: 0 };
}

function readLevelConfigCache(key) {
  const entry = levelConfigCache.get(key);
  if (!entry) return null;
  if (entry.expires <= Date.now()) {
    levelConfigCache.delete(key);
    return null;
  }
  return entry.value;
}

export async function handler(req, res, path, ctx) {
  if (req.method === 'GET') {
    switch (path) {
      case 'bootstrap':         return bootstrap(req, res, ctx);
      case 'cache_version':     return getCacheVersionRoute(req, res);
      case 'config':            return getPlatformConfig(req, res);
      case 'header':            return getHeader(req, res);
      case 'footer':            return getFooter(req, res);
      case 'landing':           return getLandingPage(req, res);
      case 'onboarding_config': return getOnboardingConfig(req, res);
      case 'ui_components':     return getUIComponents(req, res);
      case 'nav_items':         return getNavItems(req, res, ctx);
      case 'sections':          return getSections(req, res);
      case 'theme':             return getLevelTheme(req, res);
      default: throw new SecurityError('Invalid action', 400);
    }
  }
  if (req.method === 'POST') {
    requireSuperAdmin(ctx);
    const body = await parseAndValidateBody(req);
    switch (path) {
      case 'update_config':       return updatePlatformConfig(body, res);
      case 'update_header':       return updateHeader(body, res);
      case 'update_footer':       return updateFooter(body, res);
      case 'update_landing':      return updateLandingPage(body, res);
      case 'update_onboarding':   return updateOnboardingConfig(body, res);
      case 'update_ui_component': return updateUIComponent(body, res);
      case 'update_universal':    return updateUniversalConfig(body, res);
      case 'update_theme':        return updateLevelTheme(body, res);
      default: throw new SecurityError('Invalid action', 400);
    }
  }
  throw new SecurityError('Method not allowed', 405);
}

async function getCacheVersion() {
  const { data } = await supabase
    .from('universal_config')
    .select('id, cache_version')
    .limit(1)
    .maybeSingle();
  return { id: data?.id || null, version: data?.cache_version || 1 };
}

async function bumpCacheVersion() {
  clearLocalCaches();
  const current = await getCacheVersion();
  const nextVersion = current.version + 1;
  if (current.id) {
    await supabase.from('universal_config').update({ cache_version: nextVersion }).eq('id', current.id);
  } else {
    await supabase.from('universal_config').insert({
      cache_version: nextVersion,
      updated_at: new Date().toISOString(),
    });
  }
  return nextVersion;
}

async function getCacheVersionRoute(req, res) {
  const { version } = await getCacheVersion();
  res.setHeader('Cache-Control', VERSION_CHECK_CACHE);
  return res.status(200).json({ version });
}

function cacheControlFor(req, ctx) {
  if (ctx?.authenticated) return PRIVATE_NO_STORE;
  return req.query.v ? PUBLIC_CACHE_VERSIONED : PUBLIC_CACHE;
}

async function getFirstLevelId() {
  const now = Date.now();
  if (firstLevelCache.id && firstLevelCache.expires > now) return firstLevelCache.id;

  const { data: firstLevel } = await supabase
    .from('curriculum_levels')
    .select('id')
    .order('display_order', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (!firstLevel) throw new SecurityError('No curriculum levels available', 500);
  firstLevelCache = { id: firstLevel.id, expires: now + FIRST_LEVEL_TTL_MS };
  return firstLevel.id;
}

async function loadLevelConfig(levelId) {
  const key = String(levelId);
  const cached = readLevelConfigCache(key);
  if (cached) return cached;

  const [
    universal,
    platform,
    header,
    footer,
    landing,
    navItems,
    uiComponents,
    levelData,
    groups,
    themeConfig,
    switchGroups,
  ] = await Promise.all([
    supabase.from('universal_config').select('*').limit(1).maybeSingle(),
    supabase.from('platform_configs').select('*').eq('level_id', levelId).maybeSingle(),
    supabase.from('platform_headers').select('*').eq('level_id', levelId).maybeSingle(),
    supabase.from('platform_footers').select('*').eq('level_id', levelId).maybeSingle(),
    supabase.from('landing_pages').select('*').eq('level_id', levelId).maybeSingle(),
    supabase.from('universal_nav_items').select('*').order('position', { ascending: true }),
    supabase.from('ui_components').select('*').or(`level_id.eq.${levelId},level_id.is.null`).order('component_key'),
    supabase.from('curriculum_levels').select('*').eq('id', levelId).maybeSingle(),
    supabase.from('curriculum_groups').select('*').eq('level_id', levelId).eq('is_active', true).order('sequence_order'),
    supabase.from('level_ui_config').select('*').eq('level_id', levelId).maybeSingle(),
    supabase.from('curriculum_groups').select('id, name, level_id, sequence_order, is_active').eq('is_active', true).order('level_id').order('sequence_order'),
  ]);

  const level = levelData?.data || null;
  const value = {
    levelId,
    universal: universal?.data || null,
    platform: platform?.data || null,
    header: header?.data || null,
    footer: footer?.data || null,
    landing: landing?.data || null,
    nav_items: navItems?.data || [],
    ui_components: uiComponents?.data || [],
    level,
    groups: groups?.data || [],
    switch_groups: switchGroups?.data || [],
    theme: buildThemePayload(themeConfig?.data, level),
  };

  if (level) {
    levelConfigCache.set(key, { value, expires: Date.now() + LEVEL_CONFIG_TTL_MS });
  }

  return value;
}

async function bootstrap(req, res, ctx) {
  const authenticated = Boolean(ctx.authenticated && ctx.userId);
  const requestedId = req.query.level_id || req.query.level;
  const requestedKey = requestedId ? String(requestedId) : null;
  const cachedForRequested = requestedKey ? readLevelConfigCache(requestedKey) : null;

  const [requestedLevel, scope, authUserResult, profileResult] = await Promise.all([
    requestedKey && !cachedForRequested
      ? supabase.from('curriculum_levels').select('id').eq('id', requestedId).maybeSingle()
      : null,
    authenticated ? getUserCurriculumScope(ctx.userId) : null,
    authenticated ? supabase.auth.admin.getUserById(ctx.userId) : null,
    authenticated ? supabase.from('user_profiles').select('*').eq('user_id', ctx.userId).maybeSingle() : null,
  ]);

  let levelId;
  if (requestedKey) {
    if (cachedForRequested) {
      levelId = cachedForRequested.levelId;
    } else {
      if (!requestedLevel?.data) throw new SecurityError('Invalid curriculum level', 400);
      levelId = requestedLevel.data.id;
    }
  } else if (scope?.active_level_id) {
    levelId = scope.active_level_id;
  } else {
    levelId = await getFirstLevelId();
  }

  const config = cachedForRequested || (await loadLevelConfig(levelId));

  let userProfile = null;
  let userEmail = null;
  let isAdminUser = false;
  let canAccess = true;

  if (authenticated) {
    isAdminUser = !!(ctx.adminData && ctx.adminData.admin_role);
    userEmail = authUserResult?.data?.user?.email || null;
    userProfile = profileResult?.data || null;

    if (!isAdminUser && userProfile) {
      canAccess = scope?.active_level_id ? scope.active_level_id === levelId : false;
    }
  }

  res.setHeader('Cache-Control', cacheControlFor(req, ctx));

  return res.status(200).json({
    universal: config.universal,
    platform: config.platform,
    header: config.header,
    footer: config.footer,
    landing: config.landing,
    nav_items: config.nav_items,
    ui_components: config.ui_components,
    level: config.level,
    groups: config.groups,
    switch_groups: config.switch_groups,
    theme: config.theme,
    user: userProfile
      ? {
          id: ctx.userId,
          email: userEmail,
          role: userProfile.role,
          track: userProfile.track,
          class_name: userProfile.class_name,
          onboarding_completed: userProfile.onboarding_completed,
          is_approved_teacher: userProfile.is_approved_teacher,
          approved_track: userProfile.approved_track,
          active_level_id: userProfile.active_level_id,
          active_group_id: userProfile.active_group_id,
          is_admin: isAdminUser,
          profile_picture_url: userProfile.profile_picture_url,
        }
      : null,
    access: { can_access: canAccess, is_authenticated: ctx.authenticated },
  });
}

function buildThemePayload(themeConfig, levelData) {
  if (themeConfig) {
    return {
      theme: themeConfig.theme || {},
      navigation: themeConfig.navigation || {},
      search_config: themeConfig.search_config || {},
      branding: themeConfig.branding || {},
      features: themeConfig.features || {},
    };
  }
  return {
    theme: { primary_color: levelData?.color || '#19693a' },
    navigation: {},
    search_config: {},
    branding: {},
    features: {},
  };
}

async function respondWithLevelRow(req, res, table) {
  const { level_id } = req.query;
  if (!level_id) throw new SecurityError('level_id required', 400);

  const [levelResult, rowResult] = await Promise.all([
    supabase.from('curriculum_levels').select('id').eq('id', level_id).maybeSingle(),
    supabase.from(table).select('*').eq('level_id', level_id).maybeSingle(),
  ]);

  if (!levelResult.data) throw new SecurityError('Invalid curriculum level', 400);

  res.setHeader('Cache-Control', cacheControlFor(req, null));
  return res.status(200).json(rowResult.data || null);
}

async function getPlatformConfig(req, res) {
  return respondWithLevelRow(req, res, 'platform_configs');
}

async function getHeader(req, res) {
  return respondWithLevelRow(req, res, 'platform_headers');
}

async function getFooter(req, res) {
  return respondWithLevelRow(req, res, 'platform_footers');
}

async function getLandingPage(req, res) {
  return respondWithLevelRow(req, res, 'landing_pages');
}

async function getOnboardingConfig(req, res) {
  return respondWithLevelRow(req, res, 'onboarding_configs');
}

async function getUIComponents(req, res) {
  const { level } = req.query;
  let query = supabase.from('ui_components').select('*');
  if (level) {
    const { data: levelData } = await supabase
      .from('curriculum_levels')
      .select('id')
      .eq('id', level)
      .maybeSingle();
    if (!levelData) throw new SecurityError('Invalid level', 400);
    query = query.or(`level_id.eq.${level},level_id.is.null`);
  } else {
    query = query.is('level_id', null);
  }
  const { data } = await query.order('component_key');
  res.setHeader('Cache-Control', cacheControlFor(req, null));
  return res.status(200).json(data || []);
}

async function getNavItems(req, res, ctx) {
  const { data } = await supabase
    .from('universal_nav_items')
    .select('*')
    .order('position');
  res.setHeader('Cache-Control', cacheControlFor(req, ctx));
  if (!ctx.authenticated) {
    return res.status(200).json((data || []).filter(item => !item.auth_required));
  }
  return res.status(200).json(data || []);
}

function escapeTestimonialHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}

function renderTestimonialsHtml(items, sectionContent = {}) {
  if (!items.length) return '';
  const title = escapeTestimonialHtml(sectionContent.title || sectionContent.heading || 'Experiences shared by our learners');
  const description = escapeTestimonialHtml(sectionContent.description || '');
  const entries = items.map((item) => {
    const author = item.display_name_consent && item.display_name_snapshot
      ? item.display_name_snapshot
      : 'Verified Aliver learner';
    const institution = item.institution_consent ? item.institution_name : null;
    const attribution = [item.group_name_snapshot, item.level_name_snapshot, institution]
      .filter(Boolean)
      .map(escapeTestimonialHtml)
      .join(' · ');
    const rating = Number.isInteger(item.rating) && item.rating >= 1 && item.rating <= 5
      ? `<div class="ab-testimonial-rating" role="img" aria-label="Rated ${item.rating} out of 5">${'★'.repeat(item.rating)}<span>${'☆'.repeat(5 - item.rating)}</span></div>`
      : '';
    return `<article class="ab-testimonial-entry">
      <div class="ab-testimonial-mark" aria-hidden="true">“</div>
      ${rating}
      <blockquote class="ab-testimonial-quote">${escapeTestimonialHtml(item.body)}</blockquote>
      <footer class="ab-testimonial-attribution">
        <strong>${escapeTestimonialHtml(author)}</strong>
        ${attribution ? `<span>${attribution}</span>` : ''}
        <span class="ab-testimonial-verified">Verified learner</span>
      </footer>
    </article>`;
  }).join('');
  return `<section id="ab-testimonials" class="ab-testimonials" aria-labelledby="ab-testimonials-heading">
    <style>
      #ab-testimonials{width:100%;padding:clamp(3rem,6vw,5.5rem) clamp(1.25rem,4vw,3rem);background:#f3f7fc;color:#222132}
      #ab-testimonials .ab-testimonials-inner{max-width:80rem;margin:0 auto}
      #ab-testimonials .ab-testimonials-heading{max-width:48rem;margin:0 auto 3rem;text-align:center}
      #ab-testimonials h2{margin:0;color:#003294;font-size:clamp(1.8rem,3vw,2.6rem);font-weight:800;line-height:1.15;letter-spacing:-.035em}
      #ab-testimonials .ab-testimonials-description{margin:1rem 0 0;color:#5c5b6c;font-size:1rem;line-height:1.7}
      #ab-testimonials .ab-testimonials-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:0}
      #ab-testimonials .ab-testimonial-entry{position:relative;min-width:0;padding:1.5rem 2rem 1.25rem;border-left:1px solid #d8e2f0}
      #ab-testimonials .ab-testimonial-entry:first-child{border-left:0}
      #ab-testimonials .ab-testimonial-mark{height:3.8rem;color:#00a6e8;font-family:Georgia,serif;font-size:5.5rem;line-height:1}
      #ab-testimonials .ab-testimonial-rating{margin:.35rem 0 1rem;color:#d5a52b;font-size:1.05rem;letter-spacing:.13em}
      #ab-testimonials .ab-testimonial-rating span{opacity:.3}
      #ab-testimonials .ab-testimonial-quote{margin:0;color:#343447;font-size:1rem;line-height:1.8}
      #ab-testimonials .ab-testimonial-attribution{display:flex;flex-direction:column;align-items:flex-start;gap:.3rem;margin-top:1.5rem}
      #ab-testimonials .ab-testimonial-attribution strong{color:#003294;font-size:.98rem;font-weight:750}
      #ab-testimonials .ab-testimonial-attribution span{color:#686879;font-size:.8rem;line-height:1.5}
      #ab-testimonials .ab-testimonial-attribution .ab-testimonial-verified{color:#168a91;font-weight:700}
      @media(max-width:900px){#ab-testimonials .ab-testimonials-grid{grid-template-columns:repeat(2,minmax(0,1fr));row-gap:2rem}#ab-testimonials .ab-testimonial-entry:nth-child(odd){border-left:0}}
      @media(max-width:600px){#ab-testimonials .ab-testimonials-grid{grid-template-columns:1fr;row-gap:1.5rem}#ab-testimonials .ab-testimonial-entry{padding:1.25rem 0;border-left:0;border-top:1px solid #d8e2f0}#ab-testimonials .ab-testimonial-entry:first-child{border-top:0}}
    </style>
    <div class="ab-testimonials-inner">
      <header class="ab-testimonials-heading">
        <h2 id="ab-testimonials-heading">${title}</h2>
        ${description ? `<p class="ab-testimonials-description">${description}</p>` : ''}
      </header>
      <div class="ab-testimonials-grid">${entries}</div>
    </div>
  </section>`;
}

async function getSections(req, res) {
  const { level_id } = req.query;
  if (!level_id) throw new SecurityError('level_id required', 400);

  const [levelResult, sectionsResult] = await Promise.all([
    supabase.from('curriculum_levels').select('id').eq('id', level_id).maybeSingle(),
    supabase
      .from('platform_sections')
      .select('section_key, content')
      .eq('level_id', level_id)
      .eq('is_active', true),
  ]);

  if (!levelResult.data) throw new SecurityError('Invalid curriculum level', 400);
  if (sectionsResult.error) throw new SecurityError('Failed to fetch sections', 500);

  const result = {};
  for (const row of (sectionsResult.data || [])) {
    if (row.section_key === 'weekly_challenge' && row.content && typeof row.content === 'object') {
      const { correct, ...publicChallenge } = row.content;
      result[row.section_key] = publicChallenge;
      continue;
    }

    if (row.section_key === 'testimonials') {
      const { data: testimonials, error: testimonialError } = await supabase
        .from('testimonials')
        .select('id, body, rating, level_name_snapshot, group_name_snapshot, institution_name, institution_consent, display_name_snapshot, display_name_consent, featured, created_at')
        .eq('level_id', level_id)
        .eq('status', 'approved')
        .eq('publication_consent', true)
        .is('withdrawn_at', null)
        .order('featured', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(12);

      if (testimonialError) throw new SecurityError('Failed to fetch published testimonials', 500);
      result[row.section_key] = {
        html: renderTestimonialsHtml(testimonials || [], row.content && typeof row.content === 'object' ? row.content : {}),
      };
      continue;
    }

    result[row.section_key] = row.content;
  }

  res.setHeader('Cache-Control', cacheControlFor(req, null));
  return res.status(200).json(result);
}

async function getLevelTheme(req, res) {
  const { level_id } = req.query;
  if (!level_id) throw new SecurityError('level_id required', 400);

  const [levelResult, themeResult] = await Promise.all([
    supabase.from('curriculum_levels').select('id, color').eq('id', level_id).maybeSingle(),
    supabase.from('level_ui_config').select('*').eq('level_id', level_id).maybeSingle(),
  ]);

  if (!levelResult.data) throw new SecurityError('Invalid curriculum level', 400);

  res.setHeader('Cache-Control', cacheControlFor(req, null));
  return res.status(200).json(buildThemePayload(themeResult.data, levelResult.data));
}

async function updatePlatformConfig(body, res) {
  const { level_id, ...updates } = body;
  if (!level_id) throw new SecurityError('level_id required', 400);

  const { data: level } = await supabase
    .from('curriculum_levels')
    .select('id')
    .eq('id', level_id)
    .maybeSingle();
  if (!level) throw new SecurityError('Invalid curriculum level', 400);

  await supabase.from('platform_configs').upsert({
    level_id,
    ...updates,
    updated_at: new Date().toISOString(),
  });
  await bumpCacheVersion();
  return res.status(200).json({ success: true });
}

async function updateHeader(body, res) {
  const { level_id, ...updates } = body;
  if (!level_id) throw new SecurityError('level_id required', 400);

  const { data: level } = await supabase
    .from('curriculum_levels')
    .select('id')
    .eq('id', level_id)
    .maybeSingle();
  if (!level) throw new SecurityError('Invalid curriculum level', 400);

  await supabase.from('platform_headers').upsert({
    level_id,
    ...updates,
    updated_at: new Date().toISOString(),
  });
  await bumpCacheVersion();
  return res.status(200).json({ success: true });
}

async function updateFooter(body, res) {
  const { level_id, ...updates } = body;
  if (!level_id) throw new SecurityError('level_id required', 400);

  const { data: level } = await supabase
    .from('curriculum_levels')
    .select('id')
    .eq('id', level_id)
    .maybeSingle();
  if (!level) throw new SecurityError('Invalid curriculum level', 400);

  await supabase.from('platform_footers').upsert({
    level_id,
    ...updates,
    updated_at: new Date().toISOString(),
  });
  await bumpCacheVersion();
  return res.status(200).json({ success: true });
}

async function updateLandingPage(body, res) {
  const { level_id, ...updates } = body;
  if (!level_id) throw new SecurityError('level_id required', 400);

  const { data: level } = await supabase
    .from('curriculum_levels')
    .select('id')
    .eq('id', level_id)
    .maybeSingle();
  if (!level) throw new SecurityError('Invalid curriculum level', 400);

  await supabase.from('landing_pages').upsert({
    level_id,
    ...updates,
    updated_at: new Date().toISOString(),
  });
  await bumpCacheVersion();
  return res.status(200).json({ success: true });
}

async function updateOnboardingConfig(body, res) {
  const { level_id, ...updates } = body;
  if (!level_id) throw new SecurityError('level_id required', 400);

  const { data: level } = await supabase
    .from('curriculum_levels')
    .select('id')
    .eq('id', level_id)
    .maybeSingle();
  if (!level) throw new SecurityError('Invalid curriculum level', 400);

  await supabase.from('onboarding_configs').upsert({
    level_id,
    ...updates,
    updated_at: new Date().toISOString(),
  });
  await bumpCacheVersion();
  return res.status(200).json({ success: true });
}

async function updateUIComponent(body, res) {
  const { component_key, level_id, properties } = body;
  if (!component_key) throw new SecurityError('component_key required', 400);

  if (level_id) {
    const { data: level } = await supabase
      .from('curriculum_levels')
      .select('id')
      .eq('id', level_id)
      .maybeSingle();
    if (!level) throw new SecurityError('Invalid curriculum level', 400);
  }

  await supabase.from('ui_components').upsert({
    component_key,
    level_id: level_id || null,
    properties: properties || {},
    updated_at: new Date().toISOString(),
  });
  await bumpCacheVersion();
  return res.status(200).json({ success: true });
}

async function updateUniversalConfig(body, res) {
  const config = { ...body, updated_at: new Date().toISOString() };
  const { data: existing } = await supabase
    .from('universal_config')
    .select('id')
    .limit(1)
    .maybeSingle();
  if (existing) {
    await supabase.from('universal_config').update(config).eq('id', existing.id);
  } else {
    await supabase.from('universal_config').insert(config);
  }
  await bumpCacheVersion();
  return res.status(200).json({ success: true });
}

async function updateLevelTheme(body, res) {
  const { level_id, theme, navigation, search_config, branding, features } = body;
  if (!level_id) throw new SecurityError('level_id required', 400);

  const { data: level } = await supabase
    .from('curriculum_levels')
    .select('id')
    .eq('id', level_id)
    .maybeSingle();
  if (!level) throw new SecurityError('Invalid curriculum level', 400);

  const payload = {
    level_id,
    theme: theme || {},
    navigation: navigation || {},
    search_config: search_config || {},
    branding: branding || {},
    features: features || {},
    updated_at: new Date().toISOString(),
  };

  const { data: existing } = await supabase
    .from('level_ui_config')
    .select('id')
    .eq('level_id', level_id)
    .maybeSingle();

  if (existing) {
    await supabase.from('level_ui_config').update(payload).eq('id', existing.id);
  } else {
    await supabase.from('level_ui_config').insert(payload);
  }

  await bumpCacheVersion();
  return res.status(200).json({ success: true });
}
