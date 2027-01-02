import { supabase } from './core.js';
import { parseAndValidateBody, requireAuth, requireSuperAdmin, SecurityError } from './security-middleware.js';

const MIN_BODY_LENGTH = 40;
const MAX_BODY_LENGTH = 1500;
const MAX_INSTITUTION_LENGTH = 120;

export async function handler(req, res, path, ctx) {
  if (req.method === 'GET') {
    if (path === 'public') return getPublic(req, res);
    requireAuth(ctx);
    if (path === 'eligibility') return getEligibility(res, ctx);
    if (path === 'mine') return getMine(res, ctx);
    if (path === 'moderation_queue') {
      requireSuperAdmin(ctx);
      return getModerationQueue(req, res);
    }
    throw new SecurityError('Invalid testimonial action', 400);
  }

  if (req.method !== 'POST') throw new SecurityError('Method not allowed', 405);
  const body = await parseAndValidateBody(req);

  if (path === 'submit') {
    requireAuth(ctx);
    return submit(body, res, ctx);
  }
  if (path === 'withdraw') {
    requireAuth(ctx);
    return withdraw(body, res, ctx);
  }
  if (path === 'moderate') {
    requireAuth(ctx);
    requireSuperAdmin(ctx);
    return moderate(body, res, ctx);
  }
  throw new SecurityError('Invalid testimonial action', 400);
}

async function getEligibility(res, ctx) {
  const evidence = await getEligibilityEvidence(ctx.userId);
  return res.status(200).json({
    eligible: evidence.eligible,
    reasons: evidence.reasons,
    curriculum: evidence.curriculum,
    evidence: {
      completed_resources: evidence.completedResources,
      earned_xp: evidence.earnedXp
    }
  });
}

async function getEligibilityEvidence(userId) {
  const { data: profile, error: profileError } = await supabase
    .from('user_profiles')
    .select('user_id, account_status, is_active, learning_setup_completed, active_level_id, active_group_id, display_name, full_name, name, is_minor')
    .eq('user_id', userId)
    .maybeSingle();

  if (profileError) throw new SecurityError('Unable to verify learner profile', 500);
  const reasons = [];
  if (!profile) reasons.push('profile_missing');
  if (profile && profile.account_status !== 'active') reasons.push('account_not_active');
  if (profile && profile.is_active === false) reasons.push('account_inactive');
  if (profile && profile.learning_setup_completed !== true) reasons.push('learning_setup_incomplete');
  if (!profile?.active_level_id || !profile?.active_group_id) reasons.push('curriculum_not_selected');

  let level = null;
  let group = null;
  if (profile?.active_level_id && profile?.active_group_id) {
    const [levelResult, groupResult] = await Promise.all([
      supabase.from('curriculum_levels').select('id, display_name, group_label').eq('id', profile.active_level_id).maybeSingle(),
      supabase.from('curriculum_groups').select('id, name, level_id, is_active').eq('id', profile.active_group_id).maybeSingle()
    ]);
    if (levelResult.error || groupResult.error) throw new SecurityError('Unable to verify curriculum selection', 500);
    level = levelResult.data;
    group = groupResult.data;
    if (!level || !group || group.level_id !== level.id || group.is_active === false) reasons.push('curriculum_selection_invalid');
  }

  let completedResources = 0;
  let earnedXp = 0;
  if (profile?.active_group_id) {
    const [progressResult, xpResult] = await Promise.all([
      supabase.from('reading_progress')
        .select('note_id')
        .eq('user_id', userId)
        .eq('completed', true)
        .gte('scroll_percentage', 90)
        .gte('time_spent_seconds', 30),
      supabase.from('platform_xp_log')
        .select('amount')
        .eq('user_id', userId)
        .eq('group_id', profile.active_group_id)
        .gt('amount', 0)
    ]);
    if (progressResult.error || xpResult.error) throw new SecurityError('Unable to verify learning activity', 500);

    const noteIds = [...new Set((progressResult.data || []).map(row => row.note_id).filter(Boolean))];
    if (noteIds.length) {
      const { data: notes, error: notesError } = await supabase
        .from('notes')
        .select('id, unit_id')
        .in('id', noteIds)
        .eq('is_active', true);
      if (notesError) throw new SecurityError('Unable to verify completed resources', 500);
      const unitIds = [...new Set((notes || []).map(note => note.unit_id).filter(Boolean))];
      if (unitIds.length) {
        const { data: units, error: unitsError } = await supabase
          .from('curriculum_units')
          .select('id')
          .in('id', unitIds)
          .eq('group_id', profile.active_group_id)
          .eq('is_active', true);
        if (unitsError) throw new SecurityError('Unable to verify curriculum resources', 500);
        const validUnitIds = new Set((units || []).map(unit => unit.id));
        const validNoteIds = new Set((notes || []).filter(note => validUnitIds.has(note.unit_id)).map(note => note.id));
        completedResources = noteIds.filter(id => validNoteIds.has(id)).length;
      }
    }
    earnedXp = (xpResult.data || []).reduce((total, row) => total + Math.max(0, Number(row.amount) || 0), 0);
  }

  if (!completedResources) reasons.push('qualifying_resource_activity_required');
  if (earnedXp <= 0) reasons.push('earned_xp_required');

  let existing = null;
  if (profile?.active_level_id) {
    const { data, error } = await supabase
      .from('testimonials')
      .select('id, status')
      .eq('user_id', userId)
      .eq('level_id', profile.active_level_id)
      .is('withdrawn_at', null)
      .in('status', ['pending', 'approved'])
      .maybeSingle();
    if (error) throw new SecurityError('Unable to check previous testimonial', 500);
    existing = data;
    if (existing) reasons.push('testimonial_already_submitted_for_pathway');
  }

  return {
    eligible: reasons.length === 0,
    reasons,
    completedResources,
    earnedXp,
    curriculum: level && group ? {
      level_id: level.id,
      level_name: level.display_name,
      group_id: group.id,
      group_name: group.name,
      group_label: level.group_label
    } : null,
    profile
  };
}

