import { supabase } from './core.js';
import { SecurityError } from './security-middleware.js';

export async function getRegistrationJourney(journeyKey) {
  if (typeof journeyKey !== 'string' || !journeyKey.trim()) return null;

  const { data: journey, error } = await supabase
    .from('platform_registration_journeys')
    .select('journey_key, option_table, option_key, account_pathway, required_role, journey_mode, default_role, destination, authenticated_destination, access_check')
    .eq('journey_key', journeyKey.trim())
    .eq('is_active', true)
    .maybeSingle();

  if (error) throw new SecurityError('Unable to load registration pathway configuration', 500);
  if (!journey) return null;

  const { data: option, error: optionError } = await supabase
    .from(journey.option_table)
    .select('option_key')
    .eq('option_key', journey.option_key)
    .eq('is_active', true)
    .maybeSingle();

  if (optionError) throw new SecurityError('Unable to verify registration pathway availability', 500);
  return option ? journey : null;
}
