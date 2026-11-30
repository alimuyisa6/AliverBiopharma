import crypto from 'crypto';
import { supabase } from './core.js';
import { SecurityError, requireAuth, parseAndValidateBody } from './security-middleware.js';
import { getRequestCurriculumScope } from './curriculum.js';

const TOKEN_TTL_SECONDS = 180;
const RESOURCE_CONFIG = {
  note: { table: 'notes', fields: 'id, unit_id', activeColumn: 'is_active', activeValue: true },
  article: { table: 'articles', fields: 'id, unit_id, slug', activeColumn: 'status', activeValue: 'published' },
  flashcard_deck: { table: 'flashcard_decks', fields: 'id, unit_id', activeColumn: 'is_active', activeValue: true },
  pdf_resource: { table: 'pdf_resources', fields: 'id, unit_id', activeColumn: 'is_active', activeValue: true },
  quiz_question: { table: 'quiz_questions', fields: 'id, unit_id, status', activeColumn: 'is_active', activeValue: true },
  recall_question: { table: 'recall_questions_bank', fields: 'id, unit_id', activeColumn: 'is_active', activeValue: true },
  past_paper: { table: 'past_papers', fields: 'id, unit_id', activeColumn: 'is_active', activeValue: true },
  curriculum_unit: { table: 'curriculum_units', fields: 'id, group_id', activeColumn: 'is_active', activeValue: true }
};

function hashNavigationToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export async function createSecureDownloadUrl(ctx, resourceType, resourceId, endpointPath) {
  requireAuth(ctx);
  const config = RESOURCE_CONFIG[resourceType];
  if (!config || !resourceId || typeof endpointPath !== 'string' || !endpointPath.startsWith('/api/server?module=')) {
    throw new SecurityError('Invalid secure download request', 400);
  }

  const { data: resource, error: resourceError } = await supabase
    .from(config.table)
    .select('id')
    .eq('id', resourceId)
    .eq(config.activeColumn, config.activeValue)
    .maybeSingle();
  if (resourceError) throw resourceError;
  if (!resource) throw new SecurityError('Learning resource is no longer available', 404);

  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + TOKEN_TTL_SECONDS * 1000).toISOString();
  const { error } = await supabase.from('secure_navigation_tokens').insert({
    token_hash: hashNavigationToken(token),
    user_id: ctx.userId,
    session_id: ctx.sessionId,
    resource_type: resourceType,
    resource_id: String(resourceId),
    destination_path: endpointPath,
    expires_at: expiresAt
  });
  if (error) throw error;

  const separator = endpointPath.includes('?') ? '&' : '?';
  return `${endpointPath}${separator}token=${encodeURIComponent(token)}`;
}

export async function validateSecureDownloadToken(ctx, token, resourceType, resourceId) {
  requireAuth(ctx);
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{40,50}$/.test(token)) {
    throw new SecurityError('This download link is invalid or expired', 404);
  }

  const now = new Date().toISOString();
  const { data: reference, error } = await supabase
    .from('secure_navigation_tokens')
    .select('id')
    .eq('token_hash', hashNavigationToken(token))
    .eq('user_id', ctx.userId)
    .eq('session_id', ctx.sessionId)
    .eq('resource_type', resourceType)
    .eq('resource_id', String(resourceId))
    .is('revoked_at', null)
    .gt('expires_at', now)
    .maybeSingle();
  if (error) throw error;
  if (!reference) throw new SecurityError('This download link has expired or is not valid for this session', 404);

  const { data: activeSession, error: sessionError } = await supabase
    .from('user_sessions')
    .select('id')
    .eq('id', ctx.sessionId)
    .eq('user_id', ctx.userId)
    .eq('is_active', true)
    .maybeSingle();
  if (sessionError) throw sessionError;
  if (!activeSession) throw new SecurityError('Your authenticated session has ended', 401);

  const { error: updateError } = await supabase
    .from('secure_navigation_tokens')
    .update({ last_used_at: now })
    .eq('id', reference.id);
  if (updateError) throw updateError;
}

