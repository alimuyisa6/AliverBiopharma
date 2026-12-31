alter table public.level_ui_config
  add column if not exists cover_image_path text;

update public.level_ui_config
set cover_image_path = case level_id
  when 'O Level' then '/images/learning-covers/o-level.svg'
  when 'A Level' then '/images/learning-covers/a-level.svg'
  when 'Pharmacy' then '/images/learning-covers/pharmacy.svg'
  else cover_image_path
end,
features = coalesce(features, '{}'::jsonb) || jsonb_build_object('show_class_switcher', false)
where level_id in ('O Level', 'A Level', 'Pharmacy');