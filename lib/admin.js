/* lib/admin.js */
import crypto from 'crypto';
import {
  supabase,
  getUserProfileName,
  auditLog,
  generateTotpSecret,
  verifyTotp,
  totpProvisioningUri
} from './core.js';
import {
  parseAndValidateBody,
  requireAdmin,
  requireSuperAdmin,
  requireMfaEnrolled,
  requireAdminIdentity,
  SecurityError
} from './security-middleware.js';
import { createAdminSessionReferenceHash, hashAdminDeviceRecoveryCode } from './admin-session-reference.js';
import { sendAdminRecoveryCodes } from './admin-recovery-email.js';
import {
  createBulkNotifications,
  createNotification
} from './notifications.js';

const VALID_ASSIGNABLE_ROLES = ['content_manager', 'resource_manager', 'viewer'];
const VALID_RESTRICTION_TYPES = ['disabled', 'suspended', 'locked', 'remove'];
const PERMANENT_RESTRICTION_TYPES = new Set(['disabled']);
const AUTH_SETUP_EXEMPT_PATHS = new Set(['setup_mfa', 'confirm_mfa']);

export async function handler(req, res, path, ctx) {
  if (AUTH_SETUP_EXEMPT_PATHS.has(path)) {
    requireAdminIdentity(ctx);
    if (ctx.adminIdentity?.mfa_enabled) {
      throw new SecurityError('Authenticator verification is already enabled for this account', 403);
    }
  } else {
    requireAdmin(ctx);
    requireMfaEnrolled(ctx);
  }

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
    case 'stats':
      return getStats(req, res);
    case 'submissions':
      return getSubmissions(req, res);
    case 'messages':
      requireSuperAdmin(ctx);
      return getMessages(req, res);
    case 'get_admin_users':
      requireSuperAdmin(ctx);
      return getAdminUsers(req, res);
    case 'list_users':
      requireSuperAdmin(ctx);
      return listUsers(req, res);
    case 'list_teacher_applications':
      return listTeacherApplications(req, res);
    case 'get_teacher_status':
      return getTeacherStatus(req, res, ctx);
    case 'get_newsletter_subscribers':
      requireSuperAdmin(ctx);
      return getNewsletterSubscribers(req, res);
    case 'get_donations':
      requireSuperAdmin(ctx);
      return getDonations(req, res);
    case 'get_page_activity':
      requireSuperAdmin(ctx);
      return getPageActivity(req, res);
    case 'get_analytics_overview':
      requireSuperAdmin(ctx);
      return getAnalyticsOverview(req, res);
    case 'get_notification_stats':
      requireSuperAdmin(ctx);
      return getNotificationStats(req, res);
    case 'get_app_features':
      return getAppFeatures(req, res);
    case 'get_user_activity_trace':
      requireSuperAdmin(ctx);
      return getUserActivityTrace(req, res);
    case 'get_audit_log':
      requireSuperAdmin(ctx);
      return getAuditLog(req, res);
    case 'get_resources':
      requireSuperAdmin(ctx);
      return getResources(req, res);
    case 'trusted_devices':
      return getTrustedDevices(req, res, ctx);
    case 'get_resource_ratings':
      requireSuperAdmin(ctx);
      return getResourceRatings(req, res);
    case 'referral_payouts':
      requireSuperAdmin(ctx);
      return getReferralPayouts(req, res);
    default:
      throw new SecurityError('Invalid action', 400);
  }
}

async function handlePost(path, body, req, res, ctx) {
  switch (path) {
    case 'update_user_role':
      requireSuperAdmin(ctx);
      return updateUserRole(body, res, ctx);
    case 'update_user_lock':
      requireSuperAdmin(ctx);
      return updateUserLock(body, res, ctx);
    case 'update_user_restriction':
      requireSuperAdmin(ctx);
      return updateUserRestriction(body, res, ctx);
    case 'update_app_feature':
      requireSuperAdmin(ctx);
      return updateAppFeature(body, res, ctx);
    case 'delete_quiz_topic':
      requireSuperAdmin(ctx);
      return deleteQuizTopic(body, res, ctx);
    case 'send_notification':
      requireSuperAdmin(ctx);
      return sendBulkNotification(body, res, ctx);
    case 'setup_mfa':
      return setupMfa(body, res, ctx);
    case 'confirm_mfa':
      return confirmMfa(body, res, ctx);
    case 'disable_mfa':
      requireSuperAdmin(ctx);
      return disableMfa(body, res, ctx);
    case 'confirm_passkey':
      return confirmPasskey(body, res, ctx);
    case 'revoke_trusted_device':
      return revokeTrustedDevice(body, res, ctx);
    case 'issue_device_recovery_codes':
      return issueDeviceRecoveryCodes(body, res, ctx);
    case 'disable_passkey':
      requireSuperAdmin(ctx);
      return disablePasskey(body, res, ctx);
    case 'approve_teacher':
      requireSuperAdmin(ctx);
      return approveTeacher(body, res, ctx);
    case 'approve_resource':
      requireSuperAdmin(ctx);
      return reviewResourceSubmission(body, res, ctx);
    case 'reject_teacher':
      requireSuperAdmin(ctx);
      return rejectTeacher(body, res, ctx);
    case 'review_referral_payout':
      requireSuperAdmin(ctx);
      return reviewReferralPayout(body, res, ctx);
    default:
      throw new SecurityError('Invalid action', 400);
  }
}


async function getReferralPayouts(req, res) {
  const status = String(req.query?.status || '').trim();
  let query = supabase.from('referral_payout_requests').select('id,user_id,amount,currency,payout_method,payout_details,status,reviewed_by,reviewed_at,paid_at,admin_note,created_at').order('created_at',{ascending:false}).limit(500);
  if (['requested','under_review','approved','paid','rejected','cancelled'].includes(status)) query=query.eq('status',status);
  const {data,error}=await query;
  if(error) throw new SecurityError('Unable to load referral payout requests',500);
  return res.status(200).json(data||[]);
}

async function reviewReferralPayout(body,res,ctx) {
  const payoutId=String(body.payout_id||'').trim();
  const action=String(body.action||'').trim().toLowerCase();
  const note=String(body.admin_note||'').trim().slice(0,1000);
  if(!/^[0-9a-f-]{36}$/i.test(payoutId)) throw new SecurityError('Invalid payout request',400);
  if(!['under_review','approve','reject','paid'].includes(action)) throw new SecurityError('Invalid payout action',400);
  const {data,error}=await supabase.rpc('review_referral_payout',{p_payout_id:payoutId,p_action:action,p_admin_id:ctx.userId,p_admin_note:note||null});
  if(error) throw new SecurityError(error.message||'Unable to update payout request',400);
  await auditLog({actorId:ctx.userId,action:'referral_payout_'+action,targetType:'referral_payout',targetId:payoutId,metadata:{admin_note:note}});
  return res.status(200).json({success:true,payout:data});
}