export async function createSecureNavigationPath(ctx, resourceType, resourceId, destinationPath) {
  requireAuth(ctx);

  const config = RESOURCE_CONFIG[resourceType];
  if (!config || !resourceId || typeof destinationPath !== 'string' || !destinationPath.startsWith('/') || destinationPath.startsWith('//')) {
    throw new SecurityError('Invalid resource navigation request', 400);
  }

  const { data: resource, error: resourceError } = await supabase
    .from(config.table)
    .select(config.fields)
    .eq('id', resourceId)
    .eq(config.activeColumn, config.activeValue)
    .maybeSingle();

  if (resourceError) throw resourceError;
  if (!resource) throw new SecurityError('Learning resource is no longer available', 404);

  const destination = new URL(destinationPath, 'https://aliver.invalid');
  const destinationUnitId = destination.searchParams.get('unit_id');
  const destinationIsValid = resourceType === 'note'
    ? destination.pathname === '/notes/read' && destination.searchParams.get('id') === String(resourceId)
    : resourceType === 'article'
      ? (resource.slug ? destination.pathname === `/blog/${encodeURIComponent(resource.slug)}` : destination.pathname === '/blog')
      : resourceType === 'flashcard_deck'
        ? destination.pathname === '/flashcards' && destination.searchParams.get('deck_id') === String(resourceId) && (!resource.unit_id || destinationUnitId === String(resource.unit_id))
        : resourceType === 'curriculum_unit'
          ? destinationUnitId === String(resourceId) && ['/pdfs', '/recall', '/past-papers', '/question-bank', '/quiz'].includes(destination.pathname)
          : false;
  if (!destinationIsValid) throw new SecurityError('Invalid resource destination', 400);

  const linkedUnitId = resourceType === 'curriculum_unit' ? resource.id : resource.unit_id || destinationUnitId;
  if (!ctx.adminData && linkedUnitId) {
    const scope = await getRequestCurriculumScope(ctx);
    const { data: linkedUnit, error: linkedUnitError } = await supabase
      .from('curriculum_units')
      .select('group_id')
      .eq('id', linkedUnitId)
      .eq('is_active', true)
      .maybeSingle();
    if (linkedUnitError) throw linkedUnitError;
    if (!scope?.active_group_id || linkedUnit?.group_id !== scope.active_group_id) {
      throw new SecurityError('This resource is outside your active curriculum', 403);
    }
  }

  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + TOKEN_TTL_SECONDS * 1000).toISOString();
  const { error } = await supabase.from('secure_navigation_tokens').insert({
    token_hash: hashNavigationToken(token),
    user_id: ctx.userId,
    session_id: ctx.sessionId,
    resource_type: resourceType,
    resource_id: String(resourceId),
    destination_path: destinationPath,
    expires_at: expiresAt
  });

  if (error) throw error;
  return `/c/${token}`;
}

export async function handler(req, res, path, ctx) {
  if (req.method === 'POST' && path === 'issue') {
    requireAuth(ctx);
    const body = await parseAndValidateBody(req);
    const navigationPath = await createSecureNavigationPath(ctx, body.resource_type, body.resource_id, body.destination_path);
    res.setHeader('Cache-Control', 'no-store, private');
    return res.status(200).json({ navigation_path: navigationPath, expires_in: TOKEN_TTL_SECONDS });
  }

  if (req.method !== 'GET' || path !== 'resolve') throw new SecurityError('Method not allowed', 405);
  requireAuth(ctx);

  const token = String(req.query?.token || '');
  if (!/^[A-Za-z0-9_-]{40,50}$/.test(token)) throw new SecurityError('Invalid or expired resource link', 404);

  const tokenHash = hashNavigationToken(token);
  const now = new Date().toISOString();
  const { data: reference, error } = await supabase
    .from('secure_navigation_tokens')
    .select('id, user_id, session_id, resource_type, resource_id, destination_path, expires_at, revoked_at')
    .eq('token_hash', tokenHash)
    .eq('user_id', ctx.userId)
    .eq('session_id', ctx.sessionId)
    .is('revoked_at', null)
    .gt('expires_at', now)
    .maybeSingle();

  if (error) throw error;
  if (!reference) throw new SecurityError('This resource link has expired or is not valid for this session', 404);

  const config = RESOURCE_CONFIG[reference.resource_type];
  if (!config) throw new SecurityError('Resource link is invalid', 404);

  const { data: resource, error: resourceError } = await supabase
    .from(config.table)
    .select(config.fields)
    .eq('id', reference.resource_id)
    .eq(config.activeColumn, config.activeValue)
    .maybeSingle();

  if (resourceError) throw resourceError;
  if (!resource) throw new SecurityError('This learning resource is no longer available', 404);

  const destination = new URL(reference.destination_path, 'https://aliver.invalid');
  const linkedUnitId = reference.resource_type === 'curriculum_unit' ? resource.id : resource.unit_id || destination.searchParams.get('unit_id');
  if (!ctx.adminData && linkedUnitId) {
    const scope = await getRequestCurriculumScope(ctx);
    const { data: linkedUnit, error: linkedUnitError } = await supabase
      .from('curriculum_units')
      .select('group_id')
      .eq('id', linkedUnitId)
      .eq('is_active', true)
      .maybeSingle();
    if (linkedUnitError) throw linkedUnitError;
    if (!scope?.active_group_id || linkedUnit?.group_id !== scope.active_group_id) {
      throw new SecurityError('This resource is outside your active curriculum', 403);
    }
  }

  const { data: activeSession, error: sessionError } = await supabase
    .from('user_sessions')
    .select('id')
    .eq('id', ctx.sessionId)
    .eq('user_id', ctx.userId)
    .eq('is_active', true)
    .maybeSingle();

  if (sessionError) throw sessionError;
  if (!activeSession) throw new SecurityError('Your authenticated session has ended', 401);
  const { error: updateError } = await supabase
    .from('secure_navigation_tokens')
    .update({ last_used_at: now })
    .eq('id', reference.id);

  if (updateError) throw updateError;
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('Pragma', 'no-cache');
  return res.status(200).json({ destination: reference.destination_path, expires_at: reference.expires_at });
}
