import { supabase, auditLog, getClientIp } from './core.js';
import {
  parseAndValidateBody,
  requireAuth,
  rateLimiter,
  SecurityError
} from './security-middleware.js';

const EMPLOYER_TYPES = new Set([
  'company',
  'hospital',
  'laboratory',
  'pharmacy',
  'research_institution',
  'government',
  'ngo',
  'education',
  'other'
]);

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

  if (req.method === 'POST' && path === 'register') {
    await enforceLimit(req, ctx, 'career_hub_write');
    const body = await parseAndValidateBody(req);

    if (!isPlainObject(body) || !hasOnlyKeys(body, ALLOWED_REGISTRATION_FIELDS)) {
      throw new SecurityError('Invalid organization registration.', 400);
    }

    validateRegistration(body);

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

function validateRegistration(body) {
  if (typeof body.legal_name !== 'string' || body.legal_name.trim().length < 2 || body.legal_name.length > 200 ||
    typeof body.display_name !== 'string' || body.display_name.trim().length < 2 || body.display_name.length > 160 ||
    typeof body.organization_type !== 'string' || !EMPLOYER_TYPES.has(body.organization_type) ||
    typeof body.country_code !== 'string' || !/^[A-Za-z]{2}$/.test(body.country_code) ||
    typeof body.contact_email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.contact_email) ||
    body.contact_email.length > 254) {
    throw new SecurityError('Complete the required organization details with valid information.', 400);
  }

  for (const key of ['registration_number', 'region', 'city', 'description', 'contact_phone']) {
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
