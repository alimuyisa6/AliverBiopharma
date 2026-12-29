import { supabase } from './core.js';
import { getLearningCountryGroupIds } from './curriculum-country.js';
import {
  parseAndValidateBody,
  requireAuth,
  requireAdmin,
  SecurityError
} from './security-middleware.js';
import {
  resolveBreadcrumb,
  resolveUnitTitle,
  getRequestCurriculumScope,
  getGroupUnits,
  getGroupUnitIds
} from './curriculum.js';
import {
  checkContentAccess,
  checkDownloadAccess,
  recordAbuseProbe
} from './premium.js';
import { createNotification } from './notifications.js';
import { getCurriculumLinkedContentIds, filterQueryByCurriculumUnit } from './curriculum-content-links.js';
import { requireActionAccess } from './authorization.js';
import { createSecureDownloadUrl, validateSecureDownloadToken } from './secure-navigation.js';
import { extractPlainText, normalizeSelectionText, isSelectionMarkupConsistent, generateNoteSelectionPdf } from './note-pdf.js';

export async function handler(req, res, path, ctx) {
  if (req.method === 'GET') {
    return handleGet(path, req, res, ctx);
  }

  if (req.method === 'POST') {
    const body = await parseAndValidateBody(req);

    return handlePost(path, body, req, res, ctx);
  }

  throw new SecurityError('Method not allowed', 405);
}

async function handleGet(path, req, res, ctx) {
  switch (path) {
    case 'list':
      requireAuth(ctx);
      return listNotes(req, res, ctx);
    case 'detail':
      requireAuth(ctx);
      return getNoteDetail(req, res, ctx);
    case 'related':
      requireAuth(ctx);
      return getRelatedNotes(req, res, ctx);
    case 'toc':
      requireAuth(ctx);
      return getToc(req, res, ctx);
    case 'reading_progress':
      requireAuth(ctx);
      return getReadingProgress(req, res, ctx);
    case 'continue_reading':
      requireAuth(ctx);
      return getContinueReading(req, res, ctx);
    case 'download_url':
      requireAuth(ctx);
      return getDownloadUrl(req, res, ctx);
    case 'download':
      requireAuth(ctx);
      return downloadNote(req, res, ctx);
    case 'nav_list':
      requireAuth(ctx);
      return getNavList(req, res, ctx);
    case 'get_filter_options':
      requireAuth(ctx);
      return getFilterOptions(req, res, ctx);
    case 'internal_links':
      requireAuth(ctx);
      return getInternalLinks(req, res, ctx);
    case 'search':
      requireAuth(ctx);
      return searchNotes(req, res, ctx);
    default:
      throw new SecurityError('Invalid action', 400);
  }
}

async function handlePost(path, body, req, res, ctx) {
  switch (path) {
    case 'export_selection_pdf':
      requireAuth(ctx);
      return exportSelectionPdf(body, res, ctx);
    case 'save_progress':
      requireAuth(ctx);
      return saveReadingProgress(body, res, ctx);
    case 'create':
      requireAdmin(ctx);
      return createNote(body, res, ctx);
    case 'update':
      requireAdmin(ctx);
      return updateNote(body, res, ctx);
    case 'delete':
      requireAdmin(ctx);
      return deleteNote(body, res, ctx);
    case 'link':
      requireAdmin(ctx);
      return linkNotes(body, res, ctx);
    case 'unlink':
      requireAdmin(ctx);
      return unlinkNotes(body, res);
    case 'regenerate_toc':
      requireAdmin(ctx);
      return regenerateToc(body, res);
    default:
      throw new SecurityError('Invalid action', 400);
  }
}

async function getActiveUnitIds(ctx) {
  const scope = await getRequestCurriculumScope(ctx);

  if (!scope?.active_group_id) return [];
  const allowedGroupIds = await getLearningCountryGroupIds(ctx.userId);
  if (!allowedGroupIds.includes(scope.active_group_id)) return [];
  return getGroupUnitIds(scope.active_group_id);
}

async function assertNoteInScope(ctx, noteUnitId) {
  const allowedIds = await getActiveUnitIds(ctx);

  if (!allowedIds.length || !allowedIds.includes(noteUnitId)) {
    throw new SecurityError('Note not available in your curriculum', 403);
  }
}

async function getCanonicalCurriculumContext(unitId) {
  if (!unitId) return null;

  try {
    const { data, error } = await supabase.rpc('get_curriculum_node', {
      p_unit_id: unitId
    });

    if (error) {
      console.warn('[NOTES_FALLBACK][CURRICULUM_RPC]', JSON.stringify({
        code: error.code || null,
        message: error.message
      }));
      return null;
    }

    const payload = data?.node?.node ? data.node : data;

    if (!payload?.node) {
      return null;
    }

    return {
      node: payload.node,
      ancestors: Array.isArray(payload.ancestors) ? payload.ancestors : [],
      children: Array.isArray(payload.children) ? payload.children : [],
      relationships: Array.isArray(payload.relationships) ? payload.relationships : [],
      resource_counts: payload.resource_counts || {}
    };
  } catch (error) {
    console.warn('[NOTES_FALLBACK][CURRICULUM_CONTEXT]', JSON.stringify({
      message: error.message
    }));
    return null;
  }
}

function buildCanonicalBreadcrumb(legacyBreadcrumb, curriculum) {
  if (!curriculum?.node) return legacyBreadcrumb || [];

  const node = curriculum.node;
  const items = [
    ...(Array.isArray(curriculum.ancestors) ? curriculum.ancestors : []),
    node
  ];
  const groupId = node.group_id;

  if (!groupId || !items.length || items.some((item) => !item?.slug || !item?.name)) {
    return legacyBreadcrumb || [];
  }

  const result = [{ label: 'Home', href: '/' }];
  const seen = new Set();

  for (const item of items) {
    const key = item.id || item.slug || item.name;
    if (seen.has(key)) continue;
    seen.add(key);

    const index = result.length;
    const isCurrent = index === items.length;
    const slugs = items
      .slice(0, index)
      .map((ancestor) => ancestor.slug)
      .filter(Boolean);

    result.push({
      label: item.name,
      href: isCurrent
        ? null
        : `/curriculum/${encodeURIComponent(groupId)}/${slugs.join('/')}`
    });
  }

  const deduped = [];
  const seenLabels = new Set();

  for (const item of result) {
    const labelKey = String(item.label || '').trim().toLowerCase();
    if (!labelKey || seenLabels.has(labelKey)) continue;
    seenLabels.add(labelKey);
    deduped.push(item);
  }

  return deduped;
}

