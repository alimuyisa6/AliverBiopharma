import { supabase } from './core.js';
import { SecurityError } from './security-middleware.js';

export async function getRegistrationJourney(journeyKey) {
  const query = supabase
    .from('platform_registration_journeys')
    .select('journey_key, option_table, option_key, account_pathway, required_role, journey_mode, destination, authenticated_destination, access_check')
    .eq('is_active', true);

  const { data: journey, error } = await (
    typeof journeyKey === 'string' && journeyKey.trim()
      ? query.eq('journey_key', journeyKey.trim())
      : query.eq('is_default', true)
  ).maybeSingle();

  if (error) throw new SecurityError('Unable to load registration pathway configuration', 500);
  if (!journey) return null;

  const { data: option, error: optionError } = await supabase
    .from(journey.option_table)
    .select('option_key, title, description, action_label')
    .eq('option_key', journey.option_key)
    .eq('is_active', true)
    .maybeSingle();

  if (optionError) throw new SecurityError('Unable to verify registration pathway availability', 500);
  return option ? { ...journey, option_title: option.title, option_description: option.description, action_label: option.action_label } : null;
}

export async function hasActiveServiceMembership(userId, serviceKey) {
  if (!userId || !serviceKey) return false;
  const { data, error } = await supabase
    .from('user_service_memberships')
    .select('service_key')
    .eq('user_id', userId)
    .eq('service_key', serviceKey)
    .eq('membership_status', 'active')
    .maybeSingle();
  if (error) throw new SecurityError('Unable to verify service access', 500);
  return Boolean(data);
}
