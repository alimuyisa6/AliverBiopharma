/* lib/auth.js */
import {
  supabase,
  hashToken,
  parseCookies,
  getClientIp,
  getIpNetwork,
  generateSessionToken,
  generateCsrfToken,
  isAdmin,
  maskEmail,
  auditLog,
  checkPasswordBreached,
  verifyTotp,
  fetchWithTimeout
} from './core.js';
import {
  parseAndValidateBody,
  getSessionFingerprint,
  SecurityError,
  rateLimiter,
  requireAdmin,
  requireAdminIdentity
} from './security-middleware.js';
import crypto from 'crypto';
import { createClient } from '@supabase/supabase-js';

const passkeyAdminClient = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  {
    global: { fetch: fetchWithTimeout },
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      experimental: { passkey: true }
    }
  }
);
import { createNotification } from './notifications.js';
import { getDeviceMetadata } from './device-info.js';
import { createAdminSessionReferenceHash, verifyAdminSessionReferenceHash, isAdminDeviceBindingCurrent } from './admin-session-reference.js';
import { ensureAdminDeviceApproved } from './admin-trusted-devices.js';
import { resolveSessionDeviceId } from './session-device-binding.js';
import { assertPasswordPolicy, evaluatePassword } from './password-policy.js';

const USER_SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const ADMIN_SESSION_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export async function handler(req, res, path, ctx) {
  if (req.method === 'GET' && path === 'get_user') {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    if (!ctx.authenticated) return res.status(200).json({ user: null });

    const { data: authUser, error } = await supabase.auth.admin.getUserById(ctx.userId);

    if (error || !authUser?.user) return res.status(200).json({ user: null });

    const [{ data: restriction, error: restrictionError }, { data: profile, error: profileError }] = await Promise.all([
      supabase.from('user_restrictions').select('restriction_type, lock_reason, expires_at').eq('user_id', ctx.userId).maybeSingle(),
      supabase.from('user_profiles').select('role, account_pathway, track, class_name, onboarding_completed, is_approved_teacher, approved_by, approved_at, approved_track, approval_notes, active_level_id, active_group_id, active_study_unit_id, learning_country_code, learning_setup_completed, level_approval_status, level_approved_at, profile_picture_url, accessibility, preferences').eq('user_id', ctx.userId).maybeSingle()
    ]);
    if (restrictionError || profileError) throw new SecurityError('Unable to load your account profile', 500);

    let learningSetupRequired = false;
    if (profile?.role === 'student' && profile.account_pathway === 'learn' && !ctx.adminIdentity?.admin_role) {
      let hasCountryCurriculum = false;
      if (profile.learning_country_code && profile.active_level_id && profile.active_group_id && profile.active_study_unit_id && profile.learning_setup_completed) {
        const [{ data: catalogueRows, error: catalogueError }, { data: activeGroup, error: groupError }, { data: activeStudy, error: studyError }] = await Promise.all([
          supabase
            .from('curriculum_catalogs')
            .select('curriculum_catalog_groups!inner(curriculum_group_id)')
            .eq('country_code', profile.learning_country_code)
            .eq('status', 'active')
            .eq('curriculum_catalog_groups.curriculum_group_id', profile.active_group_id),
          supabase
            .from('curriculum_groups')
            .select('id')
            .eq('id', profile.active_group_id)
            .eq('level_id', profile.active_level_id)
            .eq('is_active', true)
            .maybeSingle(),
          supabase
            .from('curriculum_units')
            .select('id')
            .eq('id', profile.active_study_unit_id)
            .eq('group_id', profile.active_group_id)
            .eq('node_type', 'unit')
            .is('parent_id', null)
            .eq('is_active', true)
            .maybeSingle()
        ]);
        if (catalogueError || groupError || studyError) {
          throw new SecurityError('Unable to verify your learning curriculum', 500);
        }
        if (activeGroup && activeStudy) {
          hasCountryCurriculum = (catalogueRows || []).some((row) =>
            (row.curriculum_catalog_groups || []).some((entry) => entry.curriculum_group_id === profile.active_group_id)
          );
        }
      }
      learningSetupRequired = !hasCountryCurriculum;
    }

    return res.status(200).json({
      user: {
        id: authUser.user.id,
        email: authUser.user.email,
        full_name: authUser.user.user_metadata?.full_name || null,
        is_admin: !!ctx.adminIdentity?.admin_role,
        admin_role: ctx.adminIdentity?.admin_role || null,
        permissions: ctx.adminIdentity?.permissions || null,
        mfa_enabled: ctx.adminIdentity?.mfa_enabled || false,
        passkey_enabled: ctx.adminIdentity?.passkey_enabled || false,
        admin_session_verified: !!ctx.adminAuthorized,
        restriction: restriction || null,
        profile: profile ? { ...profile, learning_setup_required: learningSetupRequired } : {
          role: 'student',
          account_pathway: 'learn',
          track: null,
          class_name: null,
          onboarding_completed: false,
          learning_setup_completed: false,
          learning_setup_required: true,
          is_approved_teacher: false,
          approved_track: null,
          active_level_id: null,
          active_group_id: null,
          level_approval_status: 'pending',
          level_approved_at: null,
          profile_picture_url: null,
          accessibility: {},
          language: 'en',
          timezone: 'UTC',
          preferences: { theme_mode: 'light' }
        }
      }
    });
  }

  if (req.method === 'POST' && path === 'signup') return signup(req, res);
  if (req.method === 'POST' && path === 'password_strength') return passwordStrength(req, res);
  if (req.method === 'GET' && path === 'passkey_config') return passkeyConfig(req, res);
  if (req.method === 'GET' && path === 'passkey_list') return passkeyList(req, res, ctx);
  if (req.method === 'POST' && path === 'passkey_delete') return passkeyDelete(req, res, ctx);
  if (req.method === 'POST' && path === 'passkey_rename') return passkeyRename(req, res, ctx);
  if (req.method === 'POST' && path === 'passkey_signin') return passkeySignin(req, res);
  if (req.method === 'POST' && path === 'signin') return signin(req, res);
  if (req.method === 'POST' && path === 'signout') return signout(req, res, ctx);
  if (req.method === 'POST' && path === 'update_profile') return updateProfile(req, res, ctx);
  if (req.method === 'POST' && path === 'change_password') return changePassword(req, res, ctx);
  if (req.method === 'POST' && path === 'handoff_create') return handoffCreate(req, res, ctx);
  if (req.method === 'POST' && path === 'handoff_exchange') return handoffExchange(req, res);

  throw new SecurityError('Invalid path', 400);
}


