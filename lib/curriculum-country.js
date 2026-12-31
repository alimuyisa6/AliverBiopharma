import { supabase, getDistributedCache, setDistributedCache, deleteDistributedCache } from './core.js';
import { SecurityError } from './security-middleware.js';

const COUNTRY_SCOPE_CACHE_TTL_SECONDS = 10;

function countryScopeCacheKey(userId) {
  return `learning:country-scope:v2:${userId}`;
}

async function readCountryScopeCache(userId) {
  const cached = await getDistributedCache(countryScopeCacheKey(userId));
  if (!cached) return null;

  try {
    const value = typeof cached === 'string' ? JSON.parse(cached) : cached;
    if (
      value &&
      (typeof value.country_code === 'string' || value.country_code === null) &&
      Array.isArray(value.group_ids)
    ) return value;
  } catch {}

  return null;
}

async function writeCountryScopeCache(userId, value) {
  await setDistributedCache(countryScopeCacheKey(userId), value, COUNTRY_SCOPE_CACHE_TTL_SECONDS);
}

export async function getUserLearningCountryScope(userId) {
  if (!userId) throw new SecurityError('Authentication required', 401);
  const cached = await readCountryScopeCache(userId);
  if (cached) return cached;

  const { data: profile, error: profileError } = await supabase
    .from('user_profiles')
    .select('learning_country_code, active_level_id, active_curriculum_catalog_id')
    .eq('user_id', userId)
    .maybeSingle();

  if (profileError) throw new SecurityError('Unable to resolve your learning country', 500);
  const countryCode = profile?.learning_country_code || null;
  const catalogId = profile?.active_curriculum_catalog_id || null;
  const activeLevelId = profile?.active_level_id || null;
  if (!countryCode || !catalogId || !activeLevelId) {
    const value = { country_code: countryCode, catalog_id: catalogId, group_ids: [] };
    await writeCountryScopeCache(userId, value);
    return value;
  }

  const { data: catalogs, error: catalogError } = await supabase
    .from('curriculum_catalogs')
    .select('id')
    .eq('id', catalogId)
    .eq('country_code', countryCode)
    .eq('status', 'active');

  if (catalogError) throw new SecurityError('Unable to resolve the active curriculum catalogue', 500);
  const catalogIds = (catalogs || []).map((item) => item.id);
  if (!catalogIds.length) {
    const value = { country_code: countryCode, catalog_id: catalogId, group_ids: [] };
    await writeCountryScopeCache(userId, value);
    return value;
  }

  const { data: mappings, error: mappingError } = await supabase
    .from('curriculum_catalog_groups')
    .select('curriculum_group_id, curriculum_groups!inner(level_id)')
    .in('catalog_id', catalogIds)
    .eq('curriculum_groups.level_id', activeLevelId);

  if (mappingError) throw new SecurityError('Unable to resolve country curriculum access', 500);
  const mappedGroupIds = [...new Set((mappings || []).map((item) => item.curriculum_group_id).filter(Boolean))];
  if (!mappedGroupIds.length) {
    const value = { country_code: countryCode, catalog_id: catalogId, group_ids: [] };
    await writeCountryScopeCache(userId, value);
    return value;
  }

  const { data: activeGroups, error: groupError } = await supabase
    .from('curriculum_groups')
    .select('id')
    .in('id', mappedGroupIds)
    .eq('is_active', true);

  if (groupError) throw new SecurityError('Unable to validate active curriculum groups', 500);
  const activeGroupIds = new Set((activeGroups || []).map((group) => group.id));
  const value = {
    country_code: countryCode,
    catalog_id: catalogId,
    group_ids: mappedGroupIds.filter((groupId) => activeGroupIds.has(groupId))
  };
  await writeCountryScopeCache(userId, value);
  return value;
}

export async function assertLearningCountryGroupAccess(userId, groupId) {
  const scope = await getUserLearningCountryScope(userId);
  if (!scope.country_code || !scope.group_ids.includes(groupId)) {
    throw new SecurityError('This curriculum is not available for your selected learning country', 403);
  }
  return scope;
}

export async function getLearningCountryGroupIds(userId) {
  return (await getUserLearningCountryScope(userId)).group_ids;
}

export async function invalidateLearningCountryScope(userId) {
  if (!userId) return false;
  return deleteDistributedCache(countryScopeCacheKey(userId));
}