function generateToc(html) {
  if (!html) return [];

  const headingRegex = /<h([2-3])[^>]*>(.*?)<\/h\1>/gi;
  const toc = [];
  let match;
  let index = 0;

  while ((match = headingRegex.exec(html)) !== null) {
    const level = parseInt(match[1], 10);
    const text = match[2].replace(/<[^>]*>/g, '').trim();

    if (!text) continue;

    const anchor = `section-${index}-${text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')}`;

    toc.push({ level, text, anchor });
    index += 1;
  }

  return toc;
}

function injectAnchors(html) {
  if (!html) return html;

  let index = 0;

  return html.replace(/<h([2-3])([^>]*)>(.*?)<\/h\1>/gi, (full, level, attrs, inner) => {
    const text = inner.replace(/<[^>]*>/g, '').trim();
    const anchor = `section-${index}-${text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')}`;

    index += 1;

    return `<h${level}${attrs} id="${anchor}">${inner}</h${level}>`;
  });
}

function calculateReadTime(wordCount) {
  const words = Number(wordCount) || 0;
  if (!words) return null;
  return Math.max(1, Math.ceil(words / 200));
}

async function listNotes(req, res, ctx) {
  const { unit_id, group_id } = req.query;
  const allowedUnitIds = await getActiveUnitIds(ctx);

  if (!allowedUnitIds.length) return res.status(200).json([]);

  let unitFilterIds;

  if (unit_id && unit_id !== 'undefined' && unit_id !== 'null') {
    if (!allowedUnitIds.includes(unit_id)) return res.status(200).json([]);
    unitFilterIds = [unit_id];
  } else if (group_id) {
    const scope = await getRequestCurriculumScope(ctx);

    if (group_id !== scope?.active_group_id) {
      return res.status(200).json([]);
    }

    unitFilterIds = allowedUnitIds;
  } else {
    unitFilterIds = allowedUnitIds;
  }

  let notesQuery = supabase
    .from('notes')
    .select('id, slug, title, content_preview, author, category, tag, section_type, read_time, word_count, is_premium, display_order, unit_id, cover_image_url')
    .eq('is_active', true);

  if (unit_id && unit_id !== 'undefined' && unit_id !== 'null') {
    const linkedIds = await getCurriculumLinkedContentIds(unit_id, 'note');
    notesQuery = filterQueryByCurriculumUnit(notesQuery, unit_id, linkedIds);
  } else {
    notesQuery = notesQuery.in('unit_id', unitFilterIds);
  }

  const { data: notesData, error: notesError } = await notesQuery
    .order('display_order', { ascending: true });

  if (notesError) {
    console.error('[NOTES_ERROR][LIST_NOTES_ERROR]', JSON.stringify({
      user_id: ctx.userId,
      error: notesError.message
    }));
    throw new SecurityError('Failed to fetch notes', 500);
  }

  const unitIds = [...new Set((notesData || []).map((note) => note.unit_id))];
  const { data: unitsData } = await supabase
    .from('curriculum_units')
    .select('id, topic_image_url')
    .in('id', unitIds);

  const unitImageMap = Object.fromEntries(
    (unitsData || []).map((unit) => [unit.id, unit.topic_image_url])
  );

  const enrichedNotes = (notesData || []).map((note) => ({
    ...note,
    read_time: calculateReadTime(note.word_count),
    topic_image_url: note.cover_image_url || unitImageMap[note.unit_id] || null
  }));

  return res.status(200).json(enrichedNotes);
}

async function getNoteDetail(req, res, ctx) {
  const { id, slug } = req.query;

  if (!id && !slug) throw new SecurityError('id or slug required', 400);

  let query = supabase.from('notes').select('*').eq('is_active', true);

  query = id ? query.eq('id', id) : query.eq('slug', slug);

  const { data: note, error } = await query.maybeSingle();

  if (error) {
    console.error('[NOTES_ERROR][DETAIL_FETCH_ERROR]', JSON.stringify({
      user_id: ctx.userId,
      id,
      slug,
      error: error.message
    }));
    throw new SecurityError('Failed to fetch note', 500);
  }

  if (!note) {
    throw new SecurityError('Note not found', 404);
  }

  await assertNoteInScope(ctx, note.unit_id);

  await requireActionAccess(ctx, {
    actionKey: 'note_view',
    contentType: 'note',
    contentId: note.id,
    requiresPremium: note.is_premium === true,
    restrictionType: 'view'
  });

  const { data: authUser } = await supabase.auth.admin.getUserById(ctx.userId);
  const email = authUser?.user?.email || null;

  const access = await checkContentAccess(email, ctx.userId, 'note', note.id, note.is_premium);

  
  if (!access.allowed) {
    if (access.reason === 'premium_locked') {
      await recordAbuseProbe(ctx.userId, 'premium_probe_note');
    }

    return res.status(200).json({
      locked: true,
      reason: access.reason,
      title: note.title,
      id: note.id,
      unit_id: note.unit_id,
      is_premium: note.is_premium || false
    });
  }

  const [legacyBreadcrumb, curriculum, titleInfo] = await Promise.all([
    resolveBreadcrumb(note.unit_id),
    getCanonicalCurriculumContext(note.unit_id),
    resolveUnitTitle(note.unit_id)
  ]);
  const breadcrumb = buildCanonicalBreadcrumb(legacyBreadcrumb, curriculum);

  let toc = note.toc || [];
  if (!toc.length && note.content) {
    toc = generateToc(note.content);
    supabase.from('notes')
      .update({ toc, toc_generated_at: new Date().toISOString() })
      .eq('id', note.id)
      .then(() => {})
      .catch(() => {});
  }

  const metadata = note.metadata || {};

  const { file_url, ...safeNote } = note;
  return res.status(200).json({
    ...safeNote,
    content: injectAnchors(note.content),
    breadcrumb,
    unit_title: titleInfo,
    curriculum: curriculum || null,
    toc,
    metadata
  });
}