async function passwordStrength(req, res) {
  const ip = getClientIp(req);
  if (!(await rateLimiter.check(ip, null, 'password_strength'))) {
    throw new SecurityError('Too many password strength checks. Please wait and try again.', 429);
  }

  const body = await parseAndValidateBody(req);
  if (typeof body.password !== 'string' || body.password.length > 128) {
    throw new SecurityError('Invalid password value', 400);
  }

  return res.status(200).json(evaluatePassword(body.password));
}

async function signup(req, res) {
  const ip = getClientIp(req);

  const signupCheck = await rateLimiter.checkDetailed(ip, null, 'signup_attempt');

  if (!signupCheck.allowed) {
    return res.status(429).json({
      error: 'Too many signup attempts. Please try again in 15 minutes.',
      retry_after_minutes: 15,
      attempts_remaining: 0
    });
  }

  const body = await parseAndValidateBody(req);
  const { email, password, turnstile_token, full_name, role, level, level_id, group_id, unit_id, study_slug, journey, referral_code } = body;

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new SecurityError('Invalid email address', 400);
  assertPasswordPolicy(password, SecurityError);
  if (!turnstile_token) throw new SecurityError('Please complete the verification challenge.', 400);

  const breachCheck = await checkPasswordBreached(password);

  if (breachCheck.breached) throw new SecurityError('This password has appeared in known data breaches. Please choose a different password.', 400);

  const trimmedName = (full_name || '').trim();

  if (!trimmedName || trimmedName.length < 2 || trimmedName.length > 100) throw new SecurityError('Full name must be between 2 and 100 characters', 400);
  if (/[<>]/.test(trimmedName)) throw new SecurityError('Full name contains invalid characters', 400);
  const supportedJourneys = new Set(['', 'learn', 'teach', 'candidate', 'employer', 'advertiser', 'tutor']);
  if (!role || !['student', 'teacher'].includes(role)) throw new SecurityError('Role must be student or teacher', 400);
  if (!supportedJourneys.has(journey || '')) throw new SecurityError('Unsupported registration pathway', 400);

  if (journey) {
    const optionTable = ['learn', 'candidate', 'employer'].includes(journey)
      ? 'platform_entry_options'
      : 'platform_service_options';
    const optionKey = journey === 'advertiser' ? 'advertising' : journey === 'tutor' ? 'tutor_marketplace' : journey;
    const { data: journeyOption, error: journeyError } = await supabase
      .from(optionTable)
      .select('option_key')
      .eq('option_key', optionKey)
      .eq('is_active', true)
      .maybeSingle();

    if (journeyError || !journeyOption) throw new SecurityError('This registration pathway is not currently available', 403);
  }

  const isIndependentServiceJourney = ['candidate', 'employer', 'advertiser', 'tutor'].includes(journey);
  const isLearningJourney = journey === 'learn';
  if (isLearningJourney && role !== 'student') throw new SecurityError('The learning pathway requires a learner account', 400);
  if (journey === 'teach' && role !== 'teacher') throw new SecurityError('The teaching pathway requires a teacher account', 400);
  if (isIndependentServiceJourney && role !== 'student') throw new SecurityError('This service pathway requires a standard Aliver account', 400);
  let curriculumLevel = null;
  let defaultGroup = null;

  if (!isIndependentServiceJourney && !isLearningJourney) {
    if (!level_id && (!level || typeof level !== 'string')) throw new SecurityError('Level is required', 400);

    let levelQuery = supabase
      .from('curriculum_levels')
      .select('id, display_name, unit_label');

    levelQuery = level_id
      ? levelQuery.eq('id', level_id)
      : levelQuery.eq('display_name', level);

    const { data: selectedLevel } = await levelQuery.maybeSingle();
    curriculumLevel = selectedLevel;

    if (!curriculumLevel) throw new SecurityError('Invalid curriculum level', 400);

    let groupQuery = supabase
      .from('curriculum_groups')
      .select('id, name')
      .eq('level_id', curriculumLevel.id)
      .eq('is_active', true);

    if (group_id) {
      groupQuery = groupQuery.eq('id', group_id);
    } else {
      groupQuery = groupQuery.order('sequence_order', { ascending: true }).limit(1);
    }

    const { data: selectedGroup } = await groupQuery.maybeSingle();
    defaultGroup = selectedGroup;

    if (!defaultGroup) throw new SecurityError('No valid group found for this level', 400);

    if (unit_id) {
      const expectedNodeType = 'unit';
      const { data: selectedUnit } = await supabase
        .from('curriculum_units')
        .select('id, slug')
        .eq('id', unit_id)
        .eq('group_id', defaultGroup.id)
        .eq('node_type', expectedNodeType)
        .is('parent_id', null)
        .eq('is_active', true)
        .maybeSingle();

      if (!selectedUnit || (study_slug && selectedUnit.slug !== study_slug)) throw new SecurityError('Selected study item is not available in this programme', 400);
    }
  }

  const authClient = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, {
    global: { fetch: fetchWithTimeout },
    auth: { autoRefreshToken: false, persistSession: false }
  });

  const normalizedEmail = email.trim().toLowerCase();
  const { data: created, error: createError } = await supabase.auth.admin.createUser({
    email: normalizedEmail,
    password,
    email_confirm: true,
    user_metadata: { full_name: trimmedName }
  });

  let signedIn;
  if (createError && (createError.code === 'email_exists' || createError.code === 'user_already_exists')) {
    const existingSignIn = await authClient.auth.signInWithPassword({
      email: normalizedEmail,
      password,
      options: { captchaToken: turnstile_token }
    });
    if (existingSignIn.error || !existingSignIn.data?.user || !existingSignIn.data?.session) {
      console.error('[SIGNUP_EXISTING_ACCOUNT_RECOVERY_ERROR]', existingSignIn.error?.message || 'No session returned');
      throw new SecurityError('An account already exists for this email, but these credentials could not sign you in. Use the password reset option or contact support.', 409);
    }
    signedIn = existingSignIn.data;
  } else if (createError) {
    console.error('[SIGNUP_CREATE_USER_ERROR]', createError.message);
    throw new SecurityError('Registration failed. Please try again.', 400);
  } else {
    const signInResult = await authClient.auth.signInWithPassword({
      email: normalizedEmail,
      password,
      options: { captchaToken: turnstile_token }
    });
    if (signInResult.error || !signInResult.data?.user || !signInResult.data?.session) {
      console.error('[SIGNUP_AUTO_SIGNIN_ERROR]', signInResult.error?.message || 'No session returned');
      throw new SecurityError('Your account was created, but automatic sign-in failed. Please use password reset or contact support.', 500);
    }
    signedIn = signInResult.data;
  }

  const data = { user: signedIn.user, session: signedIn.session };

  if (data.user) {
    const trackByLevelId = {
      'O Level': 'O-Level',
      'A Level': 'A-Level',
      Pharmacy: 'Pharmacy'
    };
    const requestedTrack = curriculumLevel ? trackByLevelId[curriculumLevel.id] : null;
    if (curriculumLevel && !requestedTrack) throw new SecurityError('Unsupported curriculum level', 400);

    let profileError = null;
    if (isIndependentServiceJourney) {
      const { data: existingProfile, error: existingProfileError } = await supabase
        .from('user_profiles')
        .select('user_id')
        .eq('user_id', data.user.id)
        .maybeSingle();

      if (existingProfileError) {
        profileError = existingProfileError;
      } else if (existingProfile) {
        const { error } = await supabase.from('user_profiles').update({ account_pathway: journey, updated_at: new Date().toISOString() }).eq('user_id', data.user.id);
        profileError = error;
      } else {
        const { error } = await supabase.from('user_profiles').insert({
          user_id: data.user.id,
          role: 'student',
          account_pathway: journey,
          track: null,
          class_name: null,
          active_level_id: null,
          active_group_id: null,
          level_approval_status: 'approved',
          level_approved_at: new Date().toISOString(),
          level_approved_by: null,
          onboarding_completed: true,
          is_approved_teacher: false,
          approved_track: null,
          updated_at: new Date().toISOString()
        });
        profileError = error;
      }
    } else if (isLearningJourney) {
      const now = new Date().toISOString();
      const { data: existingProfile, error: existingProfileError } = await supabase
        .from('user_profiles')
        .select('user_id')
        .eq('user_id', data.user.id)
        .maybeSingle();

      if (existingProfileError) {
        profileError = existingProfileError;
      } else if (existingProfile) {
        const { error } = await supabase.from('user_profiles')
          .update({ account_pathway: 'learn', onboarding_completed: true, updated_at: now })
          .eq('user_id', data.user.id);
        profileError = error;
      } else {
        const { error } = await supabase.from('user_profiles').insert({
          user_id: data.user.id,
          role: 'student',
          account_pathway: 'learn',
          track: null,
          class_name: null,
          active_level_id: null,
          active_group_id: null,
          active_study_unit_id: null,
          learning_country_code: null,
          level_approval_status: 'approved',
          level_approved_at: now,
          onboarding_completed: true,
          is_approved_teacher: false,
          approved_track: null,
          updated_at: now
        });
        profileError = error;
      }
    } else {
      const now = new Date().toISOString();
      const { data: existingProfile, error: existingProfileError } = await supabase
        .from('user_profiles')
        .select('user_id')
        .eq('user_id', data.user.id)
        .maybeSingle();

      if (existingProfileError) {
        profileError = existingProfileError;
      } else if (existingProfile) {
        const { error } = await supabase.from('user_profiles').update({
          role,
          account_pathway: role === 'teacher' ? 'teach' : 'learn',
          track: requestedTrack,
          class_name: defaultGroup.name,
          active_level_id: curriculumLevel.id,
          active_group_id: defaultGroup.id,
          onboarding_completed: true,
          updated_at: now
        }).eq('user_id', data.user.id);
        profileError = error;
      } else {
        const { error } = await supabase.from('user_profiles').insert({
          user_id: data.user.id,
          role,
          account_pathway: role === 'teacher' ? 'teach' : 'learn',
          track: requestedTrack,
          class_name: defaultGroup.name,
          active_level_id: curriculumLevel.id,
          active_group_id: defaultGroup.id,
          level_approval_status: 'approved',
          level_approved_at: now,
          level_approved_by: null,
          onboarding_completed: true,
          updated_at: now
        });
        profileError = error;
      }
    }

    if (profileError) {
      console.error('[SIGNUP_PROFILE_CREATE_ERROR]', profileError.message);
      throw new SecurityError('Your account was created, but profile setup could not be completed. Please contact support.', 500);
    }

    if (typeof referral_code === 'string' && referral_code.trim()) {
      const { data: referralResult, error: referralError } = await supabase.rpc('record_user_referral', {
        p_referred_user_id: data.user.id,
        p_referral_code: referral_code.trim().toUpperCase()
      });
      if (referralError) {
        console.error('[SIGNUP_REFERRAL_ATTRIBUTION_ERROR]', referralError.message);
      } else if (referralResult?.recorded !== true) {
        console.info('[SIGNUP_REFERRAL_NOT_RECORDED]', referralResult?.reason || 'unknown');
      }
    }

    await auditLog({
      actorId: data.user.id,
      action: isIndependentServiceJourney ? 'service_account_created' : isLearningJourney ? 'learner_account_created' : 'initial_curriculum_assigned',
      targetType: 'user_profile',
      targetId: data.user.id,
      ip,
      metadata: isIndependentServiceJourney || isLearningJourney ? { journey, onboarding_pending: isLearningJourney } : {
        active_level_id: curriculumLevel.id,
        active_group_id: defaultGroup.id,
        selected_unit_id: unit_id || null
      }
    });
  }

  if (data.session) {
    const session = await createUserSession(data.user.id, ip, req.headers['user-agent'], req, false, false, false);

    setSessionCookie(res, session.access_token, session.max_age_ms, session.device_id);

    const csrfToken = generateCsrfToken(session.csrf_secret, session.fingerprint);

    await createNotification(data.user.id, 'welcome', {});
    await auditLog({ actorId: data.user.id, action: 'signup', targetType: 'user', targetId: data.user.id, ip });

    let nextPath = '/dashboard';
    if (journey === 'learn') {
      nextPath = '/learning/setup';
    } else if (journey === 'candidate') {
      nextPath = '/career-hub/candidate/profile';
    } else if (journey === 'employer') {
      const { data: membership } = await supabase
        .from('career_hub_employer_members')
        .select('id')
        .eq('user_id', data.user.id)
        .eq('membership_status', 'active')
        .limit(1)
        .maybeSingle();
      nextPath = membership ? '/career-hub/employer' : '/career-hub/employer/register';
    } else if (journey === 'advertiser') {
      nextPath = '/advertise/create';
    } else if (journey === 'tutor') {
      const { data: tutorProfile } = await supabase
        .from('tutor_profiles')
        .select('id')
        .eq('user_id', data.user.id)
        .maybeSingle();
      nextPath = tutorProfile ? '/tutor/dashboard' : '/tutor/apply';
    }

    return res.status(200).json({
      user: { id: data.user.id, email: data.user.email, full_name: trimmedName },
      next_path: nextPath,
      csrf_token: csrfToken
    });
  }

  throw new SecurityError('Your account was created, but automatic sign-in could not be completed. Please sign in.', 500);
}

