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
const CATALOGUE_TABLES = Object.freeze({
  disciplines: { table: 'career_hub_disciplines', key: 'id', fields: ['slug', 'name', 'description', 'display_order', 'is_active'] },
  specialisations: { table: 'career_hub_specialisations', key: 'id', fields: ['discipline_id', 'slug', 'name', 'description', 'display_order', 'is_active'] },
  qualification_levels: { table: 'career_hub_qualification_levels', key: 'id', order: 'rank_order', fields: ['code', 'name', 'rank_order', 'is_active'] },
  qualification_categories: { table: 'career_hub_qualification_categories', key: 'id', fields: ['code', 'name', 'description', 'display_order', 'is_active'] },
  qualifications: { table: 'career_hub_qualifications', key: 'id', fields: ['discipline_id', 'qualification_level_id', 'qualification_category_id', 'name', 'awarding_body', 'country_code', 'description', 'display_order', 'is_active', 'requires_custom_title'] },
  credentials: { table: 'career_hub_professional_credentials', key: 'id', fields: ['discipline_id', 'code', 'name', 'issuing_authority', 'country_code', 'credential_kind', 'requires_verification', 'is_active', 'display_order'] },
  skill_categories: { table: 'career_hub_skill_categories', key: 'id', fields: ['code', 'name', 'display_order', 'is_active'] },
  skills: { table: 'career_hub_skills', key: 'id', fields: ['skill_category_id', 'discipline_id', 'code', 'name', 'description', 'is_active', 'display_order'] },
  employment_types: { table: 'career_hub_employment_types', key: 'id', fields: ['code', 'name', 'description', 'is_full_time', 'is_active', 'display_order'] },
  work_arrangements: { table: 'career_hub_work_arrangements', key: 'id', fields: ['code', 'name', 'description', 'is_active', 'display_order'] },
  compensation_periods: { table: 'career_hub_compensation_periods', key: 'id', fields: ['code', 'name', 'periods_per_year', 'is_active', 'display_order'] },
  currencies: { table: 'career_hub_currencies', key: 'code', order: 'code', fields: ['code', 'name', 'minor_unit', 'is_active'] },
  countries: { table: 'career_hub_countries', key: 'code', order: 'display_order', fields: ['code', 'name', 'display_order', 'is_active'] },
  organization_types: { table: 'career_hub_organization_types', key: 'code', fields: ['code', 'name', 'display_order', 'is_active'] },
  pay_bases: { table: 'career_hub_pay_bases', key: 'code', fields: ['code', 'name', 'display_order', 'is_active'] },
  compensation_bases: { table: 'career_hub_compensation_bases', key: 'code', fields: ['code', 'name', 'display_order', 'is_active'] },
  skill_proficiency_levels: { table: 'career_hub_skill_proficiency_levels', key: 'code', order: 'rank_order', fields: ['code', 'name', 'rank_order', 'is_active'] }
});