async function exportSelectionPdf(body, res, ctx) {
  const noteId = String(body?.note_id || '').trim();
  const selectedHtml = String(body?.selected_html || '');
  const selectedText = String(body?.selected_text || '').trim();

  if (!noteId || !selectedHtml || !selectedText) {
    throw new SecurityError('Select some note content before exporting.', 400);
  }
  if (selectedHtml.length > 60000 || selectedText.length > 30000) {
    throw new SecurityError('The selected passage is too long to export in one PDF.', 413);
  }
  if (!isSelectionMarkupConsistent(selectedHtml, selectedText)) {
    throw new SecurityError('The selected passage could not be verified. Please select it again.', 400);
  }

  const { data: note, error } = await supabase
    .from('notes')
    .select('id, title, content, unit_id, is_active, is_premium')
    .eq('id', noteId)
    .eq('is_active', true)
    .maybeSingle();

  if (error) throw new SecurityError('Unable to verify the selected note.', 500);
  if (!note) throw new SecurityError('Note not found.', 404);

  await assertNoteInScope(ctx, note.unit_id);

  let authUser;
  try {
    const [, authResult] = await Promise.all([
      requireActionAccess(ctx, {
        actionKey: 'note_view',
        contentType: 'note',
        contentId: note.id,
        requiresPremium: note.is_premium === true,
        restrictionType: 'view'
      }),
      supabase.auth.admin.getUserById(ctx.userId).then((result) => {
        if (result.error) throw new SecurityError('Unable to verify note access.', 500);
        return result;
      })
    ]);
    authUser = authResult.data?.user;
  } catch (error) {
    if (error?.authorization?.reason === 'premium_required') {
      await recordAbuseProbe(ctx.userId, 'premium_probe_note');
    }
    throw error;
  }

  const access = await checkContentAccess(authUser?.email || null, ctx.userId, 'note', note.id, note.is_premium);
  if (!access.allowed) {
    if (access.reason === 'premium_locked') {
      await recordAbuseProbe(ctx.userId, 'premium_probe_note');
    }
    throw new SecurityError('You do not have access to this note.', 403);
  }

  const sourceText = normalizeSelectionText(extractPlainText(note.content));
  const verifiedText = normalizeSelectionText(selectedText);
  if (verifiedText.length < 12 || !sourceText.includes(verifiedText)) {
    throw new SecurityError('The selected text could not be verified against this note. Please select it again.', 400);
  }

  const unitTitle = await resolveUnitTitle(note.unit_id);
  const pdf = await generateNoteSelectionPdf({
    noteTitle: note.title,
    unitTitle,
    selectedHtml,
    selectedText
  });
  const safeName = String(note.title || 'AliverBiopharm-notes')
    .normalize('NFKD')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 70) || 'AliverBiopharm-notes';

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'attachment; filename="' + safeName + '-selection.pdf"');
  res.setHeader('Content-Length', String(pdf.length));
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(200).send(pdf);
}

async function getRelatedNotes(req, res, ctx) {
  const { note_id } = req.query;

  if (!note_id) throw new SecurityError('note_id required', 400);

  const { data: source } = await supabase
    .from('notes')
    .select('id, unit_id')
    .eq('id', note_id)
    .maybeSingle();

  if (!source) throw new SecurityError('Note not found', 404);

  await assertNoteInScope(ctx, source.unit_id);

  const allowedUnitIds = await getActiveUnitIds(ctx);

  const { data: explicit } = await supabase
    .from('note_links')
    .select('link_type, target_note_id, notes!note_links_target_note_id_fkey(id, slug, title, content_preview, read_time, is_active, is_premium, unit_id)')
    .eq('source_note_id', note_id);

  const explicitIds = new Set((explicit || []).map((link) => link.target_note_id));
  const explicitResults = [];

  for (const link of explicit || []) {
    const target = link.notes;
    if (!target?.id || !target.is_active || !allowedUnitIds.includes(target.unit_id)) continue;

    try {
      await requireActionAccess(ctx, {
        actionKey: 'note_view',
        contentType: 'note',
        contentId: target.id,
        requiresPremium: target.is_premium === true,
        restrictionType: 'view'
      });

      explicitResults.push({
        id: target.id,
        slug: target.slug,
        title: target.title,
        content_preview: target.content_preview,
        read_time: target.read_time,
        link_type: link.link_type
      });
    } catch (error) {
      if (error?.authorization?.reason !== 'premium_required') throw error;
    }
  }

  if (explicitResults.length >= 3) {
    return res.status(200).json(explicitResults.slice(0, 5));
  }

  const { data: sameUnit } = await supabase
    .from('notes')
    .select('id, slug, title, content_preview, read_time, is_premium')
    .eq('unit_id', source.unit_id)
    .eq('is_active', true)
    .neq('id', note_id)
    .in('unit_id', allowedUnitIds)
    .order('display_order')
    .limit(10);

  const additional = [];

  for (const note of sameUnit || []) {
    if (explicitIds.has(note.id)) continue;

    try {
      await requireActionAccess(ctx, {
        actionKey: 'note_view',
        contentType: 'note',
        contentId: note.id,
        requiresPremium: note.is_premium === true,
        restrictionType: 'view'
      });

      additional.push({
        id: note.id,
        slug: note.slug,
        title: note.title,
        content_preview: note.content_preview,
        read_time: note.read_time,
        link_type: 'related'
      });
    } catch (error) {
      if (error?.authorization?.reason !== 'premium_required') throw error;
    }

    if (explicitResults.length + additional.length >= 5) break;
  }

  return res.status(200).json([...explicitResults, ...additional].slice(0, 5));
}

async function getToc(req, res, ctx) {
  const { note_id } = req.query;

  if (!note_id) throw new SecurityError('note_id required', 400);

  const { data: note } = await supabase
    .from('notes')
    .select('id, unit_id, is_active, is_premium, toc')
    .eq('id', note_id)
    .maybeSingle();

  if (!note || !note.is_active) throw new SecurityError('Note not found', 404);
  await assertNoteInScope(ctx, note.unit_id);
  await requireActionAccess(ctx, {
    actionKey: 'note_toc',
    contentType: 'note',
    contentId: note.id,
    requiresPremium: note.is_premium === true,
    restrictionType: 'view'
  });

  return res.status(200).json(note.toc || []);
}