async function passkeyList(req, res, ctx) {
  if (!ctx.authenticated) throw new SecurityError('Authentication required', 401);

  const { data, error } = await passkeyAdminClient.auth.admin.passkey.listPasskeys({
    userId: ctx.userId
  });

  if (error) throw new SecurityError('Unable to load your passkeys', 500);

  return res.status(200).json(
    (data || []).map((passkey) => ({
      id: passkey.id,
      friendly_name: passkey.friendly_name || 'Passkey',
      created_at: passkey.created_at,
      last_used_at: passkey.last_used_at || null
    }))
  );
}

async function passkeyDelete(req, res, ctx) {
  if (!ctx.authenticated) throw new SecurityError('Authentication required', 401);

  const body = await parseAndValidateBody(req);
  const passkeyId = typeof body.passkey_id === 'string'
    ? body.passkey_id.trim()
    : '';

  if (!passkeyId || passkeyId.length > 128) {
    throw new SecurityError('Invalid passkey', 400);
  }

  const { error } = await passkeyAdminClient.auth.admin.passkey.deletePasskey({
    userId: ctx.userId,
    passkeyId
  });

  if (error) throw new SecurityError('Unable to remove this passkey', 400);

  await auditLog({
    actorId: ctx.userId,
    action: 'passkey_deleted',
    targetType: 'passkey',
    targetId: passkeyId,
    ip: getClientIp(req)
  });

  return res.status(200).json({ success: true });
}

