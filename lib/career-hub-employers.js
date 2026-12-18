import { supabase, auditLog, getClientIp } from './core.js';
import { createNotification } from './notifications.js';
import {
  parseAndValidateBody,
  requireAuth,
  rateLimiter,
  SecurityError
} from './security-middleware.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;



const ALLOWED_REGISTRATION_FIELDS = [
  'legal_name',
  'display_name',
  'registration_number',
  'organization_type',
  'country_code',
  'region',
  'city',
  'website_url',
  'description',
  'contact_email',
  'contact_phone'
];

export async function handler(req, res, path, ctx) {
  requireAuth(ctx);

  if (req.method === 'GET' && path === 'verification_requirements') {
    await enforceLimit(req, ctx, 'career_hub_read');
    const countryCode = req.query?.country_code;
    const organizationType = req.query?.organization_type;
    if (typeof countryCode !== 'string' || !/^[A-Za-z]{2}$/.test(countryCode) ||
      typeof organizationType !== 'string' || organizationType.length > 100) {
      throw new SecurityError('Select a valid country and organization type.', 400);
    }
    const [authority, requirements, sectorRegulators] = await Promise.all([
      supabase.from('career_hub_registry_authorities')
        .select('country_code,authority_name,authority_url,registry_url,access_mode,access_notes')
        .eq('country_code', countryCode.toUpperCase())
        .eq('is_active', true)
        .maybeSingle(),
      supabase.from('career_hub_registry_requirements')
        .select('id,requirement_code,requirement_name,evidence_document_type,is_mandatory,condition_text,guidance,authority_url,display_order')
        .eq('country_code', countryCode.toUpperCase())
        .eq('organization_type', organizationType)
        .eq('is_active', true)
        .order('display_order', { ascending: true }),
      supabase.from('career_hub_sector_regulators')
        .select('id,scope_code,authority_name,authority_url,registry_url,access_mode,jurisdiction_required,verification_notes')
        .eq('country_code', countryCode.toUpperCase())
        .contains('applies_to_types', [organizationType])
        .eq('is_active', true)
        .order('scope_code')
    ]);
    if (authority.error || requirements.error || sectorRegulators.error || !authority.data) {
      logFailure('verification_requirements', authority.error || requirements.error || sectorRegulators.error);
      throw new SecurityError('Country verification requirements are temporarily unavailable.', 503);
    }
    return res.status(200).json({
      authority: authority.data,
      requirements: requirements.data || [],
      sector_regulators: sectorRegulators.data || []
    });
  }

  if (req.method === 'GET' && path === 'matches') {
    await enforceLimit(req, ctx, 'career_hub_read');
    const employerId = req.query?.employer_id;
    const opportunityId = req.query?.opportunity_id;
    if (typeof employerId !== 'string' || !UUID_PATTERN.test(employerId) ||
      typeof opportunityId !== 'string' || !UUID_PATTERN.test(opportunityId)) {
      throw new SecurityError('Invalid employer opportunity reference.', 400);
    }
    const { data, error } = await supabase.rpc('get_career_hub_employer_matches', {
      p_user_id: ctx.userId,
      p_employer_id: employerId,
      p_opportunity_id: opportunityId
    });
    if (error) {
      logFailure('matches', error);
      throw new SecurityError('Compatible candidate information is temporarily unavailable.', 503);
    }
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(200).json(data || { matches: [] });
  }

  if (req.method === 'GET' && path === 'introductions') {
    await enforceLimit(req, ctx, 'career_hub_read');
    const employerId = req.query?.employer_id;
    if (typeof employerId !== 'string' || !UUID_PATTERN.test(employerId)) {
      throw new SecurityError('Invalid employer reference.', 400);
    }
    const { data, error } = await supabase.rpc('get_career_hub_employer_introductions', {
      p_user_id: ctx.userId,
      p_employer_id: employerId
    });
    if (error) {
      logFailure('introductions', error);
      throw new SecurityError('Introduction information is temporarily unavailable.', 503);
    }
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(200).json(data || { introductions: [] });
  }

  if (req.method === 'GET' && path === 'workspace') {
    await enforceLimit(req, ctx, 'career_hub_read');
    const { data, error } = await supabase.rpc('get_career_hub_employer_workspace', {
      p_user_id: ctx.userId
    });

    if (error) {
      logFailure('workspace', error);
      throw new SecurityError('Employer workspace is temporarily unavailable.', 503);
    }

    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(200).json(data || { employers: [], opportunities: [] });
  }

  if (req.method === 'POST' && path === 'accept_terms') {
    await enforceLimit(req, ctx, 'career_hub_write');
    const body = await parseAndValidateBody(req);
    if (!isPlainObject(body) || !hasOnlyKeys(body, ['policy_id', 'employer_id']) ||
      typeof body.policy_id !== 'string' || !UUID_PATTERN.test(body.policy_id) ||
      typeof body.employer_id !== 'string' || !UUID_PATTERN.test(body.employer_id)) {
      throw new SecurityError('Invalid organization terms acceptance.', 400);
    }
    const { data, error } = await supabase.rpc('accept_career_hub_service_terms', {
      p_user_id: ctx.userId,
      p_policy_id: body.policy_id,
      p_employer_id: body.employer_id
    });
    if (error || !data?.success) handleWriteError(error);
    await auditLog({
      actorId: ctx.userId,
      actorRole: 'user',
      action: 'career_hub_employer_terms_accepted',
      targetType: 'career_hub_employer',
      targetId: body.employer_id,
      ip: getClientIp(req),
      metadata: { service: 'career_hub', policy_id: body.policy_id, policy_version: data.version }
    });
    return res.status(200).json(data);
  }

  if (req.method === 'POST' && path === 'request_introduction') {
    await enforceLimit(req, ctx, 'career_hub_write');
    const body = await parseAndValidateBody(req);
    if (!isPlainObject(body) || !hasOnlyKeys(body, ['match_id', 'employer_message']) ||
      typeof body.match_id !== 'string' || !UUID_PATTERN.test(body.match_id) ||
      (body.employer_message !== undefined && body.employer_message !== null &&
        (typeof body.employer_message !== 'string' || body.employer_message.length > 2000))) {
      throw new SecurityError('Invalid introduction request.', 400);
    }
    const { data, error } = await supabase.rpc('request_career_hub_introduction', {
      p_user_id: ctx.userId,
      p_match_id: body.match_id,
      p_employer_message: body.employer_message ?? null
    });
    if (error || !data?.success) handleWriteError(error);
    await createNotification(data.candidate_user_id, 'career_hub_introduction_request', {
      opportunity_title: data.opportunity_title,
      service: 'career_hub',
      introduction_request_id: data.request_id
    });
    await auditLog({
      actorId: ctx.userId,
      actorRole: 'user',
      action: 'career_hub_introduction_requested',
      targetType: 'career_hub_introduction_request',
      targetId: data.request_id,
      ip: getClientIp(req),
      metadata: { service: 'career_hub', opportunity_id: data.opportunity_id }
    });
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(201).json({
      success: true,
      request_id: data.request_id,
      status: data.status,
      opportunity_id: data.opportunity_id,
      opportunity_title: data.opportunity_title
    });
  }

  if (req.method === 'POST' && path === 'register') {
    await enforceLimit(req, ctx, 'career_hub_write');
    const body = await parseAndValidateBody(req);

    if (!isPlainObject(body) || !hasOnlyKeys(body, ALLOWED_REGISTRATION_FIELDS)) {
      throw new SecurityError('Invalid organization registration.', 400);
    }

    validateRegistration(body);
    await validateJurisdictionRequirement(body);

    const { data, error } = await supabase.rpc('register_career_hub_employer', {
      p_user_id: ctx.userId,
      p_employer: body
    });

    if (error || !data?.success) {
      handleWriteError(error);
    }

    await auditLog({
      actorId: ctx.userId,
      actorRole: 'user',
      action: 'career_hub_employer_registered',
      targetType: 'career_hub_employer',
      targetId: data.employer_id,
      ip: getClientIp(req),
      metadata: { service: 'career_hub', organization_type: body.organization_type }
    });

    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(201).json(data);
  }

  throw new SecurityError('Invalid action', 404);
}