async function getReadingProgress(req, res, ctx) {
  const { note_id } = req.query;

  if (!note_id) throw new SecurityError('note_id required', 400);

  const { data: note } = await supabase
    .from('notes')
    .select('id, unit_id, is_active')
    .eq('id', note_id)
    .maybeSingle();

  if (!note || !note.is_active) throw new SecurityError('Note not found', 404);
  await assertNoteInScope(ctx, note.unit_id);

  const { data } = await supabase
    .from('reading_progress')
    .select('*')
    .eq('user_id', ctx.userId)
    .eq('note_id', note_id)
    .maybeSingle();

  if (!data) return res.status(200).json(null);

  return res.status(200).json({
    scroll_percentage: data.scroll_percentage || 0,
    scroll_position: data.scroll_position || 0,
    completed: data.completed || false,
    time_spent: data.time_spent_seconds || 0,
    last_accessed: data.last_accessed
  });
}

async function getContinueReading(req, res, ctx) {
  const limit = Math.min(parseInt(req.query.limit, 10) || 10, 20);
  const allowedUnitIds = await getActiveUnitIds(ctx);

  if (!allowedUnitIds.length) return res.status(200).json([]);

  const { data } = await supabase
    .from('reading_progress')
    .select('*')
    .eq('user_id', ctx.userId)
    .neq('completed', true)
    .gt('scroll_percentage', 5)
    .order('last_accessed', { ascending: false })
    .limit(limit * 2);

  const results = [];

  const progressNoteIds = [...new Set((data || []).map((row) => row.note_id))];
  const { data: progressNotes } = progressNoteIds.length
    ? await supabase
      .from('notes')
      .select('id, slug, title, unit_id, is_active, is_premium')
      .in('id', progressNoteIds)
    : { data: [] };
  const progressNoteMap = new Map((progressNotes || []).map((row) => [String(row.id), row]));

  const candidates = [];

  for (const progress of data || []) {
    const note = progressNoteMap.get(String(progress.note_id));

    if (!note || !note.is_active || !allowedUnitIds.includes(note.unit_id)) continue;

    candidates.push({ progress, note });
  }

  const accessChecks = await Promise.all(candidates.map(async ({ note }) => {
    try {
      await requireActionAccess(ctx, {
        actionKey: 'note_view',
        contentType: 'note',
        contentId: note.id,
        requiresPremium: note.is_premium === true,
        restrictionType: 'view'
      });
      return { allowed: true };
    } catch (error) {
      if (error?.authorization?.reason === 'premium_required') return { allowed: false };
      return { allowed: false, error };
    }
  }));

  for (let index = 0; index < candidates.length; index += 1) {
    const { progress, note } = candidates[index];
    const check = accessChecks[index];

    if (check.error) throw check.error;
    if (!check.allowed) continue;

    results.push({
      note_id: note.id,
      slug: note.slug,
      title: note.title,
      unit_id: note.unit_id,
      progress_percentage: progress.scroll_percentage,
      last_accessed: progress.last_accessed
    });

    if (results.length >= limit) break;
  }

  return res.status(200).json(results);
}

async function saveReadingProgress(body, res, ctx) {
  const { note_id, scroll_percentage, scroll_position } = body;

  if (!note_id) throw new SecurityError('note_id required', 400);

  const { data: note, error: noteError } = await supabase
    .from('notes')
    .select('id, unit_id, is_active, is_premium')
    .eq('id', note_id)
    .maybeSingle();

  if (noteError) throw new SecurityError('Could not verify note access', 500);
  if (!note || !note.is_active) throw new SecurityError('Note not found', 404);
  await assertNoteInScope(ctx, note.unit_id);

  await requireActionAccess(ctx, {
    actionKey: 'note_view',
    contentType: 'note',
    contentId: note.id,
    requiresPremium: note.is_premium === true,
    restrictionType: 'view'
  });

  const percentage = Math.max(0, Math.min(100, Math.round(Number(scroll_percentage) || 0)));
  const position = Math.max(0, Math.round(Number(scroll_position) || 0));
  const now = Date.now();
  const { data: previous, error: progressError } = await supabase
    .from('reading_progress')
    .select('completed, completed_at, scroll_percentage, time_spent_seconds, reading_started_at, last_accessed')
    .eq('user_id', ctx.userId)
    .eq('note_id', note_id)
    .maybeSingle();

  if (progressError) throw new SecurityError('Could not verify reading progress', 500);

  const lastAccessed = previous?.last_accessed ? new Date(previous.last_accessed).getTime() : 0;
  const sessionExpired = !previous?.reading_started_at || !lastAccessed || now - lastAccessed > 15 * 60 * 1000;
  const startedAt = sessionExpired ? now : new Date(previous.reading_started_at).getTime();
  const elapsedSeconds = Number.isFinite(startedAt)
    ? Math.max(0, Math.floor((now - startedAt) / 1000))
    : 0;

  const maxPercentage = Math.max(percentage, Number(previous?.scroll_percentage) || 0);
  const wasCompleted = previous?.completed === true;
  const completed = wasCompleted || (maxPercentage >= 90 && elapsedSeconds >= 30);
  const storedSeconds = wasCompleted
    ? Math.max(Number(previous?.time_spent_seconds) || 0, elapsedSeconds)
    : Math.max(Number(previous?.time_spent_seconds) || 0, elapsedSeconds);

  const { error } = await supabase.from('reading_progress').upsert({
    user_id: ctx.userId,
    note_id,
    scroll_percentage: maxPercentage,
    scroll_position: position,
    time_spent_seconds: storedSeconds,
    reading_started_at: new Date(startedAt).toISOString(),
    completed,
    completed_at: previous?.completed_at || (completed ? new Date(now).toISOString() : null),
    last_accessed: new Date(now).toISOString()
  }, { onConflict: 'user_id,note_id' });

  if (error) throw new SecurityError('Could not save reading progress', 500);
  if (completed && !wasCompleted) await updateReadingStreak(ctx.userId);

  return res.status(200).json({
    success: true,
    completed,
    elapsed_seconds: elapsedSeconds
  });
}

async function updateReadingStreak(userId) {
  const today = new Date().toISOString().slice(0, 10);

  const { data: stats } = await supabase
    .from('note_reading_stats')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (!stats) {
    await supabase.from('note_reading_stats').insert({
      user_id: userId,
      current_streak: 1,
      longest_streak: 1,
      notes_read_count: 1,
      last_read_date: today
    });

    return;
  }

  if (stats.last_read_date === today) return;

  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const newStreak = stats.last_read_date === yesterday ? stats.current_streak + 1 : 1;

  await supabase.from('note_reading_stats').update({
    current_streak: newStreak,
    longest_streak: Math.max(newStreak, stats.longest_streak),
    notes_read_count: stats.notes_read_count + 1,
    last_read_date: today,
    updated_at: new Date().toISOString()
  }).eq('user_id', userId);
}