async function passkeyRename(req, res, ctx) {
  if (!ctx.authenticated) throw new SecurityError('Authentication required', 401);

  const body = await parseAndValidateBody(req);
  const passkeyId = typeof body.passkey_id === 'string'
    ? body.passkey_id.trim()
    : '';
  const friendlyName = typeof body.friendly_name === 'string'
    ? body.friendly_name.trim()
    : '';

  if (!passkeyId || passkeyId.length > 128) {
    throw new SecurityError('Invalid passkey', 400);
  }

  if (!friendlyName || friendlyName.length > 120) {
    throw new SecurityError('Passkey name must be between 1 and 120 characters', 400);
  }

  const { data, error } = await passkeyAdminClient.auth.admin.passkey.updatePasskey({
    userId: ctx.userId,
    passkeyId,
    friendlyName
  });

  if (error) throw new SecurityError('Unable to rename this passkey', 400);

  return res.status(200).json({
    id: data?.id || passkeyId,
    friendly_name: data?.friendly_name || friendlyName,
    created_at: data?.created_at || null,
    last_used_at: data?.last_used_at || null
  });
}

async function passkeyConfig(req, res) {
  const origin = `${req.headers['x-forwarded-proto'] || 'https'}://${req.headers.host}`;

  res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');

  return res.status(200).json({
    url: process.env.SUPABASE_URL,
    publishable_key: process.env.SUPABASE_ANON_KEY,
    origin
  });
}

async function hasRecentPasskeyUse(userId, tokenIssuedAt) {
  const { data, error } = await passkeyAdminClient.auth.admin.passkey.listPasskeys({ userId });
  if (error) throw new SecurityError('Unable to verify administrator passkey status', 503);

  const now = Date.now();
  const issuedAtMs = Number(tokenIssuedAt) * 1000;
  if (!Number.isFinite(issuedAtMs) || issuedAtMs <= 0 || now - issuedAtMs > 5 * 60 * 1000 || issuedAtMs > now + 30 * 1000) return false;

  return (data || []).some((passkey) => {
    const lastUsedAt = new Date(passkey.last_used_at || 0).getTime();
    return Number.isFinite(lastUsedAt)
      && lastUsedAt > 0
      && Math.abs(lastUsedAt - issuedAtMs) <= 90 * 1000;
  });
}

