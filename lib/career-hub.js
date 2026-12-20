import { supabase, auditLog, getClientIp } from './core.js';
import { createBulkNotifications } from './notifications.js';
import {
  parseAndValidateBody,
  requireAuth,
  rateLimiter,
  SecurityError
} from './security-middleware.js';

const ACTIONS = Object.freeze({
  taxonomy: 'career_hub_read',
  profile: 'career_hub_read',
  matches: 'career_hub_read',
  introductions: 'career_hub_read',
  public_information: 'career_hub_read',
  saveProfile: 'career_hub_write',
  savePortfolio: 'career_hub_write',
  submitProfile: 'career_hub_write'
});

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PORTFOLIO_ITEM_TYPES = new Set(['discipline','qualification','credential','experience','skill']);

const EMPTY_PORTFOLIO = Object.freeze({
  disciplines: [],
  qualifications: [],
  credentials: [],
  experience: [],
  skills: []
});

export async function handler(req, res, path, ctx) {
  requireAuth(ctx);

  if (req.method === 'GET') {
    if (path !== 'taxonomy' && path !== 'profile' && path !== 'matches' && path !== 'introductions' && path !== 'public_information') {
      throw new SecurityError('Invalid action', 404);
    }

    await enforceLimit(req, ctx, ACTIONS[path]);
    const result = path === 'taxonomy'
      ? await readTaxonomy()
      : path === 'profile' ? await readProfile(ctx.userId) : path === 'matches' ? await readMatches(ctx.userId) : path === 'introductions' ? await readIntroductions(ctx.userId) : await readPublicInformation();

    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(200).json(result);
  }

  if (req.method === 'POST') {
    const body = await parseAndValidateBody(req);

    if (path === 'withdraw_introduction') {
      await enforceLimit(req, ctx, ACTIONS.saveProfile);
      if (!isPlainObject(body) || !hasOnlyKeys(body, ['request_id', 'reason']) ||
        typeof body.request_id !== 'string' || !UUID_PATTERN.test(body.request_id) ||
        (body.reason !== undefined && body.reason !== null &&
          (typeof body.reason !== 'string' || body.reason.length > 2000))) {
        throw new SecurityError('Invalid introduction withdrawal.', 400);
      }
      const { data, error } = await supabase.rpc('withdraw_career_hub_introduction', {
        p_user_id: ctx.userId,
        p_request_id: body.request_id,
        p_reason: body.reason ?? null
      });
      if (error || !data?.success) handleWriteError(error, 'withdraw_introduction');
      const { data: request } = await supabase
        .from('career_hub_introduction_requests')
        .select('employer_id,match_id')
        .eq('id', body.request_id)
        .maybeSingle();
      if (request?.employer_id) {
        const [{ data: members }, { data: match }] = await Promise.all([
          supabase.from('career_hub_employer_members').select('user_id').eq('employer_id', request.employer_id).eq('membership_status', 'active'),
          supabase.from('career_hub_matches').select('opportunity_id').eq('id', request.match_id).maybeSingle()
        ]);
        const { data: opportunity } = match?.opportunity_id
          ? await supabase.from('career_hub_opportunities').select('title').eq('id', match.opportunity_id).maybeSingle()
          : { data: null };
        if (members?.length) {
          await createBulkNotifications(
            members.map(member => member.user_id),
            'career_hub_introduction_withdrawn',
            { opportunity_title: opportunity?.title || 'your opportunity', service: 'career_hub' }
          );
        }
      }
      await auditLog({
        actorId: ctx.userId,
        actorRole: 'user',
        action: 'career_hub_introduction_consent_withdrawn',
        targetType: 'career_hub_introduction_request',
        targetId: body.request_id,
        ip: getClientIp(req),
        metadata: { service: 'career_hub' }
      });
      return res.status(200).json({ success: true, request_id: body.request_id, status: data.status });
    }

    if (path === 'accept_terms') {
      await enforceLimit(req, ctx, ACTIONS.saveProfile);
      if (!isPlainObject(body) || !hasOnlyKeys(body, ['policy_id']) ||
        typeof body.policy_id !== 'string' || !UUID_PATTERN.test(body.policy_id)) {
        throw new SecurityError('Invalid terms acceptance.', 400);
      }
      const { data, error } = await supabase.rpc('accept_career_hub_service_terms', {
        p_user_id: ctx.userId,
        p_policy_id: body.policy_id,
        p_employer_id: null
      });
      if (error || !data?.success) handleWriteError(error, 'accept_terms');
      await recordOperation(ctx, req, 'service_terms_accepted');
      return res.status(200).json(data);
    }

    if (path === 'respond_introduction') {
      await enforceLimit(req, ctx, ACTIONS.saveProfile);
      if (!isPlainObject(body) || !hasOnlyKeys(body, ['request_id', 'granted', 'response']) ||
        typeof body.request_id !== 'string' || !UUID_PATTERN.test(body.request_id) ||
        typeof body.granted !== 'boolean' ||
        (body.response !== undefined && body.response !== null &&
          (typeof body.response !== 'string' || body.response.length > 2000))) {
        throw new SecurityError('Invalid introduction response.', 400);
      }
      const { data, error } = await supabase.rpc('respond_career_hub_introduction', {
        p_user_id: ctx.userId,
        p_request_id: body.request_id,
        p_granted: body.granted,
        p_response: body.response ?? null
      });
      if (error || !data?.success) handleWriteError(error, 'respond_introduction');
      const { data: members, error: memberError } = await supabase
        .from('career_hub_employer_members')
        .select('user_id')
        .eq('employer_id', data.employer_id)
        .eq('membership_status', 'active');
      if (!memberError && members?.length) {
        const { data: opportunity } = await supabase
          .from('career_hub_opportunities')
          .select('title')
          .eq('id', data.opportunity_id)
          .maybeSingle();
        await createBulkNotifications(
          members.map(member => member.user_id),
          body.granted ? 'career_hub_introduction_approved' : 'career_hub_introduction_declined',
          { opportunity_title: opportunity?.title || 'your opportunity', service: 'career_hub' }
        );
      }
      await recordOperation(ctx, req, body.granted ? 'introduction_consent_granted' : 'introduction_consent_declined');
      return res.status(200).json({ success: true, request_id: data.request_id, status: data.status });
    }

    if (path === 'save_profile') {
      await enforceLimit(req, ctx, ACTIONS.saveProfile);
      const result = await saveProfile(ctx.userId, body);
      await recordOperation(ctx, req, 'profile_updated');
      return res.status(200).json(result);
    }

    if (path === 'save_portfolio') {
      await enforceLimit(req, ctx, ACTIONS.savePortfolio);
      const result = await savePortfolio(ctx.userId, body);
      await recordOperation(ctx, req, 'portfolio_updated');
      return res.status(200).json(result);
    }

    if (path === 'delete_portfolio_item') {
      await enforceLimit(req, ctx, ACTIONS.savePortfolio);
      const result = await deletePortfolioItem(ctx.userId, body);
      await recordOperation(ctx, req, 'portfolio_item_deleted');
      return res.status(200).json(result);
    }

    if (path === 'submit_profile') {
      await enforceLimit(req, ctx, ACTIONS.submitProfile);
      const result = await submitProfile(ctx.userId);
      if (result.success) {
        await recordOperation(ctx, req, 'profile_submitted');
      }
      return res.status(200).json(result);
    }
  }

  throw new SecurityError('Invalid action', 404);
}

