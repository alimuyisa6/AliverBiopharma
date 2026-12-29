update public.platform_entry_options
set destination = '/register?journey=learn',
    updated_at = now()
where option_key = 'learn'
  and destination <> '/register?journey=learn';
