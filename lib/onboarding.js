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

  if (path === 'learning_options') {
    return getLearningOptions(req, res);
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

async function getLearningOptions(req, res) {
  const { level_id, group_id } = req.query || {};
  const { data: levels, error: levelsError } = await supabase
    .from('curriculum_levels')
    .select('id, display_name, kind, group_label, unit_label, display_order')
    .order('display_order', { ascending: true });

  if (levelsError) {
    throw new SecurityError('Unable to load learning programmes', 500);
  }

  if (!level_id) {
    res.setHeader('Cache-Control', 'public, s-maxage=120, stale-while-revalidate=240');
    return res.status(200).json({ levels: levels || [], groups: [], studies: [] });
  }

  const { data: level, error: levelError } = await supabase
    .from('curriculum_levels')
    .select('id, display_name, kind, group_label, unit_label')
    .eq('id', level_id)
    .maybeSingle();

  if (levelError || !level) {
    throw new SecurityError('Learning programme not found', 404);
  }

  const { data: groups, error: groupsError } = await supabase
    .from('curriculum_groups')
    .select('id, level_id, name, description, icon, sequence_order')
    .eq('level_id', level.id)
    .eq('is_active', true)
    .order('sequence_order', { ascending: true });

  if (groupsError) {
    throw new SecurityError('Unable to load learning groups', 500);
  }

  if (!group_id) {
    res.setHeader('Cache-Control', 'public, s-maxage=120, stale-while-revalidate=240');
    return res.status(200).json({ levels: levels || [], groups: groups || [], studies: [], selected_level: level });
  }

  const selectedGroup = (groups || []).find((group) => group.id === group_id);
  if (!selectedGroup) {
    throw new SecurityError('Learning group not found', 404);
  }

  const nodeType = level.unit_label === 'Course Unit' ? 'unit' : 'topic';
  const { data: studies, error: studiesError } = await supabase
    .from('curriculum_units')
    .select('id, group_id, name, code, icon, display_order, description, node_type, slug')
    .eq('group_id', selectedGroup.id)
    .eq('node_type', nodeType)
    .is('parent_id', null)
    .eq('is_active', true)
    .order('display_order', { ascending: true });

  if (studiesError) {
    throw new SecurityError('Unable to load study options', 500);
  }

  res.setHeader('Cache-Control', 'public, s-maxage=120, stale-while-revalidate=240');
  return res.status(200).json({
    levels: levels || [],
    groups: groups || [],
    studies: studies || [],
    selected_level: level,
    selected_group: selectedGroup,
    study_label: level.unit_label,
  });
}
