import { supabase, auditLog, getClientIp } from './core.js';
import {
  parseAndValidateBody,
  requireAuth,
  rateLimiter,
  SecurityError
} from './security-middleware.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const OPPORTUNITY_FIELDS = [
  'discipline_id',
  'specialisation_id',
  'title',
  'summary',
  'responsibilities',
  'employment_type_id',
  'work_arrangement_id',
  'country_code',
  'region',
  'city',
  'remote_country_codes',
  'minimum_experience_years',
  'minimum_qualification_level_id',
  'positions_available',
  'application_deadline'
];
const COMPENSATION_FIELDS = [
  'minimum_amount',
  'maximum_amount',
  'currency_code',
  'compensation_period_id',
  'pay_basis',
  'amount_basis',
  'is_negotiable',
  'benefits_summary',
  'policy_id',
  'policy_acknowledged'
];

export async function handler(req, res, path, ctx) {
  requireAuth(ctx);

  if (req.method === 'GET' && path === 'list') {
    await enforceLimit(req, ctx, 'career_hub_read');
    const filters = validateFilters(Object.fromEntries(Object.entries(req.query || {}).filter(([key]) => key !== 'module' && key !== 'path')));
    const { data, error } = await supabase.rpc('get_career_hub_opportunity_catalogue', {
      p_filters: filters
    });

    if (error) {
      logFailure('list', error);
      throw new SecurityError('Opportunities are temporarily unavailable.', 503);
    }

    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(200).json(data || { opportunities: [], count: 0, limit: filters.limit, offset: filters.offset });
  }

  if (req.method === 'GET' && path === 'employer_detail') {
    await enforceLimit(req, ctx, 'career_hub_read');
    const opportunityId = req.query?.opportunity_id;
    if (typeof opportunityId !== 'string' || !UUID_PATTERN.test(opportunityId)) {
      throw new SecurityError('Invalid opportunity reference.', 400);
    }
    const { data, error } = await supabase.rpc('get_career_hub_employer_opportunity_draft', {
      p_user_id: ctx.userId,
      p_opportunity_id: opportunityId
    });
    if (error?.code === 'P0002') throw new SecurityError('This opportunity is not an editable draft.', 404);
    if (error) {
      logFailure('employer_detail', error);
      throw new SecurityError('Opportunity draft details are temporarily unavailable.', 503);
    }
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(200).json(data);
  }

  if (req.method === 'GET' && path === 'detail') {
    await enforceLimit(req, ctx, 'career_hub_read');
    const opportunityId = req.query?.opportunity_id;

    if (typeof opportunityId !== 'string' || !UUID_PATTERN.test(opportunityId)) {
      throw new SecurityError('Invalid opportunity reference.', 400);
    }

    const { data, error } = await supabase.rpc('get_career_hub_opportunity_detail', {
      p_opportunity_id: opportunityId
    });

    if (error?.code === 'P0002') throw new SecurityError('This opportunity is no longer available.', 404);
    if (error) {
      logFailure('detail', error);
      throw new SecurityError('Opportunity details are temporarily unavailable.', 503);
    }

    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(200).json(data);
  }

  if (req.method === 'POST' && path === 'save_draft') {
    await enforceLimit(req, ctx, 'career_hub_write');
    const body = await parseAndValidateBody(req);
    validateDraftSubmission(body);

    const { data, error } = await supabase.rpc('save_career_hub_opportunity', {
      p_user_id: ctx.userId,
      p_employer_id: body.employer_id,
      p_opportunity_id: body.opportunity_id ?? null,
      p_opportunity: body.opportunity,
      p_compensation: body.compensation,
      p_qualifications: body.qualifications,
      p_credentials: body.credentials,
      p_skills: body.skills
    });

    if (error || !data?.success) handleWriteError(error, 'save_draft');

    await auditLog({
      actorId: ctx.userId,
      actorRole: 'user',
      action: 'career_hub_opportunity_draft_saved',
      targetType: 'career_hub_opportunity',
      targetId: data.opportunity_id,
      ip: getClientIp(req),
      metadata: { service: 'career_hub', employer_id: body.employer_id }
    });

    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(200).json(data);
  }

  if (req.method === 'POST' && path === 'submit') {
    await enforceLimit(req, ctx, 'career_hub_write');
    const body = await parseAndValidateBody(req);

    if (!isPlainObject(body) || !hasOnlyKeys(body, ['opportunity_id']) ||
      typeof body.opportunity_id !== 'string' || !UUID_PATTERN.test(body.opportunity_id)) {
      throw new SecurityError('Invalid opportunity submission.', 400);
    }

    const { data, error } = await supabase.rpc('submit_career_hub_opportunity', {
      p_user_id: ctx.userId,
      p_opportunity_id: body.opportunity_id
    });

    if (error || !data?.success) handleWriteError(error, 'submit');

    await auditLog({
      actorId: ctx.userId,
      actorRole: 'user',
      action: 'career_hub_opportunity_submitted',
      targetType: 'career_hub_opportunity',
      targetId: body.opportunity_id,
      ip: getClientIp(req),
      metadata: { service: 'career_hub' }
    });

    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(200).json(data);
  }

  throw new SecurityError('Invalid action', 404);
}

