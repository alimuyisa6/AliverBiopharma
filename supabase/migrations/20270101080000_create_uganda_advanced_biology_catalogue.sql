do $$
declare
  v_catalog_id uuid;
  v_authority_id uuid;
begin
  select id into v_authority_id
  from public.curriculum_authorities
  where country_code = 'UG'
    and authority_name = 'National Curriculum Development Centre'
  order by is_primary desc
  limit 1;

  if v_authority_id is null then
    raise exception 'Uganda NCDC authority record is required before creating the Advanced Biology catalogue';
  end if;

  insert into public.curriculum_catalogs (
    country_code,
    authority,
    title,
    qualification_level,
    subject_name,
    curriculum_version,
    publication_year,
    academic_structure,
    source_url,
    status,
    metadata,
    language_code,
    education_structure,
    qualification_metadata
  )
  values (
    'UG',
    'National Curriculum Development Centre',
    'Advanced Secondary Curriculum: Biology',
    'Advanced Secondary',
    'Biology',
    '2025',
    2025,
    'three_terms',
    'https://www.ncdc.go.ug/wp-content/uploads/2025/03/Biology.pdf',
    'draft',
    jsonb_build_object(
      'programme_scope', 'Uganda Advanced Secondary Biology',
      'programme_duration', 'Two years',
      'available_classes', jsonb_build_array('Form 5','Form 6'),
      'source_class_labels', jsonb_build_object('Form 5','Senior Five','Form 6','Senior Six'),
      'legacy_access_enabled', true,
      'legacy_access_reason', 'Existing Advanced Biology learning content is mapped pending full syllabus alignment and source verification'
    ),
    'en',
    jsonb_build_object(
      'programme', 'Advanced Secondary',
      'duration_years', 2,
      'classes', jsonb_build_array(
        jsonb_build_object('group_id','a-level-form-5','display_label','Form 5','source_label','Senior Five','sequence',1),
        jsonb_build_object('group_id','a-level-form-6','display_label','Form 6','source_label','Senior Six','sequence',2)
      ),
      'terms_per_year', 3
    ),
    jsonb_build_object('awarding_authority','National Curriculum Development Centre')
  )
  on conflict (country_code, authority, qualification_level, subject_name, curriculum_version)
  do update set
    title = excluded.title,
    publication_year = excluded.publication_year,
    academic_structure = excluded.academic_structure,
    source_url = excluded.source_url,
    metadata = public.curriculum_catalogs.metadata || excluded.metadata,
    education_structure = excluded.education_structure,
    qualification_metadata = excluded.qualification_metadata,
    updated_at = now()
  returning id into v_catalog_id;

  update public.curriculum_catalogs
  set status = 'draft'
  where id = v_catalog_id;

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
    v_catalog_id,
    g.id,
    g.sequence_order,
    'advanced_secondary',
    g.name,
    g.sequence_order,
    'term',
    jsonb_build_object(
      'source_scope','Uganda Advanced Secondary Biology syllabus 2025',
      'source_class_label',case when g.id = 'a-level-form-5' then 'Senior Five' else 'Senior Six' end,
      'mapping_basis','NCDC Advanced Secondary Biology syllabus 2025 specifies a two-year Senior Five and Senior Six programme'
    )
  from public.curriculum_groups g
  where g.level_id = 'A Level'
    and g.id in ('a-level-form-5','a-level-form-6')
    and g.is_active = true
  on conflict (catalog_id, curriculum_group_id)
  do update set
    display_order = excluded.display_order,
    education_stage = excluded.education_stage,
    year_label = excluded.year_label,
    sequence_order = excluded.sequence_order,
    academic_period_type = excluded.academic_period_type,
    metadata = public.curriculum_catalog_groups.metadata || excluded.metadata;

  if not exists (
    select 1 from public.curriculum_source_documents
    where catalog_id = v_catalog_id
      and document_type = 'syllabus'
      and source_url = 'https://www.ncdc.go.ug/wp-content/uploads/2025/03/Biology.pdf'
  ) then
    insert into public.curriculum_source_documents (
      catalog_id,
      authority_id,
      document_title,
      document_type,
      source_url,
      language_code,
      document_version,
      publication_date,
      verification_status,
      metadata
    )
    values (
      v_catalog_id,
      v_authority_id,
      'Advanced Secondary Curriculum: Biology Syllabus',
      'syllabus',
      'https://www.ncdc.go.ug/wp-content/uploads/2025/03/Biology.pdf',
      'en',
      '2025',
      date '2025-03-01',
      'retrieved',
      jsonb_build_object(
        'publisher','National Curriculum Development Centre, Uganda',
        'official_status','Official Biology syllabus for Advanced Level secondary education in Uganda',
        'discovery_source','https://ncdc.go.ug/books/?wbg_category_s=A-LEVEL+CURRICULUM+2025',
        'programme_duration','Two years',
        'source_classes',jsonb_build_array('Senior Five','Senior Six'),
        'contents',jsonb_build_array('programme planner','detailed syllabus','learning outcomes','learning activities','assessment','glossary')
      )
    );
  end if;

  update public.curriculum_catalogs
  set status = 'active', updated_at = now()
  where id = v_catalog_id;
end;
$$;