update public.platform_entry_options
set destination = '/onboarding/learn',
    updated_at = now()
where option_key = 'learn';
