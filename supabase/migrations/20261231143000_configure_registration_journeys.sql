create table if not exists public.platform_registration_journeys (
  journey_key text primary key,
  option_table text not null,
  option_key text not null,
  account_pathway text not null,
  required_role text not null,
  journey_mode text not null,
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
  journey_key, option_table, option_key, account_pathway, required_role, journey_mode, destination, authenticated_destination, access_check, is_default
)
values
  ('learn', 'platform_entry_options', 'learn', 'learn', 'student', 'learning', '/learning/setup', '/dashboard', 'learning_setup', true),
  ('candidate', 'platform_entry_options', 'candidate', 'candidate', 'student', 'service', '/career-hub/candidate/profile', null, 'none', false),
  ('employer', 'platform_entry_options', 'employer', 'employer', 'student', 'service', '/career-hub/employer/register', '/career-hub/employer', 'employer_membership', false),
  ('advertiser', 'platform_service_options', 'advertising', 'advertiser', 'student', 'service', '/advertise/create', null, 'none', false),
  ('tutor', 'platform_service_options', 'tutor_marketplace', 'tutor', 'student', 'service', '/tutor/apply', '/tutor/dashboard', 'tutor_profile', false)
on conflict (journey_key) do update set
  option_table = excluded.option_table,
  option_key = excluded.option_key,
  account_pathway = excluded.account_pathway,
  required_role = excluded.required_role,
  journey_mode = excluded.journey_mode,
  destination = excluded.destination,
  authenticated_destination = excluded.authenticated_destination,
  access_check = excluded.access_check,
  is_default = excluded.is_default,
  updated_at = now();

create table if not exists public.user_service_memberships (
  user_id uuid not null references auth.users(id) on delete cascade,
  service_key text not null references public.platform_registration_journeys(journey_key) on update cascade on delete restrict,
  membership_status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, service_key),
  constraint user_service_memberships_status check (membership_status in ('active', 'suspended', 'revoked'))
);

alter table public.user_service_memberships enable row level security;

insert into public.user_service_memberships (user_id, service_key, membership_status)
select profile.user_id, journey.journey_key, 'active'
from public.user_profiles profile
join public.platform_registration_journeys journey
  on journey.journey_key = profile.account_pathway
 and journey.is_active = true
on conflict (user_id, service_key) do nothing;

insert into public.user_service_memberships (user_id, service_key, membership_status)
select distinct tutor_user.user_id, 'tutor', 'active'
from (
  select user_id from public.tutor_profiles
  union
  select user_id from public.tutor_applications
) tutor_user
where exists (
  select 1
  from public.platform_registration_journeys journey
  where journey.journey_key = 'tutor'
    and journey.is_active = true
)
on conflict (user_id, service_key) do nothing;

revoke all on public.user_service_memberships from anon, authenticated;
grant select, insert, update, delete on public.user_service_memberships to service_role;

CREATE OR REPLACE FUNCTION public.guard_user_curriculum_assignment()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
declare
  request_role text;
  target_group_level text;
  target_group_name text;
  expected_track text;
  target_unit_group text;
  curriculum_context_changed boolean;
