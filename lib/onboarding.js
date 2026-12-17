import { supabase } from './core.js';
import { SecurityError } from './security-middleware.js';

export async function handler(req, res, path) {
  if (req.method !== 'GET' || path !== 'entry_options') {
    throw new SecurityError('Invalid action', 400);
  }

  const { data, error } = await supabase
    .from('platform_entry_options')
    .select('option_key, title, description, action_label, destination, illustration_path, display_order')
    .eq('is_active', true)
    .order('display_order', { ascending: true });

  if (error) {
    throw new SecurityError('Unable to load platform options', 500);
  }

  res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=120');
  return res.status(200).json(data || []);
}
