alter table public.subscription_plans
  add column if not exists badge_label text,
  add column if not exists duration_label text,
  add column if not exists billing_months integer,
  add column if not exists billing_caption_suffix text,
  add column if not exists action_label text not null default 'Continue';

alter table public.subscription_plans
  add constraint subscription_plans_billing_months_check
  check (billing_months is null or billing_months > 0);

update public.subscription_plans
set
  badge_label = case slug
    when 'monthly-access' then 'Flexible access'
    when 'quarterly-access' then 'Best balance'
    when 'annual-access' then 'Best value'
    else badge_label
  end,
  duration_label = case
    when duration_days = 1 then '1 day'
    else duration_days::text || ' days'
  end,
  billing_months = case when slug = 'annual-access' then 12 else null end,
  billing_caption_suffix = case when slug = 'annual-access' then 'per month, billed annually.' else null end,
  action_label = 'Continue with USDT';

create table if not exists public.subscription_plan_page_content (
  content_key text primary key,
  title text not null,
  description text not null default '',
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.subscription_plan_page_content (content_key, title, description, display_order)
values
  ('page_header', 'Subscription plans', 'Choose the access that suits your learning.', 1),
  ('section_header', 'Choose a plan', 'Get full access to your learning materials. Pay with USDT on TRON.', 2),
  ('empty_state', 'Premium plans are being prepared', 'Subscription options will appear here as soon as the plans are published.', 3),
  ('loading', 'Loading available plans…', '', 4),
  ('back_home', 'Back to home', '', 5)
on conflict (content_key) do update set
  title = excluded.title,
  description = excluded.description,
  display_order = excluded.display_order,
  is_active = true,
  updated_at = now();

alter table public.subscription_plan_page_content enable row level security;

revoke all on public.subscription_plan_page_content from anon, authenticated;
grant all on public.subscription_plan_page_content to service_role;
