import { supabase, auditLog } from './core.js';
import { getRegistrationJourney, hasActiveServiceMembership } from './registration-journeys.js';
import { invalidateLearningCountryScope } from './curriculum-country.js';
import { invalidateUserScopeCache } from './curriculum.js';
import { parseAndValidateBody, requireAuth, SecurityError } from './security-middleware.js';

const OPTION_QUERIES = {
  entry_options: {
    table: 'platform_entry_options',
    columns: 'option_key, title, description, action_label, destination, illustration_path, display_order',
  },
  service_options: {
    table: 'platform_service_options',
    columns: 'option_key, title, description, action_label, destination, illustration_path, display_order',
  },
};

export async function handler(req, res, path, ctx) {
  if (req.method === 'GET') {
    if (path === 'learning_entry_options') {
      return getLearningEntryOptions(res);
    }
    if (path === 'learning_options') {
      return getLearningOptions(req, res, ctx);
    }
    if (path === 'learning_countries') {
      return getLearningCountries(res);
    }
    if (path === 'registration_context') {
      return getRegistrationContext(req, res, ctx);
    }

    const config = OPTION_QUERIES[path];
    if (!config) {
      throw new SecurityError('Invalid action', 400);
    }

    const [{ data, error }, { data: journeys, error: journeyError }] = await Promise.all([
      supabase
        .from(config.table)
        .select(config.columns)
        .eq('is_active', true)
        .order('display_order', { ascending: true }),
      supabase
        .from('platform_registration_journeys')
        .select('journey_key, option_key')
        .eq('option_table', config.table)
        .eq('is_active', true)
    ]);

    if (error || journeyError) {
      throw new SecurityError('Unable to load platform options', 500);
    }

    const journeyByOption = new Map((journeys || []).map((journey) => [journey.option_key, journey.journey_key]));
    const options = (data || []).map((option) => ({
      ...option,
      journey_key: journeyByOption.get(option.option_key) || null
    }));
    res.setHeader('Cache-Control', 'private, max-age=30');
    if (!ctx?.userId) {
      res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=120');
    }
    return res.status(200).json({ options });
  }

  if (req.method === 'POST') {
    if (!['select_learning_path', 'select_learning_country', 'select_registration_journey'].includes(path)) {
      throw new SecurityError('Invalid action', 400);
    }
    requireAuth(ctx);
    const body = await parseAndValidateBody(req);
    if (path === 'select_learning_country') return selectLearningCountry(body, res, ctx);
    if (path === 'select_registration_journey') return selectRegistrationJourney(req, body, res, ctx);
    return selectLearningPath(body, res, ctx);
  }

  throw new SecurityError('Method not allowed', 405);
}

async function selectRegistrationJourney(req, body, res, ctx) {
  const journeyKey = typeof body?.journey === 'string' ? body.journey.trim() : '';
  if (!journeyKey) throw new SecurityError('Choose a valid Aliver service', 400);

  const configuration = await getRegistrationJourney(journeyKey);
  if (!configuration) throw new SecurityError('This service is not currently available', 403);

  const { data: profile, error: profileError } = await supabase
    .from('user_profiles')
    .select('user_id, role')
    .eq('user_id', ctx.userId)
    .maybeSingle();

  if (profileError) throw new SecurityError('Unable to load your account profile', 500);
  if (profile && profile.role !== configuration.required_role) {
    if (!await hasActiveServiceMembership(ctx.userId, configuration.journey_key)) throw new SecurityError('This account role needs administrator review before another service can be added', 409);
  }

  if (!profile) {
    const { error } = await supabase.from('user_profiles').insert({
      user_id: ctx.userId,
      role: configuration.required_role,
      account_pathway: configuration.account_pathway,
      onboarding_completed: true,
      learning_setup_completed: false
    });
    if (error) throw new SecurityError('Unable to initialise your service profile', 500);
  }

  const { error: membershipError } = await supabase
    .from('user_service_memberships')
    .upsert({
      user_id: ctx.userId,
      service_key: configuration.journey_key,
      membership_status: 'active',
      updated_at: new Date().toISOString()
    }, { onConflict: 'user_id,service_key' });

  if (membershipError) throw new SecurityError('Unable to enable this service for your account', 500);

  await auditLog({
    actorId: ctx.userId,
    actorRole: ctx.adminData?.admin_role,
    action: 'service_membership_activated',
    targetType: 'user_service_membership',
    targetId: ctx.userId,
    ip: ctx.clientIp,
    metadata: { service_key: configuration.journey_key }
  });

  req.query = { ...(req.query || {}), journey: configuration.journey_key, level_id: typeof body?.level_id === 'string' ? body.level_id : '' };
  return getRegistrationContext(req, res, ctx);
}

