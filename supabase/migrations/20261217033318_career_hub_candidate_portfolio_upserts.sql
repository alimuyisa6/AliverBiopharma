begin;

create or replace function public.invalidate_career_hub_candidate_child_review()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_user_id uuid;
begin
  if tg_op='DELETE' then
    v_user_id := old.candidate_user_id;
  else
    v_user_id := new.candidate_user_id;
  end if;

  if tg_op='UPDATE' then
    if tg_table_name in ('career_hub_candidate_qualifications','career_hub_candidate_credentials') then
      if (to_jsonb(new) - array['verification_status','verified_at','verified_by','updated_at'])
        is not distinct from
        (to_jsonb(old) - array['verification_status','verified_at','verified_by','updated_at']) then
        return new;
      end if;
    elsif (to_jsonb(new) - 'updated_at') is not distinct from (to_jsonb(old) - 'updated_at') then
      return new;
    end if;
  end if;

  update public.career_hub_candidate_profiles
  set profile_status='draft',
      submitted_at=null,
      reviewed_at=null,
      reviewed_by=null,
      review_notes=null,
      updated_at=now()
  where user_id=v_user_id
    and profile_status in ('submitted','under_review','verified','needs_changes');

  if tg_op='DELETE' then
    return old;
  end if;

  return new;
end;
$function$;

create or replace function public.save_career_hub_candidate_portfolio(
  p_user_id uuid,
  p_disciplines jsonb,
  p_qualifications jsonb,
  p_credentials jsonb,
  p_experience jsonb,
  p_skills jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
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

  if jsonb_array_length(p_disciplines)>20
    or jsonb_array_length(p_qualifications)>50
    or jsonb_array_length(p_credentials)>30
    or jsonb_array_length(p_experience)>50
    or jsonb_array_length(p_skills)>100 then
    raise exception 'Candidate portfolio section exceeds its allowed size' using errcode='22023';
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
      update public.career_hub_candidate_qualifications
      set qualification_id=v_qualification_id,
          institution_name=btrim(v_item->>'institution_name'),
          award_title=nullif(btrim(v_item->>'award_title'),''),
          country_code=nullif(upper(v_item->>'country_code'),'')::char(2),
          start_date=nullif(v_item->>'start_date','')::date,
          completion_date=nullif(v_item->>'completion_date','')::date,
          is_in_progress=coalesce((v_item->>'is_in_progress')::boolean,false),
          result_or_grade=nullif(btrim(v_item->>'result_or_grade'),''),
          updated_at=now()
      where id=v_record_id and candidate_user_id=p_user_id;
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
      update public.career_hub_candidate_credentials
      set credential_id=v_credential_id,
          registration_number=nullif(btrim(v_item->>'registration_number'),''),
          issuing_country_code=nullif(upper(v_item->>'issuing_country_code'),'')::char(2),
          issued_at=nullif(v_item->>'issued_at','')::date,
          expires_at=nullif(v_item->>'expires_at','')::date,
          updated_at=now()
      where id=v_record_id and candidate_user_id=p_user_id;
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

create or replace function public.delete_career_hub_candidate_portfolio_item(
  p_user_id uuid,
  p_item_type text,
  p_item_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_deleted integer;
begin
  if p_user_id is null or p_item_id is null then
    raise exception 'Candidate and portfolio item are required' using errcode='22023';
  end if;

  if p_item_type not in ('discipline','qualification','credential','experience','skill') then
    raise exception 'Invalid portfolio item type' using errcode='22023';
  end if;

  perform set_config('app.career_hub_actor_id',p_user_id::text,true);
  perform set_config('app.career_hub_actor_type','candidate',true);
  perform set_config('app.career_hub_status_reason','Candidate removed a professional portfolio item',true);

  if p_item_type='qualification' then
    if exists(
      select 1 from public.career_hub_candidate_documents
      where candidate_user_id=p_user_id and qualification_id=p_item_id and status<>'deleted'
    ) then
      raise exception 'Remove linked qualification evidence before deleting this qualification' using errcode='23503';
    end if;
    delete from public.career_hub_candidate_qualifications
    where id=p_item_id and candidate_user_id=p_user_id;
  elsif p_item_type='credential' then
    if exists(
      select 1 from public.career_hub_candidate_documents
      where candidate_user_id=p_user_id and credential_id=p_item_id and status<>'deleted'
    ) then
      raise exception 'Remove linked credential evidence before deleting this credential' using errcode='23503';
    end if;
    delete from public.career_hub_candidate_credentials
    where id=p_item_id and candidate_user_id=p_user_id;
  elsif p_item_type='discipline' then
    delete from public.career_hub_candidate_disciplines
    where id=p_item_id and candidate_user_id=p_user_id;
  elsif p_item_type='experience' then
    delete from public.career_hub_candidate_experience
    where id=p_item_id and candidate_user_id=p_user_id;
  elsif p_item_type='skill' then
    delete from public.career_hub_candidate_skills
    where candidate_user_id=p_user_id and skill_id=p_item_id;
  end if;

  get diagnostics v_deleted = row_count;

  if v_deleted=0 then
    raise exception 'Portfolio item does not exist' using errcode='P0002';
  end if;

  update public.career_hub_candidate_profiles
  set updated_at=now()
  where user_id=p_user_id;

  return jsonb_build_object('success',true,'item_type',p_item_type);
end;
$function$;

revoke all on function public.save_career_hub_candidate_portfolio(uuid,jsonb,jsonb,jsonb,jsonb,jsonb),
  public.delete_career_hub_candidate_portfolio_item(uuid,text,uuid)
from public, anon, authenticated, authenticator;

grant execute on function public.save_career_hub_candidate_portfolio(uuid,jsonb,jsonb,jsonb,jsonb,jsonb),
  public.delete_career_hub_candidate_portfolio_item(uuid,text,uuid)
to service_role;

commit;