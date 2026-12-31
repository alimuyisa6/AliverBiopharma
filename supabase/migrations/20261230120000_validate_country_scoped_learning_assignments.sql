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
      or new.active_study_unit_id is distinct from old.active_study_unit_id
      or new.track is distinct from old.track
      or new.class_name is distinct from old.class_name;

    if curriculum_context_changed then
      if new.active_level_id is null then
        if new.active_group_id is not null
          or new.active_study_unit_id is not null
          or new.track is not null
          or new.class_name is not null then
          raise exception 'Learning context must be cleared consistently'
            using errcode = '42501';
        end if;
      else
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
          if new.active_study_unit_id is not null or new.class_name is not null then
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

          if not exists (
            select 1
            from public.curriculum_catalogs catalog
            join public.curriculum_catalog_groups catalog_group
              on catalog_group.catalog_id = catalog.id
            where catalog.country_code = new.learning_country_code
              and catalog.status = 'active'
              and catalog_group.curriculum_group_id = new.active_group_id
          ) then
            raise exception 'The selected programme is not available in the selected country curriculum'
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