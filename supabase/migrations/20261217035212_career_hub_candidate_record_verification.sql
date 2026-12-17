begin;

alter table public.career_hub_candidate_qualifications
  add column verification_notes text;
alter table public.career_hub_candidate_credentials
  add column verification_notes text;

alter table public.career_hub_candidate_qualifications
  add constraint career_hub_candidate_qualification_verification_notes
  check (verification_notes is null or char_length(verification_notes)<=2000);
alter table public.career_hub_candidate_credentials
  add constraint career_hub_candidate_credential_verification_notes
  check (verification_notes is null or char_length(verification_notes)<=2000);

create index career_hub_candidate_qualifications_verification_idx
  on public.career_hub_candidate_qualifications(candidate_user_id,verification_status);
create index career_hub_candidate_credentials_verification_idx
  on public.career_hub_candidate_credentials(candidate_user_id,verification_status);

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

CREATE OR REPLACE FUNCTION public.finalize_career_hub_candidate_document_upload(p_user_id uuid, p_document_id uuid, p_actual_mime_type text, p_actual_byte_size integer, p_signature_valid boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_document public.career_hub_candidate_documents%rowtype;
begin
  select *
  into v_document
  from public.career_hub_candidate_documents
  where id=p_document_id and candidate_user_id=p_user_id
  for update;

  if not found then
    raise exception 'Document record does not exist' using errcode='P0002';
  end if;

  if v_document.status<>'pending_upload' then
    raise exception 'Document upload is no longer pending' using errcode='22023';
  end if;

  if exists(select 1 from public.career_hub_candidate_profiles where user_id=p_user_id and profile_status='suspended') then
    update public.career_hub_candidate_documents
    set status='rejected',scan_status='not_scanned',review_notes='Profile suspended during upload',updated_at=now()
    where id=p_document_id;
    return jsonb_build_object('success',false,'status','rejected');
  end if;

  if p_signature_valid is distinct from true
    or p_actual_mime_type is distinct from v_document.mime_type
    or p_actual_byte_size is distinct from v_document.byte_size then
    update public.career_hub_candidate_documents
    set status='rejected',
        scan_status='not_scanned',
        review_notes='Uploaded file failed server-side format validation',
        updated_at=now()
    where id=p_document_id;

    return jsonb_build_object('success',false,'status','rejected');
  end if;

  perform set_config('app.career_hub_actor_id',p_user_id::text,true);
  perform set_config('app.career_hub_actor_type','candidate',true);
  perform set_config('app.career_hub_status_reason','Candidate completed a private document upload',true);

  update public.career_hub_candidate_documents
  set status='uploaded',
      scan_status='pending',
      uploaded_at=now(),
      updated_at=now()
  where id=p_document_id;

  if v_document.qualification_id is not null then
    update public.career_hub_candidate_qualifications
    set verification_status='pending',verified_at=null,verified_by=null,verification_notes=null,updated_at=now()
    where id=v_document.qualification_id
      and candidate_user_id=p_user_id
      and verification_status in ('unverified','rejected');
  elsif v_document.credential_id is not null then
    update public.career_hub_candidate_credentials
    set verification_status='pending',verified_at=null,verified_by=null,verification_notes=null,updated_at=now()
    where id=v_document.credential_id
      and candidate_user_id=p_user_id
      and verification_status in ('unverified','rejected');
  end if;

  return jsonb_build_object('success',true,'status','uploaded','scan_status','pending');
end;
$function$;

CREATE OR REPLACE FUNCTION public.delete_career_hub_candidate_document(p_user_id uuid, p_document_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_document public.career_hub_candidate_documents%rowtype;
begin
  select *
  into v_document
  from public.career_hub_candidate_documents
  where id=p_document_id and candidate_user_id=p_user_id
  for update;

  if not found then
    raise exception 'Document record does not exist' using errcode='P0002';
  end if;

  if v_document.status='deleted' then
    if v_document.qualification_id is not null and not exists(
    select 1 from public.career_hub_candidate_documents d
    where d.candidate_user_id=p_user_id
      and d.qualification_id=v_document.qualification_id
      and d.id<>p_document_id
      and d.status='approved'
  ) then
    update public.career_hub_candidate_qualifications
    set verification_status='unverified',verified_at=null,verified_by=null,verification_notes=null,updated_at=now()
    where id=v_document.qualification_id
      and candidate_user_id=p_user_id
      and verification_status in ('pending','verified','rejected');
  elsif v_document.credential_id is not null and not exists(
    select 1 from public.career_hub_candidate_documents d
    where d.candidate_user_id=p_user_id
      and d.credential_id=v_document.credential_id
      and d.id<>p_document_id
      and d.status='approved'
  ) then
    update public.career_hub_candidate_credentials
    set verification_status='unverified',verified_at=null,verified_by=null,verification_notes=null,updated_at=now()
    where id=v_document.credential_id
      and candidate_user_id=p_user_id
      and verification_status in ('pending','verified','rejected');
  end if;

  return jsonb_build_object('success',true,'status','deleted');
  end if;

  perform set_config('app.career_hub_actor_id',p_user_id::text,true);
  perform set_config('app.career_hub_actor_type','candidate',true);
  perform set_config('app.career_hub_status_reason','Candidate removed a private document',true);

  update public.career_hub_candidate_documents
  set status='deleted',
      updated_at=now()
  where id=p_document_id;

  return jsonb_build_object('success',true,'status','deleted');
end;
$function$;

CREATE OR REPLACE FUNCTION public.review_career_hub_candidate_document(p_actor_id uuid, p_document_id uuid, p_next_status text, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_allowed boolean;
  v_document public.career_hub_candidate_documents%rowtype;
  v_linked_record_rejected boolean := false;
begin
  select exists(
    select 1
    from public.admin_master a
    where a.admin_id=p_actor_id
      and a.is_active=true
      and coalesce(a.is_locked,false)=false
      and (
        a.admin_role='super_admin'
        or coalesce(a.permissions,'{}'::jsonb) @> '{"can_manage_career_hub":true}'::jsonb
      )
  ) into v_allowed;

  if not v_allowed then
    raise exception 'Career Hub review permission is required' using errcode='42501';
  end if;

  if p_next_status not in ('approved','rejected') then
    raise exception 'Invalid document review status' using errcode='22023';
  end if;

  if p_reason is not null and char_length(btrim(p_reason))>2000 then
    raise exception 'Document review reason is too long' using errcode='22023';
  end if;

  if p_next_status='rejected' and nullif(btrim(p_reason),'') is null then
    raise exception 'A rejection reason is required' using errcode='22023';
  end if;

  select *
  into v_document
  from public.career_hub_candidate_documents
  where id=p_document_id
  for update;

  if not found then
    raise exception 'Candidate document does not exist' using errcode='P0002';
  end if;

  if v_document.status not in ('uploaded','approved','rejected') then
    raise exception 'Document is not ready for review' using errcode='22023';
  end if;

  if v_document.status='deleted' then
    raise exception 'Deleted documents cannot be reviewed' using errcode='22023';
  end if;

  perform set_config('app.career_hub_actor_id',p_actor_id::text,true);
  perform set_config('app.career_hub_actor_type','admin',true);
  perform set_config('app.career_hub_status_reason',nullif(btrim(p_reason),''),true);

  update public.career_hub_candidate_documents
  set status=p_next_status,
      reviewed_at=now(),
      reviewed_by=p_actor_id,
      review_notes=nullif(btrim(p_reason),''),
      updated_at=now()
  where id=p_document_id;

  if p_next_status='rejected' then
    if v_document.qualification_id is not null and not exists(
      select 1 from public.career_hub_candidate_documents d
      where d.candidate_user_id=v_document.candidate_user_id
        and d.qualification_id=v_document.qualification_id
        and d.id<>p_document_id
        and d.status='approved'
    ) then
      update public.career_hub_candidate_qualifications
      set verification_status='rejected',verified_at=null,verified_by=p_actor_id,
          verification_notes=nullif(btrim(p_reason),''),updated_at=now()
      where id=v_document.qualification_id and candidate_user_id=v_document.candidate_user_id;
      v_linked_record_rejected := true;
    elsif v_document.credential_id is not null and not exists(
      select 1 from public.career_hub_candidate_documents d
      where d.candidate_user_id=v_document.candidate_user_id
        and d.credential_id=v_document.credential_id
        and d.id<>p_document_id
        and d.status='approved'
    ) then
      update public.career_hub_candidate_credentials
      set verification_status='rejected',verified_at=null,verified_by=p_actor_id,
          verification_notes=nullif(btrim(p_reason),''),updated_at=now()
      where id=v_document.credential_id and candidate_user_id=v_document.candidate_user_id;
      v_linked_record_rejected := true;
    end if;

    if v_linked_record_rejected then
      update public.career_hub_candidate_profiles
    set profile_status='needs_changes',
        reviewed_at=now(),
        reviewed_by=p_actor_id,
        review_notes=nullif(btrim(p_reason),''),
        updated_at=now()
    where user_id=v_document.candidate_user_id
      and profile_status in ('submitted','under_review','verified');
    end if;
  end if;

  return jsonb_build_object(
    'success',true,
    'document_id',p_document_id,
    'status',p_next_status,
    'scan_status',v_document.scan_status
  );
end;
$function$;

create or replace function public.review_career_hub_candidate_record(
  p_actor_id uuid,
  p_user_id uuid,
  p_record_type text,
  p_record_id uuid,
  p_next_status text,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_allowed boolean;
  v_candidate_profile_status text;
begin
  select exists(
    select 1 from public.admin_master a
    where a.admin_id=p_actor_id
      and a.is_active=true
      and coalesce(a.is_locked,false)=false
      and (
        a.admin_role='super_admin'
        or coalesce(a.permissions,'{}'::jsonb) @> '{"can_manage_career_hub":true}'::jsonb
      )
  ) into v_allowed;

  if not v_allowed then
    raise exception 'Career Hub review permission is required' using errcode='42501';
  end if;

  if p_user_id is null or p_record_id is null
    or p_record_type not in ('qualification','credential')
    or p_next_status not in ('verified','rejected') then
    raise exception 'Invalid candidate verification request' using errcode='22023';
  end if;

  if p_reason is not null and char_length(btrim(p_reason))>2000 then
    raise exception 'Verification reason is too long' using errcode='22023';
  end if;

  if p_next_status='rejected' and nullif(btrim(p_reason),'') is null then
    raise exception 'A rejection reason is required' using errcode='22023';
  end if;

  perform set_config('app.career_hub_actor_id',p_actor_id::text,true);
  perform set_config('app.career_hub_actor_type','admin',true);
  perform set_config('app.career_hub_status_reason',nullif(btrim(p_reason),''),true);

  if p_record_type='qualification' then
    if not exists(
      select 1 from public.career_hub_candidate_qualifications q
      where q.id=p_record_id and q.candidate_user_id=p_user_id
    ) then
      raise exception 'Candidate qualification does not exist' using errcode='P0002';
    end if;

    if p_next_status='verified' and not exists(
      select 1 from public.career_hub_candidate_documents d
      where d.candidate_user_id=p_user_id
        and d.qualification_id=p_record_id
        and d.document_type='qualification_evidence'
        and d.status='approved'
        and d.scan_status<>'infected'
    ) then
      raise exception 'Approved qualification evidence is required before verification' using errcode='22023';
    end if;

    update public.career_hub_candidate_qualifications
    set verification_status=p_next_status,
        verified_at=case when p_next_status='verified' then now() else null end,
        verified_by=p_actor_id,
        verification_notes=nullif(btrim(p_reason),''),
        updated_at=now()
    where id=p_record_id and candidate_user_id=p_user_id;
  else
    if not exists(
      select 1 from public.career_hub_candidate_credentials c
      where c.id=p_record_id and c.candidate_user_id=p_user_id
    ) then
      raise exception 'Candidate credential does not exist' using errcode='P0002';
    end if;

    if p_next_status='verified' and not exists(
      select 1 from public.career_hub_candidate_documents d
      where d.candidate_user_id=p_user_id
        and d.credential_id=p_record_id
        and d.document_type='credential_evidence'
        and d.status='approved'
        and d.scan_status<>'infected'
    ) then
      raise exception 'Approved credential evidence is required before verification' using errcode='22023';
    end if;

    update public.career_hub_candidate_credentials
    set verification_status=p_next_status,
        verified_at=case when p_next_status='verified' then now() else null end,
        verified_by=p_actor_id,
        verification_notes=nullif(btrim(p_reason),''),
        updated_at=now()
    where id=p_record_id and candidate_user_id=p_user_id;
  end if;

  if p_next_status='rejected' then
    update public.career_hub_candidate_profiles
    set profile_status='needs_changes',
        reviewed_at=now(),
        reviewed_by=p_actor_id,
        review_notes=nullif(btrim(p_reason),''),
        updated_at=now()
    where user_id=p_user_id
      and profile_status in ('submitted','under_review','verified');
  end if;

  return jsonb_build_object(
    'success',true,
    'record_type',p_record_type,
    'record_id',p_record_id,
    'verification_status',p_next_status
  );
end;
$function$;

revoke all on function public.review_career_hub_candidate_record(uuid,uuid,text,uuid,text,text)
from public, anon, authenticated, authenticator;

grant execute on function public.review_career_hub_candidate_record(uuid,uuid,text,uuid,text,text)
to service_role;

revoke all on function public.save_career_hub_candidate_portfolio(uuid,jsonb,jsonb,jsonb,jsonb,jsonb),
  public.finalize_career_hub_candidate_document_upload(uuid,uuid,text,integer,boolean),
  public.delete_career_hub_candidate_document(uuid,uuid),
  public.review_career_hub_candidate_document(uuid,uuid,text,text)
from public, anon, authenticated, authenticator;

grant execute on function public.save_career_hub_candidate_portfolio(uuid,jsonb,jsonb,jsonb,jsonb,jsonb),
  public.finalize_career_hub_candidate_document_upload(uuid,uuid,text,integer,boolean),
  public.delete_career_hub_candidate_document(uuid,uuid),
  public.review_career_hub_candidate_document(uuid,uuid,text,text)
to service_role;

commit;