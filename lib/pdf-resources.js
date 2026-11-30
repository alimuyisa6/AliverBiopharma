import { supabase } from './core.js';
import {
  parseAndValidateBody,
  requireAuth,
  requireAdmin,
  SecurityError,
} from './security-middleware.js';
import { getRequestCurriculumScope, getGroupUnitIds } from './curriculum.js';
import { checkContentAccess, checkDownloadAccess, recordAbuseProbe } from './premium.js';
import { requireActionAccess } from './authorization.js';
import { createSecureDownloadUrl, validateSecureDownloadToken } from './secure-navigation.js';
import { getCurriculumLinkedContentIds, filterQueryByCurriculumUnit } from './curriculum-content-links.js';

export async function handler(req, res, path, ctx) {
  if (req.method === 'GET') {
    requireAuth(ctx);
    switch (path) {
      case 'list':       return listPdfs(req, res, ctx);
      case 'detail':     return getPdf(req, res, ctx);
      case 'download_url': return getDownloadUrl(req, res, ctx);
      case 'preview_url': return getPreviewUrl(req, res, ctx);
      case 'preview': return downloadPdf(req, res, ctx, true);
      case 'download': return downloadPdf(req, res, ctx, false);
      default: throw new SecurityError('Invalid action', 400);
    }
  }

  if (req.method === 'POST') {
    const body = await parseAndValidateBody(req);
    switch (path) {
      case 'create':     requireAdmin(ctx); return createPdf(body, res, ctx);
      case 'update':     requireAdmin(ctx); return updatePdf(body, res, ctx);
      case 'delete':     requireAdmin(ctx); return deletePdf(body, res, ctx);
      case 'track_preview': requireAuth(ctx); return trackPreview(body, res, ctx);
      default: throw new SecurityError('Invalid action', 400);
    }
  }
  throw new SecurityError('Method not allowed', 405);
}

async function getActiveUnitIds(ctx, requestedGroupId = null) {
  // Admins may inspect the PDF library for a selected curriculum group.
  // Validate that group server-side before using it as a filter. Without an
  // explicit group filter, admin endpoints retain their all-content access.
  if (ctx.adminData && requestedGroupId) {
    const { data: group, error: groupError } = await supabase
      .from('curriculum_groups')
      .select('id')
      .eq('id', requestedGroupId)
      .eq('is_active', true)
      .maybeSingle();

    if (groupError) throw new SecurityError('Failed to resolve PDF curriculum group', 500);
    if (!group) throw new SecurityError('Invalid curriculum group', 400);

    const { data: units, error } = await supabase
      .from('curriculum_units')
      .select('id')
      .eq('group_id', group.id)
      .eq('is_active', true);

    if (error) throw new SecurityError('Failed to resolve PDF curriculum scope', 500);
    return (units || []).map((unit) => unit.id);
  }

  if (ctx.adminData) return null;

  const scope = await getRequestCurriculumScope(ctx);

  // A protected PDF request must have a valid, server-resolved
  // curriculum scope. Never fall back to the client-supplied track/class.
  if (!scope || scope.pending || !scope.active_group_id) {
    return [];
  }

  return getGroupUnitIds(scope.active_group_id);
}

function validateUnitAccess(allowedUnitIds, unitId) {
  if (allowedUnitIds !== null && !allowedUnitIds.includes(unitId)) {
    throw new SecurityError('PDF not available in your curriculum', 403);
  }
}

async function filterByScope(query, allowedUnitIds) {
  if (allowedUnitIds !== null) {
    return query.in('unit_id', allowedUnitIds);
  }
  return query;
}

async function getUserEmail(ctx) {
  const { data } = await supabase.auth.admin.getUserById(ctx.userId);
  return data?.user?.email || null;
}

