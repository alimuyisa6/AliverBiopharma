update public.platform_service_options
set destination = case option_key
  when 'tutor_marketplace' then '/register?journey=tutor'
  when 'advertising' then '/register?journey=advertiser'
  else destination
end,
updated_at = now()
where option_key in ('tutor_marketplace', 'advertising');