async function passkeySignin(req, res) {
  const ip = getClientIp(req);
  const body = await parseAndValidateBody(req);
  const { access_token, mfa_code } = body;

  if (!access_token || typeof access_token !== 'string' || access_token.length > 4096) {
    throw new SecurityError('Invalid passkey authentication response', 400);
  }

  if (!mfa_code && !body.device_approval_code && !(await rateLimiter.check(ip, null, 'signin_attempt'))) {
    throw new SecurityError('Too many login attempts. Please try again in 15 minutes.', 429);
  }

  if (mfa_code && !(await rateLimiter.check(ip, null, 'admin_mfa_verification'))) {
    throw new SecurityError('Too many verification attempts. Please try again in 15 minutes.', 429);
  }

  const [{ data: claimsData, error: claimsError }, { data: authUserData, error: authUserError }] = await Promise.all([
    supabase.auth.getClaims(access_token),
    supabase.auth.getUser(access_token)
  ]);

  const claims = claimsData?.claims;
  const tokenIssuedAt = Number(claims?.iat);
  const tokenIsRecent = Number.isFinite(tokenIssuedAt)
    && tokenIssuedAt > 0
    && Date.now() - tokenIssuedAt * 1000 <= 5 * 60 * 1000
    && tokenIssuedAt * 1000 <= Date.now() + 30 * 1000;

  if (
    claimsError
    || authUserError
    || !authUserData?.user
    || !claims
    || claims.sub !== authUserData.user.id
    || !authUserData.user.email_confirmed_at
    || !tokenIsRecent
  ) {
    await auditLog({ action: 'passkey_signin_failed', ip });
    throw new SecurityError('A recent, verified authentication session is required', 401);
  }

  const userId = authUserData.user.id;

  const { data: restriction } = await supabase
    .from('user_restrictions')
    .select('restriction_type, lock_reason, expires_at')
    .eq('user_id', userId)
    .maybeSingle();

  if (restriction) {
    if (restriction.restriction_type === 'disabled') {
      throw new SecurityError('Your account has been permanently disabled. Contact support.', 403);
    }

    if (restriction.restriction_type === 'suspended') {
      throw new SecurityError(
        restriction.lock_reason || 'Your account has been suspended. Contact support.',
        403
      );
    }

    if (restriction.restriction_type === 'locked') {
      if (restriction.expires_at && new Date(restriction.expires_at) > new Date()) {
        const hoursLeft = Math.ceil(
          (new Date(restriction.expires_at) - new Date()) / (1000 * 60 * 60)
        );
        throw new SecurityError(`Your account is locked. Try again in ${hoursLeft} hours.`, 403);
      }

      await supabase.from('user_restrictions').delete().eq('user_id', userId);
    }
  }

  const adminCandidate = await isAdmin(userId, ip);
  let approvedAdminDeviceId = null;

  if (adminCandidate?.passkey_enabled && !(await hasRecentPasskeyUse(userId, tokenIssuedAt))) {
    await auditLog({ actorId: userId, action: 'passkey_signin_failed', ip });
    throw new SecurityError('A recent verified passkey ceremony is required', 401);
  }

  if (adminCandidate?.ip_rejected) {
    await auditLog({
      actorId: userId,
      action: 'signin_admin_ip_rejected',
      ip
    });
    throw new SecurityError('Admin access from this IP is not permitted', 403);
  }

  if (adminCandidate?.mfa_enabled) {
    if (!mfa_code) {
      return res.status(200).json({ mfa_required: true });
    }

    if (!verifyTotp(adminCandidate.mfa_secret, mfa_code)) {
      await auditLog({ actorId: userId, action: 'mfa_failed', ip });
      throw new SecurityError('Invalid MFA code', 401);
    }
  }

  if (adminCandidate?.admin_role) {
    const deviceId = getServerDeviceId(req);
    const deviceFingerprintHash = crypto.createHash('sha256').update(getSessionFingerprint(req, userId)).digest('hex');
    if (body.device_approval_code) {
      const deviceApprovalLimit = await rateLimiter.checkDetailed(ip, userId, 'admin_device_approval');
      if (!deviceApprovalLimit.allowed) throw new SecurityError('Too many device approval attempts. Try again later.', 429);
    }
    const deviceApproval = await ensureAdminDeviceApproved({
      userId,
      email: authUserData.user.email,
      deviceId,
      deviceFingerprintHash,
      approvalCode: body.device_approval_code
    });

    if (!deviceApproval.approved) {
      setDeviceCookie(res, deviceId);
      await auditLog({
        actorId: userId,
        action: deviceApproval.reason === 'invalid_code' ? 'admin_device_approval_failed' : 'admin_device_approval_required',
        ip
      });
      return res.status(202).json({
        device_approval_required: true,
        error: deviceApproval.reason === 'invalid_code'
          ? 'We couldn’t verify that code. Check it and try again.'
          : 'We couldn’t verify this sign-in. Please check your details and try again.'
      });
    }
    approvedAdminDeviceId = deviceId;
  }

  const { data: profile } = await supabase
    .from('user_profiles')
    .select(
      'role, track, class_name, onboarding_completed, is_approved_teacher, approved_track, active_level_id, active_group_id, level_approval_status, level_approved_at, profile_picture_url, accessibility, language, timezone, preferences'
    )
    .eq('user_id', userId)
    .maybeSingle();

  await supabase
    .from('user_sessions')
    .update({ is_active: false })
    .eq('user_id', userId)
    .eq('is_active', true);

  const mfaWasVerified = !!adminCandidate?.mfa_enabled;
  const passkeyWasVerified = true;
  const isAdminSession = !!adminCandidate;

  const session = await createUserSession(
    userId,
    ip,
    req.headers['user-agent'],
    req,
    mfaWasVerified,
    isAdminSession,
    passkeyWasVerified,
    approvedAdminDeviceId
  );

  setSessionCookie(res, session.access_token, session.max_age_ms, session.device_id);

  if (isAdminSession) {
    await supabase
      .from('admin_master')
      .update({ last_login: new Date().toISOString() })
      .eq('admin_id', userId);
  }

  const csrfToken = generateCsrfToken(
    session.csrf_secret,
    session.fingerprint
  );

  await createNotification(userId, 'new_login', {
    location: 'Unknown',
    device: (req.headers['user-agent'] || 'Unknown browser').substring(0, 100)
  });

  await auditLog({
    actorId: userId,
    action: 'signin',
    ip,
    metadata: {
      passkey: true,
      mfa: mfaWasVerified,
      admin_session: isAdminSession
    }
  });

  return res.status(200).json({
    user: {
      id: userId,
      email: authUserData.user.email,
      profile: profile || {
        role: 'student',
        track: null,
        class_name: null,
        onboarding_completed: false,
        is_approved_teacher: false,
        approved_track: null,
        active_level_id: null,
        active_group_id: null
      }
    },
    csrf_token: csrfToken,
    teacher_pending: profile?.role === 'teacher' && !profile?.is_approved_teacher
  });
}

