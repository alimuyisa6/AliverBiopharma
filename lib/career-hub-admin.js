import { supabase, auditLog, getClientIp } from './core.js';
import {
  parseAndValidateBody,
  requireAdmin,
  rateLimiter,
  SecurityError
} from './security-middleware.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const REVIEW_STATUSES = new Set(['under_review', 'verified', 'needs_changes', 'suspended']);
const DOCUMENT_REVIEW_STATUSES = new Set(['approved', 'rejected']);
const DOCUMENT_BUCKET = 'career-hub-private';

export async function handler(req, res, path, ctx) {
  requireAdmin(ctx);
  requireCareerHubPermission(ctx);

  if (req.method === 'GET') {
    if (path === 'employer_review_queue') {
      await enforceLimit(req, ctx, 'career_hub_read');
      const status = req.query?.status || 'pending_review';
      if (!['pending_review', 'under_review'].includes(status)) {
        throw new SecurityError('Invalid employer review filter.', 400);
      }
      const { data, error } = await supabase.rpc('get_career_hub_employer_review_queue', {
        p_actor_id: ctx.userId,
        p_status: status,
        p_limit: 50
      });
      if (error) handleReadError(error, 'employer_review_queue');
      res.setHeader('Cache-Control', 'private, no-store');
      return res.status(200).json(data || { employers: [], count: 0, status });
    }

    if (path === 'opportunity_review_queue') {
      await enforceLimit(req, ctx, 'career_hub_read');
      const { data, error } = await supabase.rpc('get_career_hub_opportunity_review_queue', {
        p_actor_id: ctx.userId,
        p_limit: 50
      });
      if (error) handleReadError(error, 'opportunity_review_queue');
      res.setHeader('Cache-Control', 'private, no-store');
      return res.status(200).json(data || { opportunities: [], count: 0 });
    }

    if (path === 'review_queue') {
      await enforceLimit(req, ctx, 'career_hub_read');
      const status = req.query?.status || 'submitted';

      if (status !== 'submitted' && status !== 'under_review') {
        throw new SecurityError('Invalid review queue filter.', 400);
      }

      const { data, error } = await supabase.rpc('get_career_hub_candidate_review_queue', {
        p_actor_id: ctx.userId,
        p_status: status,
        p_limit: 50
      });

      if (error) handleReadError(error, 'review_queue');
      res.setHeader('Cache-Control', 'private, no-store');
      return res.status(200).json(data || { candidates: [], count: 0, status });
    }

    if (path === 'review_employer_document') {
      await enforceLimit(req, ctx, 'career_hub_read');
      const documentId = req.query?.document_id;
      if (typeof documentId !== 'string' || !UUID_PATTERN.test(documentId)) {
        throw new SecurityError('Invalid employer document reference.', 400);
      }
      const document = await getEmployerReviewDocument(documentId);
      if (!['uploaded', 'approved', 'rejected'].includes(document.status) || document.scan_status === 'infected') {
        throw new SecurityError('This employer document is not available for review.', 404);
      }
      const { data, error } = await supabase.storage
        .from(DOCUMENT_BUCKET)
        .createSignedUrl(document.storage_path, 120, { download: true });
      if (error || !data?.signedUrl) {
        throw new SecurityError('A secure review session could not be created.', 503);
      }
      await auditLog({
        actorId: ctx.userId,
        actorRole: 'admin',
        action: 'career_hub_employer_document_accessed',
        targetType: 'career_hub_employer_document',
        targetId: document.id,
        ip: getClientIp(req),
        metadata: { service: 'career_hub', employer_id: document.employer_id, document_type: document.document_type, scan_status: document.scan_status, expires_in: 120 }
      });
      res.setHeader('Cache-Control', 'private, no-store');
      return res.status(200).json({ document_id: document.id, review_url: data.signedUrl, expires_in: 120, scan_status: document.scan_status });
    }

    if (path === 'review_document') {
      await enforceLimit(req, ctx, 'career_hub_read');
      const documentId = req.query?.document_id;

      if (typeof documentId !== 'string' || !UUID_PATTERN.test(documentId)) {
        throw new SecurityError('Invalid document reference.', 400);
      }

      const document = await getReviewDocument(documentId);

      if (!['uploaded', 'approved', 'rejected'].includes(document.status) || document.scan_status === 'infected') {
        throw new SecurityError('This document is not available for review.', 404);
      }

      const { data, error } = await supabase.storage
        .from(DOCUMENT_BUCKET)
        .createSignedUrl(document.storage_path, 120, { download: true });

      if (error || !data?.signedUrl) {
        throw new SecurityError('A secure review session could not be created.', 503);
      }

      await auditLog({
        actorId: ctx.userId,
        actorRole: 'admin',
        action: 'career_hub_candidate_document_accessed',
        targetType: 'career_hub_candidate_document',
        targetId: document.id,
        ip: getClientIp(req),
        metadata: { service: 'career_hub', document_type: document.document_type, expires_in: 120 }
      });

      res.setHeader('Cache-Control', 'private, no-store');
      return res.status(200).json({ document_id: document.id, review_url: data.signedUrl, expires_in: 120 });
    }

    if (path === 'review_detail') {
      await enforceLimit(req, ctx, 'career_hub_read');
      const userId = req.query?.user_id;

      if (typeof userId !== 'string' || !UUID_PATTERN.test(userId)) {
        throw new SecurityError('Invalid candidate reference.', 400);
      }

      const { data, error } = await supabase.rpc('get_career_hub_candidate_review_detail', {
        p_actor_id: ctx.userId,
        p_user_id: userId
      });

      if (error) handleReadError(error, 'review_detail');
      res.setHeader('Cache-Control', 'private, no-store');
      return res.status(200).json(data);
    }
  }

  if (req.method === 'POST' && path === 'review_employer') {
    await enforceLimit(req, ctx, 'career_hub_write');
    const body = await parseAndValidateBody(req);
    if (!isPlainObject(body) || !hasOnlyKeys(body, ['employer_id', 'next_status', 'reason']) ||
      typeof body.employer_id !== 'string' || !UUID_PATTERN.test(body.employer_id) ||
      !['under_review', 'verified', 'rejected', 'suspended'].includes(body.next_status) ||
      (body.reason !== undefined && body.reason !== null &&
        (typeof body.reason !== 'string' || body.reason.length > 2000))) {
      throw new SecurityError('Invalid employer review submission.', 400);
    }
    const { data, error } = await supabase.rpc('review_career_hub_employer', {
      p_actor_id: ctx.userId,
      p_employer_id: body.employer_id,
      p_next_status: body.next_status,
      p_reason: body.reason ?? null
    });
    if (error) handleWriteError(error);
    await auditLog({
      actorId: ctx.userId,
      actorRole: 'admin',
      action: 'career_hub_employer_' + body.next_status,
      targetType: 'career_hub_employer',
      targetId: body.employer_id,
      ip: getClientIp(req),
      metadata: { service: 'career_hub', reason: body.reason ?? null }
    });
    return res.status(200).json(data);
  }

  if (req.method === 'POST' && path === 'review_opportunity') {
    await enforceLimit(req, ctx, 'career_hub_write');
    const body = await parseAndValidateBody(req);
    if (!isPlainObject(body) || !hasOnlyKeys(body, ['opportunity_id', 'next_status', 'reason']) ||
      typeof body.opportunity_id !== 'string' || !UUID_PATTERN.test(body.opportunity_id) ||
      !['published', 'rejected'].includes(body.next_status) ||
      (body.reason !== undefined && body.reason !== null &&
        (typeof body.reason !== 'string' || body.reason.length > 2000))) {
      throw new SecurityError('Invalid opportunity moderation submission.', 400);
    }
    const { data, error } = await supabase.rpc('review_career_hub_opportunity', {
      p_actor_id: ctx.userId,
      p_opportunity_id: body.opportunity_id,
      p_next_status: body.next_status,
      p_reason: body.reason ?? null
    });
    if (error) handleWriteError(error);
    await auditLog({
      actorId: ctx.userId,
      actorRole: 'admin',
      action: 'career_hub_opportunity_' + body.next_status,
      targetType: 'career_hub_opportunity',
      targetId: body.opportunity_id,
      ip: getClientIp(req),
      metadata: { service: 'career_hub', reason: body.reason ?? null }
    });
    return res.status(200).json(data);
  }

  if (req.method === 'POST' && path === 'verify_portfolio_record') {
    await enforceLimit(req, ctx, 'career_hub_write');
    const body = await parseAndValidateBody(req);
    const allowed = ['candidate_user_id', 'record_type', 'record_id', 'next_status', 'reason'];

    if (!isPlainObject(body) || !hasOnlyKeys(body, allowed) ||
      typeof body.candidate_user_id !== 'string' || !UUID_PATTERN.test(body.candidate_user_id) ||
      !['qualification', 'credential'].includes(body.record_type) ||
      typeof body.record_id !== 'string' || !UUID_PATTERN.test(body.record_id) ||
      !['verified', 'rejected'].includes(body.next_status) ||
      (body.reason !== undefined && body.reason !== null &&
        (typeof body.reason !== 'string' || body.reason.length > 2000))) {
      throw new SecurityError('Invalid candidate record verification submission.', 400);
    }

    const { data, error } = await supabase.rpc('review_career_hub_candidate_record', {
      p_actor_id: ctx.userId,
      p_user_id: body.candidate_user_id,
      p_record_type: body.record_type,
      p_record_id: body.record_id,
      p_next_status: body.next_status,
      p_reason: body.reason ?? null
    });

    if (error) handleWriteError(error);

    await auditLog({
      actorId: ctx.userId,
      actorRole: 'admin',
      action: 'career_hub_candidate_' + body.record_type + '_' + body.next_status,
      targetType: 'career_hub_candidate_' + body.record_type,
      targetId: body.record_id,
      ip: getClientIp(req),
      metadata: { service: 'career_hub', candidate_user_id: body.candidate_user_id, reason: body.reason ?? null }
    });

    return res.status(200).json(data);
  }

  if (req.method === 'POST' && path === 'review_employer_document') {
    await enforceLimit(req, ctx, 'career_hub_write');
    const body = await parseAndValidateBody(req);
    if (!isPlainObject(body) || !hasOnlyKeys(body, ['document_id', 'next_status', 'scan_status', 'reason']) ||
      typeof body.document_id !== 'string' || !UUID_PATTERN.test(body.document_id) ||
      !['approved', 'rejected'].includes(body.next_status) ||
      !['clean', 'infected', 'not_scanned'].includes(body.scan_status) ||
      (body.reason !== undefined && body.reason !== null &&
        (typeof body.reason !== 'string' || body.reason.length > 2000))) {
      throw new SecurityError('Invalid employer document review submission.', 400);
    }
    const { data, error } = await supabase.rpc('review_career_hub_employer_document', {
      p_actor_id: ctx.userId,
      p_document_id: body.document_id,
      p_next_status: body.next_status,
      p_scan_status: body.scan_status,
      p_reason: body.reason ?? null
    });
    if (error) handleWriteError(error);
    await auditLog({
      actorId: ctx.userId,
      actorRole: 'admin',
      action: 'career_hub_employer_document_' + body.next_status,
      targetType: 'career_hub_employer_document',
      targetId: body.document_id,
      ip: getClientIp(req),
      metadata: { service: 'career_hub', scan_status: body.scan_status, reason: body.reason ?? null }
    });
    return res.status(200).json(data);
  }

  if (req.method === 'POST' && path === 'review_document') {
    await enforceLimit(req, ctx, 'career_hub_write');
    const body = await parseAndValidateBody(req);
    const allowed = ['document_id', 'next_status', 'scan_status', 'reason'];

    if (!isPlainObject(body) || !hasOnlyKeys(body, allowed) ||
      typeof body.document_id !== 'string' || !UUID_PATTERN.test(body.document_id) ||
      typeof body.next_status !== 'string' || !DOCUMENT_REVIEW_STATUSES.has(body.next_status) ||
      typeof body.scan_status !== 'string' || !['clean', 'infected', 'not_scanned'].includes(body.scan_status) ||
      (body.reason !== undefined && body.reason !== null &&
        (typeof body.reason !== 'string' || body.reason.length > 2000))) {
      throw new SecurityError('Invalid document review submission.', 400);
    }

    const { data, error } = await supabase.rpc('review_career_hub_candidate_document', {
      p_actor_id: ctx.userId,
      p_document_id: body.document_id,
      p_next_status: body.next_status,
      p_reason: body.reason ?? null
    });

    if (error) handleWriteError(error);

    await auditLog({
      actorId: ctx.userId,
      actorRole: 'admin',
      action: 'career_hub_candidate_document_' + body.next_status,
      targetType: 'career_hub_candidate_document',
      targetId: body.document_id,
      ip: getClientIp(req),
      metadata: { service: 'career_hub', reason: body.reason ?? null }
    });

    return res.status(200).json(data);
  }

  if (req.method === 'POST' && path === 'review_profile') {
    await enforceLimit(req, ctx, 'career_hub_write');
    const body = await parseAndValidateBody(req);
    const allowed = ['candidate_user_id', 'next_status', 'reason'];

    if (!isPlainObject(body) || !hasOnlyKeys(body, allowed)) {
      throw new SecurityError('Invalid review submission.', 400);
    }

    if (typeof body.candidate_user_id !== 'string' || !UUID_PATTERN.test(body.candidate_user_id)) {
      throw new SecurityError('Invalid candidate reference.', 400);
    }

    if (typeof body.next_status !== 'string' || !REVIEW_STATUSES.has(body.next_status)) {
      throw new SecurityError('Invalid review status.', 400);
    }

    if (body.reason !== undefined && body.reason !== null &&
      (typeof body.reason !== 'string' || body.reason.length > 2000)) {
      throw new SecurityError('Invalid review reason.', 400);
    }

    const { data, error } = await supabase.rpc('review_career_hub_candidate_profile', {
      p_actor_id: ctx.userId,
      p_user_id: body.candidate_user_id,
      p_next_status: body.next_status,
      p_reason: body.reason ?? null
    });

    if (error) handleWriteError(error);

    await auditLog({
      actorId: ctx.userId,
      actorRole: 'admin',
      action: 'career_hub_candidate_' + body.next_status,
      targetType: 'career_hub_candidate',
      targetId: body.candidate_user_id,
      ip: getClientIp(req),
      metadata: { service: 'career_hub', reason: body.reason ?? null }
    });

    return res.status(200).json(data);
  }

  throw new SecurityError('Invalid action', 404);
}

