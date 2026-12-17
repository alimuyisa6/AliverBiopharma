begin;

create table if not exists public.career_hub_employers (
  id uuid primary key default gen_random_uuid(),
  legal_name text not null,
  display_name text not null,
  registration_number text,
  organization_type text not null,
  country_code char(2) not null,
  region text,
  city text,
  website_url text,
  description text,
  contact_email text not null,
  contact_phone text,
  verification_status text not null default 'pending_review',
  verified_at timestamptz,
  verified_by uuid references public.admin_master(admin_id) on delete set null,
  verification_notes text,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint career_hub_employers_name_length check (char_length(btrim(legal_name)) between 2 and 200 and char_length(btrim(display_name)) between 2 and 160),
  constraint career_hub_employers_type_check check (organization_type in ('company','hospital','laboratory','pharmacy','research_institution','government','ngo','education','other')),
  constraint career_hub_employers_country_check check (country_code ~ '^[A-Z]{2}$'),
  constraint career_hub_employers_verification_check check (verification_status in ('pending_review','under_review','verified','rejected','suspended')),
  constraint career_hub_employers_contact_email_check check (contact_email ~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$'),
  constraint career_hub_employers_website_check check (website_url is null or website_url ~* '^https://')
);

create table if not exists public.career_hub_employer_members (
  id uuid primary key default gen_random_uuid(),
  employer_id uuid not null references public.career_hub_employers(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  member_role text not null default 'owner',
  membership_status text not null default 'active',
  invited_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint career_hub_employer_members_role_check check (member_role in ('owner','administrator','recruiter','viewer')),
  constraint career_hub_employer_members_status_check check (membership_status in ('invited','active','suspended','removed')),
  constraint career_hub_employer_members_unique unique (employer_id,user_id)
);

create table if not exists public.career_hub_opportunities (
  id uuid primary key default gen_random_uuid(),
  employer_id uuid not null references public.career_hub_employers(id) on delete restrict,
  created_by uuid not null references auth.users(id) on delete restrict,
  discipline_id uuid not null references public.career_hub_disciplines(id) on delete restrict,
  specialisation_id uuid references public.career_hub_specialisations(id) on delete restrict,
  title text not null,
  summary text not null,
  responsibilities text not null,
  employment_type_id uuid not null references public.career_hub_employment_types(id) on delete restrict,
  work_arrangement_id uuid not null references public.career_hub_work_arrangements(id) on delete restrict,
  country_code char(2) not null,
  region text,
  city text,
  remote_country_codes char(2)[] not null default '{}',
  minimum_experience_years numeric(5,2) not null default 0,
  minimum_qualification_level_id uuid references public.career_hub_qualification_levels(id) on delete restrict,
  positions_available integer not null default 1,
  application_deadline date,
  status text not null default 'draft',
  moderation_reason text,
  moderated_by uuid references public.admin_master(admin_id) on delete set null,
  moderated_at timestamptz,
  published_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint career_hub_opportunities_title_check check (char_length(btrim(title)) between 4 and 180),
  constraint career_hub_opportunities_summary_check check (char_length(btrim(summary)) between 30 and 4000),
  constraint career_hub_opportunities_responsibilities_check check (char_length(btrim(responsibilities)) between 20 and 8000),
  constraint career_hub_opportunities_experience_check check (minimum_experience_years between 0 and 60),
  constraint career_hub_opportunities_positions_check check (positions_available between 1 and 500),
  constraint career_hub_opportunities_status_check check (status in ('draft','pending_review','published','paused','closed','rejected','expired')),
  constraint career_hub_opportunities_country_check check (country_code ~ '^[A-Z]{2}$')
);

create table if not exists public.career_hub_opportunity_qualifications (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references public.career_hub_opportunities(id) on delete cascade,
  qualification_id uuid not null references public.career_hub_qualifications(id) on delete restrict,
  is_mandatory boolean not null default true,
  minimum_level_id uuid references public.career_hub_qualification_levels(id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint career_hub_opportunity_qualifications_unique unique (opportunity_id,qualification_id)
);

create table if not exists public.career_hub_opportunity_credentials (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references public.career_hub_opportunities(id) on delete cascade,
  credential_id uuid not null references public.career_hub_professional_credentials(id) on delete restrict,
  is_mandatory boolean not null default true,
  created_at timestamptz not null default now(),
  constraint career_hub_opportunity_credentials_unique unique (opportunity_id,credential_id)
);

create table if not exists public.career_hub_opportunity_skills (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references public.career_hub_opportunities(id) on delete cascade,
  skill_id uuid not null references public.career_hub_skills(id) on delete restrict,
  is_mandatory boolean not null default false,
  minimum_proficiency text,
  created_at timestamptz not null default now(),
  constraint career_hub_opportunity_skills_unique unique (opportunity_id,skill_id),
  constraint career_hub_opportunity_skills_proficiency_check check (minimum_proficiency is null or minimum_proficiency in ('beginner','intermediate','advanced','expert'))
);

create table if not exists public.career_hub_opportunity_compensation (
  opportunity_id uuid primary key references public.career_hub_opportunities(id) on delete cascade,
  minimum_amount numeric(14,2) not null,
  maximum_amount numeric(14,2) not null,
  currency_code char(3) not null references public.career_hub_currencies(code) on delete restrict,
  compensation_period_id uuid not null references public.career_hub_compensation_periods(id) on delete restrict,
  pay_basis text not null,
  amount_basis text not null,
  is_negotiable boolean not null default false,
  benefits_summary text,
  policy_id uuid not null references public.career_hub_compensation_policies(id) on delete restrict,
  policy_acknowledged_at timestamptz not null,
  updated_at timestamptz not null default now(),
  constraint career_hub_opportunity_compensation_range_check check (minimum_amount > 0 and maximum_amount >= minimum_amount),
  constraint career_hub_opportunity_compensation_basis_check check (pay_basis in ('gross','net') and amount_basis in ('salary','stipend','hourly','daily','weekly','monthly','annual','per_project'))
);

create table if not exists public.career_hub_opportunity_status_events (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references public.career_hub_opportunities(id) on delete cascade,
  actor_user_id uuid references auth.users(id) on delete set null,
  actor_admin_id uuid references public.admin_master(admin_id) on delete set null,
  previous_status text,
  next_status text not null,
  reason text,
  created_at timestamptz not null default now(),
  constraint career_hub_opportunity_status_actor_check check (actor_user_id is not null or actor_admin_id is not null)
);

create table if not exists public.career_hub_employer_verification_documents (
  id uuid primary key default gen_random_uuid(),
  employer_id uuid not null references public.career_hub_employers(id) on delete cascade,
  uploaded_by uuid not null references auth.users(id) on delete restrict,
  document_type text not null,
  storage_path text not null unique,
  original_filename text not null,
  mime_type text not null,
  byte_size integer not null,
  status text not null default 'uploaded',
  review_notes text,
  reviewed_by uuid references public.admin_master(admin_id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint career_hub_employer_verification_document_type_check check (document_type in ('registration_certificate','operating_license','tax_registration','authorization_letter','other')),
  constraint career_hub_employer_verification_document_status_check check (status in ('uploaded','approved','rejected','deleted')),
  constraint career_hub_employer_verification_document_size_check check (byte_size between 1 and 15728640)
);

create index if not exists career_hub_employer_members_user_status_idx on public.career_hub_employer_members(user_id,membership_status);
create index if not exists career_hub_employer_members_employer_role_idx on public.career_hub_employer_members(employer_id,member_role,membership_status);
create index if not exists career_hub_employers_verification_idx on public.career_hub_employers(verification_status,created_at desc);
create index if not exists career_hub_opportunities_employer_status_idx on public.career_hub_opportunities(employer_id,status,created_at desc);
create index if not exists career_hub_opportunities_discovery_idx on public.career_hub_opportunities(status,discipline_id,country_code,application_deadline);
create index if not exists career_hub_opportunity_qualifications_lookup_idx on public.career_hub_opportunity_qualifications(qualification_id,opportunity_id);
create index if not exists career_hub_opportunity_credentials_lookup_idx on public.career_hub_opportunity_credentials(credential_id,opportunity_id);
create index if not exists career_hub_opportunity_skills_lookup_idx on public.career_hub_opportunity_skills(skill_id,opportunity_id);
create index if not exists career_hub_opportunity_status_events_opportunity_idx on public.career_hub_opportunity_status_events(opportunity_id,created_at desc);
create index if not exists career_hub_employer_verification_documents_review_idx on public.career_hub_employer_verification_documents(status,created_at desc);

alter table public.career_hub_employers enable row level security;
alter table public.career_hub_employer_members enable row level security;
alter table public.career_hub_opportunities enable row level security;
alter table public.career_hub_opportunity_qualifications enable row level security;
alter table public.career_hub_opportunity_credentials enable row level security;
alter table public.career_hub_opportunity_skills enable row level security;
alter table public.career_hub_opportunity_compensation enable row level security;
alter table public.career_hub_opportunity_status_events enable row level security;
alter table public.career_hub_employer_verification_documents enable row level security;

create policy career_hub_service_role_access on public.career_hub_employers for all to service_role using (true) with check (true);
create policy career_hub_service_role_access on public.career_hub_employer_members for all to service_role using (true) with check (true);
create policy career_hub_service_role_access on public.career_hub_opportunities for all to service_role using (true) with check (true);
create policy career_hub_service_role_access on public.career_hub_opportunity_qualifications for all to service_role using (true) with check (true);
create policy career_hub_service_role_access on public.career_hub_opportunity_credentials for all to service_role using (true) with check (true);
create policy career_hub_service_role_access on public.career_hub_opportunity_skills for all to service_role using (true) with check (true);
create policy career_hub_service_role_access on public.career_hub_opportunity_compensation for all to service_role using (true) with check (true);
create policy career_hub_service_role_access on public.career_hub_opportunity_status_events for all to service_role using (true) with check (true);
create policy career_hub_service_role_access on public.career_hub_employer_verification_documents for all to service_role using (true) with check (true);

grant all on public.career_hub_employers,public.career_hub_employer_members,public.career_hub_opportunities,public.career_hub_opportunity_qualifications,public.career_hub_opportunity_credentials,public.career_hub_opportunity_skills,public.career_hub_opportunity_compensation,public.career_hub_opportunity_status_events,public.career_hub_employer_verification_documents to service_role;
revoke all on public.career_hub_employers,public.career_hub_employer_members,public.career_hub_opportunities,public.career_hub_opportunity_qualifications,public.career_hub_opportunity_credentials,public.career_hub_opportunity_skills,public.career_hub_opportunity_compensation,public.career_hub_opportunity_status_events,public.career_hub_employer_verification_documents from public,anon,authenticated;

commit;