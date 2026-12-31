create table if not exists public.curriculum_authorities (
  id uuid primary key default gen_random_uuid(),
  country_code character(2) not null references public.career_hub_countries(code),
  authority_name text not null,
  authority_type text not null,
  official_url text,
  scope text not null default '',
  is_primary boolean not null default false,
  verification_status text not null default 'unverified',
  verified_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint curriculum_authorities_type_check check (authority_type in ('curriculum', 'examination', 'higher_education', 'professional_regulator', 'accreditation', 'other')),
  constraint curriculum_authorities_verification_check check (verification_status in ('unverified', 'discovered', 'reviewed', 'verified', 'inactive')),
  constraint curriculum_authorities_country_name_key unique (country_code, authority_name)
);

create table if not exists public.curriculum_source_documents (
  id uuid primary key default gen_random_uuid(),
  catalog_id uuid references public.curriculum_catalogs(id) on delete cascade,
  authority_id uuid references public.curriculum_authorities(id) on delete restrict,
  document_title text not null,
  document_type text not null,
  source_url text not null,
  language_code text not null default 'en',
  document_version text,
  publication_date date,
  effective_from date,
  effective_to date,
  source_checksum text,
  verification_status text not null default 'discovered',
  verified_at timestamptz,
  verified_by uuid references auth.users(id) on delete set null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint curriculum_source_documents_type_check check (document_type in ('framework', 'syllabus', 'assessment_guideline', 'teacher_guide', 'learner_material', 'qualification_standard', 'regulatory_standard', 'other')),
  constraint curriculum_source_documents_status_check check (verification_status in ('discovered', 'retrieved', 'reviewed', 'verified', 'rejected', 'superseded')),
  constraint curriculum_source_documents_dates_check check (effective_to is null or effective_from is null or effective_to >= effective_from),
  constraint curriculum_source_documents_verified_check check (verification_status <> 'verified' or (verified_at is not null and verified_by is not null))
);

alter table public.curriculum_catalogs
  add column if not exists language_code text not null default 'en',
  add column if not exists education_structure jsonb not null default '{}'::jsonb,
  add column if not exists qualification_metadata jsonb not null default '{}'::jsonb;

alter table public.curriculum_catalog_groups
  add column if not exists education_stage text,
  add column if not exists year_label text,
  add column if not exists sequence_order integer,
  add column if not exists academic_period_type text,
  add column if not exists metadata jsonb not null default '{}'::jsonb;

create table if not exists public.curriculum_unit_outcomes (
  id uuid primary key default gen_random_uuid(),
  curriculum_unit_id uuid not null references public.curriculum_units(id) on delete cascade,
  source_document_id uuid references public.curriculum_source_documents(id) on delete set null,
  outcome_code text,
  outcome_text text not null,
  outcome_type text not null default 'learning',
  display_order integer not null default 0,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint curriculum_unit_outcomes_type_check check (outcome_type in ('learning', 'competency', 'knowledge', 'skill', 'attitude'))
);

create table if not exists public.curriculum_practical_activities (
  id uuid primary key default gen_random_uuid(),
  curriculum_unit_id uuid not null references public.curriculum_units(id) on delete cascade,
  source_document_id uuid references public.curriculum_source_documents(id) on delete set null,
  title text not null,
  activity_type text not null default 'investigation',
  purpose text,
  materials jsonb not null default '[]'::jsonb,
  procedure jsonb not null default '[]'::jsonb,
  expected_observations jsonb not null default '[]'::jsonb,
  safety_requirements jsonb not null default '[]'::jsonb,
  display_order integer not null default 0,
  verification_status text not null default 'draft',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint curriculum_practical_activities_type_check check (activity_type in ('investigation', 'experiment', 'fieldwork', 'demonstration', 'simulation', 'clinical', 'laboratory', 'other')),
  constraint curriculum_practical_activities_status_check check (verification_status in ('draft', 'reviewed', 'verified', 'superseded'))
);

create table if not exists public.curriculum_assessment_requirements (
  id uuid primary key default gen_random_uuid(),
  curriculum_unit_id uuid not null references public.curriculum_units(id) on delete cascade,
  source_document_id uuid references public.curriculum_source_documents(id) on delete set null,
  assessment_type text not null,
  requirement_text text not null,
  weighting numeric(6,3),
  duration_minutes integer,
  display_order integer not null default 0,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint curriculum_assessment_requirements_type_check check (assessment_type in ('formative', 'summative', 'practical', 'project', 'written_exam', 'oral', 'clinical', 'other')),
  constraint curriculum_assessment_requirements_weight_check check (weighting is null or (weighting >= 0 and weighting <= 100)),
  constraint curriculum_assessment_requirements_duration_check check (duration_minutes is null or duration_minutes > 0)
);

