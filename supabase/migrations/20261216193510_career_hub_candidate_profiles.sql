begin;

revoke all on public.career_hub_disciplines,
  public.career_hub_specialisations,
  public.career_hub_qualification_levels,
  public.career_hub_qualification_categories,
  public.career_hub_qualifications,
  public.career_hub_professional_credentials,
  public.career_hub_skill_categories,
  public.career_hub_skills,
  public.career_hub_employment_types,
  public.career_hub_work_arrangements,
  public.career_hub_compensation_periods,
  public.career_hub_currencies,
  public.career_hub_compensation_policies
from authenticator;

create table public.career_hub_candidate_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  professional_title text,
  professional_summary text,
  years_experience numeric(5,2) not null default 0,
  country_code char(2),
  region text,
  city text,
  location_visibility text not null default 'employers_after_consent',
  profile_visibility text not null default 'private',
  allow_match_processing boolean not null default false,
  allow_employer_discovery boolean not null default false,
  allow_introduction_requests boolean not null default false,
  profile_status text not null default 'draft',
  completeness_score smallint not null default 0,
  submitted_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null,
  review_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint career_hub_candidate_title_length check (professional_title is null or char_length(btrim(professional_title)) between 2 and 120),
  constraint career_hub_candidate_summary_length check (professional_summary is null or char_length(professional_summary) <= 3000),
  constraint career_hub_candidate_experience_range check (years_experience between 0 and 60),
  constraint career_hub_candidate_country_code check (country_code is null or country_code ~ '^[A-Z]{2}$'),
  constraint career_hub_candidate_location_visibility check (location_visibility in ('hidden', 'region_only', 'employers_after_consent')),
  constraint career_hub_candidate_profile_visibility check (profile_visibility in ('private', 'discoverable')),
  constraint career_hub_candidate_profile_status check (profile_status in ('draft', 'submitted', 'under_review', 'verified', 'needs_changes', 'suspended'))
);

create table public.career_hub_candidate_disciplines (
  id uuid primary key default gen_random_uuid(),
  candidate_user_id uuid not null references public.career_hub_candidate_profiles(user_id) on delete cascade,
  discipline_id uuid not null references public.career_hub_disciplines(id) on delete restrict,
  specialisation_id uuid references public.career_hub_specialisations(id) on delete restrict,
  is_primary boolean not null default false,
  years_experience numeric(5,2) not null default 0,
  created_at timestamptz not null default now(),
  unique (candidate_user_id, discipline_id, specialisation_id),
  constraint career_hub_candidate_disciplines_experience check (years_experience between 0 and 60)
);

create unique index career_hub_candidate_one_primary_discipline_idx
  on public.career_hub_candidate_disciplines(candidate_user_id)
  where is_primary;

create table public.career_hub_candidate_qualifications (
  id uuid primary key default gen_random_uuid(),
  candidate_user_id uuid not null references public.career_hub_candidate_profiles(user_id) on delete cascade,
  qualification_id uuid not null references public.career_hub_qualifications(id) on delete restrict,
  institution_name text not null,
  award_title text,
  country_code char(2),
  start_date date,
  completion_date date,
  is_in_progress boolean not null default false,
  result_or_grade text,
  verification_status text not null default 'unverified',
  verified_at timestamptz,
  verified_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint career_hub_candidate_qualification_institution check (char_length(btrim(institution_name)) between 2 and 180),
  constraint career_hub_candidate_qualification_dates check (completion_date is null or start_date is null or completion_date >= start_date),
  constraint career_hub_candidate_qualification_progress check (not (is_in_progress and completion_date is not null)),
  constraint career_hub_candidate_qualification_country check (country_code is null or country_code ~ '^[A-Z]{2}$'),
  constraint career_hub_candidate_qualification_verification check (verification_status in ('unverified', 'pending', 'verified', 'rejected'))
);

create table public.career_hub_candidate_credentials (
  id uuid primary key default gen_random_uuid(),
  candidate_user_id uuid not null references public.career_hub_candidate_profiles(user_id) on delete cascade,
  credential_id uuid not null references public.career_hub_professional_credentials(id) on delete restrict,
  registration_number text,
  issuing_country_code char(2),
  issued_at date,
  expires_at date,
  verification_status text not null default 'unverified',
  verified_at timestamptz,
  verified_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint career_hub_candidate_credential_dates check (expires_at is null or issued_at is null or expires_at >= issued_at),
  constraint career_hub_candidate_credential_country check (issuing_country_code is null or issuing_country_code ~ '^[A-Z]{2}$'),
  constraint career_hub_candidate_credential_verification check (verification_status in ('unverified', 'pending', 'verified', 'rejected'))
);

create table public.career_hub_candidate_experience (
  id uuid primary key default gen_random_uuid(),
  candidate_user_id uuid not null references public.career_hub_candidate_profiles(user_id) on delete cascade,
  position_title text not null,
  employer_name text not null,
  discipline_id uuid references public.career_hub_disciplines(id) on delete restrict,
  employment_type_id uuid references public.career_hub_employment_types(id) on delete restrict,
  country_code char(2),
  region text,
  start_date date not null,
  end_date date,
  is_current boolean not null default false,
  responsibilities text not null,
  achievements text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint career_hub_candidate_experience_title check (char_length(btrim(position_title)) between 2 and 140),
  constraint career_hub_candidate_experience_employer check (char_length(btrim(employer_name)) between 2 and 180),
  constraint career_hub_candidate_experience_responsibilities check (char_length(btrim(responsibilities)) between 10 and 3000),
  constraint career_hub_candidate_experience_achievements check (achievements is null or char_length(achievements) <= 2000),
  constraint career_hub_candidate_experience_dates check (end_date is null or end_date >= start_date),
  constraint career_hub_candidate_experience_current check (not (is_current and end_date is not null)),
  constraint career_hub_candidate_experience_country check (country_code is null or country_code ~ '^[A-Z]{2}$')
);

