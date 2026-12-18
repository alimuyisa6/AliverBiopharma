import { supabase, auditLog, getClientIp } from './core.js';
import {
  parseAndValidateBody,
  requireAdmin,
  rateLimiter,
  SecurityError
} from './security-middleware.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MANUAL_RESULTS = new Set(['matched', 'mismatch', 'inactive', 'not_found', 'inconclusive']);

export async function handler(req, res, path, ctx) {
  requireAdmin(ctx);
  requireCareerHubPermission(ctx);
  await enforceLimit(req, ctx, req.method === 'GET' ? 'career_hub_read' : 'career_hub_write');
  res.setHeader('Cache-Control', 'private, no-store');

  if (req.method === 'GET' && path === 'catalogue') {
    const [authorities, requirements, sectorRegulators] = await Promise.all([
      supabase.from('career_hub_registry_authorities')
        .select('country_code,authority_name,authority_url,registry_url,access_mode,api_provider,access_notes,last_reviewed_at,is_active')
        .eq('is_active', true)
        .order('country_code'),
      supabase.from('career_hub_registry_requirements')
        .select('id,country_code,organization_type,requirement_code,requirement_name,evidence_document_type,is_mandatory,condition_text,guidance,authority_url,display_order')
        .eq('is_active', true)
        .order('country_code')
        .order('display_order'),
      supabase.from('career_hub_sector_regulators')
        .select('id,country_code,scope_code,authority_name,authority_url,registry_url,access_mode,jurisdiction_required,applies_to_types,verification_notes')
        .eq('is_active', true)
        .order('country_code')
    ]);
    if (authorities.error || requirements.error || sectorRegulators.error) {
      logFailure('catalogue', authorities.error || requirements.error || sectorRegulators.error);
      throw new SecurityError('Registry requirements are temporarily unavailable.', 503);
    }
    return res.status(200).json({
      authorities: authorities.data || [],
      requirements: requirements.data || [],
      sector_regulators: sectorRegulators.data || []
    });
  }

  if (req.method === 'GET' && path === 'review_queue') {
    const status = req.query?.status || 'pending_review';
    if (!['pending_review', 'under_review'].includes(status)) {
      throw new SecurityError('Invalid employer review filter.', 400);
    }
    const { data, error } = await supabase.rpc('get_career_hub_employer_review_queue', {
      p_actor_id: ctx.userId,
      p_status: status,
      p_limit: 50
    });
    if (error) {
      logFailure('review_queue', error);
      throw new SecurityError('Employer verification queue is temporarily unavailable.', 503);
    }
    const employers = data?.employers || [];
    const ids = employers.map(item => item.id).filter(isUuid);
    if (!ids.length) return res.status(200).json({ employers: [], count: 0, status });
    const { data: checks, error: checksError } = await supabase
      .from('career_hub_employer_registry_checks')
      .select('id,employer_id,country_code,authority_code,method,result_status,registry_reference,checked_name,checked_registration_number,source_url,evidence_document_id,provider_response_summary,notes,checked_at,valid_until')
      .in('employer_id', ids)
      .order('checked_at', { ascending: false });
    if (checksError) {
      logFailure('review_queue_checks', checksError);
      throw new SecurityError('Registry verification history is temporarily unavailable.', 503);
    }
    const grouped = new Map();
    for (const check of checks || []) {
      if (!grouped.has(check.employer_id)) grouped.set(check.employer_id, []);
      grouped.get(check.employer_id).push(check);
    }
    return res.status(200).json({
      employers: employers.map(employer => ({
        ...employer,
        registry_checks: grouped.get(employer.id) || [],
        latest_registry_check: (grouped.get(employer.id) || [])[0] || null
      })),
      count: employers.length,
      status
    });
  }

  if (req.method === 'POST' && path === 'run_check') {
    const body = await parseAndValidateBody(req);
    if (!isPlainObject(body) || !hasOnlyKeys(body, ['employer_id']) || !isUuid(body.employer_id)) {
      throw new SecurityError('Invalid employer reference.', 400);
    }
    const employer = await getEmployer(body.employer_id);
    const authority = await getAuthority(employer.country_code);
    let record;
    if (authority.api_provider === 'companies_house') {
      record = await runCompaniesHouseCheck(employer, authority);
    } else {
      record = {
        result_status: 'manual_required',
        method: 'manual',
        source_url: authority.registry_url,
        notes: authority.access_mode === 'state_based'
          ? 'Select the official state or territory registry for this organisation and record its result.'
          : 'No authorised automated registry interface is configured for this country. Complete a documented official registry check.'
      };
    }
    const saved = await saveRegistryCheck(ctx, req, employer, record);
    return res.status(200).json({
      ...saved,
      authority,
      next_step: record.result_status === 'manual_required'
        ? 'Open the official registry, confirm the legal name and registration number, then record the result with approved evidence.'
        : 'Review the returned registry result and supporting evidence before approving the organisation.'
    });
  }

  if (req.method === 'POST' && path === 'record_manual_check') {
    const body = await parseAndValidateBody(req);
    const allowed = [
      'employer_id',
      'result_status',
      'registry_reference',
      'checked_name',
      'checked_registration_number',
      'source_url',
      'evidence_document_id',
      'notes'
    ];
    if (!isPlainObject(body) || !hasOnlyKeys(body, allowed) ||
      !isUuid(body.employer_id) || !MANUAL_RESULTS.has(body.result_status) ||
      typeof body.registry_reference !== 'string' || body.registry_reference.trim().length < 2 ||
      body.registry_reference.length > 300 ||
      typeof body.source_url !== 'string' || body.source_url.length > 1000 ||
      !isHttpsUrl(body.source_url) ||
      (body.checked_name !== undefined && body.checked_name !== null &&
        (typeof body.checked_name !== 'string' || body.checked_name.length > 200)) ||
      (body.checked_registration_number !== undefined && body.checked_registration_number !== null &&
        (typeof body.checked_registration_number !== 'string' || body.checked_registration_number.length > 120)) ||
      (body.evidence_document_id !== undefined && body.evidence_document_id !== null && !isUuid(body.evidence_document_id)) ||
      (body.notes !== undefined && body.notes !== null && (typeof body.notes !== 'string' || body.notes.length > 4000))) {
      throw new SecurityError('The manual registry verification details are invalid.', 400);
    }
    const employer = await getEmployer(body.employer_id);
    if (body.result_status === 'matched' &&
      (!body.checked_name?.trim() || !body.checked_registration_number?.trim() || !body.evidence_document_id)) {
      throw new SecurityError('A successful manual check requires the exact registry name, registration number and approved evidence document.', 400);
    }
    const saved = await saveRegistryCheck(ctx, req, employer, {
      result_status: body.result_status,
      method: 'manual',
      registry_reference: body.registry_reference.trim(),
      checked_name: body.checked_name?.trim() || null,
      checked_registration_number: body.checked_registration_number?.trim() || null,
      source_url: body.source_url,
      evidence_document_id: body.evidence_document_id || null,
      notes: body.notes?.trim() || null,
      valid_until: body.result_status === 'matched' ? new Date(Date.now() + 30 * 86400000).toISOString() : null
    });
    return res.status(201).json(saved);
  }

  throw new SecurityError('Invalid action.', 404);
}

