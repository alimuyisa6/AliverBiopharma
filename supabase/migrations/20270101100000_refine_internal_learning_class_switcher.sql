UPDATE public.level_ui_config
SET branding = jsonb_set(
  COALESCE(branding, '{}'::jsonb),
  '{tagline}',
  '"Advanced biology for Form 5 and Form 6"'::jsonb,
  true
),
features = jsonb_set(
  COALESCE(features, '{}'::jsonb),
  '{show_class_switcher}',
  'true'::jsonb,
  true
),
updated_at = now()
WHERE level_id = 'A Level';
