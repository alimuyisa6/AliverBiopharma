begin;

alter table public.career_hub_qualifications
  add column requires_custom_title boolean not null default false;

insert into public.career_hub_qualifications(
  discipline_id,qualification_level_id,qualification_category_id,
  name,description,display_order,requires_custom_title
)
select
  d.id,
  v.level_id,
  v.category_id,
  v.label || ' — ' || d.name,
  'Generic classification. Enter the exact award name in the award title field.',
  v.display_order + d.display_order,
  true
from public.career_hub_disciplines d
cross join (
  values
    ('b3599874-7a85-4dd0-95ac-ddede45eb1d5'::uuid,'8fd6d53c-7bd2-4907-98b3-f1c9cd53fade'::uuid,'Advanced diploma',500),
    ('a88aac91-c4ea-4581-bdb9-76f92af41d7a'::uuid,'8fd6d53c-7bd2-4907-98b3-f1c9cd53fade'::uuid,'Postgraduate diploma',600),
    ('ba6277e9-18dd-45fc-9d2f-09fa2bde25ec'::uuid,'8fd6d53c-7bd2-4907-98b3-f1c9cd53fade'::uuid,'Doctorate',700),
    ('bea5a86b-1555-4de9-8e24-93595cf10a49'::uuid,'46eb1ab8-27f9-44bb-bf77-5bdc0af01c47'::uuid,'Professional qualification',800),
    ('917f29ee-3e03-4a2b-9821-6c53d50cd69c'::uuid,'8fd6d53c-7bd2-4907-98b3-f1c9cd53fade'::uuid,'Other qualification',900),
    ('7a86da6d-8c86-4b30-8125-01e28a8e8d9b'::uuid,'70372042-b211-41c5-812b-01019eebacd3'::uuid,'Vocational qualification',1000)
) as v(level_id,category_id,label,display_order)
where d.is_active
  and not exists(
    select 1 from public.career_hub_qualifications q
    where q.discipline_id=d.id
      and q.qualification_level_id=v.level_id
      and q.qualification_category_id=v.category_id
      and q.name=v.label || ' — ' || d.name
  );