async function getDownloadUrl(req, res, ctx) {
  const { id } = req.query;

  if (!id) throw new SecurityError('id required', 400);

  const { data: note } = await supabase
    .from('notes')
    .select('id, file_url, is_premium, unit_id, download_count')
    .eq('id', id)
    .maybeSingle();

  if (!note?.file_url) throw new SecurityError('Note has no downloadable file', 404);

  await assertNoteInScope(ctx, note.unit_id);

  await requireActionAccess(ctx, {
    actionKey: 'note_download',
    contentType: 'note',
    contentId: note.id,
    requiresPremium: note.is_premium === true,
    restrictionType: 'download'
  });

  const { data: authUser } = await supabase.auth.admin.getUserById(ctx.userId);
  const email = authUser?.user?.email || null;

  const access = await checkDownloadAccess(email, ctx.userId, 'note', note.id, note.is_premium);

  if (!access.allowed) {
    throw new SecurityError(
      access.reason === 'premium_locked' ? 'Premium required' : 'Access denied',
      403
    );
  }

  await supabase
    .from('notes')
    .update({ download_count: (note.download_count || 0) + 1 })
    .eq('id', id);

  await createNotification(ctx.userId, 'note_downloaded', {});

  const url = await createSecureDownloadUrl(ctx, 'note', note.id, `/api/server?module=notes&path=download&id=${encodeURIComponent(note.id)}`);
  res.setHeader('Cache-Control', 'no-store, private');
  return res.status(200).json({ url, expires_in: 180 });
}


async function downloadNote(req, res, ctx) {
  const { id, token } = req.query;
  if (!id) throw new SecurityError('id required', 400);
  await validateSecureDownloadToken(ctx, token, 'note', id);

  const { data: note, error } = await supabase
    .from('notes')
    .select('id, title, file_url, is_premium, unit_id')
    .eq('id', id)
    .eq('is_active', true)
    .maybeSingle();

  if (error || !note || !note.file_url) throw new SecurityError('Note file unavailable', 404);
  await assertNoteInScope(ctx, note.unit_id);
  await requireActionAccess(ctx, {
    actionKey: 'note_download',
    contentType: 'note',
    contentId: note.id,
    requiresPremium: note.is_premium === true,
    restrictionType: 'download'
  });

  const { data: authUser } = await supabase.auth.admin.getUserById(ctx.userId);
  const access = await checkDownloadAccess(authUser?.user?.email || null, ctx.userId, 'note', note.id, note.is_premium === true);
  if (!access.allowed) {
    if (access.reason === 'premium_locked') await recordAbuseProbe(ctx.userId, 'premium_probe_note');
    throw new SecurityError(access.reason === 'premium_locked' ? 'Premium required' : 'Access denied', 403);
  }

  const upstream = await fetch(note.file_url, { redirect: 'follow' });
  if (!upstream.ok || !upstream.body) throw new SecurityError('Note file unavailable', 502);

  res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/octet-stream');
  res.setHeader('Content-Disposition', `inline; filename=${String(note.title || 'study-note').replace(/[^a-zA-Z0-9._ -]/g, '_')}`);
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
  } catch (error) {
    try { res.destroy(error); } catch {}
  }
}

async function createNote(body, res, ctx) {
  const { unit_id, slug, title, content, file_url, author, category, tag, section_type, is_premium, cover_image_url } = body;

  if (!unit_id || !slug || !title) {
    throw new SecurityError('unit_id, slug, title required', 400);
  }

  if (!content && !file_url) {
    throw new SecurityError('content or file_url required', 400);
  }

  const toc = generateToc(content);
  const plainText = (content || '').replace(/<[^>]*>/g, '');
  const wordCount = plainText.split(/\s+/).filter(Boolean).length;
  const readTime = wordCount > 0 ? `${Math.max(1, Math.ceil(wordCount / 200))} min read` : null;

  const metadata = body.metadata || {};

  const { data, error } = await supabase
    .from('notes')
    .insert({
      unit_id,
      slug,
      title,
      content: content || null,
      file_url: file_url || null,
      author: author || null,
      category: category || null,
      tag: tag || null,
      section_type: section_type || null,
      content_preview: plainText.slice(0, 400),
      toc,
      toc_generated_at: new Date().toISOString(),
      word_count: wordCount,
      read_time: readTime,
      is_premium: !!is_premium,
      created_by: ctx.userId,
      metadata,
      cover_image_url: cover_image_url || null
    })
    .select()
    .single();

  if (error) {
    console.error('[NOTES_ERROR][CREATE_ERROR]', JSON.stringify({
      user_id: ctx.userId,
      error: error.message
    }));
    throw new SecurityError('Failed to create note', 500);
  }

  await supabase.from('content_references').upsert({
    content_type: 'note',
    content_id: data.id.toString(),
    slug: data.slug,
    path: `/notes/${data.slug}`,
    title: data.title
  }).catch(() => {});

  return res.status(200).json({ success: true, note: data });
}

async function updateNote(body, res, ctx) {
  const { id, title, content, file_url, author, category, tag, section_type, is_premium, is_active, display_order, cover_image_url } = body;

  if (!id) throw new SecurityError('id required', 400);

  const updates = { updated_at: new Date().toISOString() };

  if (title !== undefined) updates.title = title;
  if (file_url !== undefined) updates.file_url = file_url;
  if (author !== undefined) updates.author = author;
  if (category !== undefined) updates.category = category;
  if (tag !== undefined) updates.tag = tag;
  if (section_type !== undefined) updates.section_type = section_type;
  if (is_premium !== undefined) updates.is_premium = is_premium;
  if (is_active !== undefined) updates.is_active = is_active;
  if (display_order !== undefined) updates.display_order = display_order;
  if (cover_image_url !== undefined) updates.cover_image_url = cover_image_url;

  if (content !== undefined) {
    updates.content = content;
    updates.toc = generateToc(content);
    updates.toc_generated_at = new Date().toISOString();

    const plainText = (content || '').replace(/<[^>]*>/g, '');
    updates.content_preview = plainText.slice(0, 400);
    updates.word_count = plainText.split(/\s+/).filter(Boolean).length;
    updates.read_time = updates.word_count > 0
      ? `${Math.max(1, Math.ceil(updates.word_count / 200))} min read`
      : null;
  }

  if (body.metadata !== undefined) {
    updates.metadata = body.metadata;
  }

  const { error } = await supabase.from('notes').update(updates).eq('id', id);

  if (error) {
    console.error('[NOTES_ERROR][UPDATE_ERROR]', JSON.stringify({
      user_id: ctx.userId,
      note_id: id,
      error: error.message
    }));
    throw new SecurityError('Failed to update note', 500);
  }

  if (title) {
    await supabase
      .from('content_references')
      .update({ title })
      .eq('content_type', 'note')
      .eq('content_id', id.toString());
  }

  return res.status(200).json({ success: true });
}