async function enforceLimit(req, ctx, action) {
  const allowed = await rateLimiter.check(
    ctx.fingerprint || getClientIp(req),
    ctx.userId,
    action
  );

  if (!allowed) {
    throw new SecurityError('Too many requests. Please try again shortly.', 429);
  }
}

async function readTaxonomy() {
  const { data, error } = await supabase.rpc('get_career_hub_taxonomy');

  if (error || !data || typeof data !== 'object' || Array.isArray(data)) {
    throw new SecurityError('Options are temporarily unavailable.', 503);
  }

  return data;
}

async function readPublicInformation() {
  const { data, error } = await supabase.rpc('get_career_hub_public_information');
  if (error) {
    console.error('[CAREER_HUB_PUBLIC_INFORMATION]', JSON.stringify({ code: error.code || null }));
    throw new SecurityError('Career Hub information is temporarily unavailable.', 503);
  }
  return data || { terms: null, faqs: { version: null, items: [] } };
}

async function readIntroductions(userId) {
  const { data, error } = await supabase.rpc('get_career_hub_candidate_introductions', {
    p_user_id: userId
  });
  if (error) {
    console.error('[CAREER_HUB_INTRODUCTION_READ]', JSON.stringify({ code: error.code || null }));
    throw new SecurityError('Your introduction requests are temporarily unavailable.', 503);
  }
  return data || { introductions: [] };
}

async function readMatches(userId) {
  const { data, error } = await supabase.rpc('get_career_hub_candidate_matches', {
    p_user_id: userId
  });
  if (error) {
    console.error('[CAREER_HUB_MATCH_READ]', JSON.stringify({ code: error.code || null }));
    throw new SecurityError('Your compatible opportunities are temporarily unavailable.', 503);
  }
  return data || { matches: [] };
}

