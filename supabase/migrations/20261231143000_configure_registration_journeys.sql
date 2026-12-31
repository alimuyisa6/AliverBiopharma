create table if not exists public.platform_registration_journeys (
  journey_key text primary key,
  option_table text not null,
  option_key text not null,
  account_pathway text not null,
  required_role text not null,
  journey_mode text not null,
  default_role text not null,
  destination text not null,
  authenticated_destination text,
  access_check text not null default 'none',
  is_default boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint platform_registration_journeys_option_table check (option_table in ('platform_entry_options', 'platform_service_options')),
  constraint platform_registration_journeys_pathway check (account_pathway ~ '^[a-z][a-z0-9_]*$'),
  constraint platform_registration_journeys_role check (required_role = 'student'),
  constraint platform_registration_journeys_mode check (journey_mode in ('learning', 'service')),
  constraint platform_registration_journeys_default_role check (default_role = 'student'),
  constraint platform_registration_journeys_destination check (destination like '/%' and destination not like '//%'),
  constraint platform_registration_journeys_authenticated_destination check (authenticated_destination is null or (authenticated_destination like '/%' and authenticated_destination not like '//%')),
  constraint platform_registration_journeys_access_check check (access_check in ('none', 'learning_setup', 'employer_membership', 'tutor_profile'))
);

alter table public.curriculum_levels
add column if not exists profile_track text;

update public.curriculum_levels
set profile_track = case id
  when 'O Level' then 'O-Level'
  when 'A Level' then 'A-Level'
  when 'Pharmacy' then 'Pharmacy'
  else profile_track
end
where id in ('O Level', 'A Level', 'Pharmacy');

create unique index if not exists platform_registration_journeys_single_default_idx
on public.platform_registration_journeys (is_default)
where is_default and is_active;

alter table public.platform_registration_journeys enable row level security;

insert into public.platform_registration_journeys (
  journey_key, option_table, option_key, account_pathway, required_role, journey_mode, default_role, destination, authenticated_destination, access_check, is_default
)
values
  ('learn', 'platform_entry_options', 'learn', 'learn', 'student', 'learning', 'student', '/learning/setup', '/dashboard', 'learning_setup', true),
  ('candidate', 'platform_entry_options', 'candidate', 'candidate', 'student', 'service', 'student', '/career-hub/candidate/profile', null, 'none', false),
  ('employer', 'platform_entry_options', 'employer', 'employer', 'student', 'service', 'student', '/career-hub/employer/register', '/career-hub/employer', 'employer_membership', false),
  ('advertiser', 'platform_service_options', 'advertising', 'advertiser', 'student', 'service', 'student', '/advertise/create', null, 'none', false),
  ('tutor', 'platform_service_options', 'tutor_marketplace', 'tutor', 'student', 'service', 'student', '/tutor/apply', '/tutor/dashboard', 'tutor_profile', false)
on conflict (journey_key) do update set
  option_table = excluded.option_table,
  option_key = excluded.option_key,
  account_pathway = excluded.account_pathway,
  required_role = excluded.required_role,
  journey_mode = excluded.journey_mode,
  default_role = excluded.default_role,
  destination = excluded.destination,
  authenticated_destination = excluded.authenticated_destination,
  access_check = excluded.access_check,
  is_default = excluded.is_default,
  updated_at = now();

revoke all on public.platform_registration_journeys from anon, authenticated;
grant select, insert, update, delete on public.platform_registration_journeys to service_role;

update public.platform_service_options
set is_active = false,
    updated_at = now()
where option_key = 'teach';

update public.platform_entry_options
set description = 'Offer one-to-one tutoring or promote relevant products and services to Aliver communities.',
    updated_at = now()
where option_key = 'service_provider';
