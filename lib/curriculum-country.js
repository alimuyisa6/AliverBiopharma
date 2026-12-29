import { supabase } from './core.js';
import { SecurityError } from './security-middleware.js';

const countryScopeCache = new Map();
const COUNTRY_SCOPE_TTL_MS = 10000;

export async function getUserLearningCountryScope(userId) {
  if (!userId) throw new SecurityError('Authentication required', 401);
  const cached = countryScopeCache.get(userId);
  if (cached && cached.expires > Date.now()) return cached.value;

  const { data: profile, error: profileError } = await supabase
    .from('user_profiles')
    .select('learning_country_code')
    .eq('user_id', userId)
    .maybeSingle();

  if (profileError) throw new SecurityError('Unable to resolve your learning country', 500);
  const countryCode = profile?.learning_country_code || null;
  if (!countryCode) return { country_code: null, group_ids: [] };

  const { data: catalogs, error: catalogError } = await supabase
    .from('curriculum_catalogs')
    .select('id')
    .eq('country_code', countryCode)
    .eq('status', 'active');

  if (catalogError) throw new SecurityError('Unable to resolve the active curriculum catalogue', 500);
  const catalogIds = (catalogs || []).map((item) => item.id);
  if (!catalogIds.length) return { country_code: countryCode, group_ids: [] };

  const { data: mappings, error: mappingError } = await supabase
    .from('curriculum_catalog_groups')
    .select('curriculum_group_id')
    .in('catalog_id', catalogIds);

  if (mappingError) throw new SecurityError('Unable to resolve country curriculum access', 500);
  const mappedGroupIds = [...new Set((mappings || []).map((item) => item.curriculum_group_id).filter(Boolean))];
  if (!mappedGroupIds.length) return { country_code: countryCode, group_ids: [] };

  const { data: activeGroups, error: groupError } = await supabase
    .from('curriculum_groups')
    .select('id')
    .in('id', mappedGroupIds)
    .eq('is_active', true);

  if (groupError) throw new SecurityError('Unable to validate active curriculum groups', 500);
  const activeGroupIds = new Set((activeGroups || []).map((group) => group.id));
  const value = {
    country_code: countryCode,
    group_ids: mappedGroupIds.filter((groupId) => activeGroupIds.has(groupId))
  };
  countryScopeCache.set(userId, { value, expires: Date.now() + COUNTRY_SCOPE_TTL_MS });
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

export function invalidateLearningCountryScope(userId) {
  if (userId) countryScopeCache.delete(userId);
  else countryScopeCache.clear();
}
