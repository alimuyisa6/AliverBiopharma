create table if not exists public.platform_registration_journeys (
  journey_key text primary key,
  option_table text not null,
  option_key text not null,
  account_pathway text not null,
  required_role text not null,
  journey_mode text not null,
  default_role text not null,
  destination text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint platform_registration_journeys_option_table check (option_table in ('platform_entry_options', 'platform_service_options')),
  constraint platform_registration_journeys_pathway check (account_pathway ~ '^[a-z][a-z0-9_]*$'),
  constraint platform_registration_journeys_role check (required_role in ('student', 'teacher')),
  constraint platform_registration_journeys_mode check (journey_mode in ('learning', 'teacher', 'service')),
  constraint platform_registration_journeys_default_role check (default_role in ('student', 'teacher')),
  constraint platform_registration_journeys_destination check (destination like '/%' and destination not like '//%')
);

alter table public.platform_registration_journeys enable row level security;

insert into public.platform_registration_journeys (
  journey_key, option_table, option_key, account_pathway, required_role, journey_mode, default_role, destination
)
values
  ('learn', 'platform_entry_options', 'learn', 'learn', 'student', 'learning', 'student', '/learning/setup'),
  ('teach', 'platform_service_options', 'teach', 'teach', 'teacher', 'teacher', 'teacher', '/register?journey=teach'),
  ('candidate', 'platform_entry_options', 'candidate', 'candidate', 'student', 'service', 'student', '/career-hub/candidate/profile'),
  ('employer', 'platform_entry_options', 'employer', 'employer', 'student', 'service', 'student', '/career-hub/employer/register'),
  ('advertiser', 'platform_service_options', 'advertising', 'advertiser', 'student', 'service', 'student', '/advertise/create'),
  ('tutor', 'platform_service_options', 'tutor_marketplace', 'tutor', 'student', 'service', 'student', '/tutor/apply')
on conflict (journey_key) do update set
  option_table = excluded.option_table,
  option_key = excluded.option_key,
  account_pathway = excluded.account_pathway,
  required_role = excluded.required_role,
  journey_mode = excluded.journey_mode,
  default_role = excluded.default_role,
  destination = excluded.destination,
  updated_at = now();

revoke all on public.platform_registration_journeys from anon, authenticated;
grant select, insert, update, delete on public.platform_registration_journeys to service_role;
