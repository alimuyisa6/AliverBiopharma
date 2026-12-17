begin;

alter table public.career_hub_candidate_disciplines
  drop constraint career_hub_candidate_disciplines_candidate_user_id_discipline_id_specialisation_id_key;

create unique index career_hub_candidate_disciplines_unique_idx
  on public.career_hub_candidate_disciplines(candidate_user_id, discipline_id, specialisation_id) nulls not distinct;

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
  v_id uuid;
  v_parent uuid;
  v_count integer;
  v_allowed text[];
begin
  if p_user_id is null then
    raise exception 'Candidate identity is required' using errcode = '22023';
  end if;

  if jsonb_typeof(p_disciplines) <> 'array'
    or jsonb_typeof(p_qualifications) <> 'array'
    or jsonb_typeof(p_credentials) <> 'array'
    or jsonb_typeof(p_experience) <> 'array'
    or jsonb_typeof(p_skills) <> 'array' then
    raise exception 'Candidate portfolio sections must be arrays' using errcode = '22023';
  end if;

  if jsonb_array_length(p_disciplines) > 20
    or jsonb_array_length(p_qualifications) > 50
    or jsonb_array_length(p_credentials) > 30
    or jsonb_array_length(p_experience) > 50
    or jsonb_array_length(p_skills) > 100 then
    raise exception 'Candidate portfolio section exceeds its allowed size' using errcode = '22023';
  end if;

  insert into public.career_hub_candidate_profiles(user_id)
  values (p_user_id)
  on conflict (user_id) do nothing;

  for v_item in select value from jsonb_array_elements(p_disciplines)
  loop
    if jsonb_typeof(v_item) <> 'object'
      or exists(select 1 from jsonb_object_keys(v_item) k where k not in ('discipline_id','specialisation_id','is_primary','years_experience')) then
      raise exception 'Invalid discipline entry' using errcode = '22023';
    end if;
    v_id := (v_item->>'discipline_id')::uuid;
    v_parent := nullif(v_item->>'specialisation_id','')::uuid;
    if not exists(select 1 from public.career_hub_disciplines where id=v_id and is_active) then
      raise exception 'Invalid scientific discipline' using errcode = '22023';
    end if;
    if v_parent is not null and not exists(
      select 1 from public.career_hub_specialisations
      where id=v_parent and discipline_id=v_id and is_active
    ) then
      raise exception 'Specialisation does not belong to the selected discipline' using errcode = '22023';
    end if;
  end loop;

  if (select count(*) from jsonb_array_elements(p_disciplines) x where coalesce((x->>'is_primary')::boolean,false)) > 1 then
    raise exception 'Only one primary discipline is permitted' using errcode = '22023';
  end if;

  for v_item in select value from jsonb_array_elements(p_qualifications)
  loop
    if jsonb_typeof(v_item) <> 'object'
      or exists(select 1 from jsonb_object_keys(v_item) k where k not in ('qualification_id','institution_name','award_title','country_code','start_date','completion_date','is_in_progress','result_or_grade')) then
      raise exception 'Invalid qualification entry' using errcode = '22023';
    end if;
    if not exists(select 1 from public.career_hub_qualifications where id=(v_item->>'qualification_id')::uuid and is_active) then
      raise exception 'Invalid qualification selection' using errcode = '22023';
    end if;
    if char_length(btrim(coalesce(v_item->>'institution_name',''))) not between 2 and 180 then
      raise exception 'Invalid institution name' using errcode = '22023';
    end if;
  end loop;

  for v_item in select value from jsonb_array_elements(p_credentials)
  loop
    if jsonb_typeof(v_item) <> 'object'
      or exists(select 1 from jsonb_object_keys(v_item) k where k not in ('credential_id','registration_number','issuing_country_code','issued_at','expires_at')) then
      raise exception 'Invalid professional credential entry' using errcode = '22023';
    end if;
    if not exists(select 1 from public.career_hub_professional_credentials where id=(v_item->>'credential_id')::uuid and is_active) then
      raise exception 'Invalid professional credential selection' using errcode = '22023';
    end if;
  end loop;

  for v_item in select value from jsonb_array_elements(p_experience)
  loop
    if jsonb_typeof(v_item) <> 'object'
      or exists(select 1 from jsonb_object_keys(v_item) k where k not in ('position_title','employer_name','discipline_id','employment_type_id','country_code','region','start_date','end_date','is_current','responsibilities','achievements')) then
      raise exception 'Invalid experience entry' using errcode = '22023';
    end if;
    if v_item ? 'discipline_id' and nullif(v_item->>'discipline_id','') is not null
      and not exists(select 1 from public.career_hub_disciplines where id=(v_item->>'discipline_id')::uuid and is_active) then
      raise exception 'Invalid experience discipline' using errcode = '22023';
    end if;
    if v_item ? 'employment_type_id' and nullif(v_item->>'employment_type_id','') is not null
      and not exists(select 1 from public.career_hub_employment_types where id=(v_item->>'employment_type_id')::uuid and is_active) then
      raise exception 'Invalid experience employment type' using errcode = '22023';
    end if;
  end loop;

  for v_item in select value from jsonb_array_elements(p_skills)
  loop
    if jsonb_typeof(v_item) <> 'object'
      or exists(select 1 from jsonb_object_keys(v_item) k where k not in ('skill_id','proficiency_level','years_experience')) then
      raise exception 'Invalid skill entry' using errcode = '22023';
    end if;
    if not exists(select 1 from public.career_hub_skills where id=(v_item->>'skill_id')::uuid and is_active) then
      raise exception 'Invalid skill selection' using errcode = '22023';
    end if;
  end loop;

  delete from public.career_hub_candidate_disciplines where candidate_user_id=p_user_id;
  insert into public.career_hub_candidate_disciplines(candidate_user_id,discipline_id,specialisation_id,is_primary,years_experience)
  select p_user_id,(x->>'discipline_id')::uuid,nullif(x->>'specialisation_id','')::uuid,
    coalesce((x->>'is_primary')::boolean,false),coalesce(nullif(x->>'years_experience','')::numeric,0)
  from jsonb_array_elements(p_disciplines) x;

  delete from public.career_hub_candidate_qualifications where candidate_user_id=p_user_id;
  insert into public.career_hub_candidate_qualifications(
    candidate_user_id,qualification_id,institution_name,award_title,country_code,start_date,completion_date,is_in_progress,result_or_grade
  )
  select p_user_id,(x->>'qualification_id')::uuid,btrim(x->>'institution_name'),
    nullif(btrim(x->>'award_title'),''),nullif(upper(x->>'country_code'),'')::char(2),
    nullif(x->>'start_date','')::date,nullif(x->>'completion_date','')::date,
    coalesce((x->>'is_in_progress')::boolean,false),nullif(btrim(x->>'result_or_grade'),'')
  from jsonb_array_elements(p_qualifications) x;

  delete from public.career_hub_candidate_credentials where candidate_user_id=p_user_id;
  insert into public.career_hub_candidate_credentials(
    candidate_user_id,credential_id,registration_number,issuing_country_code,issued_at,expires_at
  )
  select p_user_id,(x->>'credential_id')::uuid,nullif(btrim(x->>'registration_number'),''),
    nullif(upper(x->>'issuing_country_code'),'')::char(2),nullif(x->>'issued_at','')::date,nullif(x->>'expires_at','')::date
  from jsonb_array_elements(p_credentials) x;

  delete from public.career_hub_candidate_experience where candidate_user_id=p_user_id;
  insert into public.career_hub_candidate_experience(
    candidate_user_id,position_title,employer_name,discipline_id,employment_type_id,country_code,region,
    start_date,end_date,is_current,responsibilities,achievements
  )
  select p_user_id,btrim(x->>'position_title'),btrim(x->>'employer_name'),
    nullif(x->>'discipline_id','')::uuid,nullif(x->>'employment_type_id','')::uuid,
    nullif(upper(x->>'country_code'),'')::char(2),nullif(btrim(x->>'region'),''),
    (x->>'start_date')::date,nullif(x->>'end_date','')::date,
    coalesce((x->>'is_current')::boolean,false),btrim(x->>'responsibilities'),nullif(btrim(x->>'achievements'),'')
  from jsonb_array_elements(p_experience) x;

  delete from public.career_hub_candidate_skills where candidate_user_id=p_user_id;
  insert into public.career_hub_candidate_skills(candidate_user_id,skill_id,proficiency_level,years_experience)
  select p_user_id,(x->>'skill_id')::uuid,x->>'proficiency_level',coalesce(nullif(x->>'years_experience','')::numeric,0)
  from jsonb_array_elements(p_skills) x;

  update public.career_hub_candidate_profiles
  set updated_at=now()
  where user_id=p_user_id;

  return jsonb_build_object('success',true,'user_id',p_user_id);
end;
$function$;

revoke all on function public.save_career_hub_candidate_portfolio(uuid,jsonb,jsonb,jsonb,jsonb,jsonb) from public, anon, authenticated, authenticator;
grant execute on function public.save_career_hub_candidate_portfolio(uuid,jsonb,jsonb,jsonb,jsonb,jsonb) to service_role;

commit;