async function runCompaniesHouseCheck(employer, authority) {
  const apiKey = process.env.COMPANIES_HOUSE_API_KEY;
  if (!apiKey) {
    return {
      result_status: 'manual_required',
      method: 'manual',
      source_url: authority.registry_url,
      notes: 'The Companies House API credential is not configured. Complete the official manual check or configure the API credential in the production environment.'
    };
  }

  const registrationNumber = employer.registration_number?.trim().replace(/\s+/g, '');
  if (!registrationNumber) {
    return {
      result_status: 'inconclusive',
      method: 'api',
      source_url: authority.registry_url,
      notes: 'The organisation has no registration number to query.'
    };
  }

  const profileUrl = `https://find-and-update.company-information.service.gov.uk/company/${encodeURIComponent(registrationNumber)}`;
  let response;
  try {
    response = await fetch(`https://api.company-information.service.gov.uk/company/${encodeURIComponent(registrationNumber)}`, {
      method: 'GET',
      headers: {
        Authorization: `Basic ${Buffer.from(`${apiKey}:`).toString('base64')}`,
        Accept: 'application/json'
      },
      signal: AbortSignal.timeout(8000)
    });
  } catch {
    return {
      result_status: 'unavailable',
      method: 'api',
      source_url: profileUrl,
      notes: 'The official registry could not be reached. Retry later or complete a documented manual check.'
    };
  }

  if (response.status === 404) {
    return {
      result_status: 'not_found',
      method: 'api',
      source_url: profileUrl,
      notes: 'Companies House returned no company record for the submitted registration number.'
    };
  }

  if (!response.ok) {
    return {
      result_status: 'unavailable',
      method: 'api',
      source_url: profileUrl,
      notes: response.status === 401 || response.status === 403
        ? 'Companies House rejected the configured API credentials or access.'
        : `Companies House returned HTTP ${response.status}; no verification conclusion was made.`
    };
  }

  let company;
  try {
    company = await response.json();
  } catch {
    return {
      result_status: 'unavailable',
      method: 'api',
      source_url: profileUrl,
      notes: 'The official registry returned an unreadable response.'
    };
  }

  const checkedName = typeof company.company_name === 'string' ? company.company_name : null;
  const checkedNumber = typeof company.company_number === 'string' ? company.company_number : null;
  const normalize = value => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const nameMatches = normalize(checkedName) === normalize(employer.legal_name);
  const numberMatches = normalize(checkedNumber) === normalize(registrationNumber);
  const active = String(company.company_status || '').toLowerCase() === 'active';
  const resultStatus = !nameMatches || !numberMatches ? 'mismatch' : active ? 'matched' : 'inactive';

  return {
    result_status: resultStatus,
    method: 'api',
    registry_reference: checkedNumber,
    checked_name: checkedName,
    checked_registration_number: checkedNumber,
    source_url: profileUrl,
    valid_until: resultStatus === 'matched' ? new Date(Date.now() + 30 * 86400000).toISOString() : null,
    provider_response_summary: {
      company_status: company.company_status || null,
      company_type: company.type || null,
      company_number: checkedNumber
    },
    notes: resultStatus === 'matched'
      ? 'The Companies House record matches the submitted legal name and registration number and is currently active.'
      : resultStatus === 'inactive'
        ? `The registry record exists but its status is ${company.company_status || 'not active'}.`
        : 'The registry record does not match the submitted legal name and registration number.'
  };
}

