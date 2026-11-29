import { supabase } from './core.js';

const TEMPLATE_DEFAULTS = {
  listing_expired: ['Tutor listing expired', 'Your tutor listing expired on {{expiry_date}}. Renew it to become visible to learners again.', 'system', 'calendar-x', '#D97706', 'normal', '/tutor-dashboard', 'Renew listing'],
  welcome: ['Welcome to AliverBiopharm', 'Your learning journey starts here. Explore your resources and keep growing.', 'account', 'sparkles', '#2563EB', 'normal', '/dashboard', 'Open dashboard'],
  new_login: ['New sign-in detected', 'A new sign-in was detected from {device}. If this was not you, secure your account.', 'security', 'shield-check', '#D97706', 'high', '/profile', 'Review account'],
  password_changed: ['Password updated', 'Your account password was changed successfully.', 'account', 'lock', '#16A34A', 'high', '/profile', 'View profile'],
  quiz_passed: ['Assessment passed', 'You passed {topic_name} with {score}%. Keep building your mastery.', 'learning', 'trophy', '#16A34A', 'normal', '/quiz', 'View results'],
  quiz_failed: ['Assessment completed', 'Your result for {topic_name} was {score}%. Review the feedback and try again.', 'learning', 'book-open', '#D97706', 'normal', '/quiz', 'Review assessment'],
  quiz_pending_review: ['Assessment awaiting review', 'Your assessment for {topic_name} has been submitted and is awaiting review.', 'learning', 'clock', '#2563EB', 'normal', '/quiz/review', 'View review'],
  quiz_auto_submitted: ['Assessment submitted automatically', 'Your assessment for {topic_name} was automatically submitted after the session limit.', 'learning', 'alert-circle', '#D97706', 'high', '/quiz', 'View assessment'],
  review_due: ['Revision is due', 'You have learning material ready for revision. A short review now can strengthen your recall.', 'learning', 'calendar', '#2563EB', 'normal', '/recall', 'Start revision'],
  mastery_achieved: ['Mastery achieved', 'You have reached a new mastery milestone in {topic_name}.', 'learning', 'award', '#16A34A', 'normal', '/dashboard', 'View progress'],
  quiz_streak: ['Learning streak extended', 'You have maintained your learning streak. Keep the momentum going.', 'learning', 'flame', '#D97706', 'normal', '/dashboard', 'View progress'],
  payment_received: ['Payment received', 'A payment was received successfully. {display_name}', 'payments', 'wallet', '#16A34A', 'normal', '/profile', 'View account'],
  subscription_activated: ['Subscription activated', 'Your {plan_name} subscription is now active.', 'payments', 'badge-check', '#16A34A', 'high', '/profile', 'View subscription'],
  subscription_payment_rejected: ['Payment needs attention', 'Your subscription payment could not be approved. {reason}', 'payments', 'alert-circle', '#DC2626', 'high', '/profile', 'Review payment'],
  session_payment_held: ['Session payment secured', 'A session payment of {amount} {currency} has been secured.', 'payments', 'lock', '#2563EB', 'normal', '/classroom', 'View classroom'],
  session_payment_released: ['Session payment released', 'A session payment of {amount} {currency} has been released.', 'payments', 'wallet', '#16A34A', 'normal', '/classroom', 'View classroom'],
  session_payment_disputed: ['Payment dispute opened', 'A payment dispute was opened. {reason}', 'payments', 'alert-triangle', '#D97706', 'high', '/classroom', 'View details'],
  dispute_resolved: ['Payment dispute resolved', 'The payment dispute has been resolved. {resolution}', 'payments', 'check-circle', '#16A34A', 'high', '/classroom', 'View details'],
  new_contact_request: ['New tutor contact request', '{requester_name} sent you a contact request.', 'tutors', 'user-plus', '#2563EB', 'normal', '/tutor-dashboard', 'View request'],
  tutor_accepted_request: ['Tutor request accepted', 'Your tutor contact request has been accepted.', 'tutors', 'check-circle', '#16A34A', 'normal', '/tutors', 'View tutors'],
  tutor_rejected_request: ['Tutor request update', 'Your tutor contact request was declined.', 'tutors', 'info', '#D97706', 'normal', '/tutors', 'View tutors'],
  verification_approved: ['Verification approved', 'Your {verification_type} verification has been approved.', 'tutors', 'badge-check', '#16A34A', 'normal', '/tutor-dashboard', 'View profile'],
  verification_rejected: ['Verification update', 'Your verification needs attention. {reason}', 'tutors', 'alert-circle', '#D97706', 'normal', '/tutor-dashboard', 'Review verification'],
  teacher_approved: ['Tutor application approved', 'Your tutor application has been approved.', 'tutors', 'badge-check', '#16A34A', 'high', '/tutor-dashboard', 'Open tutor dashboard'],
  teacher_rejected: ['Tutor application update', 'Your tutor application was not approved. {reason}', 'tutors', 'info', '#D97706', 'normal', '/profile', 'View account'],
  tutor_application_update: ['Tutor application updated', 'Your tutor application status is now {status}.', 'tutors', 'clipboard-check', '#2563EB', 'normal', '/tutor-dashboard', 'View application'],
  tutor_approved: ['Tutor application approved', 'Your tutor application has been approved.', 'tutors', 'badge-check', '#16A34A', 'high', '/tutor-dashboard', 'Open tutor dashboard'],
  tutor_rejected: ['Tutor application update', 'Your tutor application was not approved. {reason}', 'tutors', 'info', '#D97706', 'normal', '/profile', 'View account'],
  chat_message_received: ['New support message', 'You have received a new message from the Aliver team.', 'classroom', 'message-circle', '#2563EB', 'normal', '/classroom', 'Open messages'],
  chat_request_accepted: ['Chat request accepted', 'Your chat request has been accepted.', 'classroom', 'message-circle', '#16A34A', 'normal', '/classroom', 'Open chat'],
  new_review: ['New tutor review', 'A learner left you a review with a rating of {rating}.', 'community', 'star', '#D97706', 'normal', '/tutor-dashboard', 'View review'],
  comment_reply: ['New comment reply', 'Someone replied to your comment on {content_type}.', 'community', 'message-square', '#2563EB', 'normal', '/community', 'View discussion'],
  account_suspended: ['Account restriction notice', 'An administrator has applied an account restriction. Contact support if you need help.', 'security', 'shield-alert', '#DC2626', 'high', '/contact', 'Contact support'],
  verification_tier_updated: ['Verification level updated', 'Your verification level has been updated to {tier}.', 'tutors', 'badge-check', '#16A34A', 'normal', '/tutor-dashboard', 'View profile'],
  institution_verified: ['Institution verified', '{institution_name} has been verified.', 'institutions', 'building', '#16A34A', 'normal', '/profile', 'View profile'],
  institution_rejected: ['Institution verification update', 'The verification for {institution_name} was not approved. {reason}', 'institutions', 'info', '#D97706', 'normal', '/profile', 'View profile'],
  affiliation_verified: ['Affiliation verified', 'Your affiliation with {institution_name} has been verified.', 'institutions', 'badge-check', '#16A34A', 'normal', '/profile', 'View profile'],
  affiliation_rejected: ['Affiliation update', 'Your affiliation with {institution_name} was not approved. {reason}', 'institutions', 'info', '#D97706', 'normal', '/profile', 'View profile'],
  note_downloaded: ['Resource downloaded', 'Your requested learning resource is ready. Keep learning.', 'learning', 'download', '#2563EB', 'low', '/notes', 'Browse resources'],
  resource_approved: ['Resource approved', 'Your submitted learning resource has been approved.', 'resources', 'check-circle', '#16A34A', 'normal', '/resources', 'View resources'],
  resource_rejected: ['Resource needs revision', 'Your submitted resource was not approved. {notes}', 'resources', 'alert-circle', '#D97706', 'normal', '/resources', 'Review resources'],
  newsletter_subscription: ['Newsletter subscription confirmed', 'You are subscribed to AliverBiopharm updates.', 'newsletter', 'mail', '#2563EB', 'low', '/', 'Visit Aliver']
};