async function signin(req, res) {
  const ip = getClientIp(req);
  const body = await parseAndValidateBody(req);
  const { email, password, turnstile_token, mfa_code, passkey_token } = body;

  if (!email || !password) throw new SecurityError('Email and password required', 400);

  if (!mfa_code && !body.device_approval_code) {
    const signinCheck = await rateLimiter.checkDetailed(ip, null, 'signin_attempt');

    if (!signinCheck.allowed) {
      return res.status(429).json({
        error: 'Too many login attempts. Please try again in 15 minutes.',
        retry_after_minutes: 15,
        attempts_remaining: 0
      });
    }
  }

  if (mfa_code) {
    const mfaCheck = await rateLimiter.checkDetailed(ip, null, 'admin_mfa_verification');
    if (!mfaCheck.allowed) {
      return res.status(429).json({
        error: 'Too many verification attempts. Please try again in 15 minutes.',
        retry_after_minutes: 15,
        attempts_remaining: 0
      });
    }
  }

  if (!turnstile_token) throw new SecurityError('Please complete the verification challenge.', 400);

  const authClient = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, {
    global: { fetch: fetchWithTimeout },
    auth: { autoRefreshToken: false, persistSession: false }
  });

  const { data, error } = await authClient.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
    options: { captchaToken: turnstile_token }
  });

  if (error) {
    await auditLog({ action: 'signin_failed', ip, metadata: { email: maskEmail(email) } });
    throw new SecurityError('Invalid email or password', 401);
  }

  const { data: restriction } = await supabase
    .from('user_restrictions')
    .select('restriction_type, lock_reason, expires_at')
    .eq('user_id', data.user.id)
    .maybeSingle();

  if (restriction) {
    if (restriction.restriction_type === 'disabled') throw new SecurityError('Your account has been permanently disabled. Contact support.', 403);
    if (restriction.restriction_type === 'suspended') throw new SecurityError(restriction.lock_reason || 'Your account has been suspended. Contact support.', 403);

    if (restriction.restriction_type === 'locked') {
      if (restriction.expires_at && new Date(restriction.expires_at) > new Date()) {
        const hoursLeft = Math.ceil((new Date(restriction.expires_at) - new Date()) / (1000 * 60 * 60));
        throw new SecurityError(`Your account is locked. Try again in ${hoursLeft} hours.`, 403);
      }

      await supabase.from('user_restrictions').delete().eq('user_id', data.user.id);
    }
  }

  const adminCandidate = await isAdmin(data.user.id, ip);
  let approvedAdminDeviceId = null;

  if (adminCandidate?.ip_rejected) {
    await auditLog({ actorId: data.user.id, action: 'signin_admin_ip_rejected', ip });
    throw new SecurityError('Admin access from this IP is not permitted', 403);
  }

  if (adminCandidate?.passkey_enabled) {
    if (!passkey_token) return res.status(200).json({ mfa_required: false, passkey_required: true });

    const [{ data: passkeyClaimsData, error: passkeyClaimsError }, { data: passkeyUserData, error: passkeyUserError }] = await Promise.all([
      authClient.auth.getClaims(passkey_token),
      authClient.auth.getUser(passkey_token)
    ]);
    const passkeyTokenIssuedAt = Number(passkeyClaimsData?.claims?.iat);

    if (
      passkeyClaimsError
      || passkeyUserError
      || !passkeyUserData?.user
      || passkeyUserData.user.id !== data.user.id
      || passkeyClaimsData?.claims?.sub !== data.user.id
      || !(await hasRecentPasskeyUse(data.user.id, passkeyTokenIssuedAt))
    ) {
      await auditLog({ actorId: data.user.id, action: 'passkey_verification_failed', ip });
      throw new SecurityError('A recent verified passkey ceremony is required', 401);
    }
  }

  if (adminCandidate?.mfa_enabled) {
    if (!mfa_code) return res.status(200).json({ mfa_required: true });
    if (!verifyTotp(adminCandidate.mfa_secret, mfa_code)) {
      await auditLog({ actorId: data.user.id, action: 'mfa_failed', ip });
      throw new SecurityError('Invalid MFA code', 401);
    }
  }

  if (adminCandidate?.admin_role) {
    const deviceId = getServerDeviceId(req);
    const deviceFingerprintHash = crypto.createHash('sha256').update(getSessionFingerprint(req, data.user.id)).digest('hex');
    if (body.device_approval_code) {
      const deviceApprovalLimit = await rateLimiter.checkDetailed(ip, data.user.id, 'admin_device_approval');
      if (!deviceApprovalLimit.allowed) throw new SecurityError('Too many device approval attempts. Try again later.', 429);
    }
    const deviceApproval = await ensureAdminDeviceApproved({
      userId: data.user.id,
      email: data.user.email,
      deviceId,
      deviceFingerprintHash,
      approvalCode: body.device_approval_code
    });

    if (!deviceApproval.approved) {
      setDeviceCookie(res, deviceId);
      await auditLog({
        actorId: data.user.id,
        action: deviceApproval.reason === 'invalid_code' ? 'admin_device_approval_failed' : 'admin_device_approval_required',
        ip
      });
      return res.status(202).json({
        device_approval_required: true,
        error: deviceApproval.reason === 'invalid_code'
          ? 'The device approval code is invalid.'
          : 'This device must be approved before administrator access is granted.'
      });
    }
    approvedAdminDeviceId = deviceId;
  }

  const { data: profile } = await supabase
    .from('user_profiles')
    .select('role, track, class_name, onboarding_completed, is_approved_teacher, approved_track, active_level_id, active_group_id, level_approval_status, level_approved_at, profile_picture_url, accessibility, language, timezone, preferences')
    .eq('user_id', data.user.id)
    .maybeSingle();

  await supabase.from('user_sessions').update({ is_active: false }).eq('user_id', data.user.id).eq('is_active', true);

  const mfaWasVerified = !!(adminCandidate?.mfa_enabled);
  const passkeyWasVerified = !!(adminCandidate?.passkey_enabled);
  const isAdminSession = !!adminCandidate;

  const session = await createUserSession(data.user.id, ip, req.headers['user-agent'], req, mfaWasVerified, isAdminSession, passkeyWasVerified, approvedAdminDeviceId);

  setSessionCookie(res, session.access_token, session.max_age_ms, session.device_id);

  if (isAdminSession) {
    await supabase.from('admin_master').update({ last_login: new Date().toISOString() }).eq('admin_id', data.user.id);
  }

  const csrfToken = generateCsrfToken(session.csrf_secret, session.fingerprint);

  await createNotification(data.user.id, 'new_login', {
    location: 'Unknown',
    device: (req.headers['user-agent'] || 'Unknown browser').substring(0, 100)
  });

  await auditLog({
    actorId: data.user.id,
    action: 'signin',
    ip,
    metadata: { mfa: mfaWasVerified, passkey: passkeyWasVerified, admin_session: isAdminSession }
  });

  return res.status(200).json({
    user: {
      id: data.user.id,
      email: data.user.email,
      profile: profile || {
        role: 'student',
        track: null,
        class_name: null,
        onboarding_completed: false,
        is_approved_teacher: false,
        approved_track: null,
        active_level_id: null,
        active_group_id: null
      }
    },
    csrf_token: csrfToken,
    teacher_pending: profile?.role === 'teacher' && !profile?.is_approved_teacher
  });
}

async function signout(req, res, ctx) {
  if (ctx.authenticated && ctx.sessionId) {
    await supabase.from('user_sessions').update({ is_active: false }).eq('id', ctx.sessionId);
    await auditLog({ actorId: ctx.userId, action: 'signout', ip: getClientIp(req) });
  }

  clearSessionCookie(res);

  return res.status(200).json({ success: true });
}

async function updateProfile(req, res, ctx) {
  if (!ctx.authenticated) throw new SecurityError('Authentication required', 401);

  const body = await parseAndValidateBody(req);
  const trimmedName = (body.full_name || '').trim();

  if (!trimmedName || trimmedName.length < 2 || trimmedName.length > 100) throw new SecurityError('Full name must be between 2 and 100 characters', 400);
  if (/[<>]/.test(trimmedName)) throw new SecurityError('Full name contains invalid characters', 400);

  const { data, error } = await supabase.auth.admin.updateUserById(ctx.userId, {
    user_metadata: { full_name: trimmedName }
  });

  if (error) throw new SecurityError('Failed to update profile', 500);

  return res.status(200).json({ user: { id: data.user.id, email: data.user.email, full_name: trimmedName } });
}

async function changePassword(req, res, ctx) {
  if (!ctx.authenticated) throw new SecurityError('Authentication required', 401);

  const ip = getClientIp(req);

  if (!(await rateLimiter.check(ip, ctx.userId, 'change_password'))) throw new SecurityError('Too many requests', 429);

  const body = await parseAndValidateBody(req);
  const { current_password, new_password, captcha_token } = body;

  if (!current_password || !new_password) throw new SecurityError('Current and new password are required', 400);
  if (!captcha_token || typeof captcha_token !== 'string' || captcha_token.length > 4096) {
    throw new SecurityError('Please complete the verification challenge.', 400);
  }
  assertPasswordPolicy(new_password, SecurityError);
  if (new_password === current_password) throw new SecurityError('New password must be different from current password', 400);

  const breachCheck = await checkPasswordBreached(new_password);

  if (breachCheck.breached) throw new SecurityError('This password has appeared in known data breaches. Please choose a different password.', 400);

  const { data: authUser } = await supabase.auth.admin.getUserById(ctx.userId);

  if (!authUser?.user) throw new SecurityError('Account not found', 404);

  const authClient = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, {
    global: { fetch: fetchWithTimeout },
    auth: { autoRefreshToken: false, persistSession: false }
  });

  const { error: verifyError } = await authClient.auth.signInWithPassword({
    email: authUser.user.email,
    password: current_password,
    options: { captchaToken: captcha_token }
  });

  if (verifyError) throw new SecurityError('Current password is incorrect', 401);

  const { error: updateError } = await supabase.auth.admin.updateUserById(ctx.userId, {
    password: new_password
  });

  if (updateError) throw new SecurityError('Failed to change password', 500);

  await supabase.from('user_sessions').update({ is_active: false }).eq('user_id', ctx.userId).eq('is_active', true).neq('id', ctx.sessionId);

  await createNotification(ctx.userId, 'password_changed', {});
  await auditLog({ actorId: ctx.userId, action: 'change_password', ip });

  return res.status(200).json({ success: true });
}