async function validateJurisdictionRequirement(body) {
  const { data, error } = await supabase.from('career_hub_sector_regulators')
    .select('id')
    .eq('country_code', body.country_code.toUpperCase())
    .eq('is_active', true)
    .eq('jurisdiction_required', true)
    .contains('applies_to_types', [body.organization_type])
    .limit(1);
  if (error) {
    logFailure('jurisdiction_requirement', error);
    throw new SecurityError('Country jurisdiction requirements are temporarily unavailable.', 503);
  }
  if (data?.length && (typeof body.region !== 'string' || body.region.trim().length < 2)) {
    throw new SecurityError('Enter the state, territory, emirate or UK nation so the correct regulator can be selected.', 400);
  }
}

function validateRegistration(body) {
  if (typeof body.legal_name !== 'string' || body.legal_name.trim().length < 2 || body.legal_name.length > 200 ||
    typeof body.display_name !== 'string' || body.display_name.trim().length < 2 || body.display_name.length > 160 ||
    typeof body.organization_type !== 'string' || body.organization_type.trim().length < 2 || body.organization_type.length > 100 ||
    typeof body.registration_number !== 'string' || body.registration_number.trim().length < 2 || body.registration_number.length > 120 ||
    typeof body.country_code !== 'string' || !/^[A-Za-z]{2}$/.test(body.country_code) ||
    typeof body.contact_email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.contact_email) ||
    body.contact_email.length > 254) {
    throw new SecurityError('Complete the required organization details with valid information.', 400);
  }

  if (['US', 'AE'].includes(body.country_code.toUpperCase()) &&
    (typeof body.region !== 'string' || body.region.trim().length < 2 || body.region.length > 120)) {
    throw new SecurityError('Enter the state or emirate so the correct official registry can be selected.', 400);
  }

  for (const key of ['region', 'city', 'description', 'contact_phone']) {
    if (body[key] !== undefined && body[key] !== null &&
      (typeof body[key] !== 'string' || body[key].length > (key === 'description' ? 4000 : 300))) {
      throw new SecurityError('One or more organization details are invalid.', 400);
    }
  }

  if (body.website_url !== undefined && body.website_url !== null && body.website_url !== '') {
    try {
      const url = new URL(body.website_url);
      if (url.protocol !== 'https:') throw new Error('Invalid protocol');
    } catch {
      throw new SecurityError('Enter a valid HTTPS organization website.', 400);
    }
  }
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

function handleWriteError(error) {
  const code = error?.code || null;
  logFailure('register', error);

  if (code === '23505') {
    throw new SecurityError('An organization with these registration details is already registered.', 409);
  }

  if (['22023', '23502', '23514', '22P02'].includes(code)) {
    throw new SecurityError('The organization details are invalid. Review the information and try again.', 400);
  }

  if (code === '42501') {
    throw new SecurityError('This action is not permitted.', 403);
  }

  throw new SecurityError('Organization registration could not be completed.', 503);
}

function logFailure(operation, error) {
  console.error('[CAREER_HUB_EMPLOYER]', JSON.stringify({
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