async function listPdfs(req, res, ctx) {
  const { unit_id, group_id, search, page = 1, limit = 20 } = req.query;
  // group_id is only used to scope admin library browsing. For learners,
  // getActiveUnitIds always resolves the authorised group from their session.
  const allowedUnitIds = await getActiveUnitIds(ctx, group_id || null);
  if (allowedUnitIds !== null && allowedUnitIds.length === 0) {
    return res.status(200).json({
      pdfs: [],
      total: 0,
      page: parseInt(page),
      limit: parseInt(limit),
      total_pages: 0
    });
  }
  const offset = (parseInt(page) - 1) * parseInt(limit);

  let query = supabase
    .from('pdf_resources')
    .select('id, title, unit_id, author, file_url, file_size, is_premium, preview_count, download_count, created_at', { count: 'exact' })
    .eq('is_active', true)
    .order('created_at', { ascending: false })
    .range(offset, offset + parseInt(limit) - 1);

  if (unit_id) {
    validateUnitAccess(allowedUnitIds, unit_id);
    const linkedIds = await getCurriculumLinkedContentIds(unit_id, 'pdf_resource');
    query = filterQueryByCurriculumUnit(query, unit_id, linkedIds);
  } else {
    query = await filterByScope(query, allowedUnitIds);
  }

  if (search) {
    query = query.ilike('title', `%${search}%`);
  }

  const { data, error, count } = await query;
  if (error) throw new SecurityError('Failed to fetch PDFs', 500);

  const safePdfs = (data || []).map(({ file_url, ...pdf }) => ({
    ...pdf,
    file_url: null
  }));

  return res.status(200).json({
    pdfs: safePdfs,
    total: count || 0,
    page: parseInt(page),
    limit: parseInt(limit),
    total_pages: Math.ceil((count || 0) / parseInt(limit)),
  });
}

async function getPdf(req, res, ctx) {
  const { id } = req.query;
  if (!id) throw new SecurityError('id required', 400);

  const { data: pdf, error } = await supabase
    .from('pdf_resources')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (error) {
    console.error('[PDF_DETAIL_QUERY_ERROR]', { code: error.code || null, message: error.message || 'Unknown database error' });
    throw new SecurityError('Failed to load PDF details', 500);
  }
  if (!pdf || !pdf.is_active) throw new SecurityError('PDF not found', 404);

  const allowedUnitIds = await getActiveUnitIds(ctx);
  validateUnitAccess(allowedUnitIds, pdf.unit_id);

  const email = await getUserEmail(ctx);
  const access = await checkContentAccess(email, ctx.userId, 'pdf', pdf.id, pdf.is_premium || false);
  if (!access.allowed) {
    if (access.reason === 'premium_locked') await recordAbuseProbe(ctx.userId, 'premium_probe_pdf');
    return res.status(200).json({
      locked: true,
      reason: access.reason,
      id: pdf.id,
      title: pdf.title,
      unit_id: pdf.unit_id,
      is_premium: pdf.is_premium || false,
    });
  }

  const { file_url, ...pdfWithoutUrl } = pdf;
  return res.status(200).json({
    ...pdfWithoutUrl,
    file_url: null
  });
}

async function getPreviewUrl(req, res, ctx) {
  const { id } = req.query;
  if (!id) throw new SecurityError('id required', 400);

  const { data: pdf, error } = await supabase
    .from('pdf_resources')
    .select('id, is_premium, unit_id, is_active')
    .eq('id', id)
    .maybeSingle();
  if (error || !pdf || !pdf.is_active) throw new SecurityError('PDF not found', 404);

  const allowedUnitIds = await getActiveUnitIds(ctx);
  validateUnitAccess(allowedUnitIds, pdf.unit_id);
  const email = await getUserEmail(ctx);
  const access = await checkContentAccess(email, ctx.userId, 'pdf', pdf.id, pdf.is_premium || false);
  if (!access.allowed) throw new SecurityError(access.reason === 'premium_locked' ? 'Premium access required' : 'Access denied', 403);

  const url = await createSecureDownloadUrl(ctx, 'pdf_resource', pdf.id, `/api/server?module=pdf-resources&path=preview&id=${encodeURIComponent(pdf.id)}`);
  res.setHeader('Cache-Control', 'no-store, private');
  return res.status(200).json({ url, expires_in: 180 });
}