async function getTrustedDevices(req, res, ctx) {
  const { data, error } = await supabase
    .from('admin_trusted_devices')
    .select('id, approved_at, last_seen_at, expires_at, revoked_at')
    .eq('admin_user_id', ctx.userId)
    .order('approved_at', { ascending: false });

  if (error) throw new SecurityError('Unable to load trusted devices', 500);

  return res.status(200).json((data || []).map((device) => ({
    id: device.id,
    approved_at: device.approved_at,
    last_seen_at: device.last_seen_at,
    expires_at: device.expires_at,
    revoked_at: device.revoked_at,
    active: !device.revoked_at && new Date(device.expires_at).getTime() > Date.now()
  })));
}

async function issueDeviceRecoveryCodes(body, res, ctx) {
  const mfaCode = String(body.mfa_code || '').trim();
  if (!/^\d{6}$/.test(mfaCode)) throw new SecurityError('A valid authenticator code is required', 400);

  const [{ data: admin, error: adminError }, { data: authData, error: authError }] = await Promise.all([
    supabase.from('admin_master').select('mfa_secret, mfa_enabled').eq('admin_id', ctx.userId).maybeSingle(),
    supabase.auth.admin.getUserById(ctx.userId)
  ]);

  if (adminError || authError || !authData?.user?.email || !authData.user.updated_at) {
    throw new SecurityError('Unable to verify administrator identity', 503);
  }
  if (!admin?.mfa_enabled || !admin.mfa_secret || !verifyTotp(admin.mfa_secret, mfaCode)) {
    throw new SecurityError('Authenticator verification failed', 401);
  }

  const email = String(authData.user.email).trim().toLowerCase();
  const pepper = process.env.ADMIN_RECOVERY_CODE_PEPPER;
  if (!pepper || pepper.length < 32) {
    throw new SecurityError('Administrator recovery delivery is not configured', 503);
  }

  const codes = Array.from({ length: 8 }, () => {
    const value = BigInt('0x' + crypto.randomBytes(24).toString('hex')) % (10n ** 48n);
    return value.toString().padStart(48, '0');
  });

  const codeHashes = codes.map((code) => hashAdminDeviceRecoveryCode({
    email,
    userId: ctx.userId,
    passwordUpdatedAt: authData.user.updated_at,
    code
  }));

  const expiresAt = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
  const { error: replaceError } = await supabase.rpc('replace_admin_device_recovery_codes', {
    p_admin_user_id: ctx.userId,
    p_email_normalized: email,
    p_password_updated_at: authData.user.updated_at,
    p_code_hashes: codeHashes,
    p_expires_at: expiresAt
  });

  if (replaceError) {
    console.error('[ADMIN_RECOVERY_CODES_REPLACE_ERROR]', replaceError.message);
    throw new SecurityError('Unable to generate administrator recovery codes', 503);
  }

  try {
    await sendAdminRecoveryCodes(email, codes);
  } catch (error) {
    await supabase
      .from('admin_device_recovery_codes')
      .update({ revoked_at: new Date().toISOString() })
      .eq('admin_user_id', ctx.userId)
      .in('code_hash', codeHashes)
      .is('revoked_at', null);
    console.error('[ADMIN_RECOVERY_EMAIL_ERROR]', error?.message || 'Delivery failed');
    throw new SecurityError('Recovery codes could not be emailed. Generate a new set after checking email delivery settings.', 503);
  }

  await auditLog({
    actorId: ctx.userId,
    actorRole: ctx.adminIdentity?.admin_role || ctx.adminData?.admin_role,
    action: 'admin_device_recovery_codes_issued',
    targetType: 'admin',
    targetId: ctx.userId,
    metadata: { code_count: codes.length, expires_at: expiresAt }
  });

  return res.status(200).json({ success: true, delivery: 'email', code_count: codes.length });
}

async function revokeTrustedDevice(body, res, ctx) {
  const deviceId = String(body.device_id || '').trim();
  if (!/^[0-9a-f-]{36}$/i.test(deviceId)) {
    throw new SecurityError('A valid trusted device identifier is required', 400);
  }

  const { data: device, error: lookupError } = await supabase
    .from('admin_trusted_devices')
    .select('id, revoked_at')
    .eq('id', deviceId)
    .eq('admin_user_id', ctx.userId)
    .maybeSingle();

  if (lookupError || !device) throw new SecurityError('Trusted device not found', 404);
  if (device.revoked_at) return res.status(200).json({ success: true });

  const { error } = await supabase
    .from('admin_trusted_devices')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', deviceId)
    .eq('admin_user_id', ctx.userId)
    .is('revoked_at', null);

  if (error) throw new SecurityError('Unable to revoke trusted device', 500);

  await auditLog({
    actorId: ctx.userId,
    actorRole: ctx.adminIdentity?.admin_role || ctx.adminData?.admin_role,
    action: 'admin_trusted_device_revoked',
    targetType: 'admin_trusted_device',
    targetId: deviceId
  });

  return res.status(200).json({ success: true });
}

async function getStats(req, res) {
  const [
    { count: notes },
    { count: pdfs },
    { count: pendingSubmissions },
    { count: messages },
    { count: pendingTeachers }
  ] = await Promise.all([
    supabase.from('notes').select('id', { count: 'exact', head: true }).eq('is_active', true),
    supabase.from('pdf_resources').select('id', { count: 'exact', head: true }).eq('is_active', true),
    supabase.from('resource_submissions').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    supabase.from('contact_messages').select('id', { count: 'exact', head: true }),
    supabase.from('user_profiles').select('user_id', { count: 'exact', head: true }).eq('is_approved_teacher', false).eq('role', 'teacher')
  ]);

  return res.status(200).json({
    resources: (notes || 0) + (pdfs || 0),
    pendingSubmissions,
    messages,
    pendingTeachers
  });
}