async function handoffCreate(req, res, ctx) {
  // A stale or revoked device binding is a re-verification state, not an account
  // compromise signal. Require a fresh sign-in so the existing device-approval
  // flow can rebind this browser using the administrator recovery code.
  if (
    ctx.adminIdentity?.admin_role &&
    !ctx.adminLocked &&
    !ctx.adminIdentity.is_locked &&
    !ctx.adminIdentity.ip_rejected &&
    !ctx.trustedDeviceVerified
  ) {
    await auditLog({
      actorId: ctx.userId,
      actorRole: ctx.adminIdentity.admin_role,
      action: 'admin_handoff_device_reapproval_required',
      ip: getClientIp(req)
    });

    return res.status(409).json({
      error: 'This administrator device needs to be verified again. Please sign in to reapprove this device.',
      device_approval_required: true,
      reauthentication_required: true
    });
  }

  requireAdmin(ctx);

  const ip = getClientIp(req);

  if (!(await rateLimiter.check(ip, ctx.userId, 'handoff_create'))) throw new SecurityError('Too many requests', 429);

  // Carry the originating session ID inside the opaque, one-time bearer token.
  // The token hash is stored server-side; the browser never supplies a device ID.
  const token = Buffer.from(JSON.stringify({
    session_id: String(ctx.sessionId),
    nonce: crypto.randomBytes(32).toString('base64url')
  })).toString('base64url');

  await supabase.from('admin_handoff_tokens').insert({
    token_hash: hashToken(token),
    user_id: ctx.userId,
    creator_ip: ip,
    creator_ip_network: getIpNetwork(ip),
    expires_at: new Date(Date.now() + 60000).toISOString()
  });

  await auditLog({ actorId: ctx.userId, actorRole: ctx.adminData?.admin_role, action: 'handoff_create', ip });

  return res.status(200).json({ token });
}

async function handoffExchange(req, res) {
  const ip = getClientIp(req);

  if (!(await rateLimiter.check(ip, null, 'handoff_exchange'))) throw new SecurityError('Too many requests', 429);

  const body = await parseAndValidateBody(req);
  if (!body.token || typeof body.token !== 'string' || body.token.length > 2048) {
    throw new SecurityError('Invalid token', 400);
  }

  let handoffPayload;
  try {
    handoffPayload = JSON.parse(Buffer.from(body.token, 'base64url').toString('utf8'));
  } catch {
    throw new SecurityError('Invalid or expired token', 401);
  }

  const sourceSessionId = String(handoffPayload?.session_id || '').trim();
  const nonce = String(handoffPayload?.nonce || '');
  if (!sourceSessionId || !/^[A-Za-z0-9_-]{40,64}$/.test(nonce)) {
    throw new SecurityError('Invalid or expired token', 401);
  }

  const hashedToken = hashToken(body.token);
  const { data: row, error: lookupError } = await supabase
    .from('admin_handoff_tokens')
    .select('token_hash, user_id, creator_ip_network, expires_at')
    .eq('token_hash', hashedToken)
    .eq('used', false)
    .maybeSingle();

  if (lookupError || !row || new Date(row.expires_at) < new Date()) {
    throw new SecurityError('Invalid or expired token', 401);
  }

  if (row.creator_ip_network && row.creator_ip_network !== getIpNetwork(ip)) {
    await supabase.from('admin_handoff_tokens').update({ used: true }).eq('token_hash', hashedToken).eq('used', false);
    throw new SecurityError('Invalid or expired token', 401);
  }

  // Consume the token with a conditional update so two concurrent exchanges
  // cannot both create an administrator session.
  const { data: consumed, error: consumeError } = await supabase
    .from('admin_handoff_tokens')
    .update({ used: true })
    .eq('token_hash', hashedToken)
    .eq('used', false)
    .select('user_id, creator_ip_network')
    .maybeSingle();

  if (consumeError || !consumed || consumed.user_id !== row.user_id) {
    throw new SecurityError('Invalid or expired token', 401);
  }

  const { data: sourceSession, error: sourceSessionError } = await supabase
    .from('user_sessions')
    .select('id, user_id, is_active, device_id, mfa_verified, passkey_verified, admin_session_reference_hash, admin_session_reference_expires_at, expires_at')
    .eq('id', sourceSessionId)
    .eq('user_id', row.user_id)
    .eq('is_active', true)
    .gt('expires_at', new Date().toISOString())
    .maybeSingle();

  if (sourceSessionError || !sourceSession?.device_id) {
    throw new SecurityError('The administrator sign-in session is no longer active. Please sign in again.', 401);
  }

  const adminData = await isAdmin(row.user_id, ip);
  if (!adminData?.admin_role || adminData.is_locked || adminData.ip_rejected) {
    throw new SecurityError('Administrator access is no longer authorized', 403);
  }

  const { data: authResult, error: authError } = await supabase.auth.admin.getUserById(row.user_id);
  const authUser = authResult?.user;
  if (authError || !authUser?.email || !authUser.email_confirmed_at || !authUser.updated_at) {
    throw new SecurityError('Unable to verify administrator identity', 403);
  }

  const deviceIdHash = crypto.createHash('sha256').update(String(sourceSession.device_id)).digest('hex');
  const { data: trustedDevice, error: trustedDeviceError } = await supabase
    .from('admin_trusted_devices')
    .select('id, email_normalized, password_updated_at')
    .eq('admin_user_id', row.user_id)
    .eq('device_id_hash', deviceIdHash)
    .is('revoked_at', null)
    .gt('expires_at', new Date().toISOString())
    .maybeSingle();

  const trustedDeviceValid = !trustedDeviceError && !!trustedDevice && isAdminDeviceBindingCurrent({
    storedEmail: trustedDevice.email_normalized,
    storedPasswordUpdatedAt: trustedDevice.password_updated_at,
    email: authUser.email,
    passwordUpdatedAt: authUser.updated_at
  });

  const referenceValid = !!sourceSession.admin_session_reference_expires_at
    && new Date(sourceSession.admin_session_reference_expires_at).getTime() > Date.now()
    && verifyAdminSessionReferenceHash(sourceSession.admin_session_reference_hash, {
      email: authUser.email,
      userId: row.user_id,
      sessionId: sourceSession.id,
      deviceId: sourceSession.device_id
    });

  if (
    !adminData.mfa_enabled ||
    !trustedDeviceValid ||
    !sourceSession.mfa_verified ||
    !referenceValid ||
    (adminData.passkey_enabled && !sourceSession.passkey_verified)
  ) {
    await auditLog({
      actorId: row.user_id,
      actorRole: adminData.admin_role,
      action: 'admin_handoff_source_session_rejected',
      ip
    });
    throw new SecurityError('The originating administrator device or verification is no longer valid. Sign in again to reapprove it.', 403);
  }

  const session = await createUserSession(
    row.user_id,
    ip,
    req.headers['user-agent'],
    req,
    !!sourceSession.mfa_verified,
    true,
    !!sourceSession.passkey_verified,
    sourceSession.device_id
  );

  setSessionCookie(res, session.access_token, session.max_age_ms, session.device_id);

  const csrfToken = generateCsrfToken(session.csrf_secret, session.fingerprint);
  await auditLog({ actorId: row.user_id, actorRole: adminData.admin_role, action: 'handoff_exchange', ip });

  return res.status(200).json({ user: { id: row.user_id, email: authUser.email }, csrf_token: csrfToken });
}

