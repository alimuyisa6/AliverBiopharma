create table if not exists public.platform_service_options (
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
  constraint platform_service_options_key_format check (option_key ~ '^[a-z][a-z0-9_]*$'),
  constraint platform_service_options_destination_local check (destination like '/%' and destination not like '//%'),
  constraint platform_service_options_illustration_local check (illustration_path like '/%')
);

alter table public.platform_service_options enable row level security;

insert into public.platform_service_options (
  option_key, title, description, action_label, destination, illustration_path, display_order, is_active
)
values
  ('teach', 'Teach with Aliver', 'Share your knowledge with learners through Aliver’s teaching programme. Teacher applications are reviewed before teaching access is granted.', 'Apply to teach', '/register?journey=teach', '/images/onboarding/teach.svg', 1, true),
  ('tutor_marketplace', 'Offer tutoring', 'Create a tutoring profile, describe the subjects you support and connect with learners seeking individual guidance.', 'Explore tutoring', '/tutor/apply', '/images/onboarding/tutoring.svg', 2, true),
  ('advertising', 'Advertise with Aliver', 'Promote relevant products, services or institutions to the audiences that matter to your organisation.', 'Explore advertising', '/advertise', '/images/onboarding/advertising.svg', 3, true)
on conflict (option_key) do update set
  title = excluded.title,
  description = excluded.description,
  action_label = excluded.action_label,
  destination = excluded.destination,
  illustration_path = excluded.illustration_path,
  display_order = excluded.display_order,
  is_active = excluded.is_active,
  updated_at = now();
