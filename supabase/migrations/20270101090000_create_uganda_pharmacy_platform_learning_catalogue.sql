do $$
declare
  v_catalog_id uuid;
begin
  insert into public.curriculum_authorities (
    country_code,
    authority_name,
    authority_type,
    official_url,
    scope,
    is_primary,
    verification_status,
    metadata
  )
  values (
    'UG',
    'AliverBiopharm',
    'other',
    'https://aliver-biopharma.vercel.app',
    'Publisher of platform-developed Pharmacy learning content. This record does not represent a national curriculum authority, regulator, awarding body or accreditation agency.',
    false,
    'reviewed',
    jsonb_build_object('authority_scope','platform_content_publisher','official_qualification_authority',false)
  )
  on conflict (country_code, authority_name) do nothing;

  insert into public.curriculum_catalogs (
    country_code,
    authority,
    title,
    qualification_level,
    subject_name,
    curriculum_version,
    academic_structure,
    status,
    metadata,
    language_code,
    education_structure,
    qualification_metadata
  )
  values (
    'UG',
    'AliverBiopharm',
    'AliverBiopharm Pharmacy Learning Pathway',
    'Professional Learning',
    'Pharmacy',
    '1.0',
    'modular',
    'draft',
    jsonb_build_object(
      'programme_scope','Platform-developed Pharmacy learning content',
      'available_classes',jsonb_build_array('Certificate','Diploma','Degree'),
      'content_provenance','Existing AliverBiopharm learning units and notes',
      'official_curriculum_alignment','not_verified',
      'formal_qualification_award',false,
      'legacy_access_enabled',true,
      'legacy_access_reason','Existing platform-developed Pharmacy learning content is made discoverable without representing it as an officially accredited national qualification'
    ),
    'en',
    jsonb_build_object(
      'programme','Pharmacy',
      'pathway_type','platform_learning',
      'qualification_award',false,
      'groups',jsonb_build_array(
        jsonb_build_object('group_id','pharmacy-certificate','display_label','Certificate','sequence',1),
        jsonb_build_object('group_id','pharmacy-diploma','display_label','Diploma','sequence',2),
        jsonb_build_object('group_id','pharmacy-degree','display_label','Degree','sequence',3)
      )
    ),
    jsonb_build_object(
      'official_awarding_body',null,
      'recognition_status','not_assessed',
      'disclaimer','These are learning pathways, not representations of accredited qualifications or institution-specific syllabuses.'
    )
  )
  on conflict (country_code, authority, qualification_level, subject_name, curriculum_version)
  do update set
    title = excluded.title,
    academic_structure = excluded.academic_structure,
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
    metadata
  )
  select
    v_catalog_id,
    g.id,
    g.sequence_order,
    'professional_learning',
    g.name,
    g.sequence_order,
    jsonb_build_object(
      'mapping_basis','Existing AliverBiopharm platform Pharmacy learning content',
      'official_curriculum_alignment','not_verified',
      'formal_qualification_award',false
    )
  from public.curriculum_groups g
  where g.level_id = 'Pharmacy'
    and g.id in ('pharmacy-certificate','pharmacy-diploma','pharmacy-degree')
    and g.is_active = true
  on conflict (catalog_id, curriculum_group_id)
  do update set
    display_order = excluded.display_order,
    education_stage = excluded.education_stage,
    year_label = excluded.year_label,
    sequence_order = excluded.sequence_order,
    metadata = public.curriculum_catalog_groups.metadata || excluded.metadata;

  update public.curriculum_catalogs
  set status = 'active', updated_at = now()
  where id = v_catalog_id;
end;
$$;