function getServerDeviceId(req) {
  const cookies = parseCookies(req);
  const existing = String(cookies['__Host-aliver_device'] || cookies.aliver_device || '').trim();

  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(existing)) {
    return existing;
  }

  return crypto.randomUUID();
}

function setDeviceCookie(res, deviceId) {
  const cookies = [
    `__Host-aliver_device=${deviceId}; HttpOnly; Secure; SameSite=Lax; Max-Age=${Math.floor(USER_SESSION_MAX_AGE_MS / 1000)}; Path=/`,
    'aliver_device=; HttpOnly; Secure; SameSite=Lax; Max-Age=0; Path=/'
  ];

  const existing = res.getHeader('Set-Cookie');
  const existingCookies = existing == null ? [] : Array.isArray(existing) ? existing : [existing];
  res.setHeader('Set-Cookie', [...existingCookies, ...cookies]);
}

async function createUserSession(userId, ip, userAgent, req, mfaVerified = false, isAdminSession = false, passkeyVerified = false, trustedDeviceId = null) {
  const sessionToken = generateSessionToken();
  let deviceId;
  try {
    deviceId = resolveSessionDeviceId({
      isAdminSession,
      approvedDeviceId: trustedDeviceId,
      requestDeviceId: isAdminSession ? null : getServerDeviceId(req)
    });
  } catch {
    throw new SecurityError('Administrator device approval is required before creating an admin session', 403);
  }
  const hashedToken = hashToken(sessionToken);
  const csrfSecret = crypto.randomBytes(32).toString('hex');
  const maxAgeMs = isAdminSession ? ADMIN_SESSION_MAX_AGE_MS : USER_SESSION_MAX_AGE_MS;
  const expiresAt = new Date(Date.now() + maxAgeMs).toISOString();
  const fingerprint = getSessionFingerprint(req, userId);
  const ipNetwork = getIpNetwork(ip);
  const deviceMetadata = getDeviceMetadata(req, { deviceId });
  const { data: adminAuthUser, error: adminAuthUserError } = isAdminSession
    ? await supabase.auth.admin.getUserById(userId)
    : { data: null, error: null };
  if (isAdminSession && (adminAuthUserError || !adminAuthUser?.user?.email)) {
    throw new SecurityError('Unable to verify administrator email for session binding', 500);
  }

  const { data: createdSession, error: createError } = await supabase
    .from('user_sessions')
    .insert({
      user_id: userId,
      session_token_hash: hashedToken,
      ip_address: ip,
      user_agent: (userAgent || '').substring(0, 500),
      device_id: deviceMetadata.device_id,
      device_model: deviceMetadata.device_model,
      device_platform: deviceMetadata.device_platform,
      device_os_version: deviceMetadata.device_os_version,
      device_browser: deviceMetadata.device_browser,
      device_browser_version: deviceMetadata.device_browser_version,
      expires_at: expiresAt,
      is_active: true,
      fingerprint,
      csrf_secret: csrfSecret,
      mfa_verified: mfaVerified,
      passkey_verified: passkeyVerified,
      ip_network: ipNetwork,
      network_mismatch_count: 0,
      fingerprint_mismatch_count: 0,
      session_max_age_ms: maxAgeMs,
      created_at: new Date().toISOString()
    })
    .select('id')
    .single();

  if (createError || createdSession?.id == null) {
    console.error('[SESSION_CREATE_ERROR]', createError?.code || 'unknown', createError?.message || 'Session insert returned no ID');
    throw new SecurityError('Failed to create session', 500);
  }

  const sessionId = String(createdSession.id);
  const adminSessionReferenceHash = isAdminSession && mfaVerified
    ? createAdminSessionReferenceHash({
        email: adminAuthUser.user.email,
        userId,
        sessionId,
        deviceId
      })
    : null;

  if (adminSessionReferenceHash) {
    const { error: referenceError } = await supabase
      .from('user_sessions')
      .update({
        admin_session_reference_hash: adminSessionReferenceHash,
        admin_session_reference_expires_at: expiresAt
      })
      .eq('id', createdSession.id)
      .eq('user_id', userId)
      .eq('session_token_hash', hashedToken);

    if (referenceError) {
      await supabase.from('user_sessions').delete().eq('id', createdSession.id).eq('user_id', userId);
      console.error('[SESSION_REFERENCE_STORE_ERROR]', referenceError.code || 'unknown', referenceError.message || 'Reference update failed');
      throw new SecurityError('Failed to create session', 500);
    }
  }

  return { access_token: sessionToken, expires_at: expiresAt, csrf_secret: csrfSecret, fingerprint, max_age_ms: maxAgeMs, device_id: deviceId };
}

function setSessionCookie(res, token, maxAgeMs, deviceId = null) {
  const maxAgeSeconds = Math.floor((maxAgeMs || USER_SESSION_MAX_AGE_MS) / 1000);
  const cookies = [
    `session=${token}; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${maxAgeSeconds}; Path=/`
  ];

  if (deviceId) {
    cookies.push(
      `__Host-aliver_device=${deviceId}; HttpOnly; Secure; SameSite=Lax; Max-Age=${Math.floor(USER_SESSION_MAX_AGE_MS / 1000)}; Path=/`,
      'aliver_device=; HttpOnly; Secure; SameSite=Lax; Max-Age=0; Path=/'
    );
  }

  res.setHeader('Set-Cookie', cookies);
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', [
    'session=; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0; Path=/'
  ]);
}