async function getDownloadUrl(req, res, ctx) {
  const { id } = req.query;
  if (!id) throw new SecurityError('id required', 400);

  const { data: pdf, error } = await supabase
    .from('pdf_resources')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (error) throw new SecurityError('Failed to load PDF download details', 500);
  if (!pdf || !pdf.is_active) throw new SecurityError('PDF not found', 404);

  const allowedUnitIds = await getActiveUnitIds(ctx);
  validateUnitAccess(allowedUnitIds, pdf.unit_id);

  await requireActionAccess(ctx, {
    actionKey: 'pdf_download',
    contentType: 'pdf',
    contentId: pdf.id,
    requiresPremium: pdf.is_premium === true,
    restrictionType: 'download'
  });

  const email = await getUserEmail(ctx);
  const access = await checkDownloadAccess(email, ctx.userId, 'pdf', pdf.id, pdf.is_premium || false);
  if (!access.allowed) {
    if (access.reason === 'premium_locked') await recordAbuseProbe(ctx.userId, 'premium_probe_pdf');
    throw new SecurityError(access.reason === 'premium_locked' ? 'Premium required' : 'Access denied', 403);
  }

  const { error: counterError } = await supabase
    .from('pdf_resources')
    .update({ download_count: (pdf.download_count || 0) + 1 })
    .eq('id', id);

  if (counterError) {
    console.error('[PDF_DOWNLOAD_COUNT_UPDATE_ERROR]', {
      pdf_id: id,
      code: counterError.code || null,
      message: counterError.message || 'Unknown database error'
    });
  }

  const url = await createSecureDownloadUrl(ctx, 'pdf_resource', pdf.id, `/api/server?module=pdf-resources&path=download&id=${encodeURIComponent(pdf.id)}`);
  res.setHeader('Cache-Control', 'no-store, private');
  return res.status(200).json({ url, expires_in: 180 });
}

async function createPdf(body, res, ctx) {
  const { title, unit_id, file_url, file_size, author, is_premium } = body;
  if (!title || !unit_id || !file_url) throw new SecurityError('title, unit_id, file_url required', 400);

  const { data: unit } = await supabase
    .from('curriculum_units')
    .select('id')
    .eq('id', unit_id)
    .maybeSingle();
  if (!unit) throw new SecurityError('Invalid curriculum unit', 400);

  const { data, error } = await supabase
    .from('pdf_resources')
    .insert({
      title,
      unit_id,
      file_url,
      file_size: file_size || null,
      author: author || null,
      is_active: true,
      is_premium: !!is_premium,
      created_by: ctx.userId,
    })
    .select()
    .single();

  if (error) throw new SecurityError('Failed to create PDF', 500);
  return res.status(200).json({ success: true, pdf: data });
}

async function updatePdf(body, res, ctx) {
  const { id, ...updates } = body;
  if (!id) throw new SecurityError('id required', 400);

  if (updates.unit_id) {
    const { data: unit } = await supabase
      .from('curriculum_units')
      .select('id')
      .eq('id', updates.unit_id)
      .maybeSingle();
    if (!unit) throw new SecurityError('Invalid curriculum unit', 400);
  }

  updates.updated_at = new Date().toISOString();
  const { error } = await supabase.from('pdf_resources').update(updates).eq('id', id);
  if (error) throw new SecurityError('Failed to update PDF', 500);
  return res.status(200).json({ success: true });
}

async function deletePdf(body, res, ctx) {
  const { id } = body;
  if (!id) throw new SecurityError('id required', 400);
  const { data, error } = await supabase
    .from('pdf_resources')
    .update({ is_active: false })
    .eq('id', id)
    .select('id')
    .maybeSingle();

  if (error) {
    console.error('[PDF_DELETE_ERROR]', { pdf_id: id, code: error.code || null, message: error.message || 'Unknown database error' });
    throw new SecurityError('Failed to delete PDF', 500);
  }
  if (!data) throw new SecurityError('PDF not found', 404);

  return res.status(200).json({ success: true });
}

