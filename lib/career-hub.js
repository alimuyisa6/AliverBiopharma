import { supabase } from './core.js';
import { requireAuth, SecurityError } from './security-middleware.js';

export async function handler(req, res, path, ctx) {
  if (req.method !== 'GET') {
    throw new SecurityError('Method not allowed', 405);
  }

  requireAuth(ctx);

  if (path === 'taxonomy') {
    return getTaxonomy(res);
  }

  throw new SecurityError('Invalid Career Hub action', 400);
}

async function getTaxonomy(res) {
  const { data, error } = await supabase.rpc('get_career_hub_taxonomy');

  if (error || !data || typeof data !== 'object') {
    console.error('[CAREER_HUB_TAXONOMY_ERROR]', JSON.stringify({
      code: error?.code || null,
      message: error?.message || 'Invalid taxonomy response'
    }));
    throw new SecurityError('Career Hub options are temporarily unavailable', 503);
  }

  return res.status(200).json(data);
}