async function readProfile(userId) {
  const { data, error } = await supabase.rpc('get_career_hub_candidate_profile_v3', {
    p_user_id: userId
  });

  if (error) {
    console.error('[CAREER_HUB_READ]', JSON.stringify({
      code: error.code || null,
      operation: 'profile'
    }));
    throw new SecurityError('Your information could not be loaded.', 503);
  }

  return data || {
    profile: null,
    disciplines: [],
    qualifications: [],
    credentials: [],
    experience: [],
    skills: [],
    preferences: null,
    employment_types: [],
    work_arrangements: [],
    compensation: null,
    consents: []
  };
}

async function submitProfile(userId) {
  const { data, error } = await supabase.rpc('submit_career_hub_candidate_profile', {
    p_user_id: userId
  });

  if (error || !data || typeof data !== 'object' || Array.isArray(data)) {
    handleWriteError(error, 'submit_profile');
  }

  return data;
}

async function saveProfile(userId, body) {
  const allowed = ['profile', 'preferences', 'compensation', 'consent_versions'];

  if (!isPlainObject(body) || !hasOnlyKeys(body, allowed) || !isPlainObject(body.profile)) {
    throw new SecurityError('Invalid submission.', 400);
  }

  const profile = {
    ...body.profile,
    profile_visibility: body.profile.allow_employer_discovery === true ? 'discoverable' : 'private'
  };

  const { data, error } = await supabase.rpc('save_career_hub_candidate_profile_v2', {
    p_user_id: userId,
    p_profile: profile,
    p_preferences: body.preferences ?? null,
    p_compensation: body.compensation ?? null,
    p_consent_versions: body.consent_versions ?? {}
  });

  if (error || !data?.success) {
    handleWriteError(error, 'profile');
  }

  return { success: true };
}

async function deletePortfolioItem(userId, body) {
  if (!isPlainObject(body) || !hasOnlyKeys(body, ['item_type', 'item_id']) ||
    !PORTFOLIO_ITEM_TYPES.has(body.item_type) ||
    typeof body.item_id !== 'string' || !UUID_PATTERN.test(body.item_id)) {
    throw new SecurityError('Invalid portfolio item reference.', 400);
  }

  const { data, error } = await supabase.rpc('delete_career_hub_candidate_portfolio_item', {
    p_user_id: userId,
    p_item_type: body.item_type,
    p_item_id: body.item_id
  });

  if (error?.code === '23503') {
    throw new SecurityError('Remove linked evidence documents before deleting this record.', 409);
  }

  if (error || !data?.success) {
    handleWriteError(error, 'delete_portfolio_item');
  }

  return data;
}

async function savePortfolio(userId, body) {
  const allowed = ['disciplines', 'qualifications', 'credentials', 'experience', 'skills'];

  if (!isPlainObject(body) || !hasOnlyKeys(body, allowed)) {
    throw new SecurityError('Invalid submission.', 400);
  }

  const payload = Object.fromEntries(
    Object.entries(EMPTY_PORTFOLIO).map(([key, fallback]) => [
      key,
      body[key] === undefined ? fallback : body[key]
    ])
  );

  if (Object.values(payload).some(value => !Array.isArray(value))) {
    throw new SecurityError('Invalid submission.', 400);
  }

  const { data, error } = await supabase.rpc('save_career_hub_candidate_portfolio_v2', {
    p_user_id: userId,
    p_disciplines: payload.disciplines,
    p_qualifications: payload.qualifications,
    p_credentials: payload.credentials,
    p_experience: payload.experience,
    p_skills: payload.skills
  });

  if (error || !data?.success) {
    handleWriteError(error, 'portfolio');
  }

  return { success: true };
}

function handleWriteError(error, operation) {
  const code = error?.code || null;
  const validationCodes = new Set(['22023', '23502', '23503', '23505', '23514', '22P02']);

  console.error('[CAREER_HUB_WRITE]', JSON.stringify({
    operation,
    code
  }));

  if (code === 'P0002') {
    throw new SecurityError('The requested record could not be found.', 404);
  }

  if (validationCodes.has(code)) {
    throw new SecurityError('Some submitted information is invalid. Review your entries and try again.', 400);
  }

  if (code === '42501') {
    throw new SecurityError('This action is not permitted.', 403);
  }

  throw new SecurityError('Your information could not be saved. Please try again.', 503);
}

async function recordOperation(ctx, req, action) {
  await auditLog({
    actorId: ctx.userId,
    actorRole: 'user',
    action,
    targetType: 'career_hub_candidate',
    targetId: ctx.userId,
    ip: getClientIp(req),
    metadata: { service: 'career_hub' }
  });
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasOnlyKeys(value, allowed) {
  return Object.keys(value).every(key => allowed.includes(key));
}