insert into public.career_hub_professional_credentials(
  discipline_id,code,name,issuing_authority,country_code,credential_kind,requires_verification,display_order
)
values
('b879106c-9bb5-4e46-b9ab-54e6a495771a','pharmacist_professional_licence','Professional licence — Pharmacist','Applicable national professional regulator',null,'licence',true,10),
('b879106c-9bb5-4e46-b9ab-54e6a495771a','pharmacist_professional_registration','Professional registration — Pharmacist','Applicable national professional regulator',null,'registration',true,20),
('b879106c-9bb5-4e46-b9ab-54e6a495771a','pharmaceutical_technologist_licence','Professional licence — Pharmaceutical technologist','Applicable national professional regulator',null,'licence',true,30),
('b879106c-9bb5-4e46-b9ab-54e6a495771a','pharmaceutical_technologist_registration','Professional registration — Pharmaceutical technologist','Applicable national professional regulator',null,'registration',true,40),
('352d8050-7471-478b-9e5c-3c7153f1b434','medical_laboratory_professional_licence','Professional licence — Medical laboratory practitioner','Applicable national professional regulator',null,'licence',true,50),
('352d8050-7471-478b-9e5c-3c7153f1b434','medical_laboratory_professional_registration','Professional registration — Medical laboratory practitioner','Applicable national professional regulator',null,'registration',true,60),
('246fceef-06c8-47e6-b8a1-641eeb8f0d3b','biomedical_science_professional_registration','Professional registration — Biomedical scientist','Applicable national professional regulator',null,'registration',true,70),
('85553901-9196-46b0-ac21-260fbc218b8d','microbiology_professional_registration','Professional registration — Microbiology practitioner','Applicable national professional regulator',null,'registration',true,80),
('049b8272-10f1-4912-9cc6-adea48ec87f0','public_health_professional_registration','Professional registration — Public health practitioner','Applicable national professional regulator',null,'registration',true,90),
('9e9ff994-ab15-4428-a89f-7371a312a59f','environmental_health_professional_registration','Professional registration — Environmental health practitioner','Applicable national professional regulator',null,'registration',true,100),
('c1b15bb1-7d33-432d-b57a-7c959e50ecf9','agricultural_science_professional_registration','Professional registration — Agricultural science practitioner','Applicable national professional regulator',null,'registration',true,110),
('a52a5342-2c1b-44d7-8dfe-01e29fd361ba','science_educator_professional_registration','Professional registration — Science educator','Applicable national professional regulator',null,'registration',true,120),
('ca8da519-1d1b-4260-9e34-5c614bd99b31','regulatory_affairs_professional_certification','Professional certification — Regulatory affairs','Accredited certification provider',null,'certification',true,130),
(null,'good_manufacturing_practice_certification','Good Manufacturing Practice (GMP) certification','Accredited training or certification provider',null,'certification',true,140),
(null,'good_laboratory_practice_certification','Good Laboratory Practice (GLP) certification','Accredited training or certification provider',null,'certification',true,150),
(null,'good_clinical_practice_certification','Good Clinical Practice (GCP) certification','Accredited training or certification provider',null,'certification',true,160),
('b879106c-9bb5-4e46-b9ab-54e6a495771a','pharmacovigilance_certification','Pharmacovigilance certification','Accredited training or certification provider',null,'certification',true,170),
('352d8050-7471-478b-9e5c-3c7153f1b434','iso_17025_laboratory_quality_certification','ISO/IEC 17025 laboratory quality certification','Accredited certification provider',null,'certification',true,180),
(null,'biosafety_biosecurity_certification','Biosafety and biosecurity certification','Accredited training or certification provider',null,'certification',true,190),
(null,'clinical_research_certification','Clinical research certification','Accredited training or certification provider',null,'certification',true,200),
('b879106c-9bb5-4e46-b9ab-54e6a495771a','pharmaceutical_quality_assurance_certification','Pharmaceutical quality assurance certification','Accredited training or certification provider',null,'certification',true,210),
('352d8050-7471-478b-9e5c-3c7153f1b434','laboratory_quality_control_certification','Laboratory quality control certification','Accredited training or certification provider',null,'certification',true,220),
('b879106c-9bb5-4e46-b9ab-54e6a495771a','pharmaceutical_professional_membership','Professional membership — Pharmaceutical sciences','Relevant professional association',null,'membership',true,230),
('28009241-5d83-40c7-ba3b-9a3d573fad78','biological_science_professional_membership','Professional membership — Biological sciences','Relevant professional association',null,'membership',true,240),
('352d8050-7471-478b-9e5c-3c7153f1b434','laboratory_science_professional_membership','Professional membership — Laboratory sciences','Relevant professional association',null,'membership',true,250)
on conflict(code) do nothing;

create index if not exists career_hub_professional_credentials_discipline_idx
  on public.career_hub_professional_credentials(discipline_id);