async function submit(body, res, ctx) {
  if (ctx.restricted) throw new SecurityError('This account cannot submit a testimonial', 403);
  const text = String(body?.body || '').trim();
  const rating = body?.rating == null || body.rating === '' ? null : Number(body.rating);
  const institution = String(body?.institution_name || '').trim();
  const publicationConsent = body?.publication_consent === true;
  const displayNameConsent = body?.display_name_consent === true;
  const institutionConsent = body?.institution_consent === true;

  if (text.length < MIN_BODY_LENGTH || text.length > MAX_BODY_LENGTH) {
    throw new SecurityError(`Your testimonial must be between ${MIN_BODY_LENGTH} and ${MAX_BODY_LENGTH} characters`, 400);
  }
  if (rating !== null && (!Number.isInteger(rating) || rating < 1 || rating > 5)) {
    throw new SecurityError('Rating must be between 1 and 5', 400);
  }
  if (institution.length > MAX_INSTITUTION_LENGTH) throw new SecurityError('Institution name is too long', 400);
  if (institutionConsent && !institution) throw new SecurityError('An institution name is required for institution publication consent', 400);
  if (!publicationConsent) throw new SecurityError('Publication consent is required', 400);

  const evidence = await getEligibilityEvidence(ctx.userId);
  if (!evidence.eligible) {
    return res.status(403).json({ error: 'You are not yet eligible to submit a testimonial', reasons: evidence.reasons });
  }

  const profile = evidence.profile;
  const displayName = String(profile.display_name || profile.full_name || profile.name || '').trim();
  const now = new Date().toISOString();
  const payload = {
    user_id: ctx.userId,
    body: text,
    status: 'pending',
    category: 'student',
    display_location: 'homepage',
    rating,
    level_id: evidence.curriculum.level_id,
    group_id: evidence.curriculum.group_id,
    level_name_snapshot: evidence.curriculum.level_name,
    group_name_snapshot: evidence.curriculum.group_name,
    institution_name: institution || null,
    display_name_snapshot: displayName || null,
    publication_consent: true,
    display_name_consent: displayNameConsent,
    institution_consent: institutionConsent,
    consented_at: now,
    verified_at: now,
    verification_snapshot: {
      method: 'server_verified_learning_activity',
      completed_resources: evidence.completedResources,
      earned_xp: evidence.earnedXp,
      level_id: evidence.curriculum.level_id,
      group_id: evidence.curriculum.group_id
    },
    verified_purchase: false,
    featured: false,
    updated_at: now
  };

  const { data, error } = await supabase
    .from('testimonials')
    .insert(payload)
    .select('id, body, status, rating, level_name_snapshot, group_name_snapshot, created_at')
    .single();

  if (error) {
    if (error.code === '23505') throw new SecurityError('A testimonial already exists for this learning pathway', 409);
    console.error('[TESTIMONIAL][SUBMIT_FAILED]', { code: error.code || 'unknown' });
    throw new SecurityError('Unable to submit your testimonial', 500);
  }
  return res.status(201).json({ testimonial: data });
}

async function getMine(res, ctx) {
  const { data, error } = await supabase
    .from('testimonials')
    .select('id, body, status, rating, level_name_snapshot, group_name_snapshot, institution_name, created_at, updated_at, moderation_reason, withdrawn_at')
    .eq('user_id', ctx.userId)
    .order('created_at', { ascending: false });
  if (error) throw new SecurityError('Unable to load your testimonials', 500);
  return res.status(200).json({ testimonials: data || [] });
}

