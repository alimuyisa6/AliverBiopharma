update public.platform_entry_options
set title = 'Find learning resources',
    description = 'Create your learner account first. After registration, set your learning country, programme and study units.',
    action_label = 'Create learner account',
    destination = '/register?journey=learn',
    updated_at = now()
where option_key = 'learn';