function validateFilters(query) {
  const allowed = ['discipline_id', 'employment_type_id', 'work_arrangement_id', 'country_code', 'search', 'limit', 'offset'];

  if (Object.keys(query).some(key => !allowed.includes(key))) {
    throw new SecurityError('Invalid opportunity filters.', 400);
  }

  const filters = {
    limit: parseInteger(query.limit, 20, 1, 50),
    offset: parseInteger(query.offset, 0, 0, 10000)
  };

  for (const key of ['discipline_id', 'employment_type_id', 'work_arrangement_id']) {
    if (query[key] !== undefined) {
      if (typeof query[key] !== 'string' || !UUID_PATTERN.test(query[key])) {
        throw new SecurityError('Invalid opportunity filters.', 400);
      }
      filters[key] = query[key];
    }
  }

  if (query.country_code !== undefined) {
    if (typeof query.country_code !== 'string' || !/^[A-Za-z]{2}$/.test(query.country_code)) {
      throw new SecurityError('Invalid country filter.', 400);
    }
    filters.country_code = query.country_code.toUpperCase();
  }

  if (query.search !== undefined) {
    if (typeof query.search !== 'string' || query.search.trim().length > 100) {
      throw new SecurityError('Invalid search query.', 400);
    }
    filters.search = query.search.trim();
  }

  return filters;
}

function validateDraftSubmission(body) {
  if (!isPlainObject(body) || !hasOnlyKeys(body, [
    'employer_id',
    'opportunity_id',
    'opportunity',
    'compensation',
    'qualifications',
    'credentials',
    'skills'
  ]) || !isUuid(body.employer_id) ||
    (body.opportunity_id !== undefined && body.opportunity_id !== null && !isUuid(body.opportunity_id)) ||
    !isPlainObject(body.opportunity) || !isPlainObject(body.compensation) ||
    !hasOnlyKeys(body.opportunity, OPPORTUNITY_FIELDS) ||
    !hasOnlyKeys(body.compensation, COMPENSATION_FIELDS) ||
    !Array.isArray(body.qualifications) || body.qualifications.length > 30 ||
    !Array.isArray(body.credentials) || body.credentials.length > 30 ||
    !Array.isArray(body.skills) || body.skills.length > 80) {
    throw new SecurityError('Invalid opportunity details.', 400);
  }

  const opportunity = body.opportunity;
  const compensation = body.compensation;

  for (const key of ['discipline_id', 'employment_type_id', 'work_arrangement_id']) {
    if (!isUuid(opportunity[key])) throw new SecurityError('Select valid opportunity classifications.', 400);
  }

  for (const key of ['specialisation_id', 'minimum_qualification_level_id']) {
    if (opportunity[key] !== undefined && opportunity[key] !== null && opportunity[key] !== '' && !isUuid(opportunity[key])) {
      throw new SecurityError('Invalid opportunity classification.', 400);
    }
  }

  for (const [key, minimum, maximum] of [
    ['title', 4, 180],
    ['summary', 30, 4000],
    ['responsibilities', 20, 8000]
  ]) {
    if (typeof opportunity[key] !== 'string' || opportunity[key].trim().length < minimum || opportunity[key].length > maximum) {
      throw new SecurityError('Complete the opportunity description.', 400);
    }
  }

  if (typeof opportunity.country_code !== 'string' || !/^[A-Za-z]{2}$/.test(opportunity.country_code)) {
    throw new SecurityError('Select a valid opportunity country.', 400);
  }

  if (!Array.isArray(opportunity.remote_country_codes) ||
    opportunity.remote_country_codes.length > 50 ||
    opportunity.remote_country_codes.some(code => typeof code !== 'string' || !/^[A-Za-z]{2}$/.test(code))) {
    throw new SecurityError('Invalid remote-work locations.', 400);
  }

  if (!isFiniteNumber(opportunity.minimum_experience_years) ||
    opportunity.minimum_experience_years < 0 || opportunity.minimum_experience_years > 60 ||
    !Number.isInteger(opportunity.positions_available ?? 1) ||
    (opportunity.positions_available ?? 1) < 1 || (opportunity.positions_available ?? 1) > 500) {
    throw new SecurityError('Invalid experience or vacancy count.', 400);
  }

  if (opportunity.application_deadline !== undefined && opportunity.application_deadline !== null &&
    opportunity.application_deadline !== '' &&
    (typeof opportunity.application_deadline !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(opportunity.application_deadline))) {
    throw new SecurityError('Invalid application deadline.', 400);
  }

  if (!isFiniteNumber(compensation.minimum_amount) || !isFiniteNumber(compensation.maximum_amount) ||
    compensation.minimum_amount <= 0 || compensation.maximum_amount < compensation.minimum_amount ||
    typeof compensation.currency_code !== 'string' || !/^[A-Za-z]{3}$/.test(compensation.currency_code) ||
    !isUuid(compensation.compensation_period_id) || !isUuid(compensation.policy_id) ||
    typeof compensation.pay_basis !== 'string' || compensation.pay_basis.length > 20 ||
    typeof compensation.amount_basis !== 'string' || compensation.amount_basis.length > 30 ||
    typeof compensation.policy_acknowledged !== 'boolean' ||
    typeof compensation.is_negotiable !== 'boolean') {
    throw new SecurityError('Complete the compensation range and policy acknowledgement.', 400);
  }

  validateRequirementArray(body.qualifications, 'qualification_id', ['qualification_id', 'is_mandatory', 'minimum_level_id']);
  validateRequirementArray(body.credentials, 'credential_id', ['credential_id', 'is_mandatory']);
  validateRequirementArray(body.skills, 'skill_id', ['skill_id', 'is_mandatory', 'minimum_proficiency']);
}