async function withdraw(body, res, ctx) {
  const id = String(body?.testimonial_id || '').trim();
  if (!id) throw new SecurityError('testimonial_id required', 400);
  const { data, error } = await supabase
    .from('testimonials')
    .update({ withdrawn_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq('id', id)
    .eq('user_id', ctx.userId)
    .is('withdrawn_at', null)
    .select('id, status, withdrawn_at')
    .maybeSingle();
  if (error) throw new SecurityError('Unable to withdraw testimonial', 500);
  if (!data) throw new SecurityError('Testimonial not found', 404);
  return res.status(200).json({ testimonial: data });
}

async function getModerationQueue(req, res) {
  const requestedLimit = Number.parseInt(req.query?.limit, 10);
  const limit = Number.isSafeInteger(requestedLimit) ? Math.max(1, Math.min(requestedLimit, 100)) : 50;
  const { data, error } = await supabase
    .from('testimonials')
    .select('id, user_id, body, rating, status, category, level_id, group_id, level_name_snapshot, group_name_snapshot, institution_name, display_name_snapshot, display_name_consent, institution_consent, publication_consent, verification_snapshot, created_at')
    .eq('status', 'pending')
    .is('withdrawn_at', null)
    .order('created_at', { ascending: true })
    .limit(limit);
  if (error) throw new SecurityError('Unable to load moderation queue', 500);
  return res.status(200).json({ testimonials: data || [] });
}

async function moderate(body, res, ctx) {
  const id = String(body?.testimonial_id || '').trim();
  const status = String(body?.status || '').trim();
  const reason = String(body?.reason || '').trim();
  if (!id || !['approved', 'rejected'].includes(status)) throw new SecurityError('Invalid moderation decision', 400);
  if (status === 'rejected' && reason.length < 5) throw new SecurityError('A moderation reason is required when rejecting a testimonial', 400);
  if (reason.length > 1000) throw new SecurityError('Moderation reason is too long', 400);

  const { data: existing, error: lookupError } = await supabase
    .from('testimonials')
    .select('id, status, withdrawn_at, publication_consent')
    .eq('id', id)
    .maybeSingle();
  if (lookupError || !existing || existing.withdrawn_at) throw new SecurityError('Testimonial not found', 404);
  if (existing.status !== 'pending') throw new SecurityError('Only pending testimonials can be moderated', 409);
  if (status === 'approved' && !existing.publication_consent) throw new SecurityError('Publication consent is missing', 409);

  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from('testimonials')
    .update({ status, reviewed_by: ctx.userId, reviewed_at: now, moderation_reason: reason || null, updated_at: now })
    .eq('id', id)
    .eq('status', 'pending')
    .select('id, status, reviewed_by, reviewed_at, moderation_reason')
    .maybeSingle();
  if (error) throw new SecurityError('Unable to save moderation decision', 500);
  if (!data) throw new SecurityError('Testimonial has already been moderated', 409);

  const { error: auditError } = await supabase.from('testimonial_moderation_events').insert({
    testimonial_id: id,
    moderator_id: ctx.userId,
    previous_status: existing.status,
    new_status: status,
    reason: reason || null,
    metadata: { source: 'testimonial_moderation_api' }
  });
  if (auditError) {
    console.error('[TESTIMONIAL][AUDIT_FAILED]', { code: auditError.code || 'unknown', testimonial_id: id });
    throw new SecurityError('Moderation was saved but its audit record failed; contact support before retrying', 500);
  }
  return res.status(200).json({ testimonial: data });
}

async function getPublic(req, res) {
  const levelId = String(req.query?.level_id || '').trim();
  if (!levelId) throw new SecurityError('level_id required', 400);
  const { data, error } = await supabase
    .from('testimonials')
    .select('id, body, rating, level_name_snapshot, group_name_snapshot, institution_name, institution_consent, display_name_snapshot, display_name_consent, featured, created_at')
    .eq('level_id', levelId)
    .eq('status', 'approved')
    .eq('publication_consent', true)
    .is('withdrawn_at', null)
    .order('featured', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(12);
  if (error) throw new SecurityError('Unable to load published testimonials', 500);
  res.setHeader('Cache-Control', 'public, s-maxage=120, stale-while-revalidate=300');
  return res.status(200).json({
    testimonials: (data || []).map(item => ({
      id: item.id,
      text: item.body,
      rating: item.rating,
      author: item.display_name_consent && item.display_name_snapshot ? item.display_name_snapshot : 'Verified Aliver learner',
      level: item.level_name_snapshot,
      group: item.group_name_snapshot,
      institution: item.institution_consent ? item.institution_name : null,
      featured: item.featured,
      created_at: item.created_at,
      verified: true
    }))
  });
}