async function deleteNote(body, res, ctx) {
  const { id } = body;

  if (!id) throw new SecurityError('id required', 400);

  const { error } = await supabase.from('notes').delete().eq('id', id);

  if (error) {
    console.error('[NOTES_ERROR][DELETE_ERROR]', JSON.stringify({
      user_id: ctx.userId,
      note_id: id,
      error: error.message
    }));
    throw new SecurityError('Failed to delete note', 500);
  }

  return res.status(200).json({ success: true });
}

async function linkNotes(body, res, ctx) {
  const { source_note_id, target_note_id, link_type } = body;

  if (!source_note_id || !target_note_id || !link_type) {
    throw new SecurityError('source_note_id, target_note_id, link_type required', 400);
  }

  if (!['inline', 'related', 'prerequisite', 'next_in_sequence'].includes(link_type)) {
    throw new SecurityError('Invalid link_type', 400);
  }

  const { error } = await supabase.from('note_links').insert({
    source_note_id,
    target_note_id,
    link_type
  });

  if (error) {
    console.error('[NOTES_ERROR][LINK_ERROR]', JSON.stringify({
      user_id: ctx.userId,
      error: error.message
    }));
    throw new SecurityError('Failed to link notes', 500);
  }

  return res.status(200).json({ success: true });
}

async function unlinkNotes(body, res) {
  const { id } = body;

  if (!id) throw new SecurityError('id required', 400);

  const { error } = await supabase.from('note_links').delete().eq('id', id);

  if (error) throw new SecurityError('Failed to unlink notes', 500);

  return res.status(200).json({ success: true });
}

async function regenerateToc(body, res) {
  const { id } = body;

  if (!id) throw new SecurityError('id required', 400);

  const { data: note } = await supabase
    .from('notes')
    .select('content')
    .eq('id', id)
    .maybeSingle();

  if (!note) throw new SecurityError('Note not found', 404);

  const toc = generateToc(note.content);

  await supabase
    .from('notes')
    .update({
      toc,
      toc_generated_at: new Date().toISOString()
    })
    .eq('id', id);

  return res.status(200).json({ success: true, toc });
}

async function getNavList(req, res, ctx) {
  const scope = await getRequestCurriculumScope(ctx);
  const groupId = scope?.active_group_id;

  if (!groupId) throw new SecurityError('No active curriculum group', 400);

  const { data: units } = await supabase
    .from('curriculum_units')
    .select('id, name')
    .eq('group_id', groupId)
    .eq('is_active', true)
    .order('display_order');

  const unitIds = (units || []).map((unit) => unit.id);
  if (!unitIds.length) return res.status(200).json([]);

  const { data: notes } = await supabase
    .from('notes')
    .select('id, title, slug, unit_id')
    .in('unit_id', unitIds)
    .eq('is_active', true)
    .order('display_order');

  const notesByUnit = new Map();
  for (const note of notes || []) {
    const unitNotes = notesByUnit.get(note.unit_id) || [];
    if (unitNotes.length < 20) {
      unitNotes.push({ id: note.id, title: note.title, slug: note.slug });
      notesByUnit.set(note.unit_id, unitNotes);
    }
  }

  const result = (units || []).map((unit) => ({
    unit_id: unit.id,
    unit_name: unit.name,
    notes: notesByUnit.get(unit.id) || []
  }));

  return res.status(200).json(result);
}

async function getFilterOptions(req, res, ctx) {
  const allowedUnitIds = await getActiveUnitIds(ctx);

  if (!allowedUnitIds.length) {
    return res.status(200).json({
      categories: [],
      tags: []
    });
  }

  const { data } = await supabase
    .from('notes')
    .select('category, tag')
    .in('unit_id', allowedUnitIds)
    .eq('is_active', true);

  const categories = new Set();
  const tags = new Set();

  for (const note of data || []) {
    if (note.category) categories.add(note.category);
    if (note.tag) tags.add(note.tag);
  }

  return res.status(200).json({
    categories: [...categories].sort(),
    tags: [...tags].sort()
  });
}

