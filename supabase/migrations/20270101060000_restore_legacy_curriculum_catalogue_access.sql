create or replace function public.guard_curriculum_catalog_activation()
returns trigger
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
begin
  if new.status = 'active'
    and coalesce((new.metadata->>'legacy_access_enabled')::boolean, false) is not true
    and not exists (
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

update public.curriculum_catalogs catalog
set metadata = coalesce(catalog.metadata, '{}'::jsonb) || jsonb_build_object(
      'legacy_access_enabled', true,
      'legacy_access_reason', 'Grandfathered existing curriculum content pending formal source verification'
    ),
    status = 'active',
    updated_at = now()
where catalog.country_code = 'UG'
  and catalog.subject_name = 'Biology'
  and catalog.status = 'draft'
  and exists (
    select 1
    from public.curriculum_catalog_groups mapping
    join public.curriculum_units unit on unit.group_id = mapping.curriculum_group_id
    where mapping.catalog_id = catalog.id
      and unit.is_active = true
  );