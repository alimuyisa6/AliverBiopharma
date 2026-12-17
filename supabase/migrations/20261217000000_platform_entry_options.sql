create table if not exists public.platform_entry_options (
  option_key text primary key,
  title text not null,
  description text not null,
  action_label text not null,
  destination text not null,
  illustration_path text not null,
  display_order integer not null unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint platform_entry_options_key_format check (option_key ~ '^[a-z][a-z0-9_]*$'),
  constraint platform_entry_options_destination_local check (destination like '/%' and destination not like '//%'),
  constraint platform_entry_options_illustration_local check (illustration_path like '/%')
);

alter table public.platform_entry_options enable row level security;

insert into public.platform_entry_options (
  option_key,
  title,
  description,
  action_label,
  destination,
  illustration_path,
  display_order,
  is_active
)
values
  ('browse', 'Just browsing', 'Explore Aliver and see what is available. You do not need an account to look around.', 'Explore Aliver', '/', '/images/onboarding/browse.svg', 1, true),
  ('learn', 'To learn', 'Choose what you want to study and find the learning resources that suit your programme.', 'Explore learning', '/register?journey=learn', '/images/onboarding/learn.svg', 2, true),
  ('candidate', 'Seeking job opportunities', 'Build your professional profile and find opportunities that match your qualifications and experience.', 'Find opportunities', '/register?journey=candidate', '/images/onboarding/candidate.svg', 3, true),
  ('employer', 'Providing job opportunities', 'Register your organisation, complete verification and connect with suitable scientific professionals.', 'Register as an employer', '/register?journey=employer', '/images/onboarding/employer.svg', 4, true),
  ('service_provider', 'To teach, offer tutoring or advertise', 'Share your expertise, offer tutoring services or promote your organisation through Aliver.', 'Explore services', '/onboarding/services', '/images/onboarding/services.svg', 5, true)
on conflict (option_key) do update set
  title = excluded.title,
  description = excluded.description,
  action_label = excluded.action_label,
  destination = excluded.destination,
  illustration_path = excluded.illustration_path,
  display_order = excluded.display_order,
  is_active = excluded.is_active,
  updated_at = now();