async function getInternalLinks(req, res, ctx) {
  const { note_id } = req.query;

  if (!note_id) throw new SecurityError('note_id required', 400);

  const { data: note } = await supabase
    .from('notes')
    .select('unit_id')
    .eq('id', note_id)
    .maybeSingle();

  if (!note) throw new SecurityError('Note not found', 404);

  await assertNoteInScope(ctx, note.unit_id);

  await requireActionAccess(ctx, {
    actionKey: 'note_view',
    contentType: 'note',
    contentId: note_id,
    requiresPremium: false,
    restrictionType: 'view'
  });

  const { data, error } = await supabase.rpc('get_note_internal_links', {
    p_note_id: note_id
  });

  if (error) {
    console.error('[NOTES_ERROR][INTERNAL_LINKS_ERROR]', JSON.stringify({
      user_id: ctx.userId,
      note_id,
      error: error.message
    }));
  }

  const linkData = error ? {} : (data || {});
  const inlineLinks = [];
  const relatedLinks = [];

  const checkLinkAccess = async (link) => {
    try {
      await requireActionAccess(ctx, {
        actionKey: 'note_view',
        contentType: 'note',
        contentId: link.target_note_id,
        requiresPremium: false,
        restrictionType: 'view'
      });
      return { link };
    } catch (error) {
      if (error?.authorization?.reason !== 'premium_required') return { error };
      return {};
    }
  };

  const inlineCandidates = (linkData.inline_links || []).filter((link) => link?.target_note_id);
  const relatedCandidates = (linkData.related_links || []).filter((link) => link?.target_note_id);

  const [inlineChecks, relatedChecks] = await Promise.all([
    Promise.all(inlineCandidates.map(checkLinkAccess)),
    Promise.all(relatedCandidates.map(checkLinkAccess))
  ]);

  for (const check of [...inlineChecks, ...relatedChecks]) {
    if (check.error) throw check.error;
  }

  for (const check of inlineChecks) {
    if (check.link) inlineLinks.push(check.link);
  }

  for (const check of relatedChecks) {
    if (check.link) relatedLinks.push(check.link);
  }

  const allowedUnitIds = await getActiveUnitIds(ctx);

  let noteThemeId = null;
  let curriculumCursor = note.unit_id;
  const activeScopeForTheme = await getRequestCurriculumScope(ctx);
  const themeUnitMap = new Map(
    (await getGroupUnits(activeScopeForTheme?.active_group_id)).map((row) => [String(row.id), row])
  );
  for (let depth = 0; curriculumCursor && depth < 6; depth += 1) {
    const curriculumNode = themeUnitMap.get(String(curriculumCursor)) || null;
    if (!curriculumNode || !allowedUnitIds.includes(curriculumNode.id)) break;
    if (curriculumNode.node_type === 'theme') {
      noteThemeId = curriculumNode.id;
      break;
    }
    curriculumCursor = curriculumNode.parent_id;
  }

  const [
    quizLinksResult,
    flashcardLinksResult,
    recallLinksResult,
    articleLinksResult
  ] = await Promise.all([
    supabase
      .from('note_quiz_questions')
      .select('question_id, display_order')
      .eq('note_id', note_id)
      .order('display_order', { ascending: true }),
    supabase
      .from('note_flashcard_decks')
      .select('deck_id, display_order')
      .eq('note_id', note_id)
      .order('display_order', { ascending: true }),
    supabase
      .from('note_recall_questions')
      .select('question_id, display_order')
      .eq('note_id', note_id)
      .order('display_order', { ascending: true }),
    supabase
      .from('note_articles')
      .select('article_id, display_order, reason, relevance_score, articles!note_articles_article_id_fkey(id, slug, title, excerpt, featured_image_url, author_name, read_time_minutes, status, is_premium, unit_id)')
      .eq('note_id', note_id)
      .order('display_order', { ascending: true })
  ]);

  const relationErrors = [
    quizLinksResult.error,
    flashcardLinksResult.error,
    recallLinksResult.error,
    articleLinksResult.error
  ].filter(Boolean);

  if (relationErrors.length) {
    console.error('[NOTES_ERROR][ACTIVITY_LINKS_ERROR]', JSON.stringify({
      user_id: ctx.userId,
      note_id,
      errors: relationErrors.map((error) => error.message)
    }));
    throw new SecurityError('Unable to load note learning activities', 500);
  }

  const quizIds = [...new Set((quizLinksResult.data || []).map((row) => row.question_id))];
  const deckIds = [...new Set((flashcardLinksResult.data || []).map((row) => row.deck_id))];
  const recallIds = [...new Set((recallLinksResult.data || []).map((row) => row.question_id))];

  const [quizResult, deckResult, recallResult, cardResult] = await Promise.all([
    quizIds.length
      ? supabase.from('quiz_questions').select('id, unit_id').in('id', quizIds).eq('status', 'published').eq('is_active', true).eq('is_note_practice', false)
      : Promise.resolve({ data: [], error: null }),
    deckIds.length
      ? supabase.from('flashcard_decks').select('id, title, description, unit_id').in('id', deckIds).eq('is_active', true)
      : Promise.resolve({ data: [], error: null }),
    recallIds.length
      ? supabase.from('recall_questions_bank').select('id, unit_id').in('id', recallIds).eq('is_active', true)
      : Promise.resolve({ data: [], error: null }),
    deckIds.length
      ? supabase.from('flashcard_cards').select('id, deck_id').in('deck_id', deckIds)
      : Promise.resolve({ data: [], error: null })
  ]);

  const contentErrors = [quizResult.error, deckResult.error, recallResult.error, cardResult.error].filter(Boolean);
  if (contentErrors.length) {
    console.error('[NOTES_ERROR][ACTIVITY_CONTENT_ERROR]', JSON.stringify({
      user_id: ctx.userId,
      note_id,
      errors: contentErrors.map((error) => error.message)
    }));
    throw new SecurityError('Unable to resolve note learning activities', 500);
  }

  const inScope = (item) => !item.unit_id || allowedUnitIds.includes(item.unit_id);
  const validQuizIds = new Set((quizResult.data || []).filter(inScope).map((item) => String(item.id)));
  const validRecallIds = new Set((recallResult.data || []).filter(inScope).map((item) => String(item.id)));
  const cardsByDeck = new Map();

  for (const card of cardResult.data || []) {
    cardsByDeck.set(card.deck_id, (cardsByDeck.get(card.deck_id) || 0) + 1);
  }

  const flashcards = (deckResult.data || [])
    .filter(inScope)
    .map((deck) => ({
      id: deck.id,
      title: deck.title,
      description: deck.description || '',
      card_count: cardsByDeck.get(deck.id) || 0
    }))
    .filter((deck) => deck.card_count > 0)
    .sort((a, b) => {
      const aOrder = (flashcardLinksResult.data || []).find((row) => row.deck_id === a.id)?.display_order ?? 0;
      const bOrder = (flashcardLinksResult.data || []).find((row) => row.deck_id === b.id)?.display_order ?? 0;
      return aOrder - bOrder;
    });

  const relatedArticles = [];
  for (const row of articleLinksResult.data || []) {
    const article = row.articles;
    if (!article?.id || article.status !== 'published') continue;
    if (article.unit_id && !allowedUnitIds.includes(article.unit_id)) continue;

    try {
      await requireActionAccess(ctx, {
        actionKey: 'article_view',
        contentType: 'article',
        contentId: article.id,
        requiresPremium: article.is_premium === true,
        restrictionType: 'view'
      });
    } catch (error) {
      if (error?.authorization?.reason === 'premium_required') continue;
      throw error;
    }

    relatedArticles.push({
      id: article.id,
      slug: article.slug,
      title: article.title,
      excerpt: article.excerpt || '',
      featured_image_url: article.featured_image_url || null,
      author_name: article.author_name || null,
      read_time_minutes: article.read_time_minutes || null,
      reason: row.reason || null,
      relevance_score: row.relevance_score ?? null,
      display_order: row.display_order
    });
  }

  let themeActivities = {
    theme_id: noteThemeId,
    quiz: { question_count: 0 },
    flashcards: { deck_count: 0 },
    recall: { question_count: 0 }
  };

  if (noteThemeId) {
    const [themeQuizIds, themeDeckIds, themeRecallIds] = await Promise.all([
      getCurriculumLinkedContentIds(noteThemeId, 'quiz_question'),
      getCurriculumLinkedContentIds(noteThemeId, 'flashcard_deck'),
      getCurriculumLinkedContentIds(noteThemeId, 'recall_question')
    ]);

    const [themeQuizResult, themeDeckResult, themeRecallResult] = await Promise.all([
      themeQuizIds.length
        ? supabase.from('quiz_questions').select('id').in('id', themeQuizIds).eq('status', 'published').eq('is_active', true).eq('is_note_practice', false)
        : Promise.resolve({ data: [], error: null }),
      themeDeckIds.length
        ? supabase.from('flashcard_decks').select('id').in('id', themeDeckIds).eq('is_active', true)
        : Promise.resolve({ data: [], error: null }),
      themeRecallIds.length
        ? supabase.from('recall_questions_bank').select('id').in('id', themeRecallIds).eq('is_active', true)
        : Promise.resolve({ data: [], error: null })
    ]);

    if (themeQuizResult.error || themeDeckResult.error || themeRecallResult.error) {
      throw new SecurityError('Unable to load theme activity availability', 500);
    }

    const candidateDeckIds = (themeDeckResult.data || []).map((row) => row.id);
    let playableDeckIds = [];
    if (candidateDeckIds.length) {
      const { data: cards, error: cardsError } = await supabase
        .from('flashcard_cards')
        .select('deck_id')
        .in('deck_id', candidateDeckIds);
      if (cardsError) throw new SecurityError('Unable to verify theme flashcards', 500);
      playableDeckIds = [...new Set((cards || []).map((row) => String(row.deck_id)))];
    }

    themeActivities = {
      theme_id: noteThemeId,
      quiz: { question_count: (themeQuizResult.data || []).length },
      flashcards: { deck_count: playableDeckIds.length },
      recall: { question_count: (themeRecallResult.data || []).length }
    };
  }

  if (!relatedArticles.length) {
    let cursorId = note.unit_id;
    let themeId = null;
    let themeGroupId = null;
    const fallbackScope = await getRequestCurriculumScope(ctx);
    const fallbackUnitMap = new Map(
      (await getGroupUnits(fallbackScope?.active_group_id)).map((row) => [String(row.id), row])
    );

    for (let depth = 0; cursorId && depth < 6; depth += 1) {
      const curriculumNode = fallbackUnitMap.get(String(cursorId)) || null;
      if (!curriculumNode || !allowedUnitIds.includes(curriculumNode.id)) break;
      if (curriculumNode.node_type === 'theme') {
        themeId = curriculumNode.id;
        themeGroupId = curriculumNode.group_id;
        break;
      }
      cursorId = curriculumNode.parent_id;
    }

    if (themeId && themeGroupId) {
      const { data: descendants, error: descendantsError } = await supabase
        .rpc('get_curriculum_descendant_ids', { p_unit_id: themeId });
      if (descendantsError) throw new SecurityError('Unable to resolve related reading', 500);

      const themeUnitIds = [...new Set((descendants || [])
        .map((row) => row.unit_id)
        .filter((id) => allowedUnitIds.includes(id)))];
      if (!themeUnitIds.includes(themeId)) themeUnitIds.unshift(themeId);

      const { data: themeArticles, error: themeArticlesError } = await supabase
        .from('articles')
        .select('id, slug, title, excerpt, featured_image_url, author_name, read_time_minutes, status, is_premium, unit_id, published_at')
        .in('unit_id', themeUnitIds)
        .eq('status', 'published')
        .order('published_at', { ascending: false, nullsFirst: false })
        .limit(6);

      if (themeArticlesError) throw new SecurityError('Unable to load related reading', 500);

      for (const article of themeArticles || []) {
        try {
          await requireActionAccess(ctx, {
            actionKey: 'article_view',
            contentType: 'article',
            contentId: article.id,
            requiresPremium: article.is_premium === true,
            restrictionType: 'view'
          });
        } catch (error) {
          if (error?.authorization?.reason === 'premium_required') continue;
          throw error;
        }

        relatedArticles.push({
          id: article.id,
          slug: article.slug,
          title: article.title,
          excerpt: article.excerpt || '',
          featured_image_url: article.featured_image_url || null,
          author_name: article.author_name || null,
          read_time_minutes: article.read_time_minutes || null,
          reason: 'More reading from this curriculum theme',
          relevance_score: null,
          display_order: relatedArticles.length
        });
      }
    }
  }

  return res.status(200).json({
    inline_links: inlineLinks,
    related_links: relatedLinks,
    activities: {
      quiz: { question_count: validQuizIds.size },
      flashcards,
      recall: { question_count: validRecallIds.size }
    },
    related_articles: relatedArticles,
    theme_activities: themeActivities
  });
}