create table if not exists public.curriculum_catalog_verification (
  id uuid primary key default gen_random_uuid(),
  catalog_id uuid not null references public.curriculum_catalogs(id) on delete cascade,
  verification_stage text not null default 'discovered',
  syllabus_coverage numeric(5,2) not null default 0,
  source_coverage numeric(5,2) not null default 0,
  structure_reviewed boolean not null default false,
  outcomes_reviewed boolean not null default false,
  practicals_reviewed boolean not null default false,
  assessment_reviewed boolean not null default false,
  verified_by uuid references auth.users(id) on delete set null,
  verified_at timestamptz,
  review_notes text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint curriculum_catalog_verification_stage_check check (verification_stage in ('discovered', 'sourced', 'structured', 'authored', 'reviewed', 'verified', 'superseded')),
  constraint curriculum_catalog_verification_syllabus_check check (syllabus_coverage >= 0 and syllabus_coverage <= 100),
  constraint curriculum_catalog_verification_source_check check (source_coverage >= 0 and source_coverage <= 100),
  constraint curriculum_catalog_verification_catalog_key unique (catalog_id),
  constraint curriculum_catalog_verification_verified_check check (
    verification_stage <> 'verified'
    or (
      syllabus_coverage = 100
      and source_coverage = 100
      and structure_reviewed
      and outcomes_reviewed
      and practicals_reviewed
      and assessment_reviewed
      and verified_by is not null
      and verified_at is not null
    )
  )
);

update public.curriculum_catalogs catalog
set status = 'draft',
    updated_at = now()
where catalog.status = 'active'
  and not exists (
    select 1
    from public.curriculum_catalog_verification verification
    where verification.catalog_id = catalog.id
      and verification.verification_stage = 'verified'
      and verification.syllabus_coverage = 100
      and verification.source_coverage = 100
      and verification.structure_reviewed = true
      and verification.outcomes_reviewed = true
      and verification.practicals_reviewed = true
      and verification.assessment_reviewed = true
      and verification.verified_by is not null
      and verification.verified_at is not null
  );

create or replace function public.guard_curriculum_catalog_activation()
returns trigger
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
begin
  if new.status = 'active' and not exists (
    select 1
    from public.curriculum_catalog_verification verification
    where verification.catalog_id = new.id
      and verification.verification_stage = 'verified'
      and verification.syllabus_coverage = 100
      and verification.source_coverage = 100
      and verification.structure_reviewed = true
      and verification.outcomes_reviewed = true
      and verification.practicals_reviewed = true
      and verification.assessment_reviewed = true
      and verification.verified_by is not null
      and verification.verified_at is not null
  ) then
    raise exception 'A curriculum catalogue must pass complete source and syllabus verification before activation'
      using errcode = '42501';
  end if;

  return new;
end;
$function$;

drop trigger if exists trg_guard_curriculum_catalog_activation on public.curriculum_catalogs;

create trigger trg_guard_curriculum_catalog_activation
before insert or update of status on public.curriculum_catalogs
for each row
execute function public.guard_curriculum_catalog_activation();


alter table public.curriculum_authorities enable row level security;
alter table public.curriculum_source_documents enable row level security;
alter table public.curriculum_unit_outcomes enable row level security;
alter table public.curriculum_practical_activities enable row level security;
alter table public.curriculum_assessment_requirements enable row level security;
alter table public.curriculum_catalog_verification enable row level security;

revoke all on public.curriculum_authorities from anon, authenticated;
revoke all on public.curriculum_source_documents from anon, authenticated;
revoke all on public.curriculum_unit_outcomes from anon, authenticated;
revoke all on public.curriculum_practical_activities from anon, authenticated;
revoke all on public.curriculum_assessment_requirements from anon, authenticated;
revoke all on public.curriculum_catalog_verification from anon, authenticated;

grant all on public.curriculum_authorities to service_role;
grant all on public.curriculum_source_documents to service_role;
grant all on public.curriculum_unit_outcomes to service_role;
grant all on public.curriculum_practical_activities to service_role;
grant all on public.curriculum_assessment_requirements to service_role;
grant all on public.curriculum_catalog_verification to service_role;


create index if not exists curriculum_authorities_country_idx on public.curriculum_authorities(country_code, authority_type);
create index if not exists curriculum_source_documents_catalog_idx on public.curriculum_source_documents(catalog_id, verification_status);
create index if not exists curriculum_unit_outcomes_unit_idx on public.curriculum_unit_outcomes(curriculum_unit_id, display_order);
create index if not exists curriculum_practical_activities_unit_idx on public.curriculum_practical_activities(curriculum_unit_id, display_order);
create index if not exists curriculum_assessment_requirements_unit_idx on public.curriculum_assessment_requirements(curriculum_unit_id, display_order);
create index if not exists curriculum_catalog_verification_stage_idx on public.curriculum_catalog_verification(verification_stage);

create or replace function public.guard_active_curriculum_catalog_identity()
returns trigger
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
begin
  if old.status = 'active' and (
    new.country_code is distinct from old.country_code
    or new.authority is distinct from old.authority
    or new.qualification_level is distinct from old.qualification_level
    or new.subject_name is distinct from old.subject_name
    or new.curriculum_version is distinct from old.curriculum_version
  ) then
    raise exception 'The identity of an active curriculum catalogue cannot be changed'
      using errcode = '42501';
  end if;

  return new;
