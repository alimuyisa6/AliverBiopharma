update public.platform_service_options
set action_label = case option_key
  when 'tutor_marketplace' then 'Start tutor application'
  when 'advertising' then 'Create advertiser account'
  else action_label
end,
updated_at = now()
where option_key in ('tutor_marketplace', 'advertising');