begin
  request_role := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
    ''
  );

  if request_role <> 'service_role' and current_user <> 'service_role' then
    if tg_op = 'INSERT' and (
      new.active_level_id is not null
      or new.active_group_id is not null
      or new.active_study_unit_id is not null
      or new.track is not null
      or new.class_name is not null
      or new.learning_setup_completed = true
    ) then
      raise exception 'Curriculum assignment and learning setup completion are managed by the platform'
        using errcode = '42501';
    end if;

    if tg_op = 'UPDATE' and new.active_level_id is distinct from old.active_level_id then
      raise exception 'Changing an approved curriculum level requires administrator approval'
        using errcode = '42501';
    end if;

    if tg_op = 'UPDATE' and (
      new.level_approval_status is distinct from old.level_approval_status
      or new.level_approved_at is distinct from old.level_approved_at
      or new.level_approved_by is distinct from old.level_approved_by
      or new.authorization_version is distinct from old.authorization_version
      or new.learning_setup_completed is distinct from old.learning_setup_completed
    ) then
      raise exception 'Curriculum approval and setup state are managed by the platform'
        using errcode = '42501';
    end if;
  end if;

  curriculum_context_changed := tg_op = 'INSERT'
      or new.learning_country_code is distinct from old.learning_country_code
      or new.active_level_id is distinct from old.active_level_id
      or new.active_group_id is distinct from old.active_group_id
      or new.active_curriculum_catalog_id is distinct from old.active_curriculum_catalog_id
      or new.active_study_unit_id is distinct from old.active_study_unit_id
      or new.track is distinct from old.track
      or new.class_name is distinct from old.class_name
      or new.learning_setup_completed is distinct from old.learning_setup_completed;

    if curriculum_context_changed then
      if new.active_level_id is null then
        if new.learning_setup_completed = true
          or new.active_curriculum_catalog_id is not null
          or new.active_group_id is not null
          or new.active_study_unit_id is not null
          or new.track is not null
          or new.class_name is not null then
          raise exception 'Learning context must be cleared consistently'
            using errcode = '42501';
        end if;
      else
        if new.role <> 'student' or not exists (
          select 1
          from public.user_service_memberships membership
          where membership.user_id = new.user_id
            and membership.service_key = 'learn'
            and membership.membership_status = 'active'
        ) then
          raise exception 'Only learner accounts can hold a learning curriculum assignment'
            using errcode = '42501';
        end if;

        if new.learning_country_code is null then
          raise exception 'Choose a country before continuing your learning setup'
            using errcode = '42501';
        end if;

        select level into expected_track
        from public.level_ui_config
        where level_id = new.active_level_id;

        if expected_track is null or new.track is distinct from expected_track then
          raise exception 'The selected learning track is invalid'
            using errcode = '42501';
        end if;

        if new.active_group_id is null then
          if new.active_curriculum_catalog_id is not null or new.active_study_unit_id is not null or new.class_name is not null or new.learning_setup_completed = true then
            raise exception 'Choose a valid class or programme before selecting a study unit'
              using errcode = '42501';
          end if;
        else
          select level_id, name into target_group_level, target_group_name
          from public.curriculum_groups
          where id = new.active_group_id
            and is_active = true;

          if target_group_level is distinct from new.active_level_id
            or target_group_name is distinct from new.class_name then
            raise exception 'The selected class does not belong to the selected learning level'
              using errcode = '42501';
          end if;

          if new.active_curriculum_catalog_id is null or not exists (
            select 1
            from public.curriculum_catalogs catalog
            join public.curriculum_catalog_groups catalog_group
              on catalog_group.catalog_id = catalog.id
            where catalog.id = new.active_curriculum_catalog_id
              and catalog.country_code = new.learning_country_code
              and catalog.status = 'active'
              and catalog_group.curriculum_group_id = new.active_group_id
          ) then
            raise exception 'The selected programme is not available in the selected country curriculum'
              using errcode = '42501';
          end if;

          if new.learning_setup_completed = true and new.active_study_unit_id is null then
            raise exception 'A study unit is required to complete learning setup'
              using errcode = '42501';
          end if;

          if new.active_study_unit_id is not null then
            select group_id into target_unit_group
            from public.curriculum_units
            where id = new.active_study_unit_id
              and node_type = 'unit'
              and parent_id is null
              and is_active = true;

            if target_unit_group is distinct from new.active_group_id then
              raise exception 'The selected study unit does not belong to the selected class or programme'
                using errcode = '42501';
            end if;
          end if;
        end if;
      end if;
    end if;

  return new;
end;
$function$


revoke all on public.platform_registration_journeys from anon, authenticated;
grant select, insert, update, delete on public.platform_registration_journeys to service_role;

update public.platform_service_options
set is_active = false,
    updated_at = now()
where option_key = 'teach';

update public.platform_entry_options
set description = 'Support learners individually or promote relevant products and services to Aliver communities.',
    updated_at = now()
where option_key = 'service_provider';

update public.platform_service_options
set description = 'Create a profile, list the subjects you support and connect with learners who need individual help.',
    updated_at = now()
where option_key = 'tutor_marketplace';
