create table if not exists public.ad_public_content (
  content_key text primary key,
  content_type text not null check (content_type in ('benefit', 'landing_copy')),
  title text not null,
  description text not null,
  icon_key text not null,
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ad_landing_audiences (
  level_id text primary key references public.curriculum_levels(id) on update cascade on delete restrict,
  title text not null,
  description text not null,
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ad_workflow_steps (
  step_key text primary key,
  title text not null,
  heading text not null,
  description text not null,
  icon_key text not null,
  display_order integer not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ad_workflow_field_rules (
  field_key text primary key,
  step_key text not null references public.ad_workflow_steps(step_key) on update cascade on delete cascade,
  is_required boolean not null default false,
  validation_type text not null check (validation_type in ('text', 'email', 'url', 'category', 'scope', 'placement', 'duration', 'level', 'group', 'date')),
  max_length integer,
  validation_message text not null,
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (max_length is null or max_length > 0)
);

create table if not exists public.ad_payment_methods (
  method_key text primary key,
  label text not null,
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ad_workflow_settings (
  setting_key text primary key,
  setting_value text not null,
  updated_at timestamptz not null default now()
);

insert into public.ad_public_content (content_key, content_type, title, description, icon_key, display_order)
values
  ('relevant_learners', 'benefit', 'Relevant learners', 'Choose the Biology level, class or Pharmacy programme you want to reach.', 'audience', 1),
  ('clear_campaigns', 'benefit', 'Clear campaigns', 'Add a headline and an image to your advert.', 'campaign', 2),
  ('responsible_advertising', 'benefit', 'Responsible advertising', 'We review every advert before it goes live.', 'review', 3),
  ('hero_title', 'landing_copy', 'Reach Biology and Pharmacy learners.', 'Show your organisation to Biology and Pharmacy learners.', 'campaign', 1),
  ('hero_primary_action', 'landing_copy', 'Start your campaign', '', 'campaign', 2),
  ('hero_secondary_action', 'landing_copy', 'See how it works', '', 'review', 3),
  ('audiences_heading', 'landing_copy', 'Choose who sees your advert.', 'Pick the learners you want to reach.', 'audience', 4),
  ('benefits_heading', 'landing_copy', 'Why advertise with Aliver?', 'Share opportunities that fit what learners study.', 'review', 5),
  ('cta_heading', 'landing_copy', 'Ready to advertise?', 'Choose your audience, write your advert and send it for review.', 'campaign', 6),
  ('cta_action', 'landing_copy', 'Create campaign', '', 'campaign', 7),
  ('trust_heading', 'landing_copy', 'Checked before it goes live', 'We check every advert before it appears on Aliver.', 'review', 8),
  ('audience_badge_heading', 'landing_copy', 'A focused learning audience', 'Biology and Pharmacy learners', 'audience', 9)
on conflict (content_key) do update set
  content_type = excluded.content_type,
  title = excluded.title,
  description = excluded.description,
  icon_key = excluded.icon_key,
  display_order = excluded.display_order,
  is_active = true,
  updated_at = now();

insert into public.ad_landing_audiences (level_id, title, description, display_order)
values
  ('O Level', 'Biology O-Level', 'O-Level Biology learners in Forms 1–4.', 1),
  ('A Level', 'Biology A-Level', 'A-Level Biology learners in Forms 5–6.', 2),
  ('Pharmacy', 'Pharmacy', 'Pharmacy certificate, diploma and degree students.', 3)
on conflict (level_id) do update set
  title = excluded.title,
  description = excluded.description,
  display_order = excluded.display_order,
  is_active = true,
  updated_at = now();

insert into public.ad_workflow_steps (step_key, title, heading, description, icon_key, display_order)
values
  ('organisation', 'Organisation', 'About your organisation.', 'Tell us who is running this campaign.', 'organisation', 1),
  ('campaign', 'Campaign', 'Your advert.', 'Write a clear message for learners.', 'campaign', 2),
  ('audience', 'Audience', 'Choose your audience.', 'Choose the learners you want to reach.', 'audience', 3),
  ('placement', 'Placement', 'Where and when should it appear?', 'We will confirm availability when you submit.', 'placement', 4),
  ('review', 'Review', 'Check your advert.', 'Check everything before you submit. Payment and review come next.', 'review', 5)
on conflict (step_key) do update set
  title = excluded.title,
  heading = excluded.heading,
  description = excluded.description,
  icon_key = excluded.icon_key,
  display_order = excluded.display_order,
  is_active = true,
  updated_at = now();

insert into public.ad_workflow_field_rules (field_key, step_key, is_required, validation_type, max_length, validation_message, display_order)
values
  ('advertiserName', 'organisation', true, 'text', 200, 'Enter your organisation or advertiser name.', 1),
  ('contactEmail', 'organisation', true, 'email', 254, 'Enter a valid contact email address.', 2),
  ('contactPhone', 'organisation', false, 'text', 60, 'Enter a valid contact phone number.', 3),
  ('website', 'organisation', false, 'url', 2048, 'Enter a valid website address.', 4),
  ('campaignTitle', 'campaign', true, 'text', 200, 'Enter a campaign title.', 1),
  ('categoryId', 'campaign', true, 'category', null, 'Choose an active campaign category.', 2),
  ('landingUrl', 'campaign', true, 'url', 2048, 'Enter a valid landing page address.', 3),
  ('headline', 'campaign', true, 'text', 180, 'Add a headline for your advert.', 4),
  ('bodyText', 'campaign', false, 'text', 5000, 'The advert message is too long.', 5),
  ('ctaText', 'campaign', false, 'text', 80, 'The button text is too long.', 6),
  ('scopeId', 'audience', true, 'scope', null, 'Choose which learners should see your campaign.', 1),
  ('levelId', 'audience', false, 'level', null, 'Choose an active learning level.', 2),
  ('className', 'audience', false, 'group', 120, 'Choose a class or programme from the selected level.', 3),
  ('placementId', 'placement', true, 'placement', null, 'Choose an active advert placement.', 1),
  ('durationTierId', 'placement', true, 'duration', null, 'Choose an active campaign duration.', 2),
  ('startDate', 'placement', true, 'date', null, 'Choose a valid campaign start date.', 3)
on conflict (field_key) do update set
  step_key = excluded.step_key,
  is_required = excluded.is_required,
  validation_type = excluded.validation_type,
  max_length = excluded.max_length,
  validation_message = excluded.validation_message,
  display_order = excluded.display_order,
  is_active = true,
  updated_at = now();

insert into public.ad_payment_methods (method_key, label, display_order)
values
  ('mtn_momo', 'MTN Mobile Money', 1),
  ('airtel_money', 'Airtel Money', 2),
  ('bank_transfer', 'Bank transfer', 3),
  ('cash', 'Cash', 4),
  ('other', 'Other', 5)
on conflict (method_key) do update set
  label = excluded.label,
  display_order = excluded.display_order,
  is_active = true,
  updated_at = now();

insert into public.ad_workflow_settings (setting_key, setting_value)
values
  ('default_cta_text', 'Learn more'),
  ('start_date_offset_days', '1')
on conflict (setting_key) do update set
  setting_value = excluded.setting_value,
  updated_at = now();

alter table public.ad_public_content enable row level security;
alter table public.ad_landing_audiences enable row level security;
alter table public.ad_workflow_steps enable row level security;
alter table public.ad_workflow_field_rules enable row level security;
alter table public.ad_payment_methods enable row level security;
alter table public.ad_workflow_settings enable row level security;

revoke all on public.ad_public_content from anon, authenticated;
revoke all on public.ad_landing_audiences from anon, authenticated;
revoke all on public.ad_workflow_steps from anon, authenticated;
revoke all on public.ad_workflow_field_rules from anon, authenticated;
revoke all on public.ad_payment_methods from anon, authenticated;
revoke all on public.ad_workflow_settings from anon, authenticated;

grant all on public.ad_public_content to service_role;
grant all on public.ad_landing_audiences to service_role;
grant all on public.ad_workflow_steps to service_role;
grant all on public.ad_workflow_field_rules to service_role;
grant all on public.ad_payment_methods to service_role;
grant all on public.ad_workflow_settings to service_role;