create table public.career_hub_candidate_skills (
  candidate_user_id uuid not null references public.career_hub_candidate_profiles(user_id) on delete cascade,
  skill_id uuid not null references public.career_hub_skills(id) on delete restrict,
  proficiency_level text not null,
  years_experience numeric(5,2) not null default 0,
  created_at timestamptz not null default now(),
  primary key (candidate_user_id, skill_id),
  constraint career_hub_candidate_skill_proficiency check (proficiency_level in ('basic', 'working', 'proficient', 'advanced', 'expert')),
  constraint career_hub_candidate_skill_experience check (years_experience between 0 and 60)
);

create table public.career_hub_candidate_preferences (
  candidate_user_id uuid primary key references public.career_hub_candidate_profiles(user_id) on delete cascade,
  employment_type_ids uuid[] not null default '{}',
  work_arrangement_ids uuid[] not null default '{}',
  preferred_country_codes char(2)[] not null default '{}',
  preferred_regions text[] not null default '{}',
  willing_to_relocate boolean not null default false,
  available_from date,
  notice_period_days integer,
  preferred_hours_per_week numeric(5,2),
  additional_preferences text,
  updated_at timestamptz not null default now(),
  constraint career_hub_candidate_notice_period check (notice_period_days is null or notice_period_days between 0 and 730),
  constraint career_hub_candidate_hours check (preferred_hours_per_week is null or preferred_hours_per_week between 1 and 168),
  constraint career_hub_candidate_preferences_text check (additional_preferences is null or char_length(additional_preferences) <= 1500)
);

create table public.career_hub_candidate_compensation (
  candidate_user_id uuid primary key references public.career_hub_candidate_profiles(user_id) on delete cascade,
  minimum_acceptable numeric(14,2) not null,
  preferred_amount numeric(14,2),
  maximum_expected numeric(14,2),
  currency_code char(3) not null references public.career_hub_currencies(code) on delete restrict,
  compensation_period_id uuid not null references public.career_hub_compensation_periods(id) on delete restrict,
  pay_basis text not null,
  is_negotiable boolean not null default false,
  benefits_flexible boolean not null default true,
  visibility text not null default 'private',
  updated_at timestamptz not null default now(),
  constraint career_hub_candidate_comp_min check (minimum_acceptable > 0),
  constraint career_hub_candidate_comp_preferred check (preferred_amount is null or preferred_amount >= minimum_acceptable),
  constraint career_hub_candidate_comp_max check (maximum_expected is null or maximum_expected >= minimum_acceptable),
  constraint career_hub_candidate_comp_order check (
    preferred_amount is null or maximum_expected is null or maximum_expected >= preferred_amount
  ),
  constraint career_hub_candidate_comp_basis check (pay_basis in ('gross', 'net')),
  constraint career_hub_candidate_comp_visibility check (visibility = 'private')
);

create index career_hub_candidate_profiles_discovery_idx
  on public.career_hub_candidate_profiles(profile_visibility, profile_status, allow_employer_discovery);
create index career_hub_candidate_profiles_country_idx
  on public.career_hub_candidate_profiles(country_code, city);
create index career_hub_candidate_disciplines_discipline_idx
  on public.career_hub_candidate_disciplines(discipline_id, specialisation_id);
create index career_hub_candidate_qualifications_qualification_idx
  on public.career_hub_candidate_qualifications(qualification_id, verification_status);
create index career_hub_candidate_credentials_credential_idx
  on public.career_hub_candidate_credentials(credential_id, verification_status);
create index career_hub_candidate_experience_candidate_dates_idx
  on public.career_hub_candidate_experience(candidate_user_id, start_date desc);
create index career_hub_candidate_experience_discipline_idx
  on public.career_hub_candidate_experience(discipline_id);
create index career_hub_candidate_skills_skill_idx
  on public.career_hub_candidate_skills(skill_id);
create index career_hub_candidate_preferences_available_idx
  on public.career_hub_candidate_preferences(available_from);
create index career_hub_candidate_compensation_currency_period_idx
  on public.career_hub_candidate_compensation(currency_code, compensation_period_id);

alter table public.career_hub_candidate_profiles enable row level security;
alter table public.career_hub_candidate_disciplines enable row level security;
alter table public.career_hub_candidate_qualifications enable row level security;
alter table public.career_hub_candidate_credentials enable row level security;
alter table public.career_hub_candidate_experience enable row level security;
alter table public.career_hub_candidate_skills enable row level security;
alter table public.career_hub_candidate_preferences enable row level security;
alter table public.career_hub_candidate_compensation enable row level security;

revoke all on public.career_hub_candidate_profiles,
  public.career_hub_candidate_disciplines,
  public.career_hub_candidate_qualifications,
  public.career_hub_candidate_credentials,
  public.career_hub_candidate_experience,
  public.career_hub_candidate_skills,
  public.career_hub_candidate_preferences,
  public.career_hub_candidate_compensation
from public, anon, authenticated, authenticator;

grant all on public.career_hub_candidate_profiles,
  public.career_hub_candidate_disciplines,
  public.career_hub_candidate_qualifications,
  public.career_hub_candidate_credentials,
  public.career_hub_candidate_experience,
  public.career_hub_candidate_skills,
  public.career_hub_candidate_preferences,
  public.career_hub_candidate_compensation
to service_role;

commit;