const TEMPLATE_ALIASES = {
  teacher_approved: 'tutor_approved',
  teacher_rejected: 'tutor_rejected'
};

function interpolateTemplate(template, vars) {
  return String(template || '').replace(/\{\{(\w+)\}\}|\{(\w+)\}/g, (match, doubleKey, singleKey) => {
    const value = vars[doubleKey || singleKey];
    return value === undefined || value === null ? '' : String(value);
  }).replace(/\s{2,}/g, ' ').trim();
}

function fallbackTemplate(templateKey) {
  const values = TEMPLATE_DEFAULTS[templateKey];
  if (!values) return {
    template_key: templateKey,
    title_template: 'AliverBiopharm update',
    body_template: 'There is a new update on your AliverBiopharm account.',
    module: 'system',
    icon: 'bell',
    color: '#2563EB',
    priority: 'normal',
    action_url: null,
    action_text: null
  };
  return {
    template_key: templateKey,
    title_template: values[0],
    body_template: values[1],
    module: values[2],
    icon: values[3],
    color: values[4],
    priority: values[5],
    action_url: values[6],
    action_text: values[7]
  };
}

async function loadTemplate(templateKey) {
  const canonicalKey = TEMPLATE_ALIASES[templateKey] || templateKey;
  const { data, error } = await supabase
    .from('notification_templates')
    .select('template_key,title_template,body_template,module,icon,color,priority,is_active')
    .eq('template_key', canonicalKey)
    .maybeSingle();

  if (error) {
    console.error('[NOTIFICATIONS_TEMPLATE_LOOKUP]', JSON.stringify({ template_key: canonicalKey, error: error.message }));
  }

  if (data && data.is_active === false) return null;
  return { ...fallbackTemplate(canonicalKey), ...(data || {}), template_key: canonicalKey };
}