function validateRequirementArray(items, idKey, allowed) {
  const seen = new Set();

  for (const item of items) {
    if (!isPlainObject(item) || !hasOnlyKeys(item, allowed) || !isUuid(item[idKey]) ||
      (item.is_mandatory !== undefined && typeof item.is_mandatory !== 'boolean')) {
      throw new SecurityError('One or more opportunity requirements are invalid.', 400);
    }

    if (seen.has(item[idKey])) throw new SecurityError('Duplicate opportunity requirements are not allowed.', 400);
    seen.add(item[idKey]);

    if (item.minimum_level_id !== undefined && item.minimum_level_id !== null && item.minimum_level_id !== '' && !isUuid(item.minimum_level_id)) {
      throw new SecurityError('Invalid qualification requirement level.', 400);
    }

    if (item.minimum_proficiency !== undefined && item.minimum_proficiency !== null &&
      (typeof item.minimum_proficiency !== 'string' || item.minimum_proficiency.length > 40)) {
      throw new SecurityError('Invalid required skill proficiency.', 400);
    }
  }
}

function parseInteger(value, fallback, minimum, maximum) {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || !/^\d+$/.test(value)) throw new SecurityError('Invalid pagination value.', 400);
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new SecurityError('Invalid pagination value.', 400);
  }
  return parsed;
}

function isUuid(value) {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

async function enforceLimit(req, ctx, action) {
  const allowed = await rateLimiter.check(
    ctx.fingerprint || getClientIp(req),
    ctx.userId,
    action
  );

  if (!allowed) throw new SecurityError('Too many requests. Please try again shortly.', 429);
}

function handleWriteError(error, operation) {
  const code = error?.code || null;
  logFailure(operation, error);

  if (code === 'P0002') throw new SecurityError('The requested opportunity could not be found.', 404);
  if (code === '42501') throw new SecurityError('This action is not permitted for this organization.', 403);
  if (code === '23505') throw new SecurityError('Duplicate requirements are not allowed.', 409);
  if (['22023', '23502', '23503', '23514', '22P02'].includes(code)) {
    throw new SecurityError('Some opportunity information is invalid. Review the details and try again.', 400);
  }

  throw new SecurityError('The opportunity could not be saved.', 503);
}

function logFailure(operation, error) {
  console.error('[CAREER_HUB_OPPORTUNITY]', JSON.stringify({
    operation,
    code: error?.code || null
  }));
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasOnlyKeys(value, allowed) {
  return Object.keys(value).every(key => allowed.includes(key));
}
