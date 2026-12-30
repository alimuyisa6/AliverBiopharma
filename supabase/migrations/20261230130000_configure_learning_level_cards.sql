alter table public.level_ui_config
  add column if not exists cover_image_path text;

update public.level_ui_config
set cover_image_path = case level_id
  when 'O Level' then '/images/illustrations/learning-journey.svg'
  when 'A Level' then '/images/illustrations/knowledge-structure.svg'
  when 'Pharmacy' then '/images/illustrations/learning-resources.svg'
  else cover_image_path
end,
features = coalesce(features, '{}'::jsonb) || jsonb_build_object('show_class_switcher', false)
where level_id in ('O Level', 'A Level', 'Pharmacy');