async function searchNotes(req, res, ctx) {
  const { q, limit = 10 } = req.query;

  if (!q || !q.trim()) {
    throw new SecurityError('Search query required', 400);
  }

  const allowedUnitIds = await getActiveUnitIds(ctx);
  if (!allowedUnitIds.length) return res.status(200).json([]);

  const maxResults = Math.min(parseInt(limit, 10) || 10, 50);

  const { data, error } = await supabase.rpc('search_notes', {
    p_query: q.trim(),
    p_unit_ids: allowedUnitIds,
    p_limit: maxResults
  });

  if (error) {
    console.error('[NOTES_ERROR][SEARCH_RPC_ERROR]', JSON.stringify({
      user_id: ctx.userId,
      query: q,
      error: error.message
    }));
    throw new SecurityError('Search failed', 500);
  }

  const accessibleResults = [];

  for (const result of data || []) {
    if (!result?.id) continue;

    try {
      await requireActionAccess(ctx, {
        actionKey: 'note_view',
        contentType: 'note',
        contentId: result.id,
        requiresPremium: false,
        restrictionType: 'view'
      });

      accessibleResults.push(result);
    } catch (error) {
      if (error?.authorization?.reason !== 'premium_required') throw error;
    }
  }

  return res.status(200).json(accessibleResults);
}