CREATE OR REPLACE FUNCTION public.save_career_hub_candidate_portfolio(p_user_id uuid, p_disciplines jsonb, p_qualifications jsonb, p_credentials jsonb, p_experience jsonb, p_skills jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_item jsonb;
  v_record_id uuid;
  v_discipline_id uuid;
  v_specialisation_id uuid;
  v_qualification_id uuid;
  v_credential_id uuid;
  v_employment_type_id uuid;
  v_skill_id uuid;
  v_primary_count integer;
  v_affected integer;
  v_record_changed boolean;
  v_upserted jsonb := jsonb_build_object(
    'disciplines',0,
    'qualifications',0,
    'credentials',0,
    'experience',0,
    'skills',0
  );
begin
  if p_user_id is null
    or jsonb_typeof(p_disciplines) is distinct from 'array'
    or jsonb_typeof(p_qualifications) is distinct from 'array'
    or jsonb_typeof(p_credentials) is distinct from 'array'
    or jsonb_typeof(p_experience) is distinct from 'array'
    or jsonb_typeof(p_skills) is distinct from 'array' then
    raise exception 'Candidate portfolio sections must be arrays' using errcode='22023';
  end if;

  if exists(select 1 from public.career_hub_candidate_profiles where user_id=p_user_id and profile_status='suspended') then
    raise exception 'Suspended candidate profiles cannot be edited' using errcode='42501';
  end if;

  if jsonb_array_length(p_disciplines)>20
    or jsonb_array_length(p_qualifications)>50
    or jsonb_array_length(p_credentials)>30
    or jsonb_array_length(p_experience)>50
    or jsonb_array_length(p_skills)>100 then
    raise exception 'Candidate portfolio section exceeds its allowed size' using errcode='22023';
  end if;

  if exists(
    select x->>'id' from jsonb_array_elements(p_disciplines) x
    where nullif(x->>'id','') is not null
    group by x->>'id' having count(*)>1
  ) or exists(
    select x->>'id' from jsonb_array_elements(p_qualifications) x
    where nullif(x->>'id','') is not null
    group by x->>'id' having count(*)>1
  ) or exists(
    select x->>'id' from jsonb_array_elements(p_credentials) x
    where nullif(x->>'id','') is not null
    group by x->>'id' having count(*)>1
  ) or exists(
    select x->>'id' from jsonb_array_elements(p_experience) x
    where nullif(x->>'id','') is not null
    group by x->>'id' having count(*)>1
  ) or exists(
    select x->>'skill_id' from jsonb_array_elements(p_skills) x
    group by x->>'skill_id' having count(*)>1
  ) then
    raise exception 'Duplicate portfolio record references are not permitted' using errcode='22023';
  end if;

  insert into public.career_hub_candidate_profiles(user_id)
  values (p_user_id)
  on conflict (user_id) do nothing;

  for v_item in select value from jsonb_array_elements(p_disciplines)
  loop
    if jsonb_typeof(v_item) is distinct from 'object'
      or exists(select 1 from jsonb_object_keys(v_item) k where k not in ('id','discipline_id','specialisation_id','is_primary','years_experience')) then
      raise exception 'Invalid discipline entry' using errcode='22023';
    end if;

    v_record_id := nullif(v_item->>'id','')::uuid;
    v_discipline_id := (v_item->>'discipline_id')::uuid;
    v_specialisation_id := nullif(v_item->>'specialisation_id','')::uuid;

    if v_record_id is not null and not exists(
      select 1 from public.career_hub_candidate_disciplines
      where id=v_record_id and candidate_user_id=p_user_id
    ) then
      raise exception 'Discipline record does not belong to this candidate' using errcode='42501';
    end if;

    if not exists(select 1 from public.career_hub_disciplines where id=v_discipline_id and is_active) then
      raise exception 'Invalid scientific discipline' using errcode='22023';
    end if;

    if v_specialisation_id is not null and not exists(
      select 1 from public.career_hub_specialisations
      where id=v_specialisation_id and discipline_id=v_discipline_id and is_active
    ) then
      raise exception 'Specialisation does not belong to the selected discipline' using errcode='22023';
    end if;

    if v_item ? 'is_primary' and jsonb_typeof(v_item->'is_primary') is distinct from 'boolean' then
      raise exception 'Invalid primary discipline flag' using errcode='22023';
    end if;

    if v_item ? 'years_experience' and (
      jsonb_typeof(v_item->'years_experience') is distinct from 'number'
      or (v_item->>'years_experience')::numeric<0
      or (v_item->>'years_experience')::numeric>60
    ) then
      raise exception 'Invalid discipline experience' using errcode='22023';
    end if;
  end loop;

  select count(*) into v_primary_count
  from jsonb_array_elements(p_disciplines) x
  where coalesce((x->>'is_primary')::boolean,false);

  if v_primary_count>1 then
    raise exception 'Only one primary discipline is permitted' using errcode='22023';
  end if;

  for v_item in select value from jsonb_array_elements(p_qualifications)
  loop
    if jsonb_typeof(v_item) is distinct from 'object'
      or exists(select 1 from jsonb_object_keys(v_item) k where k not in ('id','qualification_id','institution_name','award_title','country_code','start_date','completion_date','is_in_progress','result_or_grade')) then
      raise exception 'Invalid qualification entry' using errcode='22023';
    end if;

    v_record_id := nullif(v_item->>'id','')::uuid;
    v_qualification_id := (v_item->>'qualification_id')::uuid;

    if v_record_id is not null and not exists(
      select 1 from public.career_hub_candidate_qualifications
      where id=v_record_id and candidate_user_id=p_user_id
    ) then
      raise exception 'Qualification record does not belong to this candidate' using errcode='42501';
    end if;

    if not exists(select 1 from public.career_hub_qualifications where id=v_qualification_id and is_active) then
      raise exception 'Invalid qualification selection' using errcode='22023';
    end if;

    if exists(
      select 1 from public.career_hub_qualifications q
      where q.id=v_qualification_id and q.requires_custom_title
    ) and char_length(btrim(coalesce(v_item->>'award_title','')))=0 then
      raise exception 'The exact qualification title is required for this selection' using errcode='22023';
    end if;

    if char_length(btrim(coalesce(v_item->>'institution_name',''))) not between 2 and 180 then
      raise exception 'Invalid institution name' using errcode='22023';
    end if;

    if v_item ? 'is_in_progress' and jsonb_typeof(v_item->'is_in_progress') is distinct from 'boolean' then
      raise exception 'Invalid qualification progress status' using errcode='22023';
    end if;
  end loop;

  for v_item in select value from jsonb_array_elements(p_credentials)
  loop
    if jsonb_typeof(v_item) is distinct from 'object'
      or exists(select 1 from jsonb_object_keys(v_item) k where k not in ('id','credential_id','registration_number','issuing_country_code','issued_at','expires_at')) then
      raise exception 'Invalid professional credential entry' using errcode='22023';
    end if;

    v_record_id := nullif(v_item->>'id','')::uuid;
    v_credential_id := (v_item->>'credential_id')::uuid;

    if v_record_id is not null and not exists(
      select 1 from public.career_hub_candidate_credentials
      where id=v_record_id and candidate_user_id=p_user_id
    ) then
      raise exception 'Credential record does not belong to this candidate' using errcode='42501';
    end if;

    if not exists(select 1 from public.career_hub_professional_credentials where id=v_credential_id and is_active) then
      raise exception 'Invalid professional credential selection' using errcode='22023';
    end if;
  end loop;

  for v_item in select value from jsonb_array_elements(p_experience)
  loop
    if jsonb_typeof(v_item) is distinct from 'object'
      or exists(select 1 from jsonb_object_keys(v_item) k where k not in ('id','position_title','employer_name','discipline_id','employment_type_id','country_code','region','start_date','end_date','is_current','responsibilities','achievements')) then
      raise exception 'Invalid experience entry' using errcode='22023';
    end if;

    v_record_id := nullif(v_item->>'id','')::uuid;

    if v_record_id is not null and not exists(
      select 1 from public.career_hub_candidate_experience
      where id=v_record_id and candidate_user_id=p_user_id
    ) then
      raise exception 'Experience record does not belong to this candidate' using errcode='42501';
    end if;

    if nullif(v_item->>'discipline_id','') is not null
      and not exists(select 1 from public.career_hub_disciplines where id=(v_item->>'discipline_id')::uuid and is_active) then
      raise exception 'Invalid experience discipline' using errcode='22023';
    end if;

    if nullif(v_item->>'employment_type_id','') is not null
      and not exists(select 1 from public.career_hub_employment_types where id=(v_item->>'employment_type_id')::uuid and is_active) then
      raise exception 'Invalid experience employment type' using errcode='22023';
    end if;
  end loop;

  for v_item in select value from jsonb_array_elements(p_skills)
  loop
    if jsonb_typeof(v_item) is distinct from 'object'
      or exists(select 1 from jsonb_object_keys(v_item) k where k not in ('skill_id','proficiency_level','years_experience')) then
      raise exception 'Invalid skill entry' using errcode='22023';
    end if;

    v_skill_id := (v_item->>'skill_id')::uuid;

    if not exists(select 1 from public.career_hub_skills where id=v_skill_id and is_active) then
      raise exception 'Invalid skill selection' using errcode='22023';
    end if;
  end loop;

  if jsonb_array_length(p_disciplines)>0 then
    update public.career_hub_candidate_disciplines
    set is_primary=false
    where candidate_user_id=p_user_id and is_primary;
  end if;

  for v_item in select value from jsonb_array_elements(p_disciplines)
  loop
    v_record_id := nullif(v_item->>'id','')::uuid;
    v_discipline_id := (v_item->>'discipline_id')::uuid;
    v_specialisation_id := nullif(v_item->>'specialisation_id','')::uuid;

    if v_record_id is null then
      insert into public.career_hub_candidate_disciplines(
        candidate_user_id,discipline_id,specialisation_id,is_primary,years_experience
      ) values (
        p_user_id,v_discipline_id,v_specialisation_id,
        coalesce((v_item->>'is_primary')::boolean,false),
        coalesce(nullif(v_item->>'years_experience','')::numeric,0)
      );
    else
      update public.career_hub_candidate_disciplines
      set discipline_id=v_discipline_id,
          specialisation_id=v_specialisation_id,
          is_primary=coalesce((v_item->>'is_primary')::boolean,false),
          years_experience=coalesce(nullif(v_item->>'years_experience','')::numeric,0)
      where id=v_record_id and candidate_user_id=p_user_id;
      get diagnostics v_affected = row_count;
      if v_affected=0 then
        raise exception 'Portfolio record changed during update' using errcode='P0002';
      end if;
    end if;
  end loop;

  for v_item in select value from jsonb_array_elements(p_qualifications)
  loop
    v_record_id := nullif(v_item->>'id','')::uuid;
    v_qualification_id := (v_item->>'qualification_id')::uuid;

    if v_record_id is null then
      insert into public.career_hub_candidate_qualifications(
        candidate_user_id,qualification_id,institution_name,award_title,country_code,
        start_date,completion_date,is_in_progress,result_or_grade
      ) values (
        p_user_id,v_qualification_id,btrim(v_item->>'institution_name'),
        nullif(btrim(v_item->>'award_title'),''),nullif(upper(v_item->>'country_code'),'')::char(2),
        nullif(v_item->>'start_date','')::date,nullif(v_item->>'completion_date','')::date,
        coalesce((v_item->>'is_in_progress')::boolean,false),nullif(btrim(v_item->>'result_or_grade'),'')
      );
    else
      if exists(
        select 1
        from public.career_hub_candidate_documents d
        join public.career_hub_candidate_qualifications q
          on q.id=d.qualification_id and q.candidate_user_id=d.candidate_user_id
        where d.candidate_user_id=p_user_id
          and d.qualification_id=v_record_id
          and d.status<>'deleted'
          and (
            q.qualification_id is distinct from v_qualification_id
            or q.institution_name is distinct from btrim(v_item->>'institution_name')
            or q.award_title is distinct from nullif(btrim(v_item->>'award_title'),'')
            or q.country_code is distinct from nullif(upper(v_item->>'country_code'),'')::char(2)
            or q.start_date is distinct from nullif(v_item->>'start_date','')::date
            or q.completion_date is distinct from nullif(v_item->>'completion_date','')::date
            or q.is_in_progress is distinct from coalesce((v_item->>'is_in_progress')::boolean,false)
            or q.result_or_grade is distinct from nullif(btrim(v_item->>'result_or_grade'),'')
          )
      ) then
        raise exception 'Remove linked qualification evidence before changing this qualification' using errcode='23503';
      end if;

      select row(
        q.qualification_id,q.institution_name,q.award_title,q.country_code,
        q.start_date,q.completion_date,q.is_in_progress,q.result_or_grade
      ) is distinct from row(
        v_qualification_id,btrim(v_item->>'institution_name'),
        nullif(btrim(v_item->>'award_title'),''),nullif(upper(v_item->>'country_code'),'')::char(2),
        nullif(v_item->>'start_date','')::date,nullif(v_item->>'completion_date','')::date,
        coalesce((v_item->>'is_in_progress')::boolean,false),nullif(btrim(v_item->>'result_or_grade'),'')
      )
      into v_record_changed
      from public.career_hub_candidate_qualifications q
      where q.id=v_record_id and q.candidate_user_id=p_user_id;

      update public.career_hub_candidate_qualifications
      set qualification_id=v_qualification_id,
          institution_name=btrim(v_item->>'institution_name'),
          award_title=nullif(btrim(v_item->>'award_title'),''),
          country_code=nullif(upper(v_item->>'country_code'),'')::char(2),
          start_date=nullif(v_item->>'start_date','')::date,
          completion_date=nullif(v_item->>'completion_date','')::date,
          is_in_progress=coalesce((v_item->>'is_in_progress')::boolean,false),
          result_or_grade=nullif(btrim(v_item->>'result_or_grade'),''),
          verification_status=case when v_record_changed then 'unverified' else verification_status end,
          verified_at=case when v_record_changed then null else verified_at end,
          verified_by=case when v_record_changed then null else verified_by end,
          verification_notes=case when v_record_changed then null else verification_notes end,
          updated_at=now()
      where id=v_record_id and candidate_user_id=p_user_id;
      get diagnostics v_affected = row_count;
      if v_affected=0 then
        raise exception 'Portfolio record changed during update' using errcode='P0002';
      end if;
    end if;
    v_upserted := jsonb_set(v_upserted,'{qualifications}',to_jsonb((v_upserted->>'qualifications')::integer+1));
  end loop;

  for v_item in select value from jsonb_array_elements(p_credentials)
  loop
    v_record_id := nullif(v_item->>'id','')::uuid;
    v_credential_id := (v_item->>'credential_id')::uuid;

    if v_record_id is null then
      insert into public.career_hub_candidate_credentials(
        candidate_user_id,credential_id,registration_number,issuing_country_code,issued_at,expires_at
      ) values (
        p_user_id,v_credential_id,nullif(btrim(v_item->>'registration_number'),''),
        nullif(upper(v_item->>'issuing_country_code'),'')::char(2),
        nullif(v_item->>'issued_at','')::date,nullif(v_item->>'expires_at','')::date
      );
    else
      if exists(
        select 1
        from public.career_hub_candidate_documents d
        join public.career_hub_candidate_credentials c
          on c.id=d.credential_id and c.candidate_user_id=d.candidate_user_id
        where d.candidate_user_id=p_user_id
          and d.credential_id=v_record_id
          and d.status<>'deleted'
          and (
            c.credential_id is distinct from v_credential_id
            or c.registration_number is distinct from nullif(btrim(v_item->>'registration_number'),'')
            or c.issuing_country_code is distinct from nullif(upper(v_item->>'issuing_country_code'),'')::char(2)
            or c.issued_at is distinct from nullif(v_item->>'issued_at','')::date
            or c.expires_at is distinct from nullif(v_item->>'expires_at','')::date
          )
      ) then
        raise exception 'Remove linked credential evidence before changing this credential' using errcode='23503';
      end if;

      select row(
        c.credential_id,c.registration_number,c.issuing_country_code,c.issued_at,c.expires_at
      ) is distinct from row(
        v_credential_id,nullif(btrim(v_item->>'registration_number'),''),
        nullif(upper(v_item->>'issuing_country_code'),'')::char(2),
        nullif(v_item->>'issued_at','')::date,nullif(v_item->>'expires_at','')::date
      )
      into v_record_changed
      from public.career_hub_candidate_credentials c
      where c.id=v_record_id and c.candidate_user_id=p_user_id;

      update public.career_hub_candidate_credentials
      set credential_id=v_credential_id,
          registration_number=nullif(btrim(v_item->>'registration_number'),''),
          issuing_country_code=nullif(upper(v_item->>'issuing_country_code'),'')::char(2),
          issued_at=nullif(v_item->>'issued_at','')::date,
          expires_at=nullif(v_item->>'expires_at','')::date,
          verification_status=case when v_record_changed then 'unverified' else verification_status end,
          verified_at=case when v_record_changed then null else verified_at end,
          verified_by=case when v_record_changed then null else verified_by end,
          verification_notes=case when v_record_changed then null else verification_notes end,
          updated_at=now()
      where id=v_record_id and candidate_user_id=p_user_id;
      get diagnostics v_affected = row_count;
      if v_affected=0 then
        raise exception 'Portfolio record changed during update' using errcode='P0002';
      end if;
    end if;
    v_upserted := jsonb_set(v_upserted,'{credentials}',to_jsonb((v_upserted->>'credentials')::integer+1));
  end loop;

  for v_item in select value from jsonb_array_elements(p_experience)
  loop
    v_record_id := nullif(v_item->>'id','')::uuid;

    if v_record_id is null then
      insert into public.career_hub_candidate_experience(
        candidate_user_id,position_title,employer_name,discipline_id,employment_type_id,country_code,
        region,start_date,end_date,is_current,responsibilities,achievements
      ) values (
        p_user_id,btrim(v_item->>'position_title'),btrim(v_item->>'employer_name'),
        nullif(v_item->>'discipline_id','')::uuid,nullif(v_item->>'employment_type_id','')::uuid,
        nullif(upper(v_item->>'country_code'),'')::char(2),nullif(btrim(v_item->>'region'),''),
        (v_item->>'start_date')::date,nullif(v_item->>'end_date','')::date,
        coalesce((v_item->>'is_current')::boolean,false),btrim(v_item->>'responsibilities'),
        nullif(btrim(v_item->>'achievements'),'')
      );
    else
      update public.career_hub_candidate_experience
      set position_title=btrim(v_item->>'position_title'),
          employer_name=btrim(v_item->>'employer_name'),
          discipline_id=nullif(v_item->>'discipline_id','')::uuid,
          employment_type_id=nullif(v_item->>'employment_type_id','')::uuid,
          country_code=nullif(upper(v_item->>'country_code'),'')::char(2),
          region=nullif(btrim(v_item->>'region'),''),
          start_date=(v_item->>'start_date')::date,
          end_date=nullif(v_item->>'end_date','')::date,
          is_current=coalesce((v_item->>'is_current')::boolean,false),
          responsibilities=btrim(v_item->>'responsibilities'),
          achievements=nullif(btrim(v_item->>'achievements'),''),
          updated_at=now()
      where id=v_record_id and candidate_user_id=p_user_id;
      get diagnostics v_affected = row_count;
      if v_affected=0 then
        raise exception 'Portfolio record changed during update' using errcode='P0002';
      end if;
    end if;
    v_upserted := jsonb_set(v_upserted,'{experience}',to_jsonb((v_upserted->>'experience')::integer+1));
  end loop;

  for v_item in select value from jsonb_array_elements(p_skills)
  loop
    v_skill_id := (v_item->>'skill_id')::uuid;

    insert into public.career_hub_candidate_skills(
      candidate_user_id,skill_id,proficiency_level,years_experience
    ) values (
      p_user_id,v_skill_id,v_item->>'proficiency_level',
      coalesce(nullif(v_item->>'years_experience','')::numeric,0)
    )
    on conflict (candidate_user_id,skill_id) do update
    set proficiency_level=excluded.proficiency_level,
        years_experience=excluded.years_experience;

    v_upserted := jsonb_set(v_upserted,'{skills}',to_jsonb((v_upserted->>'skills')::integer+1));
  end loop;

  v_upserted := jsonb_set(v_upserted,'{disciplines}',to_jsonb(jsonb_array_length(p_disciplines)));

  update public.career_hub_candidate_profiles
  set updated_at=now()
  where user_id=p_user_id;

  return jsonb_build_object('success',true,'upserted',v_upserted);
end;
$function$;

revoke all on function public.save_career_hub_candidate_portfolio(uuid,jsonb,jsonb,jsonb,jsonb,jsonb)
from public, anon, authenticated, authenticator;

grant execute on function public.save_career_hub_candidate_portfolio(uuid,jsonb,jsonb,jsonb,jsonb,jsonb)
to service_role;

commit;