async function getLearningEntryOptions(res) {
  const [cataloguesResult, levelsResult, configResult] = await Promise.all([
    supabase
      .from('curriculum_catalogs')
      .select('curriculum_catalog_groups(curriculum_group_id)')
      .eq('status', 'active'),
    supabase
      .from('curriculum_levels')
      .select('id, display_name, kind, group_label, unit_label, display_order')
      .order('display_order', { ascending: true }),
    supabase
      .from('level_ui_config')
      .select('level_id, level, branding, features, cover_image_path')
  ]);

  if (cataloguesResult.error || levelsResult.error || configResult.error) {
    throw new SecurityError('Unable to load learning programmes', 500);
  }

  const groupIds = [...new Set((cataloguesResult.data || []).flatMap((catalogue) =>
    (catalogue.curriculum_catalog_groups || []).map((entry) => entry.curriculum_group_id)
  ))];
  const { data: groups, error: groupsError } = await supabase
    .from('curriculum_groups')
    .select('level_id')
    .in('id', groupIds.length ? groupIds : ['__no_matching_curriculum__'])
    .eq('is_active', true);

  if (groupsError) throw new SecurityError('Unable to load active learning programmes', 500);

  const visibleLevelIds = new Set((groups || []).map((group) => group.level_id));
  const configurations = new Map((configResult.data || []).map((item) => [item.level_id, item]));
  const levels = (levelsResult.data || [])
    .filter((level) => visibleLevelIds.has(level.id) && Boolean(configurations.get(level.id)?.level))
    .map((level) => {
      const config = configurations.get(level.id);
      return {
        ...level,
        card_title: config?.level || level.display_name,
        branding: config?.branding || {},
        features: config?.features || {},
        cover_image_path: config?.cover_image_path || null
      };
    });

  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
  return res.status(200).json({ levels });
}

async function getRegistrationContext(req, res, ctx) {
  const { journey } = req.query || {};
  const { getRegistrationJourney } = await import('./registration-journeys.js');
  const configuration = await getRegistrationJourney(journey);
  if (!configuration) throw new SecurityError('This registration pathway is not currently available', 403);

  let destination = configuration.destination;
  const requestedLevelId = typeof req.query?.level_id === 'string' ? req.query.level_id.trim() : '';
  if (configuration.journey_mode === 'learning' && requestedLevelId) {
    const { data: selectedLevel, error: levelError } = await supabase
      .from('curriculum_levels')
      .select('id')
      .eq('id', requestedLevelId)
      .maybeSingle();
    if (levelError || !selectedLevel?.id) throw new SecurityError('The selected learning programme is not available', 400);
    destination += `${destination.includes('?') ? '&' : '?'}level_id=${encodeURIComponent(selectedLevel.id)}`;
  }
  if (ctx?.userId) {
    if (!await hasActiveServiceMembership(ctx.userId, configuration.journey_key)) throw new SecurityError('Select this service from onboarding before continuing', 403);

    let accessGranted = false;
    if (configuration.access_check === 'learning_setup') {
      const { data: profile, error } = await supabase
        .from('user_profiles')
        .select('learning_country_code, active_group_id, active_curriculum_catalog_id, active_study_unit_id, learning_setup_completed')
        .eq('user_id', ctx.userId)
        .maybeSingle();
      if (error) throw new SecurityError('Unable to resolve your learning setup', 500);
      if (profile?.learning_setup_completed && profile?.active_study_unit_id && profile?.learning_country_code && profile?.active_group_id) {
        const assignments = await getCountryCatalogAssignments(profile.learning_country_code);
        accessGranted = assignments.some((entry) => entry.catalog_id === profile.active_curriculum_catalog_id && entry.curriculum_group_id === profile.active_group_id);
      }
    } else if (configuration.access_check === 'employer_membership') {
      const { data, error } = await supabase
        .from('career_hub_employer_members')
        .select('id')
        .eq('user_id', ctx.userId)
        .eq('membership_status', 'active')
        .limit(1)
        .maybeSingle();
      if (error) throw new SecurityError('Unable to resolve employer access', 500);
      accessGranted = Boolean(data);
    } else if (configuration.access_check === 'tutor_profile') {
      const { data, error } = await supabase
        .from('tutor_profiles')
        .select('id')
        .eq('user_id', ctx.userId)
        .maybeSingle();
      if (error) throw new SecurityError('Unable to resolve tutoring access', 500);
      accessGranted = Boolean(data);
    }
    if (accessGranted && configuration.authenticated_destination) destination = configuration.authenticated_destination;
  }

  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({
    journey: configuration.journey_key,
    mode: configuration.journey_mode,
    option_title: configuration.option_title,
    option_description: configuration.option_description,
    action_label: configuration.action_label,
    destination
  });
}