async function saveRegistryCheck(ctx, req, employer, record) {
  const { data, error } = await supabase.rpc('record_career_hub_employer_registry_check', {
    p_actor_id: ctx.userId,
    p_employer_id: employer.id,
    p_result_status: record.result_status,
    p_method: record.method,
    p_registry_reference: record.registry_reference || null,
    p_checked_name: record.checked_name || null,
    p_checked_registration_number: record.checked_registration_number || null,
    p_source_url: record.source_url,
    p_evidence_document_id: record.evidence_document_id || null,
    p_notes: record.notes || null,
    p_valid_until: record.valid_until || null,
    p_provider_response_summary: record.provider_response_summary || {}
  });
  if (error) {
    logFailure('save_registry_check', error);
    if (error.code === '42501') throw new SecurityError('Career Hub verification permission is required.', 403);
    if (error.code === 'P0002') throw new SecurityError('The organisation could not be found.', 404);
    throw new SecurityError('The registry verification result could not be recorded.', 503);
  }
  await auditLog({
    actorId: ctx.userId,
    actorRole: 'admin',
    action: 'career_hub_employer_registry_check_recorded',
    targetType: 'career_hub_employer_registry_check',
    targetId: data.check_id,
    ip: getClientIp(req),
    metadata: {
      service: 'career_hub',
      employer_id: employer.id,
      country_code: employer.country_code,
      method: record.method,
      result_status: record.result_status
    }
  });
  return data;
}

async function getEmployer(employerId) {
  const { data, error } = await supabase.from('career_hub_employers')
    .select('id,legal_name,registration_number,organization_type,country_code,region,city,verification_status')
    .eq('id', employerId)
    .maybeSingle();
  if (error) {
    logFailure('get_employer', error);
    throw new SecurityError('Organisation information is temporarily unavailable.', 503);
  }
  if (!data) throw new SecurityError('Organisation not found.', 404);
  return data;
}

async function getAuthority(countryCode) {
  const { data, error } = await supabase.from('career_hub_registry_authorities')
    .select('country_code,authority_name,authority_url,registry_url,access_mode,api_provider,access_notes,last_reviewed_at')
    .eq('country_code', countryCode)
    .eq('is_active', true)
    .maybeSingle();
  if (error || !data) {
    logFailure('get_authority', error);
    throw new SecurityError('No active official registry authority is configured for this country.', 503);
  }
  return data;
}

async function enforceLimit(req, ctx, action) {
  const allowed = await rateLimiter.check(ctx.fingerprint || getClientIp(req), ctx.userId, action);
  if (!allowed) throw new SecurityError('Too many requests. Please try again shortly.', 429);
}

function requireCareerHubPermission(ctx) {
  const admin = ctx.adminData || ctx.adminIdentity;
  if (!admin || admin.admin_id !== ctx.userId ||
    (admin.admin_role !== 'super_admin' && admin.permissions?.can_manage_career_hub !== true)) {
    throw new SecurityError('Career Hub administration permission is required.', 403);
  }
}

function isHttpsUrl(value) {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

function isUuid(value) {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasOnlyKeys(value, allowed) {
  return Object.keys(value).every(key => allowed.includes(key));
}

function logFailure(operation, error) {
  console.error('[CAREER_HUB_REGISTRY]', JSON.stringify({ operation, code: error?.code || null }));
}
