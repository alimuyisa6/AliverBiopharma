create or replace function public.apply_self_service_learning_assignment(
  p_user_id uuid,
  p_level_id text,
  p_group_id text,
  p_catalog_id uuid,
  p_study_unit_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  profile_row public.user_profiles%rowtype;
  level_label text;
  group_label text;
  v_country_code char(2);
  matching_catalogue_count integer;
  request_role text;
begin
  request_role := coalesce(
    nullif(auth.jwt() ->> 'role', ''),
    nullif(current_setting('request.jwt.claim.role', true), ''),
    ''
  );

  if request_role <> 'service_role' then
    raise exception 'Backend service authorization required'
      using errcode = '42501';
  end if;

  select * into profile_row
  from public.user_profiles
  where user_id = p_user_id
  for update;

  if not found or profile_row.role <> 'student' then
    raise exception 'Learning setup is not enabled for this account'
      using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.user_service_memberships
    where user_id = p_user_id
      and service_key = 'learn'
      and membership_status = 'active'
  ) then
    raise exception 'Learning setup is not enabled for this account'
      using errcode = '42501';
  end if;

  v_country_code := profile_row.learning_country_code;
  if v_country_code is null or not exists (
    select 1 from public.career_hub_countries country
    where country.code = v_country_code and country.is_active = true
  ) then
    raise exception 'Select a supported learning country before continuing'
      using errcode = '22023';
  end if;

  select config.level into level_label
  from public.level_ui_config config
  where config.level_id = p_level_id;

  if level_label is null then
    raise exception 'Learning programme configuration is unavailable'
      using errcode = '22023';
  end if;

  select curriculum_group.name into group_label
  from public.curriculum_groups curriculum_group
  where curriculum_group.id = p_group_id
    and curriculum_group.level_id = p_level_id
    and curriculum_group.is_active = true;

  if group_label is null then
    raise exception 'The selected class or programme is unavailable'
      using errcode = '22023';
  end if;

  select count(*) into matching_catalogue_count
  from public.curriculum_catalogs catalog
  join public.curriculum_catalog_groups catalog_group
    on catalog_group.catalog_id = catalog.id
  where catalog.id = p_catalog_id
    and catalog.country_code = v_country_code
    and catalog.status = 'active'
    and catalog_group.curriculum_group_id = p_group_id;

  if matching_catalogue_count <> 1 then
    raise exception 'The selected programme is not part of one active curriculum version for your country'
      using errcode = '22023';
  end if;

  if p_study_unit_id is not null and not exists (
    select 1
    from public.curriculum_units curriculum_unit
    where curriculum_unit.id = p_study_unit_id
      and curriculum_unit.group_id = p_group_id
      and curriculum_unit.node_type = 'unit'
      and curriculum_unit.parent_id is null
      and curriculum_unit.is_active = true
  ) then
    raise exception 'The selected study unit is not available in this programme'
      using errcode = '22023';
  end if;

  update public.user_profiles
  set track = level_label,
      class_name = group_label,
      active_level_id = p_level_id,
      active_group_id = p_group_id,
      active_curriculum_catalog_id = p_catalog_id,
      active_study_unit_id = p_study_unit_id,
      level_approval_status = 'approved',
      level_approved_at = now(),
      level_approved_by = null,
      learning_setup_completed = p_study_unit_id is not null,
      authorization_version = authorization_version + 1,
      updated_at = now()
  where user_id = p_user_id;

  update public.level_change_requests
  set status = 'cancelled',
      resolved_at = now()
  where user_id = p_user_id
    and status = 'pending';

  return jsonb_build_object(
    'success', true,
    'user_id', p_user_id,
    'level_id', p_level_id,
    'group_id', p_group_id,
    'catalog_id', p_catalog_id,
    'study_unit_id', p_study_unit_id,
    'learning_setup_completed', p_study_unit_id is not null
  );
end;
$function$;

revoke all on function public.apply_self_service_learning_assignment(uuid, text, text, uuid, uuid)
from public, anon, authenticated;

grant execute on function public.apply_self_service_learning_assignment(uuid, text, text, uuid, uuid)
to service_role;