async function getLearningCountries(res) {
  const { data, error } = await supabase
    .from('career_hub_countries')
    .select('code, name')
    .eq('is_active', true)
    .order('display_order', { ascending: true });
  if (error) throw new SecurityError('Unable to load learning countries', 500);
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
  return res.status(200).json({ countries: data || [] });
}

async function resolveLearningCountry(ctx, requestedCode) {
  let countryCode = typeof requestedCode === 'string' ? requestedCode.trim().toUpperCase() : '';
  if (!countryCode && ctx?.userId) {
    const { data: profile, error } = await supabase
      .from('user_profiles')
      .select('learning_country_code')
      .eq('user_id', ctx.userId)
      .maybeSingle();
    if (error) throw new SecurityError('Unable to load your learning country', 500);
    countryCode = profile?.learning_country_code?.trim() || '';
  }
  if (!countryCode) return null;
  const { data: country, error } = await supabase
    .from('career_hub_countries')
    .select('code, name')
    .eq('code', countryCode)
    .eq('is_active', true)
    .maybeSingle();
  if (error || !country) throw new SecurityError('Selected learning country is not supported', 400);
  return country;
}

async function getCountryCatalogAssignments(countryCode) {
  const { data, error } = await supabase
    .from('curriculum_catalogs')
    .select('id, qualification_level, subject_name, curriculum_catalog_groups(curriculum_group_id)')
    .eq('country_code', countryCode)
    .eq('status', 'active');
  if (error) throw new SecurityError('Unable to load the selected country curriculum', 500);
  return (data || []).flatMap((catalog) => (catalog.curriculum_catalog_groups || []).map((entry) => ({
    catalog_id: catalog.id,
    curriculum_group_id: entry.curriculum_group_id
  })));
}

