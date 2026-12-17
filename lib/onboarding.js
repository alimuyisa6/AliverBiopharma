import { supabase } from './core.js';
import { SecurityError } from './security-middleware.js';

const OPTION_QUERIES = {
  entry_options: {
    table: 'platform_entry_options',
    columns: 'option_key, title, description, action_label, destination, illustration_path, display_order',
  },
  service_options: {
    table: 'platform_service_options',
    columns: 'option_key, title, description, action_label, destination, illustration_path, display_order',
  },
};

export async function handler(req, res, path) {
  if (req.method !== 'GET') {
    throw new SecurityError('Method not allowed', 405);
  }

  const config = OPTION_QUERIES[path];
  if (!config) {
    throw new SecurityError('Invalid action', 400);
  }

  const { data, error } = await supabase
    .from(config.table)
    .select(config.columns)
    .eq('is_active', true)
    .order('display_order', { ascending: true });

  if (error) {
    throw new SecurityError('Unable to load platform options', 500);
  }

  res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=120');
  return res.status(200).json(data || []);
}