export async function handler(req, res, path, ctx) {
  requireAdmin(ctx);
  requireCareerHubPermission(ctx);

  if (req.method === 'GET' && path === 'catalogue') {
    await enforceLimit(req, ctx, 'career_hub_read');
    const entries = Object.entries(CATALOGUE_TABLES);
    const results = await Promise.all(entries.map(async ([key, config]) => {
      const { data, error } = await supabase.from(config.table).select('*').order(config.order || 'display_order', { ascending: true });
      return { key, data, error };
    }));
    const failed = results.filter(result => result.error);
    if (failed.length) {
      console.error('[CAREER_HUB_ADMIN_CATALOGUE]', JSON.stringify({ codes: failed.map(result => result.error.code || null) }));
      throw new SecurityError('Career Hub catalogues are temporarily unavailable.', 503);
    }
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(200).json(Object.fromEntries(results.map(result => [result.key, result.data || []])));
  }

  if (req.method === 'GET' && path === 'configuration') {
    await enforceLimit(req, ctx, 'career_hub_read');
    const [terms, faqs, faqItems, compensation, exchangeRates, matching] = await Promise.all([
      supabase.from('career_hub_service_policies').select('id,policy_key,version,title,policy_text,status,effective_from,effective_until,approved_at,created_at').order('version', { ascending: false }),
      supabase.from('career_hub_faq_versions').select('id,version,status,effective_from,effective_until,approved_at,created_at').order('version', { ascending: false }),
      supabase.from('career_hub_faq_items').select('*').order('display_order', { ascending: true }),
      supabase.from('career_hub_compensation_policies').select('id,policy_key,version,status,employment_type_id,qualification_level_id,benchmark_amount,currency_code,compensation_period_id,benchmark_scope,policy_statement,effective_from,effective_until,approved_at').order('created_at', { ascending: false }),
      supabase.from('career_hub_exchange_rates').select('id,base_currency_code,quote_currency_code,rate,rate_source,status,effective_from,effective_until,approved_at').order('effective_from', { ascending: false }).limit(100),
      supabase.from('career_hub_matching_policies').select('id,version,status,dimension_weights,effective_from,effective_until,approved_at').order('version', { ascending: false })
    ]);
    const failures = [terms, faqs, faqItems, compensation, exchangeRates, matching].filter(result => result.error);
    if (failures.length) {
      console.error('[CAREER_HUB_ADMIN_CONFIGURATION]', JSON.stringify({ codes: failures.map(result => result.error.code || null) }));
      throw new SecurityError('Career Hub configuration is temporarily unavailable.', 503);
    }
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(200).json({
      terms: terms.data || [],
      faq_versions: faqs.data || [],
      faq_items: faqItems.data || [],
      compensation_policies: compensation.data || [],
      exchange_rates: exchangeRates.data || [],
      matching_policies: matching.data || []
    });
  }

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

  if (req.method === 'POST' && path === 'save_catalogue_item') {
    await enforceLimit(req, ctx, 'career_hub_write');
    const body = await parseAndValidateBody(req);
    if (!isPlainObject(body) || !hasOnlyKeys(body, ['catalogue_key', 'item_id', 'data']) ||
      typeof body.catalogue_key !== 'string' || !CATALOGUE_TABLES[body.catalogue_key] ||
      (body.item_id !== undefined && body.item_id !== null && typeof body.item_id !== 'string') ||
      !isPlainObject(body.data)) {
      throw new SecurityError('Invalid catalogue update.', 400);
    }
    const config = CATALOGUE_TABLES[body.catalogue_key];
    if (!Object.keys(body.data).length || !hasOnlyKeys(body.data, config.fields)) {
      throw new SecurityError('Catalogue fields are invalid.', 400);
    }
    for (const [key, value] of Object.entries(body.data)) {
      if (['is_active', 'requires_custom_title', 'requires_verification', 'is_full_time'].includes(key) && typeof value !== 'boolean') {
        throw new SecurityError('Catalogue flags must be boolean.', 400);
      }
      if (['display_order', 'rank_order', 'minor_unit'].includes(key) && (!Number.isInteger(value) || value < 0)) {
        throw new SecurityError('Catalogue ordering values must be non-negative integers.', 400);
      }
    }
    let result;
    if (body.item_id) {
      result = await supabase.from(config.table)
        .update(body.data)
        .eq(config.key, body.item_id)
        .select(config.key)
        .maybeSingle();
    } else {
      result = await supabase.from(config.table)
        .insert(body.data)
        .select(config.key)
        .single();
    }
    if (result.error) {
      console.error('[CAREER_HUB_ADMIN_CATALOGUE_WRITE]', JSON.stringify({ key: body.catalogue_key, code: result.error.code || null }));
      if (result.error.code === '23505') throw new SecurityError('A catalogue entry with these details already exists.', 409);
      if (['22023', '23502', '23503', '23514', '22P02'].includes(result.error.code)) {
        throw new SecurityError('The catalogue entry is invalid. Review the submitted details.', 400);
      }
      throw new SecurityError('The catalogue entry could not be saved.', 503);
    }
    if (!result.data) throw new SecurityError('The catalogue entry could not be found.', 404);
    await auditLog({
      actorId: ctx.userId,
      actorRole: 'admin',
      action: 'career_hub_catalogue_item_saved',
      targetType: 'career_hub_catalogue',
      targetId: String(result.data[config.key]),
      ip: getClientIp(req),
      metadata: { service: 'career_hub', catalogue_key: body.catalogue_key, operation: body.item_id ? 'update' : 'insert' }
    });
    return res.status(200).json({ success: true, item_id: result.data[config.key] });
  }

  if (req.method === 'POST' && path === 'save_policy') {
    await enforceLimit(req, ctx, 'career_hub_write');
    const body = await parseAndValidateBody(req);
    if (!isPlainObject(body) || !hasOnlyKeys(body, ['policy_id', 'title', 'policy_text']) ||
      (body.policy_id !== undefined && body.policy_id !== null && !UUID_PATTERN.test(body.policy_id)) ||
      typeof body.title !== 'string' || typeof body.policy_text !== 'string') {
      throw new SecurityError('Invalid policy draft.', 400);
    }
    return res.status(200).json(await runAdminMutation(ctx, req, 'save_career_hub_service_policy', {
      p_actor_id: ctx.userId,
      p_policy_id: body.policy_id ?? null,
      p_title: body.title,
      p_policy_text: body.policy_text
    }, 'career_hub_policy_saved', 'career_hub_service_policy', body.policy_id ?? null));
  }

  if (req.method === 'POST' && path === 'activate_policy') {
    await enforceLimit(req, ctx, 'career_hub_write');
    const body = await parseAndValidateBody(req);
    if (!isPlainObject(body) || !hasOnlyKeys(body, ['policy_id']) || !UUID_PATTERN.test(body.policy_id)) {
      throw new SecurityError('Invalid policy reference.', 400);
    }
    return res.status(200).json(await runAdminMutation(ctx, req, 'activate_career_hub_service_policy', {
      p_actor_id: ctx.userId,
      p_policy_id: body.policy_id
    }, 'career_hub_policy_activated', 'career_hub_service_policy', body.policy_id));
  }

  if (req.method === 'POST' && path === 'create_faq_version') {
    await enforceLimit(req, ctx, 'career_hub_write');
    const body = await parseAndValidateBody(req);
    if (!isPlainObject(body) || Object.keys(body).length) throw new SecurityError('Invalid FAQ version request.', 400);
    return res.status(201).json(await runAdminMutation(ctx, req, 'create_career_hub_faq_version', {
      p_actor_id: ctx.userId
    }, 'career_hub_faq_version_created', 'career_hub_faq_version', null));
  }

  if (req.method === 'POST' && path === 'save_faq_item') {
    await enforceLimit(req, ctx, 'career_hub_write');
    const body = await parseAndValidateBody(req);
    if (!isPlainObject(body) || !hasOnlyKeys(body, ['faq_version_id', 'item_id', 'category', 'question', 'answer', 'display_order', 'is_active']) ||
      !UUID_PATTERN.test(body.faq_version_id) ||
      (body.item_id !== undefined && body.item_id !== null && !UUID_PATTERN.test(body.item_id)) ||
      typeof body.category !== 'string' || typeof body.question !== 'string' || typeof body.answer !== 'string' ||
      !Number.isInteger(body.display_order) || typeof body.is_active !== 'boolean') {
      throw new SecurityError('Invalid FAQ item.', 400);
    }
    return res.status(200).json(await runAdminMutation(ctx, req, 'save_career_hub_faq_item', {
      p_actor_id: ctx.userId,
      p_faq_version_id: body.faq_version_id,
      p_item_id: body.item_id ?? null,
      p_category: body.category,
      p_question: body.question,
      p_answer: body.answer,
      p_display_order: body.display_order,
      p_is_active: body.is_active
    }, 'career_hub_faq_item_saved', 'career_hub_faq_item', body.item_id ?? null));
  }

  if (req.method === 'POST' && path === 'activate_faq_version') {
    await enforceLimit(req, ctx, 'career_hub_write');
    const body = await parseAndValidateBody(req);
    if (!isPlainObject(body) || !hasOnlyKeys(body, ['faq_version_id']) || !UUID_PATTERN.test(body.faq_version_id)) {
      throw new SecurityError('Invalid FAQ version reference.', 400);
    }
    return res.status(200).json(await runAdminMutation(ctx, req, 'activate_career_hub_faq_version', {
      p_actor_id: ctx.userId,
      p_faq_version_id: body.faq_version_id
    }, 'career_hub_faq_version_activated', 'career_hub_faq_version', body.faq_version_id));
  }

  if (req.method === 'POST' && path === 'save_compensation_policy') {
    await enforceLimit(req, ctx, 'career_hub_write');
    const body = await parseAndValidateBody(req);
    if (!isPlainObject(body) || !hasOnlyKeys(body, ['policy']) || !isPlainObject(body.policy)) {
      throw new SecurityError('Invalid compensation policy draft.', 400);
    }
    return res.status(200).json(await runAdminMutation(ctx, req, 'save_career_hub_compensation_policy', {
      p_actor_id: ctx.userId,
      p_policy: body.policy
    }, 'career_hub_compensation_policy_saved', 'career_hub_compensation_policy', null));
  }

  if (req.method === 'POST' && path === 'activate_compensation_policy') {
    await enforceLimit(req, ctx, 'career_hub_write');
    const body = await parseAndValidateBody(req);
    if (!isPlainObject(body) || !hasOnlyKeys(body, ['policy_id']) || !UUID_PATTERN.test(body.policy_id)) {
      throw new SecurityError('Invalid compensation policy reference.', 400);
    }
    return res.status(200).json(await runAdminMutation(ctx, req, 'activate_career_hub_compensation_policy', {
      p_actor_id: ctx.userId,
      p_policy_id: body.policy_id
    }, 'career_hub_compensation_policy_activated', 'career_hub_compensation_policy', body.policy_id));
  }

  if (req.method === 'POST' && path === 'create_exchange_rate') {
    await enforceLimit(req, ctx, 'career_hub_write');
    const body = await parseAndValidateBody(req);
    if (!isPlainObject(body) || !hasOnlyKeys(body, ['base_currency_code', 'quote_currency_code', 'rate', 'rate_source', 'effective_from']) ||
      typeof body.base_currency_code !== 'string' || !/^[A-Za-z]{3}$/.test(body.base_currency_code) ||
      typeof body.quote_currency_code !== 'string' || !/^[A-Za-z]{3}$/.test(body.quote_currency_code) ||
      typeof body.rate !== 'number' || !Number.isFinite(body.rate) || body.rate <= 0 ||
      typeof body.rate_source !== 'string' ||
      (body.effective_from !== undefined && body.effective_from !== null && Number.isNaN(Date.parse(body.effective_from)))) {
      throw new SecurityError('Invalid exchange rate details.', 400);
    }
    return res.status(201).json(await runAdminMutation(ctx, req, 'create_career_hub_exchange_rate', {
      p_actor_id: ctx.userId,
      p_base_currency: body.base_currency_code.toUpperCase(),
      p_quote_currency: body.quote_currency_code.toUpperCase(),
      p_rate: body.rate,
      p_source: body.rate_source,
      p_effective_from: body.effective_from ?? null
    }, 'career_hub_exchange_rate_created', 'career_hub_exchange_rate', null));
  }

  if (req.method === 'POST' && path === 'activate_exchange_rate') {
    await enforceLimit(req, ctx, 'career_hub_write');
    const body = await parseAndValidateBody(req);
    if (!isPlainObject(body) || !hasOnlyKeys(body, ['exchange_rate_id']) || !UUID_PATTERN.test(body.exchange_rate_id)) {
      throw new SecurityError('Invalid exchange rate reference.', 400);
    }
    return res.status(200).json(await runAdminMutation(ctx, req, 'activate_career_hub_exchange_rate', {
      p_actor_id: ctx.userId,
      p_exchange_rate_id: body.exchange_rate_id
    }, 'career_hub_exchange_rate_activated', 'career_hub_exchange_rate', body.exchange_rate_id));
  }

  if (req.method === 'POST' && path === 'save_matching_policy') {
    await enforceLimit(req, ctx, 'career_hub_write');
    const body = await parseAndValidateBody(req);
    if (!isPlainObject(body) || !hasOnlyKeys(body, ['weights']) || !isPlainObject(body.weights)) {
      throw new SecurityError('Invalid matching policy.', 400);
    }
    return res.status(200).json(await runAdminMutation(ctx, req, 'save_career_hub_matching_policy', {
      p_actor_id: ctx.userId,
      p_weights: body.weights
    }, 'career_hub_matching_policy_saved', 'career_hub_matching_policy', null));
  }

  if (req.method === 'POST' && path === 'activate_matching_policy') {
    await enforceLimit(req, ctx, 'career_hub_write');
    const body = await parseAndValidateBody(req);
    if (!isPlainObject(body) || !hasOnlyKeys(body, ['policy_id']) || !UUID_PATTERN.test(body.policy_id)) {
      throw new SecurityError('Invalid matching policy reference.', 400);
    }
    return res.status(200).json(await runAdminMutation(ctx, req, 'activate_career_hub_matching_policy', {
      p_actor_id: ctx.userId,
      p_policy_id: body.policy_id
    }, 'career_hub_matching_policy_activated', 'career_hub_matching_policy', body.policy_id));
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
      p_scan_status: body.scan_status,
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

async function runAdminMutation(ctx, req, rpcName, args, action, targetType, targetId) {
  const { data, error } = await supabase.rpc(rpcName, args);
  if (error) handleWriteError(error);
  await auditLog({
    actorId: ctx.userId,
    actorRole: 'admin',
    action,
    targetType,
    targetId: targetId || data?.policy_id || data?.faq_version_id || data?.faq_item_id || data?.exchange_rate_id || data?.matching_policy_id || null,
    ip: getClientIp(req),
    metadata: { service: 'career_hub', operation: rpcName }
  });
  return data;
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