async function selectLearningCountry(body, res, ctx) {
  const countryCode = typeof body?.country_code === 'string' ? body.country_code.trim().toUpperCase() : '';
  const country = await resolveLearningCountry(null, countryCode);
  const { data: existingProfile, error: profileError } = await supabase
    .from('user_profiles')
    .select('user_id, role, account_pathway, learning_country_code, active_level_id, active_group_id, active_curriculum_catalog_id, active_study_unit_id, class_name')
    .eq('user_id', ctx.userId)
    .maybeSingle();
  if (profileError) throw new SecurityError('Unable to load your account profile', 500);
  if (!existingProfile || existingProfile.role !== 'student' || ![null, '', 'learn'].includes(existingProfile.account_pathway)) {
    throw new SecurityError('Learning setup is not enabled for this account', 403);
  }
  const { error: membershipError } = await supabase
    .from('user_service_memberships')
    .upsert({
      user_id: ctx.userId,
      service_key: 'learn',
      membership_status: 'active',
      updated_at: new Date().toISOString()
    }, { onConflict: 'user_id,service_key' });
  if (membershipError) throw new SecurityError('Unable to enable learning for this account', 500);

  const countryChanged = existingProfile?.learning_country_code !== country.code;
  const needsCatalogueResolution = Boolean(existingProfile?.active_group_id && !existingProfile.active_curriculum_catalog_id);
  let retainedGroupId = null;
  let retainedStudyUnitId = null;
  let retainedCatalogId = null;
  if ((countryChanged || needsCatalogueResolution) && existingProfile?.active_level_id) {
    const assignments = await getCountryCatalogAssignments(country.code);
    const allowedGroupIds = [...new Set(assignments.map((entry) => entry.curriculum_group_id))];
    if (existingProfile.active_group_id && allowedGroupIds.includes(existingProfile.active_group_id)) {
      const matchingAssignments = assignments.filter((entry) => entry.curriculum_group_id === existingProfile.active_group_id);
      if (matchingAssignments.length !== 1) {
        throw new SecurityError('This class belongs to more than one active curriculum version. An administrator must resolve the curriculum version before you switch countries.', 409);
      }
      retainedGroupId = existingProfile.active_group_id;
      retainedStudyUnitId = existingProfile.active_study_unit_id || null;
      retainedCatalogId = matchingAssignments[0].catalog_id;
    }
  }
  const countryPayload = {
    learning_country_code: country.code,
    ...((countryChanged || needsCatalogueResolution) && existingProfile?.active_level_id ? {
      active_group_id: retainedGroupId,
      active_curriculum_catalog_id: retainedCatalogId,
      active_study_unit_id: retainedStudyUnitId,
      class_name: retainedGroupId ? existingProfile.class_name : null,
      learning_setup_completed: Boolean(retainedGroupId && retainedStudyUnitId),
    } : (countryChanged || needsCatalogueResolution) ? {
      active_group_id: null,
      active_curriculum_catalog_id: null,
      active_study_unit_id: null,
      track: null,
      class_name: null,
      learning_setup_completed: false,
    } : {}),
    updated_at: new Date().toISOString(),
  };
  const countryWrite = existingProfile
    ? await supabase.from('user_profiles').update(countryPayload).eq('user_id', ctx.userId)
    : await supabase.from('user_profiles').insert({
        user_id: ctx.userId,
        role: 'student',
        account_pathway: 'learn',
        onboarding_completed: false,
        learning_setup_completed: false,
        ...countryPayload,
      });
  if (countryWrite.error) throw new SecurityError('Unable to save your learning country', 500);
  await invalidateLearningCountryScope(ctx.userId);
  await invalidateUserScopeCache(ctx.userId);
  await auditLog({
    actorId: ctx.userId,
    actorRole: ctx.adminData?.admin_role,
    action: 'select_learning_country',
    targetType: 'user_profile',
    targetId: ctx.userId,
    ip: ctx.clientIp,
    metadata: { learning_country_code: country.code },
  });
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({ success: true, learning_country: country });
}