export async function createNotification(userId, templateKey, metadata = {}, overrides = {}) {
  if (!userId || !templateKey) {
    console.error('[NOTIFICATIONS_INVALID_EVENT]', JSON.stringify({ has_user: Boolean(userId), template_key: templateKey || null }));
    return null;
  }

  try {
    const template = await loadTemplate(templateKey);
    if (!template) return null;
    const { data: prefs, error: preferenceError } = await supabase
      .from('notification_preferences')
      .select('in_app')
      .eq('user_id', userId)
      .eq('module', template.module)
      .maybeSingle();

    if (preferenceError) {
      console.error('[NOTIFICATIONS_PREFERENCE_LOOKUP]', JSON.stringify({ user_id: userId, module: template.module, error: preferenceError.message }));
    } else if (prefs && prefs.in_app === false) {
      return null;
    }

    const vars = { ...metadata, site_name: metadata.site_name || 'AliverBiopharm' };
    const payload = {
      user_id: userId,
      template_key: template.template_key,
      module: template.module || 'system',
      title: interpolateTemplate(overrides.title || template.title_template, vars) || 'AliverBiopharm update',
      body: interpolateTemplate(overrides.body || template.body_template, vars) || 'There is a new update on your AliverBiopharm account.',
      icon: overrides.icon || template.icon || 'bell',
      color: overrides.color || template.color || '#2563EB',
      priority: overrides.priority || template.priority || 'normal',
      action_url: overrides.action_url || template.action_url || null,
      action_text: overrides.action_text || template.action_text || null,
      metadata: metadata && typeof metadata === 'object' ? metadata : {},
      expires_at: overrides.expires_at || null
    };

    const { data: notification, error } = await supabase
      .from('notifications')
      .insert(payload)
      .select('id')
      .single();

    if (error) throw error;

    const { error: deliveryError } = await supabase.from('notification_delivery_log').insert({
      notification_id: notification.id,
      user_id: userId,
      channel: 'in_app',
      status: 'sent',
      metadata: { template_key: template.template_key }
    });

    if (deliveryError) {
      console.error('[NOTIFICATIONS_DELIVERY_LOG]', JSON.stringify({ notification_id: notification.id, error: deliveryError.message }));
    }

    return notification;
  } catch (error) {
    console.error('[NOTIFICATIONS_CREATE_FAILED]', JSON.stringify({
      user_id: userId,
      template_key: templateKey,
      error: error && error.message ? error.message : 'Unknown notification error'
    }));
    return null;
  }
}

export async function createBulkNotifications(userIds, templateKey, metadata = {}, overrides = {}) {
  const uniqueIds = [...new Set((userIds || []).filter(Boolean))];
  const results = [];
  const concurrency = 5;

  for (let index = 0; index < uniqueIds.length; index += concurrency) {
    const batch = uniqueIds.slice(index, index + concurrency);
    const settled = await Promise.allSettled(batch.map((userId) => createNotification(userId, templateKey, metadata, overrides)));
    for (const result of settled) {
      if (result.status === 'fulfilled' && result.value) results.push(result.value);
    }
  }

  return results;
}

export async function createQuizNotification(userId, type, metadata = {}) {
  const normalizedType = String(type || '').toLowerCase();
  const templateKey = normalizedType === 'passed' || normalizedType === 'success'
    ? 'quiz_passed'
    : normalizedType === 'failed' || normalizedType === 'failure'
      ? 'quiz_failed'
      : normalizedType === 'pending' || normalizedType === 'pending_review'
        ? 'quiz_pending_review'
        : normalizedType;
  return createNotification(userId, templateKey, metadata);
}
