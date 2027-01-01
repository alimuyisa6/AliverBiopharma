begin;
update public.curriculum_catalogs
set status = 'draft'
where id = '9ff5acc0-26ef-4c80-92c8-d3657460ca76'
  and country_code = 'UG'
  and subject_name = 'Biology'
  and qualification_level = 'Lower Secondary'
  and status = 'active';
insert into public.curriculum_catalog_groups (
  catalog_id,
  curriculum_group_id,
  display_order,
  education_stage,
  year_label,
  sequence_order,
  academic_period_type,
  metadata
)
select
  c.id,
  g.id,
  g.sequence_order,
  'lower_secondary',
  g.name,
  g.sequence_order,
  'term',
  jsonb_build_object(
    'source_scope', 'Uganda Lower Secondary Biology syllabus',
    'programme_year', g.name,
    'mapping_basis', 'Official NCDC Lower Secondary Biology syllabus covers the four-year lower secondary programme'
  )
from public.curriculum_catalogs c
join public.curriculum_groups g
  on g.level_id = 'O Level'
 and g.id in ('o-level-form-1','o-level-form-2','o-level-form-3','o-level-form-4')
 and g.is_active = true
where c.id = '9ff5acc0-26ef-4c80-92c8-d3657460ca76'
  and c.country_code = 'UG'
  and c.subject_name = 'Biology'
  and c.qualification_level = 'Lower Secondary'
on conflict (catalog_id, curriculum_group_id)
do update set
  display_order = excluded.display_order,
  education_stage = excluded.education_stage,
  year_label = excluded.year_label,
  sequence_order = excluded.sequence_order,
  academic_period_type = excluded.academic_period_type,
  metadata = public.curriculum_catalog_groups.metadata || excluded.metadata;
update public.curriculum_catalogs
set
  metadata = (metadata - 'class_label') || jsonb_build_object(
    'programme_scope', 'Uganda Lower Secondary Biology',
    'programme_duration', 'Four years',
    'available_classes', jsonb_build_array('Form 1','Form 2','Form 3','Form 4'),
    'legacy_access_enabled', true,
    'legacy_access_reason', 'Existing curriculum content is available pending formal source verification'
  ),
  status = 'active',
  updated_at = now()
where id = '9ff5acc0-26ef-4c80-92c8-d3657460ca76'
  and country_code = 'UG'
  and subject_name = 'Biology';
commit;