async function getLearningOptions(req, res, ctx) {
  const country = await resolveLearningCountry(ctx, req.query?.country_code);
  if (!country) {
    const { data: countries, error } = await supabase
      .from('career_hub_countries')
      .select('code, name')
      .eq('is_active', true)
      .order('display_order', { ascending: true });
    if (error) throw new SecurityError('Unable to load learning countries', 500);
    res.setHeader('Cache-Control', ctx?.userId ? 'private, no-store' : 'public, s-maxage=300');
    return res.status(200).json({ countries: countries || [], requires_country_selection: true, levels: [], groups: [], studies: [] });
  }

  const assignments = await getCountryCatalogAssignments(country.code);
  const groupIds = [...new Set(assignments.map((entry) => entry.curriculum_group_id))];
  const { level_id, group_id } = req.query || {};
  const [levelsResult, levelConfigsResult] = await Promise.all([
    supabase
      .from('curriculum_levels')
      .select('id, display_name, kind, group_label, unit_label, display_order')
      .order('display_order', { ascending: true }),
    supabase
      .from('level_ui_config')
      .select('level_id, level, default_group_id')
  ]);
  if (levelsResult.error || levelConfigsResult.error) {
    throw new SecurityError('Unable to load configured learning programmes', 500);
  }

  const levels = levelsResult.data || [];
  const configuredLevelIds = new Set((levelConfigsResult.data || [])
    .filter((config) => Boolean(config.level))
    .map((config) => config.level_id));

  const { data: allGroups, error: groupsError } = await supabase
    .from('curriculum_groups')
    .select('id, level_id, name, description, icon, sequence_order')
    .in('id', groupIds.length ? groupIds : ['__no_matching_curriculum__'])
    .eq('is_active', true)
    .order('sequence_order', { ascending: true });
  if (groupsError) throw new SecurityError('Unable to load learning groups', 500);

  const visibleGroups = (allGroups || []).flatMap((group) => {
    const matches = assignments.filter((entry) => entry.curriculum_group_id === group.id);
    return matches.length === 1 ? [{ ...group, catalog_id: matches[0].catalog_id }] : [];
  });
  const visibleLevelIds = new Set(visibleGroups.map((group) => group.level_id));
  const visibleLevels = levels.filter((level) => visibleLevelIds.has(level.id) && configuredLevelIds.has(level.id));

  let legacySelection = null;
  if (ctx?.userId && level_id) {
    const { data: profile, error: profileError } = await supabase
      .from('user_profiles')
      .select('active_level_id, active_group_id, active_study_unit_id, class_name, track')
      .eq('user_id', ctx.userId)
      .maybeSingle();
    if (profileError) throw new SecurityError('Unable to restore your saved learning selection', 500);
    const legacyLevelId = profile?.active_level_id || (levelConfigsResult.data || []).find((config) => String(config.level || '').trim().toLocaleLowerCase() === String(profile?.track || '').trim().toLocaleLowerCase())?.level_id;
    if (legacyLevelId === level_id) {
      const levelGroups = visibleGroups.filter((group) => group.level_id === level_id);
      let matchedGroup = levelGroups.find((group) => group.id === profile.active_group_id) || null;
      if (!matchedGroup && profile.class_name) {
        const legacyName = String(profile.class_name).trim().toLocaleLowerCase();
        const matches = levelGroups.filter((group) => String(group.name).trim().toLocaleLowerCase() === legacyName);
        if (matches.length === 1) matchedGroup = matches[0];
      }
      if (!matchedGroup) {
        const configuredDefaultId = (levelConfigsResult.data || []).find((config) => config.level_id === level_id)?.default_group_id;
        matchedGroup = levelGroups.find((group) => group.id === configuredDefaultId) || null;
      }
      if (!matchedGroup && levelGroups.length === 1) matchedGroup = levelGroups[0];
      if (matchedGroup) {
        legacySelection = {
          group_id: matchedGroup.id,
          study_unit_id: profile.active_study_unit_id || null
        };
      }
    }
  }

  if (!level_id) {
    res.setHeader('Cache-Control', ctx?.userId ? 'private, no-store' : 'public, s-maxage=120');
    return res.status(200).json({ country, levels: visibleLevels, groups: visibleGroups, studies: [] });
  }

  const level = visibleLevels.find((item) => item.id === level_id);
  if (!level) throw new SecurityError('Learning programme is not available for the selected country', 404);
  const groups = visibleGroups.filter((group) => group.level_id === level.id);

  const resolvedGroupId = group_id || (legacySelection && groups.some((group) => group.id === legacySelection.group_id) ? legacySelection.group_id : '');
  if (!resolvedGroupId) {
    res.setHeader('Cache-Control', ctx?.userId ? 'private, no-store' : 'public, s-maxage=120');
    return res.status(200).json({ country, levels: visibleLevels, groups, studies: [], selected_level: level });
  }

  const selectedGroup = groups.find((group) => group.id === resolvedGroupId);
  if (!selectedGroup) throw new SecurityError('Learning group is not available for the selected country', 404);

  const { data: studies, error: studiesError } = await supabase
    .from('curriculum_units')
    .select('id, group_id, name, code, icon, display_order, description, node_type, slug')
    .eq('group_id', selectedGroup.id)
    .eq('node_type', 'unit')
    .is('parent_id', null)
    .eq('is_active', true)
    .order('display_order', { ascending: true });
  if (studiesError) throw new SecurityError('Unable to load study options', 500);

  const availableStudies = studies || [];
  const savedStudyId = legacySelection?.group_id === selectedGroup.id && availableStudies.some((study) => study.id === legacySelection.study_unit_id)
    ? legacySelection.study_unit_id
    : availableStudies.length === 1 ? availableStudies[0].id : null;
  res.setHeader('Cache-Control', ctx?.userId ? 'private, no-store' : 'public, s-maxage=120');
  return res.status(200).json({
    country,
    levels: visibleLevels,
    groups,
    studies: availableStudies,
    selected_level: level,
    selected_group: selectedGroup,
    study_label: level.unit_label,
    auto_selected_group_id: !group_id && legacySelection?.group_id === selectedGroup.id ? selectedGroup.id : null,
    auto_selected_study_id: !group_id ? savedStudyId : null
  });
}