async function trackPreview(body, res, ctx) {
  const { pdf_id } = body;
  if (!pdf_id) throw new SecurityError('pdf_id required', 400);

  const { data: pdf, error: lookupError } = await supabase
    .from('pdf_resources')
    .select('unit_id, preview_count, is_active')
    .eq('id', pdf_id)
    .maybeSingle();

  if (lookupError) {
    console.error('[PDF_PREVIEW_LOOKUP_ERROR]', { pdf_id, code: lookupError.code || null, message: lookupError.message || 'Unknown database error' });
    throw new SecurityError('Failed to load PDF preview details', 500);
  }
  if (!pdf || !pdf.is_active) throw new SecurityError('PDF not found', 404);

  const allowedUnitIds = await getActiveUnitIds(ctx);
  validateUnitAccess(allowedUnitIds, pdf.unit_id);

  const { error: updateError } = await supabase
    .from('pdf_resources')
    .update({ preview_count: (pdf.preview_count || 0) + 1 })
    .eq('id', pdf_id);

  if (updateError) {
    console.error('[PDF_PREVIEW_COUNT_UPDATE_ERROR]', { pdf_id, code: updateError.code || null, message: updateError.message || 'Unknown database error' });
    throw new SecurityError('Failed to record PDF preview', 500);
  }

  return res.status(200).json({ success: true });
}


async function downloadPdf(req, res, ctx, previewOnly = false) {
  const { id, token } = req.query;
  if (!id) throw new SecurityError('id required', 400);
  await validateSecureDownloadToken(ctx, token, 'pdf_resource', id);

  const { data: pdf, error } = await supabase
    .from('pdf_resources')
    .select('id, title, file_url, file_size, is_premium, unit_id, is_active')
    .eq('id', id)
    .maybeSingle();

  if (error || !pdf || !pdf.is_active) throw new SecurityError('PDF not found', 404);

  const allowedUnitIds = await getActiveUnitIds(ctx);
  validateUnitAccess(allowedUnitIds, pdf.unit_id);

  const email = await getUserEmail(ctx);
  if (previewOnly) {
    const access = await checkContentAccess(email, ctx.userId, 'pdf', pdf.id, pdf.is_premium || false);
    if (!access.allowed) throw new SecurityError(access.reason === 'premium_locked' ? 'Premium access required' : 'Access denied', 403);
  } else {
    await requireActionAccess(ctx, {
      actionKey: 'pdf_download',
      contentType: 'pdf',
      contentId: pdf.id,
      requiresPremium: pdf.is_premium === true,
      restrictionType: 'download'
    });
    const access = await checkDownloadAccess(email, ctx.userId, 'pdf', pdf.id, pdf.is_premium || false);
    if (!access.allowed) {
      if (access.reason === 'premium_locked') await recordAbuseProbe(ctx.userId, 'premium_probe_pdf');
      throw new SecurityError(access.reason === 'premium_locked' ? 'Premium access required' : 'Access denied', 403);
    }
  }

  if (!pdf.file_url) throw new SecurityError('PDF file unavailable', 404);

  const upstream = await fetch(pdf.file_url, { redirect: 'follow' });
  if (!upstream.ok || !upstream.body) {
    throw new SecurityError('PDF file unavailable', 502);
  }

  res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${String(pdf.title || 'document').replace(/[^a-zA-Z0-9._ -]/g, '_')}.pdf"`);
  res.setHeader('Cache-Control', 'private, no-store');

  const contentLength = upstream.headers.get('content-length');
  if (contentLength) res.setHeader('Content-Length', contentLength);

  const reader = upstream.body.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      res.write(Buffer.from(value));
    }
    res.end();
  } catch (err) {
    try { res.destroy(err); } catch {}
  }
}