async function getEmployerReviewDocument(documentId) {
  const { data, error } = await supabase
    .from('career_hub_employer_verification_documents')
    .select('id,employer_id,document_type,storage_path,status,scan_status')
    .eq('id', documentId)
    .maybeSingle();
  if (error) {
    console.error('[CAREER_HUB_ADMIN_EMPLOYER_DOCUMENT_READ]', JSON.stringify({ code: error.code || null }));
    throw new SecurityError('Employer document information is temporarily unavailable.', 503);
  }
  if (!data) throw new SecurityError('Employer document not found.', 404);
  return data;
}

async function getReviewDocument(documentId) {
  const { data, error } = await supabase
    .from('career_hub_candidate_documents')
    .select('id,document_type,storage_path,status,scan_status')
    .eq('id', documentId)
    .maybeSingle();

  if (error) {
    console.error('[CAREER_HUB_ADMIN_DOCUMENT_READ]', JSON.stringify({ code: error.code || null }));
    throw new SecurityError('Document information is temporarily unavailable.', 503);
  }

  if (!data) {
    throw new SecurityError('Document not found.', 404);
  }

  return data;
}

function requireCareerHubPermission(ctx) {
  const admin = ctx.adminData || ctx.adminIdentity;

  if (!admin || admin.admin_id !== ctx.userId ||
    (admin.admin_role !== 'super_admin' && admin.permissions?.can_manage_career_hub !== true)) {
    throw new SecurityError('Career Hub administration permission is required.', 403);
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

function handleReadError(error, operation) {
  console.error('[CAREER_HUB_ADMIN_READ]', JSON.stringify({
    operation,
    code: error?.code || null
  }));

  if (error?.code === '42501') {
    throw new SecurityError('Career Hub administration permission is required.', 403);
  }

  if (error?.code === 'P0002') {
    throw new SecurityError('The candidate profile could not be found.', 404);
  }

  throw new SecurityError('Candidate review information is temporarily unavailable.', 503);
}

function handleWriteError(error) {
  const code = error?.code || null;
  console.error('[CAREER_HUB_ADMIN_WRITE]', JSON.stringify({ code }));

  if (code === '42501') {
    throw new SecurityError('Career Hub administration permission is required.', 403);
  }

  if (code === 'P0002') {
    throw new SecurityError('The candidate profile could not be found.', 404);
  }

  if (['22023', '23514', '22P02'].includes(code)) {
    throw new SecurityError('The requested review transition is not valid.', 400);
  }

  throw new SecurityError('The candidate review could not be saved.', 503);
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasOnlyKeys(value, allowed) {
  return Object.keys(value).every(key => allowed.includes(key));
}