async function selectLearningPath(body, res, ctx) {
  const { level_id, group_id, unit_id, study_slug, catalog_id } = body || {};
  if (typeof level_id !== 'string' || !level_id || typeof group_id !== 'string' || !group_id || typeof unit_id !== 'string' || !unit_id || typeof study_slug !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(study_slug) || study_slug.length > 160) {
    throw new SecurityError('Complete your learning selections before continuing', 400);
  }

  const { data: level, error: levelError } = await supabase
    .from('curriculum_levels')
    .select('id, unit_label')
    .eq('id', level_id)
    .maybeSingle();

  if (levelError || !level) {
    throw new SecurityError('Learning programme not found', 404);
  }

  const profileCountry = await resolveLearningCountry(ctx, body.country_code);
  if (!profileCountry) throw new SecurityError('Select your learning country before continuing', 400);
  const assignments = await getCountryCatalogAssignments(profileCountry.code);
  const matchingAssignments = assignments.filter((entry) => entry.curriculum_group_id === group_id);
  if (matchingAssignments.length !== 1 || (catalog_id && matchingAssignments[0].catalog_id !== catalog_id)) {
    throw new SecurityError('Select a group with one unambiguous active curriculum version for your country', 409);
  }
  const selectedCatalogId = matchingAssignments[0].catalog_id;

  const { data: group, error: groupError } = await supabase
    .from('curriculum_groups')
    .select('id, name')
    .eq('id', group_id)
    .eq('level_id', level.id)
    .eq('is_active', true)
    .maybeSingle();

  if (groupError || !group) {
    throw new SecurityError('Learning group not found', 404);
  }

  const { data: study, error: studyError } = await supabase
    .from('curriculum_units')
    .select('id, slug')
    .eq('id', unit_id)
    .eq('group_id', group.id)
    .eq('node_type', 'unit')
    .is('parent_id', null)
    .eq('is_active', true)
    .eq('slug', study_slug)
    .maybeSingle();

  if (studyError || !study) {
    throw new SecurityError('Selected study item is not available in this programme', 400);
  }

  const { data: profile, error: profileLookupError } = await supabase
    .from('user_profiles')
    .select('user_id, role')
    .eq('user_id', ctx.userId)
    .maybeSingle();

  if (profileLookupError) throw new SecurityError('Unable to verify your learning account', 500);
  const hasLearningMembership = await hasActiveServiceMembership(ctx.userId, 'learn');
  if (!profile || profile.role !== 'student' || !hasLearningMembership) {
    throw new SecurityError('Learning setup is not enabled for this account', 403);
  }

  const { error: assignmentError } = await supabase.rpc('apply_self_service_learning_assignment', {
    p_user_id: ctx.userId,
    p_level_id: level.id,
    p_group_id: group.id,
    p_catalog_id: selectedCatalogId,
    p_study_unit_id: study.id,
  });

  if (assignmentError) {
    const message = assignmentError.message || '';
    if (message.includes('not part of one active curriculum version')) {
      throw new SecurityError('This programme is not available in one active curriculum version for your country', 409);
    }
    if (message.includes('unavailable') || message.includes('not available')) {
      throw new SecurityError('The selected learning programme or study unit is no longer available', 400);
    }
    if (message.includes('Learning setup is not enabled')) {
      throw new SecurityError('Learning setup is not enabled for this account', 403);
    }
    console.error('[LEARNING_ASSIGNMENT_ERROR]', message);
    throw new SecurityError('Unable to save your learning selection. Please try again.', 500);
  }

  await invalidateLearningCountryScope(ctx.userId);
  await invalidateUserScopeCache(ctx.userId);

  await auditLog({
    actorId: ctx.userId,
    actorRole: ctx.adminData?.admin_role,
    action: 'select_learning_path',
    targetType: 'user_profile',
    targetId: ctx.userId,
    ip: ctx.clientIp,
    metadata: {
      active_level_id: level.id,
      active_group_id: group.id,
      selected_unit_id: study.id,
    },
  });

  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({
    success: true,
    destination: `/curriculum/${encodeURIComponent(group.id)}/${encodeURIComponent(study.slug)}`,
  });
}
