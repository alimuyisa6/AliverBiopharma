update public.platform_sections
set content = jsonb_set(
  content,
  '{call_to_action,button_url}',
  to_jsonb('/onboarding'::text),
  true
)
where section_key = 'about'
  and content->'call_to_action'->>'button_url' = '/register';