end;
$function$;

drop trigger if exists trg_guard_active_curriculum_catalog_identity on public.curriculum_catalogs;

create trigger trg_guard_active_curriculum_catalog_identity
before update of country_code, authority, qualification_level, subject_name, curriculum_version
on public.curriculum_catalogs
for each row
execute function public.guard_active_curriculum_catalog_identity();

create or replace function public.guard_active_curriculum_evidence_mutation()
returns trigger
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
declare
  old_catalog_id uuid;
  new_catalog_id uuid;
  old_unit_id uuid;
  new_unit_id uuid;
  old_authority_id uuid;
  new_authority_id uuid;
begin
  if tg_table_name in ('curriculum_catalog_verification', 'curriculum_source_documents', 'curriculum_catalog_groups') then
    if tg_op <> 'INSERT' then
      old_catalog_id := nullif(to_jsonb(old)->>'catalog_id', '')::uuid;
    end if;
    if tg_op <> 'DELETE' then
      new_catalog_id := nullif(to_jsonb(new)->>'catalog_id', '')::uuid;
    end if;

    if exists (
      select 1
      from public.curriculum_catalogs catalog
      where catalog.status = 'active'
        and catalog.id in (old_catalog_id, new_catalog_id)
    ) then
      raise exception 'Evidence and group mappings for an active curriculum catalogue are immutable'
        using errcode = '42501';
    end if;
  elsif tg_table_name = 'curriculum_authorities' then
    if tg_op <> 'INSERT' then
      old_authority_id := old.id;
    end if;
    if tg_op <> 'DELETE' then
      new_authority_id := new.id;
    end if;

    if exists (
      select 1
      from public.curriculum_source_documents source_document
      join public.curriculum_catalogs catalog on catalog.id = source_document.catalog_id
      where catalog.status = 'active'
        and source_document.authority_id in (old_authority_id, new_authority_id)
    ) then
      raise exception 'An authority linked to an active curriculum catalogue cannot be changed'
        using errcode = '42501';
    end if;
  else
    if tg_op <> 'INSERT' then
      old_unit_id := nullif(to_jsonb(old)->>'curriculum_unit_id', '')::uuid;
    end if;
    if tg_op <> 'DELETE' then
      new_unit_id := nullif(to_jsonb(new)->>'curriculum_unit_id', '')::uuid;
    end if;

    if exists (
      select 1
      from public.curriculum_units unit
      join public.curriculum_catalog_groups catalog_group
        on catalog_group.curriculum_group_id = unit.group_id
      join public.curriculum_catalogs catalog
        on catalog.id = catalog_group.catalog_id
      where catalog.status = 'active'
        and unit.id in (old_unit_id, new_unit_id)
    ) then
      raise exception 'Learning outcomes, practicals and assessment requirements for an active curriculum cannot be changed'
        using errcode = '42501';
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  return new;
end;
$function$;

drop trigger if exists trg_lock_active_curriculum_authorities on public.curriculum_authorities;
create trigger trg_lock_active_curriculum_authorities
before insert or update or delete on public.curriculum_authorities
for each row execute function public.guard_active_curriculum_evidence_mutation();

drop trigger if exists trg_lock_active_curriculum_source_documents on public.curriculum_source_documents;
create trigger trg_lock_active_curriculum_source_documents
before insert or update or delete on public.curriculum_source_documents
for each row execute function public.guard_active_curriculum_evidence_mutation();

drop trigger if exists trg_lock_active_curriculum_catalog_groups on public.curriculum_catalog_groups;
create trigger trg_lock_active_curriculum_catalog_groups
before insert or update or delete on public.curriculum_catalog_groups
for each row execute function public.guard_active_curriculum_evidence_mutation();

drop trigger if exists trg_lock_active_curriculum_catalog_verification on public.curriculum_catalog_verification;
create trigger trg_lock_active_curriculum_catalog_verification
before insert or update or delete on public.curriculum_catalog_verification
for each row execute function public.guard_active_curriculum_evidence_mutation();

drop trigger if exists trg_lock_active_curriculum_unit_outcomes on public.curriculum_unit_outcomes;
create trigger trg_lock_active_curriculum_unit_outcomes
before insert or update or delete on public.curriculum_unit_outcomes
for each row execute function public.guard_active_curriculum_evidence_mutation();

drop trigger if exists trg_lock_active_curriculum_practical_activities on public.curriculum_practical_activities;
create trigger trg_lock_active_curriculum_practical_activities
before insert or update or delete on public.curriculum_practical_activities
for each row execute function public.guard_active_curriculum_evidence_mutation();

drop trigger if exists trg_lock_active_curriculum_assessment_requirements on public.curriculum_assessment_requirements;
create trigger trg_lock_active_curriculum_assessment_requirements
before insert or update or delete on public.curriculum_assessment_requirements
for each row execute function public.guard_active_curriculum_evidence_mutation();