async function getResources(req, res) {
  const [{ data: notes }, { data: pdfs }] = await Promise.all([
    supabase.from('notes')
      .select('id, title, author, category, tag, section_type, unit_id, is_premium, is_active, download_count, created_at, updated_at')
      .eq('is_active', true).order('created_at', { ascending: false }).limit(500),
    supabase.from('pdf_resources')
      .select('id, title, author, unit_id, is_premium, is_active, download_count, created_at, updated_at')
      .eq('is_active', true).order('created_at', { ascending: false }).limit(500)
  ]);
  return res.status(200).json([
    ...(notes || []).map((note) => ({ ...note, resource_type: 'note' })),
    ...(pdfs || []).map((pdf) => ({ ...pdf, resource_type: 'pdf' }))
  ]);
}

async function getResourceRatings(req, res) {
  const { data, error } = await supabase.from('content_ratings').select('content_type, content_id, rating');
  if (error) throw new SecurityError('Failed to fetch resource ratings', 500);
  const result = {};
  for (const row of data || []) {
    const key = String(row.content_id);
    if (!result[key]) result[key] = { total: 0, sum: 0, count: 0, avg: 0 };
    result[key].total += 1;
    result[key].sum += Number(row.rating) || 0;
    result[key].count += 1;
  }
  for (const key of Object.keys(result)) result[key].avg = result[key].count ? result[key].sum / result[key].count : 0;
  return res.status(200).json(result);
}

async function getSubmissions(req, res) {
  const { data } = await supabase
    .from('resource_submissions')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(50);

  return res.status(200).json(data || []);
}

async function getMessages(req, res) {
  const { data } = await supabase
    .from('contact_messages')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(50);

  return res.status(200).json({ messages: data || [] });
}

async function getAdminUsers(req, res) {
  const { data } = await supabase
    .from('admin_master')
    .select('admin_id, admin_email, admin_role, permissions, is_active, is_locked, last_login, mfa_enabled, passkey_enabled');

  return res.status(200).json(data || []);
}

async function listUsers(req, res) {
  let allUsers = [];
  let page = 1;

  while (true) {
    const { data } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
    const batch = data?.users || [];

    allUsers = allUsers.concat(batch);

    if (batch.length < 1000) break;

    page += 1;
  }

  const userIds = allUsers.map((user) => user.id);

  const [{ data: admins }, { data: restrictions }, { data: profiles }] = await Promise.all([
    supabase.from('admin_master').select('admin_id, admin_role').in('admin_id', userIds),
    supabase.from('user_restrictions').select('user_id, restriction_type, expires_at').in('user_id', userIds),
    supabase.from('user_profiles').select('*').in('user_id', userIds)
  ]);

  const adminMap = new Map((admins || []).map((admin) => [admin.admin_id, admin]));
  const restrictionMap = new Map((restrictions || []).map((restriction) => [restriction.user_id, restriction]));
  const profileMap = new Map((profiles || []).map((profile) => [profile.user_id, profile]));

  const list = allUsers.map((user) => {
    const restriction = restrictionMap.get(user.id);
    const profile = profileMap.get(user.id) || {};

    return {
      id: user.id,
      email: user.email || '—',
      created_at: user.created_at,
      is_admin: adminMap.has(user.id),
      admin_role: adminMap.get(user.id)?.admin_role || null,
      role: profile.role || 'student',
      track: profile.track || null,
      class_name: profile.class_name || null,
      is_approved_teacher: profile.is_approved_teacher || false,
      approved_track: profile.approved_track || null,
      restriction_type: restriction?.restriction_type || null,
      restriction_expires_at: restriction?.expires_at || null
    };
  });

  return res.status(200).json({
    list,
    total: list.length
  });
}

async function listTeacherApplications(req, res) {
  const { data } = await supabase
    .from('user_profiles')
    .select('*')
    .eq('role', 'teacher')
    .order('updated_at', { ascending: false });

  const applications = await Promise.all(
    (data || []).map(async (profile) => {
      const name = await getUserProfileName(profile.user_id);

      return {
        ...profile,
        display_name: name
      };
    })
  );

  return res.status(200).json({ applications });
}

async function getTeacherStatus(req, res, ctx) {
  const { data } = await supabase
    .from('user_profiles')
    .select('role, is_approved_teacher, approved_track')
    .eq('user_id', ctx.userId)
    .maybeSingle();

  if (!data || data.role !== 'teacher') {
    return res.status(200).json({ is_teacher: false });
  }

  return res.status(200).json({
    is_teacher: true,
    is_approved: data.is_approved_teacher,
    approved_track: data.approved_track
  });
}

async function getNewsletterSubscribers(req, res) {
  const { data, error } = await supabase
    .from('newsletter_subscribers')
    .select('email, status, subscribed_at, unsubscribed_at, user_id')
    .order('subscribed_at', { ascending: false })
    .limit(1000);

  if (error) throw error;

  return res.status(200).json(data || []);
}
async function getDonations(req, res) {
  const { data } = await supabase
    .from('momo_donations')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(50);

  return res.status(200).json(data || []);
}

async function getPageActivity(req, res) {
  const { data } = await supabase
    .from('page_activity')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100);

  return res.status(200).json(data || []);
}


async function readAnalyticsRows(table, columns, since, maxRows) {
  const rows = [];
  const pageSize = 1000;
  for (let offset = 0; offset < maxRows; offset += pageSize) {
    const end = Math.min(offset + pageSize, maxRows) - 1;
    let query = supabase
      .from(table)
      .select(columns);
    if (since) query = query.gte('created_at', since);
    const { data, error } = await query
      .order('created_at', { ascending: false })
      .range(offset, end);
    if (error) throw new SecurityError('Analytics source unavailable: ' + table, 503);
    rows.push(...(data || []));
    if (!data || data.length < pageSize) break;
  }
  return { rows, truncated: rows.length >= maxRows };
}

function analyticsDateKey(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
}

function analyticsCurrency(payment) {
  const metadata = payment.metadata && typeof payment.metadata === 'object' ? payment.metadata : {};
  const currency = metadata.price_currency || metadata.currency || metadata.payment_currency;
  return String(currency || 'Unspecified').trim().toUpperCase();
}

function analyticsAmount(value) {
  const amount = Number(String(value ?? '').replace(/,/g, ''));
  return Number.isFinite(amount) && amount >= 0 ? amount : 0;
}

function analyticsGroup(rows, keyOf, valueOf) {
  const groups = new Map();
  rows.forEach((row) => {
    const key = keyOf(row) || 'Unspecified';
    const current = groups.get(key) || { label: key, value: 0, count: 0 };
    current.value += valueOf ? valueOf(row) : 1;
    current.count += 1;
    groups.set(key, current);
  });
  return Array.from(groups.values()).sort((a, b) => b.value - a.value);
}

