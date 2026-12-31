alter table public.user_profiles
  add column if not exists active_curriculum_catalog_id uuid references public.curriculum_catalogs(id) on delete restrict;

alter table public.level_change_requests
  add column if not exists requested_catalog_id uuid references public.curriculum_catalogs(id) on delete restrict;

update public.user_profiles profile
set active_curriculum_catalog_id = mapping.catalog_id
from (
  select profile_row.user_id, min(catalog.id::text)::uuid as catalog_id
  from public.user_profiles profile_row
  join public.curriculum_catalogs catalog
    on catalog.country_code = profile_row.learning_country_code
   and catalog.status = 'active'
  join public.curriculum_catalog_groups catalog_group
    on catalog_group.catalog_id = catalog.id
   and catalog_group.curriculum_group_id = profile_row.active_group_id
  join public.curriculum_groups assigned_group
    on assigned_group.id = profile_row.active_group_id
   and assigned_group.level_id = profile_row.active_level_id
   and assigned_group.is_active = true
  where profile_row.learning_country_code is not null
    and profile_row.active_group_id is not null
  group by profile_row.user_id
  having count(distinct catalog.id) = 1
) mapping
where profile.user_id = mapping.user_id;

create index if not exists user_profiles_active_curriculum_catalog_idx
  on public.user_profiles(active_curriculum_catalog_id);

create or replace function public.guard_user_curriculum_assignment()
returns trigger
language plpgsql
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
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
        if new.role <> 'student' or new.account_pathway <> 'learn' then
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
  end if;

  return new;
end;
$function$;

create or replace function public.review_level_change_request(p_request_id bigint, p_action text, p_admin_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  request_row public.level_change_requests%rowtype;
  profile_row public.user_profiles%rowtype;
  level_row public.curriculum_levels%rowtype;
  group_row public.curriculum_groups%rowtype;
  resolved_track text;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'Backend service authorization required'
      using errcode = '42501';
  end if;

  if p_action not in ('approve', 'reject') then
    raise exception 'Invalid review action' using errcode = '22023';
  end if;

  select * into request_row
  from public.level_change_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'Level change request not found' using errcode = 'P0002';
  end if;

  if request_row.status <> 'pending' then
    raise exception 'This level change request has already been reviewed'
      using errcode = '55000';
  end if;

  select * into profile_row
  from public.user_profiles
  where user_id = request_row.user_id
  for update;

  if not found then
    raise exception 'User profile not found' using errcode = 'P0002';
  end if;

  if p_action = 'approve' then
    select * into level_row
    from public.curriculum_levels
    where id = request_row.requested_level_id;

    select * into group_row
    from public.curriculum_groups
    where id = request_row.requested_group_id
      and level_id = request_row.requested_level_id
      and is_active = true;

    if level_row.id is null or group_row.id is null then
      raise exception 'Requested curriculum level or class is invalid or inactive'
        using errcode = '22023';
    end if;

    select level into resolved_track
    from public.level_ui_config
    where level_id = level_row.id;

    if resolved_track is null then
      raise exception 'Requested curriculum level has no active backend configuration'
        using errcode = '22023';
    end if;

    if profile_row.learning_country_code is null or request_row.requested_catalog_id is null or not exists (
      select 1
      from public.curriculum_catalogs catalog
      join public.curriculum_catalog_groups catalog_group
        on catalog_group.catalog_id = catalog.id
      where catalog.id = request_row.requested_catalog_id
        and catalog.country_code = profile_row.learning_country_code
        and catalog.status = 'active'
        and catalog_group.curriculum_group_id = group_row.id
    ) then
      raise exception 'Requested programme is not part of the learner country curriculum'
        using errcode = '22023';
    end if;

    update public.user_profiles
    set track = resolved_track,
        class_name = group_row.name,
        active_level_id = level_row.id,
        active_group_id = group_row.id,
        active_curriculum_catalog_id = request_row.requested_catalog_id,
        active_study_unit_id = null,
        learning_setup_completed = false,
        level_approval_status = 'approved',
        level_approved_at = now(),
        level_approved_by = p_admin_id,
        authorization_version = authorization_version + 1,
        onboarding_completed = true,
        updated_at = now()
    where user_id = request_row.user_id;
  elsif profile_row.active_level_id is null then
    update public.user_profiles
    set level_approval_status = 'rejected',
        authorization_version = authorization_version + 1,
        updated_at = now()
    where user_id = request_row.user_id;
  end if;

  update public.level_change_requests
  set status = p_action,
      admin_id = p_admin_id,
      resolved_at = now()
  where id = p_request_id;

  return jsonb_build_object(
    'success', true,
    'request_id', p_request_id,
    'action', p_action,
    'user_id', request_row.user_id
  );
end;
$function$;
