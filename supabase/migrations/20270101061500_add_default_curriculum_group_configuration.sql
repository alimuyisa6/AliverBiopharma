alter table public.level_ui_config
  add column if not exists default_group_id text
  references public.curriculum_groups(id)
  on delete set null;

update public.level_ui_config config
set default_group_id = group_row.id
from public.curriculum_groups group_row
where group_row.level_id = config.level_id
  and group_row.name = 'Form 1'
  and group_row.is_active = true
  and config.level_id = 'O Level'
  and exists (
    select 1
    from public.curriculum_catalog_groups catalog_group
    join public.curriculum_catalogs catalog
      on catalog.id = catalog_group.catalog_id
    where catalog_group.curriculum_group_id = group_row.id
      and catalog.status = 'active'
  );