function analyticsMedian(values) {
  if (!values.length) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function pageImprovementSuggestion(page) {
  const path = String(page || '').toLowerCase();
  if (/resource|note|lesson|course|curriculum|flashcard|quiz|recall|paper/.test(path)) {
    return 'Add a clear “Continue learning” action, link this page from its parent topic and related lessons, and surface its content in resource search.';
  }
  if (/about|contact|faq|help|support/.test(path)) {
    return 'Improve discoverability with a visible header or footer link, a concise page summary, and a relevant next-step action.';
  }
  if (/premium|pricing|billing|donat|payment/.test(path)) {
    return 'Clarify the value proposition, show the next action above the fold, and add contextual links from relevant learning pages.';
  }
  return 'Review the page title and search snippet, add contextual internal links from high-traffic pages, and make the primary call to action immediately visible.';
}

async function getAnalyticsOverview(req, res) {
  const requestedDays = Number(req.query?.days);
  const days = Number.isFinite(requestedDays) ? Math.min(365, Math.max(7, Math.floor(requestedDays))) : 30;
  const now = new Date();
  const since = new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString();

  const [pageResult, paymentResult, subscriptionResult, planResult, escrowResult, referralResult, rewardResult, payoutResult] = await Promise.all([
    readAnalyticsRows('page_activity', 'id, page, user_id, ip_address, created_at', since, 25000),
    readAnalyticsRows('momo_donations', 'amount, status, payment_type, payment_method, provider, metadata, created_at', since, 15000),
    readAnalyticsRows('user_subscriptions', 'status, plan_id, starts_at, expires_at, created_at', null, 10000),
    supabase.from('subscription_plans').select('id, name, slug, price_amount, currency, is_active').order('display_order', { ascending: true }),
    readAnalyticsRows('escrow_transactions', 'amount, currency, status, created_at', since, 10000),
    readAnalyticsRows('user_referrals', 'status, created_at, rewarded_at, xp_awarded', since, 10000),
    readAnalyticsRows('referral_reward_ledger', 'amount, currency, status, reward_type, created_at', since, 10000),
    readAnalyticsRows('referral_payout_requests', 'amount, currency, status, payout_method, created_at, paid_at', since, 10000)
  ]);

  if (planResult.error) throw new SecurityError('Subscription plan analytics unavailable', 503);

  const pageRows = pageResult.rows;
  const paymentRows = paymentResult.rows;
  const subscriptionRows = subscriptionResult.rows;
  const escrowRows = escrowResult.rows;
  const referralRows = referralResult.rows;
  const rewardRows = rewardResult.rows;
  const payoutRows = payoutResult.rows;
  const plans = planResult.data || [];

  const dailyTrafficMap = new Map();
  const pageMap = new Map();
  pageRows.forEach((row) => {
    const date = analyticsDateKey(row.created_at);
    if (date) {
      const day = dailyTrafficMap.get(date) || { date, views: 0, visitors: new Set() };
      day.views += 1;
      day.visitors.add(row.user_id || row.ip_address || ('anonymous:' + row.id));
      dailyTrafficMap.set(date, day);
    }
    const path = String(row.page || 'Unknown page').trim().slice(0, 500) || 'Unknown page';
    const page = pageMap.get(path) || { page: path, views: 0, visitors: new Set(), lastSeen: null };
    page.views += 1;
    page.visitors.add(row.user_id || row.ip_address || ('anonymous:' + row.id));
    if (!page.lastSeen || new Date(row.created_at) > new Date(page.lastSeen)) page.lastSeen = row.created_at;
    pageMap.set(path, page);
  });

  const trafficDays = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date(now.getTime() - offset * 86400000).toISOString().slice(0, 10);
    const item = dailyTrafficMap.get(date);
    trafficDays.push({ date, views: item?.views || 0, visitors: item?.visitors.size || 0 });
  }

  const pages = Array.from(pageMap.values())
    .map((page) => ({ page: page.page, views: page.views, visitors: page.visitors.size, lastSeen: page.lastSeen }))
    .sort((a, b) => b.views - a.views);
  const pageMedian = analyticsMedian(pages.map((page) => page.views));
  const lowTrafficThreshold = Math.max(2, Math.floor(pageMedian * 0.3));
  const recommendations = pages
    .filter((page) => pages.length >= 3 && pageRows.length >= 30 && page.views <= lowTrafficThreshold)
    .map((page) => ({
      page: page.page,
      views: page.views,
      visitors: page.visitors,
      benchmarkViews: Math.round(pageMedian),
      relativeToMedian: pageMedian ? Math.round((page.views / pageMedian) * 100) : 0,
      priority: page.views <= Math.max(1, Math.floor(pageMedian * 0.15)) ? 'high' : 'review',
      reason: 'This page is receiving materially fewer visits than the median page in the selected period.',
      suggestedImprovement: pageImprovementSuggestion(page.page)
    }))
    .sort((a, b) => a.views - b.views);

  const paidStatuses = new Set(['completed', 'success']);
  const paidPayments = paymentRows.filter((row) => paidStatuses.has(String(row.status || '').toLowerCase()));
  const dailyRevenueMap = new Map();
  const revenueByCurrencyMap = new Map();
  paidPayments.forEach((payment) => {
    const currency = analyticsCurrency(payment);
    const amount = analyticsAmount(payment.amount);
    const date = analyticsDateKey(payment.created_at);
    const revenue = revenueByCurrencyMap.get(currency) || { currency, amount: 0, transactions: 0 };
    revenue.amount += amount;
    revenue.transactions += 1;
    revenueByCurrencyMap.set(currency, revenue);
    if (date) {
      const key = date + '|' + currency;
      const daily = dailyRevenueMap.get(key) || { date, currency, amount: 0, transactions: 0 };
      daily.amount += amount;
      daily.transactions += 1;
      dailyRevenueMap.set(key, daily);
    }
  });

  const paymentStatuses = analyticsGroup(paymentRows, (row) => String(row.status || 'Unspecified').toLowerCase());
  const paymentMethods = analyticsGroup(paymentRows, (row) => row.payment_method || 'Unspecified');
  const paymentProviders = analyticsGroup(paymentRows, (row) => row.provider || 'Unspecified');
  const paymentTypes = analyticsGroup(paymentRows, (row) => row.payment_type || 'Unspecified');
  const totalPaidAmount = Array.from(revenueByCurrencyMap.values());
  const paymentSummary = {
    transactions: paymentRows.length,
    paidTransactions: paidPayments.length,
    pendingTransactions: paymentRows.filter((row) => String(row.status || '').toLowerCase() === 'pending').length,
    failedTransactions: paymentRows.filter((row) => ['failed', 'expired', 'cancelled'].includes(String(row.status || '').toLowerCase())).length,
    paidRevenue: totalPaidAmount.sort((a, b) => a.currency.localeCompare(b.currency)),
    statuses: paymentStatuses,
    methods: paymentMethods,
    providers: paymentProviders,
    types: paymentTypes,
    dailyRevenue: Array.from(dailyRevenueMap.values()).sort((a, b) => a.date.localeCompare(b.date))
  };

  const planById = new Map(plans.map((plan) => [plan.id, plan]));
  const subscriptionStatusMap = new Map();
  const subscriptionPlanMap = new Map();
  let activeSubscriptions = 0;
  subscriptionRows.forEach((subscription) => {
    const status = String(subscription.status || 'unspecified').toLowerCase();
    const isCurrent = status === 'active'
      && (!subscription.starts_at || new Date(subscription.starts_at) <= now)
      && (!subscription.expires_at || new Date(subscription.expires_at) > now);
    if (isCurrent) activeSubscriptions += 1;
    const currentStatus = isCurrent ? 'active' : (status === 'active' && subscription.expires_at && new Date(subscription.expires_at) <= now ? 'expired' : status);
    subscriptionStatusMap.set(currentStatus, (subscriptionStatusMap.get(currentStatus) || 0) + 1);
    const plan = planById.get(subscription.plan_id);
    const planName = plan?.name || 'Unknown plan';
    subscriptionPlanMap.set(planName, (subscriptionPlanMap.get(planName) || 0) + 1);
  });


  const referralDailyMap = new Map();
  referralRows.forEach((row) => {
    const date = analyticsDateKey(row.created_at);
    if (date) referralDailyMap.set(date, (referralDailyMap.get(date) || 0) + 1);
  });
  const referralDaily = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date(now.getTime() - offset * 86400000).toISOString().slice(0, 10);
    referralDaily.push({ date, referrals: referralDailyMap.get(date) || 0 });
  }
  const rewardStatuses = analyticsGroup(rewardRows, (row) => String(row.status || 'unspecified').toLowerCase());
  const rewardTypes = analyticsGroup(rewardRows, (row) => row.reward_type || 'unspecified');
  const rewardCurrencyMap = new Map();
  rewardRows.forEach((row) => {
    const currency = String(row.currency || 'Unspecified').toUpperCase();
    const item = rewardCurrencyMap.get(currency) || { currency, amount: 0, entries: 0 };
    item.amount += analyticsAmount(row.amount);
    item.entries += 1;
    rewardCurrencyMap.set(currency, item);
  });
  const payoutStatuses = analyticsGroup(payoutRows, (row) => String(row.status || 'unspecified').toLowerCase());
  const paidPayoutRows = payoutRows.filter((row) => ['paid', 'completed', 'success'].includes(String(row.status || '').toLowerCase()));
  const paidPayoutCurrencyMap = new Map();
  paidPayoutRows.forEach((row) => {
    const currency = String(row.currency || 'Unspecified').toUpperCase();
    const item = paidPayoutCurrencyMap.get(currency) || { currency, amount: 0, payouts: 0 };
    item.amount += analyticsAmount(row.amount);
    item.payouts += 1;
    paidPayoutCurrencyMap.set(currency, item);
  });
  const referralSummary = {
    total: referralRows.length,
    rewarded: referralRows.filter((row) => Boolean(row.rewarded_at)).length,
    statuses: analyticsGroup(referralRows, (row) => String(row.status || 'unspecified').toLowerCase()),
    daily: referralDaily,
    rewardEntries: rewardRows.length,
    rewardStatuses,
    rewardTypes,
    rewardsByCurrency: Array.from(rewardCurrencyMap.values()).sort((a, b) => a.currency.localeCompare(b.currency)),
    payoutRequests: payoutRows.length,
    payoutStatuses,
    paidPayouts: paidPayoutRows.length,
    paidPayoutsByCurrency: Array.from(paidPayoutCurrencyMap.values()).sort((a, b) => a.currency.localeCompare(b.currency))
  };

  const escrowStatusMap = new Map();
  const escrowCurrencyMap = new Map();
  escrowRows.forEach((row) => {
    const status = String(row.status || 'unspecified').toLowerCase();
    escrowStatusMap.set(status, (escrowStatusMap.get(status) || 0) + 1);
    const currency = String(row.currency || 'Unspecified').toUpperCase();
    const item = escrowCurrencyMap.get(currency) || { currency, amount: 0, transactions: 0 };
    item.amount += analyticsAmount(row.amount);
    item.transactions += 1;
    escrowCurrencyMap.set(currency, item);
  });

  return res.status(200).json({
    meta: {
      days,
      from: since,
      to: now.toISOString(),
      generatedAt: now.toISOString(),
      pageRows: pageRows.length,
      paymentRows: paymentRows.length,
      subscriptionRows: subscriptionRows.length,
      escrowRows: escrowRows.length,
      referralRows: referralRows.length,
      rewardRows: rewardRows.length,
      payoutRows: payoutRows.length,
      truncated: pageResult.truncated || paymentResult.truncated || subscriptionResult.truncated || escrowResult.truncated || referralResult.truncated || rewardResult.truncated || payoutResult.truncated
    },
    traffic: {
      totalViews: pageRows.length,
      uniquePages: pages.length,
      uniqueVisitors: new Set(pageRows.map((row) => row.user_id || row.ip_address || ('anonymous:' + row.id))).size,
      medianViewsPerPage: Math.round(pageMedian),
      daily: trafficDays,
      pages
    },
    recommendations,
    payments: paymentSummary,
    referrals: referralSummary,
    subscriptions: {
      total: subscriptionRows.length,
      active: activeSubscriptions,
      statuses: Array.from(subscriptionStatusMap, ([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value),
      plans: Array.from(subscriptionPlanMap, ([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value)
    },
    escrow: {
      transactions: escrowRows.length,
      statuses: Array.from(escrowStatusMap, ([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value),
      byCurrency: Array.from(escrowCurrencyMap.values()).sort((a, b) => a.currency.localeCompare(b.currency))
    }
  });
}

async function getNotificationStats(req, res) {
  const [{ count: total }, { count: unread }] = await Promise.all([
    supabase.from('notifications').select('id', { count: 'exact', head: true }),
    supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('is_read', false).eq('is_dismissed', false)
  ]);

  return res.status(200).json({
    total_notifications: total,
    unread_notifications: unread
  });
}

async function getAppFeatures(req, res) {
  const { page_id } = req.query;

  let query = supabase
    .from('app_features')
    .select('*')
    .order('display_order', { ascending: true });

  if (page_id && page_id !== 'all') {
    query = query.eq('page_id', page_id);
  }

  const { data, error } = await query;

  if (error) throw new SecurityError('Failed to fetch features', 500);

  return res.status(200).json(data || []);
}

async function getUserActivityTrace(req, res) {
  const [{ data: pageActivity }, { data: userEvents }, { data: securityLogs }] = await Promise.all([
    supabase.from('page_activity').select('*').order('created_at', { ascending: false }).limit(500),
    supabase.from('user_analytics').select('*').order('created_at', { ascending: false }).limit(500),
    supabase.from('quiz_security_logs').select('*').order('created_at', { ascending: false }).limit(500)
  ]);

  const records = [];

  for (const activity of pageActivity || []) {
    records.push({
      user_id: activity.user_id,
      type: 'page_view',
      detail: activity.page,
      metadata: activity.metadata || {},
      ip_address: activity.ip_address || null,
      created_at: activity.created_at
    });
  }

  for (const event of userEvents || []) {
    records.push({
      user_id: event.user_id,
      type: event.event_name,
      detail: event.event_name,
      metadata: event.event_data || {},
      created_at: event.created_at
    });
  }

  for (const log of securityLogs || []) {
    records.push({
      user_id: log.user_id,
      type: `security:${log.event_type}`,
      detail: log.event_type,
      metadata: log.details || {},
      created_at: log.created_at
    });
  }

  const groups = new Map();

  for (const record of records) {
    const key = record.user_id || 'anonymous';
    const existing = groups.get(key) || [];
    existing.push(record);
    groups.set(key, existing);
  }

  const users = [];

  for (const [key, events] of groups.entries()) {
    const sorted = events.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    const displayName = sorted[0]?.user_id ? await getUserProfileName(sorted[0].user_id) : null;

    users.push({
      key,
      user_id: sorted[0]?.user_id || null,
      display_name: displayName,
      total_events: sorted.length,
      first_seen: sorted[sorted.length - 1]?.created_at || null,
      last_seen: sorted[0]?.created_at || null,
      events: sorted
    });
  }

  users.sort((a, b) => new Date(b.last_seen) - new Date(a.last_seen));

  return res.status(200).json({ users });
}

async function getAuditLog(req, res) {
  const { data } = await supabase
    .from('audit_log')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200);

  return res.status(200).json(data || []);
}

function resolveActorAdminId(ctx) {
  return ctx.adminData?.admin_id || ctx.adminData?.id || ctx.userId;
}

async function updateUserRole(body, res, ctx) {
  const { userId, role } = body;

  if (!userId || !role) throw new SecurityError('userId and role required', 400);
  if (userId === ctx.userId) throw new SecurityError('You cannot change your own admin role', 400);
  if (!VALID_ASSIGNABLE_ROLES.includes(role)) throw new SecurityError(`Invalid role. Allowed: ${VALID_ASSIGNABLE_ROLES.join(', ')}`, 400);

  const { data: existing } = await supabase
    .from('admin_master')
    .select('id')
    .eq('admin_id', userId)
    .maybeSingle();

  if (!existing) {
    const { data: authUser } = await supabase.auth.admin.getUserById(userId);

    await supabase.from('admin_master').insert({
      admin_id: userId,
      admin_email: authUser?.user?.email || '',
      admin_role: role,
      permissions: {
        can_manage_resources: true,
        can_manage_site_sections: role !== 'resource_manager',
        can_view_analytics: true,
        can_upload_files: true
      },
      is_active: true,
      created_at: new Date().toISOString()
    });
  } else {
    await supabase
      .from('admin_master')
      .update({
        admin_role: role,
        is_active: true,
        updated_at: new Date().toISOString()
      })
      .eq('admin_id', userId);
  }

  await auditLog({
    actorId: ctx.userId,
    actorRole: ctx.adminIdentity?.admin_role || ctx.adminData?.admin_role,
    action: 'update_user_role',
    targetType: 'user',
    targetId: userId,
    metadata: { role }
  });

  return res.status(200).json({ success: true });
}

async function updateUserLock(body, res, ctx) {
  const { userId, lock, reason } = body;

  if (!userId) throw new SecurityError('userId required', 400);
  if (userId === ctx.userId) throw new SecurityError('You cannot lock or unlock your own admin account', 400);

  if (lock) {
    await supabase
      .from('admin_master')
      .update({
        is_locked: true,
        lock_reason: reason || 'Locked by admin',
        locked_by: resolveActorAdminId(ctx),
        locked_at: new Date().toISOString()
      })
      .eq('admin_id', userId);
  } else {
    await supabase
      .from('admin_master')
      .update({
        is_locked: false,
        lock_reason: null,
        locked_by: null,
        locked_at: null
      })
      .eq('admin_id', userId);
  }

  await auditLog({
    actorId: ctx.userId,
    actorRole: ctx.adminIdentity?.admin_role || ctx.adminData?.admin_role,
    action: lock ? 'lock_admin' : 'unlock_admin',
    targetType: 'admin',
    targetId: userId,
    metadata: { reason: reason || null }
  });

  return res.status(200).json({ success: true });
}

async function updateUserRestriction(body, res, ctx) {
  const { userId, restriction_type, reason, duration_hours } = body;

  if (!userId || !restriction_type) throw new SecurityError('userId and restriction_type required', 400);
  if (userId === ctx.userId) throw new SecurityError('You cannot restrict your own account', 400);
  if (!VALID_RESTRICTION_TYPES.includes(restriction_type)) throw new SecurityError(`Invalid restriction_type. Allowed: ${VALID_RESTRICTION_TYPES.join(', ')}`, 400);

  if (restriction_type === 'remove') {
    await supabase.from('user_restrictions').delete().eq('user_id', userId);
  } else {
    const isPermanent = PERMANENT_RESTRICTION_TYPES.has(restriction_type);
    const expiresAt = isPermanent
      ? null
      : new Date(Date.now() + (duration_hours || 24) * 60 * 60 * 1000).toISOString();

    await supabase.from('user_restrictions').upsert({
      user_id: userId,
      restriction_type,
      lock_reason: reason || '',
      locked_by: resolveActorAdminId(ctx),
      locked_at: new Date().toISOString(),
      expires_at: expiresAt,
      is_permanent: isPermanent,
      updated_at: new Date().toISOString()
    }, { onConflict: 'user_id' });
  }

  await supabase
    .from('user_sessions')
    .update({
      is_active: false,
      terminated_reason: `admin_${restriction_type}`,
      terminated_at: new Date().toISOString()
    })
    .eq('user_id', userId)
    .eq('is_active', true);

  await auditLog({
    actorId: ctx.userId,
    actorRole: ctx.adminIdentity?.admin_role || ctx.adminData?.admin_role,
    action: 'update_user_restriction',
    targetType: 'user',
    targetId: userId,
    metadata: {
      restriction_type,
      reason: reason || null,
      duration_hours: duration_hours || null
    }
  });

  return res.status(200).json({ success: true });
}

async function updateAppFeature(body, res, ctx) {
  const { feature_key, settings, is_enabled } = body;

  if (!feature_key) throw new SecurityError('feature_key required', 400);

  await supabase
    .from('app_features')
    .update({
      settings: settings || {},
      is_enabled: is_enabled !== undefined ? is_enabled : true,
      updated_at: new Date().toISOString()
    })
    .eq('feature_key', feature_key);

  await auditLog({
    actorId: ctx.userId,
    actorRole: ctx.adminIdentity?.admin_role || ctx.adminData?.admin_role,
    action: 'update_app_feature',
    targetType: 'app_feature',
    targetId: feature_key,
    metadata: { is_enabled, settings: settings || {} }
  });

  return res.status(200).json({ success: true });
}

async function deleteQuizTopic(body, res, ctx) {
  const { unit_id } = body;

  if (!unit_id) throw new SecurityError('unit_id required', 400);

  await supabase.from('quiz_questions').delete().eq('unit_id', unit_id);

  await auditLog({
    actorId: ctx.userId,
    actorRole: ctx.adminIdentity?.admin_role || ctx.adminData?.admin_role,
    action: 'delete_quiz_topic',
    targetType: 'quiz_unit',
    targetId: unit_id,
    metadata: {}
  });

  return res.status(200).json({ success: true });
}

async function sendBulkNotification(body, res, ctx) {
  const { template_key, metadata } = body;

  if (!template_key) throw new SecurityError('template_key required', 400);

  const validTemplates = ['system_announcement', 'feature_update', 'maintenance_scheduled', 'terms_updated'];

  if (!validTemplates.includes(template_key)) {
    throw new SecurityError('Invalid template key', 400);
  }

  const { data: authData } = await supabase.auth.admin.listUsers({
    page: 1,
    perPage: 1000
  });

  const userIds = (authData?.users || []).map((user) => user.id);

  await createBulkNotifications(userIds, template_key, metadata || {});

  await auditLog({
    actorId: ctx.userId,
    actorRole: ctx.adminIdentity?.admin_role || ctx.adminData?.admin_role,
    action: 'send_bulk_notification',
    targetType: 'notification',
    targetId: template_key,
    metadata: { recipient_count: userIds.length }
  });

  return res.status(200).json({
    success: true,
    sent_count: userIds.length
  });
}

async function setupMfa(body, res, ctx) {
  if (ctx.adminIdentity?.mfa_enabled) {
    throw new SecurityError('Authenticator verification is already enabled for this account', 403);
  }
  const secret = generateTotpSecret();

  await supabase
    .from('admin_master')
    .update({ mfa_secret_pending: secret })
    .eq('admin_id', ctx.userId);

  const uri = totpProvisioningUri(secret, ctx.adminIdentity?.admin_email || 'admin', 'AliverBiopharm');

  return res.status(200).json({
    secret,
    provisioning_uri: uri
  });
}

async function confirmMfa(body, res, ctx) {
  const { code } = body;

  if (!code) throw new SecurityError('code required', 400);

  const { data: admin } = await supabase
    .from('admin_master')
    .select('mfa_secret_pending')
    .eq('admin_id', ctx.userId)
    .maybeSingle();

  if (!admin?.mfa_secret_pending) throw new SecurityError('No pending MFA setup', 400);
  if (!verifyTotp(admin.mfa_secret_pending, code)) throw new SecurityError('Invalid code', 400);

  await supabase
    .from('admin_master')
    .update({
      mfa_secret: admin.mfa_secret_pending,
      mfa_secret_pending: null,
      mfa_enabled: true
    })
    .eq('admin_id', ctx.userId);

  const [{ data: session }, { data: authUser, error: authUserError }] = await Promise.all([
    supabase.from('user_sessions')
      .select('id, device_id')
      .eq('id', ctx.sessionId)
      .eq('user_id', ctx.userId)
      .eq('is_active', true)
      .maybeSingle(),
    supabase.auth.admin.getUserById(ctx.userId)
  ]);

  if (!session?.device_id || authUserError || !authUser?.user?.email) {
    throw new SecurityError('Unable to bind this administrator session to its verified identity and device', 500);
  }

  const referenceHash = createAdminSessionReferenceHash({
    email: authUser.user.email,
    userId: ctx.userId,
    sessionId: session.id,
    deviceId: session.device_id
  });
  const referenceExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const { error: sessionUpdateError } = await supabase
    .from('user_sessions')
    .update({
      mfa_verified: true,
      admin_session_reference_hash: referenceHash,
      admin_session_reference_expires_at: referenceExpiresAt
    })
    .eq('id', ctx.sessionId)
    .eq('user_id', ctx.userId)
    .eq('is_active', true);

  if (sessionUpdateError) {
    throw new SecurityError('Authenticator was enabled, but the administrator session could not be secured. Please sign in again.', 500);
  }

  await auditLog({
    actorId: ctx.userId,
    actorRole: ctx.adminIdentity?.admin_role || ctx.adminData?.admin_role,
    action: 'mfa_enabled',
    targetType: 'admin',
    targetId: ctx.userId
  });

  return res.status(200).json({ success: true });
}

async function disableMfa(body, res, ctx) {
  const { userId, reason } = body;

  if (!userId) throw new SecurityError('userId required', 400);
  if (userId === ctx.userId) throw new SecurityError('You cannot disable your own MFA from here', 400);
  if (!reason || typeof reason !== 'string' || reason.trim().length < 5) {
    throw new SecurityError('A reason of at least 5 characters is required', 400);
  }

  await supabase
    .from('admin_master')
    .update({
      mfa_enabled: false,
      mfa_secret: null,
      mfa_secret_pending: null,
      passkey_enabled: false
    })
    .eq('admin_id', userId);

  await supabase
    .from('user_sessions')
    .update({
      is_active: false,
      terminated_reason: 'admin_mfa_disabled',
      terminated_at: new Date().toISOString(),
      admin_session_reference_hash: null,
      admin_session_reference_expires_at: null
    })
    .eq('user_id', userId)
    .eq('is_active', true);

  await auditLog({
    actorId: ctx.userId,
    actorRole: ctx.adminIdentity?.admin_role || ctx.adminData?.admin_role,
    action: 'mfa_disabled',
    targetType: 'admin',
    targetId: userId,
    metadata: { reason }
  });

  return res.status(200).json({ success: true });
}

async function confirmPasskey(body, res, ctx) {
  const { data: passkeys, error } = await supabase.auth.admin.listPasskeys({ userId: ctx.userId });

  if (error) throw new SecurityError('Unable to verify passkey registration', 500);
  if (!passkeys || passkeys.length === 0) {
    throw new SecurityError('No passkey found for your account. Please register one first, then confirm.', 400);
  }

  await supabase
    .from('admin_master')
    .update({
      passkey_enabled: true,
      updated_at: new Date().toISOString()
    })
    .eq('admin_id', ctx.userId);

  await auditLog({
    actorId: ctx.userId,
    actorRole: ctx.adminIdentity?.admin_role || ctx.adminData?.admin_role,
    action: 'passkey_enabled',
    targetType: 'admin',
    targetId: ctx.userId,
    metadata: { passkey_count: passkeys.length }
  });

  return res.status(200).json({
    success: true,
    passkey_count: passkeys.length
  });
}

async function disablePasskey(body, res, ctx) {
  const { userId, reason } = body;

  if (!userId) throw new SecurityError('userId required', 400);
  if (userId === ctx.userId) throw new SecurityError('You cannot disable your own passkey requirement from here', 400);
  if (!reason || typeof reason !== 'string' || reason.trim().length < 5) {
    throw new SecurityError('A reason of at least 5 characters is required', 400);
  }

  await supabase
    .from('admin_master')
    .update({
      passkey_enabled: false,
      updated_at: new Date().toISOString()
    })
    .eq('admin_id', userId);

  await supabase
    .from('user_sessions')
    .update({
      is_active: false,
      terminated_reason: 'admin_passkey_disabled',
      terminated_at: new Date().toISOString()
    })
    .eq('user_id', userId)
    .eq('is_active', true);

  await auditLog({
    actorId: ctx.userId,
    actorRole: ctx.adminIdentity?.admin_role || ctx.adminData?.admin_role,
    action: 'passkey_disabled',
    targetType: 'admin',
    targetId: userId,
    metadata: { reason }
  });

  return res.status(200).json({ success: true });
}

async function approveTeacher(body, res, ctx) {
  const { userId, approved_track, notes } = body;

  if (!userId || !approved_track) throw new SecurityError('userId and approved_track required', 400);

  await supabase
    .from('user_profiles')
    .update({
      is_approved_teacher: true,
      approved_by: ctx.userId,
      approved_at: new Date().toISOString(),
      approved_track,
      approval_notes: notes || null,
      updated_at: new Date().toISOString()
    })
    .eq('user_id', userId);

  await supabase
    .from('tutor_applications')
    .update({
      status: 'approved',
      is_approved: true,
      approved_by: ctx.userId,
      approved_at: new Date().toISOString(),
      approval_notes: notes || null
    })
    .eq('user_id', userId)
    .eq('status', 'pending');

  await createNotification(userId, 'teacher_approved', { approved_track });

  await auditLog({
    actorId: ctx.userId,
    actorRole: ctx.adminIdentity?.admin_role || ctx.adminData?.admin_role,
    action: 'approve_teacher',
    targetType: 'user',
    targetId: userId,
    metadata: { approved_track, notes: notes || null }
  });

  return res.status(200).json({ success: true });
}

async function rejectTeacher(body, res, ctx) {
  const { userId, reason } = body;

  if (!userId) throw new SecurityError('userId required', 400);
  if (!reason || typeof reason !== 'string' || reason.trim().length < 5) {
    throw new SecurityError('A reason of at least 5 characters is required', 400);
  }

  await supabase
    .from('user_profiles')
    .update({
      is_approved_teacher: false,
      approved_by: ctx.userId,
      approved_at: new Date().toISOString(),
      approved_track: null,
      approval_notes: reason || 'Rejected by admin',
      updated_at: new Date().toISOString()
    })
    .eq('user_id', userId);

  await supabase
    .from('tutor_applications')
    .update({
      status: 'rejected',
      is_approved: false,
      approved_by: ctx.userId,
      approved_at: new Date().toISOString(),
      rejection_reason: reason,
      approval_notes: reason
    })
    .eq('user_id', userId)
    .eq('status', 'pending');

  await createNotification(userId, 'teacher_rejected', { reason });

  await auditLog({
    actorId: ctx.userId,
    actorRole: ctx.adminIdentity?.admin_role || ctx.adminData?.admin_role,
    action: 'reject_teacher',
    targetType: 'user',
    targetId: userId,
    metadata: { reason }
  });

  return res.status(200).json({ success: true });
}

async function reviewResourceSubmission(body, res, ctx) {
  const { submissionId, action = 'approve', notes } = body;
  if (!submissionId) throw new SecurityError('submissionId required', 400);
  if (!['approve', 'reject', 'delete'].includes(action)) throw new SecurityError('Invalid resource action', 400);

  const { data: submission } = await supabase.from('resource_submissions').select('*').eq('id', submissionId).maybeSingle();
  if (!submission) throw new SecurityError('Submission not found', 404);

  if (action === 'delete') {
    await supabase.from('resource_submissions').delete().eq('id', submissionId);
  } else {
    if (submission.status !== 'pending') throw new SecurityError('Submission has already been reviewed', 400);
    await supabase.from('resource_submissions').update({
      status: action === 'approve' ? 'approved' : 'rejected',
      reviewed_by: ctx.userId,
      reviewed_at: new Date().toISOString(),
      review_notes: notes || null
    }).eq('id', submissionId);
    if (submission.submitted_by) {
      await createNotification(submission.submitted_by, action === 'approve' ? 'resource_approved' : 'resource_rejected', { submissionId, notes: notes || null });
    }
  }

  await auditLog({
    actorId: ctx.userId,
    actorRole: ctx.adminIdentity?.admin_role || ctx.adminData?.admin_role,
    action: action === 'approve' ? 'approve_resource' : action === 'reject' ? 'reject_resource' : 'delete_resource_submission',
    targetType: 'resource_submission',
    targetId: submissionId,
    metadata: { notes: notes || null }
  });
  return res.status(200).json({ success: true });
}
