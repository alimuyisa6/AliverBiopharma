import { supabase, auditLog, getClientIp } from './core.js';
import {
  parseAndValidateBody,
  requireAdminIdentity,
  rateLimiter,
  SecurityError
} from './security-middleware.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const REVIEW_STATUSES = new Set(['under_review', 'verified', 'needs_changes', 'suspended']);

export async function handler(req, res, path, ctx) {
  requireAdminIdentity(ctx);
  requireCareerHubPermission(ctx);

  if (req.method === 'GET') {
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
