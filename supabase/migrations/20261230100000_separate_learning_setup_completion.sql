alter table public.user_profiles
  add column if not exists learning_setup_completed boolean not null default false;

update public.user_profiles profile
set learning_setup_completed = true
where profile.learning_setup_completed = false
  and profile.onboarding_completed = true
  and profile.learning_country_code is not null
  and profile.active_level_id is not null
  and profile.active_group_id is not null
  and profile.active_study_unit_id is not null
  and exists (
    select 1
    from public.curriculum_catalogs catalog
    join public.curriculum_catalog_groups catalog_group
      on catalog_group.catalog_id = catalog.id
    join public.curriculum_groups curriculum_group
      on curriculum_group.id = catalog_group.curriculum_group_id
    join public.curriculum_units study_unit
      on study_unit.id = profile.active_study_unit_id
     and study_unit.group_id = curriculum_group.id
    where catalog.country_code = profile.learning_country_code
      and catalog.status = 'active'
      and catalog_group.curriculum_group_id = profile.active_group_id
      and curriculum_group.level_id = profile.active_level_id
      and curriculum_group.is_active = true
      and study_unit.node_type = 'unit'
      and study_unit.parent_id is null
      and study_unit.is_active = true
  );
