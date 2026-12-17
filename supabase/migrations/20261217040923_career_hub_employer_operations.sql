begin;

create unique index if not exists career_hub_employers_registration_unique
on public.career_hub_employers(country_code,lower(registration_number))
where registration_number is not null;

create or replace function public.register_career_hub_employer(
  p_user_id uuid,
  p_employer jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $function$
declare
  v_employer_id uuid;
begin
  if p_user_id is null or jsonb_typeof(p_employer)<>'object' then
    raise exception 'Invalid employer registration' using errcode='22023';
  end if;

  if not (p_employer ?& array['legal_name','display_name','organization_type','country_code','contact_email']) then
    raise exception 'Required employer details are missing' using errcode='22023';
  end if;

  if char_length(btrim(p_employer->>'legal_name')) not between 2 and 200
    or char_length(btrim(p_employer->>'display_name')) not between 2 and 160
    or char_length(btrim(p_employer->>'contact_email')) not between 5 and 254 then
    raise exception 'Employer details are invalid' using errcode='22023';
  end if;

  insert into public.career_hub_employers(
    legal_name,display_name,registration_number,organization_type,country_code,
    region,city,website_url,description,contact_email,contact_phone,created_by
  )
  values(
    btrim(p_employer->>'legal_name'),
    btrim(p_employer->>'display_name'),
    nullif(btrim(p_employer->>'registration_number'),''),
    p_employer->>'organization_type',
    upper(p_employer->>'country_code'),
    nullif(btrim(p_employer->>'region'),''),
    nullif(btrim(p_employer->>'city'),''),
    nullif(btrim(p_employer->>'website_url'),''),
    nullif(btrim(p_employer->>'description'),''),
    lower(btrim(p_employer->>'contact_email')),
    nullif(btrim(p_employer->>'contact_phone'),''),
    p_user_id
  )
  returning id into v_employer_id;

  insert into public.career_hub_employer_members(employer_id,user_id,member_role,membership_status)
  values(v_employer_id,p_user_id,'owner','active');

  return jsonb_build_object('success',true,'employer_id',v_employer_id,'verification_status','pending_review');
exception
  when unique_violation then
    raise exception 'An organization with these registration details is already registered' using errcode='23505';
end;
$function$;

create or replace function public.get_career_hub_employer_workspace(p_user_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $function$
declare
  v_result jsonb;
begin
  if p_user_id is null then
    raise exception 'User is required' using errcode='22023';
  end if;

  select jsonb_build_object(
    'employers',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',e.id,
        'legal_name',e.legal_name,
        'display_name',e.display_name,
        'organization_type',e.organization_type,
        'country_code',e.country_code,
        'region',e.region,
        'city',e.city,
        'verification_status',e.verification_status,
        'member_role',m.member_role,
        'membership_status',m.membership_status,
        'created_at',e.created_at
      ) order by e.created_at desc)
      from public.career_hub_employer_members m
      join public.career_hub_employers e on e.id=m.employer_id
      where m.user_id=p_user_id and m.membership_status='active'
    ),'[]'::jsonb),
    'opportunities',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',o.id,
        'employer_id',o.employer_id,
        'employer_name',e.display_name,
        'title',o.title,
        'status',o.status,
        'country_code',o.country_code,
        'created_at',o.created_at,
        'published_at',o.published_at,
        'application_deadline',o.application_deadline
      ) order by o.updated_at desc)
      from public.career_hub_opportunities o
      join public.career_hub_employers e on e.id=o.employer_id
      join public.career_hub_employer_members m on m.employer_id=e.id
      where m.user_id=p_user_id and m.membership_status='active'
    ),'[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$function$;

create or replace function public.save_career_hub_opportunity(
  p_user_id uuid,
  p_employer_id uuid,
  p_opportunity_id uuid,
  p_opportunity jsonb,
  p_compensation jsonb,
  p_qualifications jsonb,
  p_credentials jsonb,
  p_skills jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $function$
declare
  v_role text;
  v_status text;
  v_id uuid;
  v_employment_type_id uuid;
  v_qualification_level_id uuid;
  v_policy_id uuid;
  v_policy_acknowledged boolean;
  v_item jsonb;
begin
  if p_user_id is null or p_employer_id is null
    or jsonb_typeof(p_opportunity)<>'object'
    or jsonb_typeof(p_compensation)<>'object'
    or jsonb_typeof(p_qualifications)<>'array'
    or jsonb_typeof(p_credentials)<>'array'
    or jsonb_typeof(p_skills)<>'array'
    or jsonb_array_length(p_qualifications)>30
    or jsonb_array_length(p_credentials)>30
    or jsonb_array_length(p_skills)>80 then
    raise exception 'Invalid opportunity submission' using errcode='22023';
  end if;

  select m.member_role into v_role
  from public.career_hub_employer_members m
  where m.employer_id=p_employer_id
    and m.user_id=p_user_id
    and m.membership_status='active'
  for share;

  if v_role not in ('owner','administrator','recruiter') then
    raise exception 'Employer opportunity permission is required' using errcode='42501';
  end if;

  v_employment_type_id := (p_opportunity->>'employment_type_id')::uuid;
  v_qualification_level_id := nullif(p_opportunity->>'minimum_qualification_level_id','')::uuid;
  v_policy_id := (p_compensation->>'policy_id')::uuid;
  v_policy_acknowledged := coalesce((p_compensation->>'policy_acknowledged')::boolean,false);

  if not exists(select 1 from public.career_hub_employment_types where id=v_employment_type_id and is_active=true) then
    raise exception 'Employment type is not available' using errcode='22023';
  end if;

  if not exists(select 1 from public.career_hub_disciplines where id=(p_opportunity->>'discipline_id')::uuid and is_active=true) then
    raise exception 'Scientific discipline is not available' using errcode='22023';
  end if;

  if p_opportunity ? 'specialisation_id' and nullif(p_opportunity->>'specialisation_id','') is not null
    and not exists(
      select 1 from public.career_hub_specialisations
      where id=(p_opportunity->>'specialisation_id')::uuid
        and discipline_id=(p_opportunity->>'discipline_id')::uuid
        and is_active=true
    ) then
    raise exception 'Specialisation does not belong to the selected discipline' using errcode='22023';
  end if;

  if not exists(select 1 from public.career_hub_work_arrangements where id=(p_opportunity->>'work_arrangement_id')::uuid and is_active=true) then
    raise exception 'Work arrangement is not available' using errcode='22023';
  end if;

  if v_qualification_level_id is not null and not exists(
    select 1 from public.career_hub_qualification_levels where id=v_qualification_level_id and is_active=true
  ) then
    raise exception 'Minimum qualification level is not available' using errcode='22023';
  end if;

  if not v_policy_acknowledged then
    raise exception 'The compensation policy must be acknowledged' using errcode='22023';
  end if;

  if not exists(
    select 1 from public.career_hub_compensation_policies p
    where p.id=v_policy_id
      and p.employment_type_id=v_employment_type_id
      and p.status in ('draft','active')
  ) then
    raise exception 'Compensation policy reference is invalid' using errcode='22023';
  end if;

  if p_opportunity_id is null then
    insert into public.career_hub_opportunities(
      employer_id,created_by,discipline_id,specialisation_id,title,summary,responsibilities,
      employment_type_id,work_arrangement_id,country_code,region,city,remote_country_codes,
      minimum_experience_years,minimum_qualification_level_id,positions_available,application_deadline
    )
    values(
      p_employer_id,p_user_id,(p_opportunity->>'discipline_id')::uuid,
      nullif(p_opportunity->>'specialisation_id','')::uuid,
      btrim(p_opportunity->>'title'),btrim(p_opportunity->>'summary'),btrim(p_opportunity->>'responsibilities'),
      v_employment_type_id,(p_opportunity->>'work_arrangement_id')::uuid,
      upper(p_opportunity->>'country_code'),nullif(btrim(p_opportunity->>'region'),''),
      nullif(btrim(p_opportunity->>'city'),''),
      coalesce(array(select upper(value)::char(2) from jsonb_array_elements_text(coalesce(p_opportunity->'remote_country_codes','[]'::jsonb)) value),'{}'),
      coalesce((p_opportunity->>'minimum_experience_years')::numeric,0),
      v_qualification_level_id,coalesce((p_opportunity->>'positions_available')::integer,1),
      nullif(p_opportunity->>'application_deadline','')::date
    )
    returning id into v_id;
  else
    select status into v_status from public.career_hub_opportunities
    where id=p_opportunity_id and employer_id=p_employer_id and created_by=p_user_id
    for update;

    if v_status not in ('draft','rejected') then
      raise exception 'Only draft or rejected opportunities can be edited' using errcode='42501';
    end if;

    update public.career_hub_opportunities
    set discipline_id=(p_opportunity->>'discipline_id')::uuid,
        specialisation_id=nullif(p_opportunity->>'specialisation_id','')::uuid,
        title=btrim(p_opportunity->>'title'),
        summary=btrim(p_opportunity->>'summary'),
        responsibilities=btrim(p_opportunity->>'responsibilities'),
        employment_type_id=v_employment_type_id,
        work_arrangement_id=(p_opportunity->>'work_arrangement_id')::uuid,
        country_code=upper(p_opportunity->>'country_code'),
        region=nullif(btrim(p_opportunity->>'region'),''),
        city=nullif(btrim(p_opportunity->>'city'),''),
        remote_country_codes=coalesce(array(select upper(value)::char(2) from jsonb_array_elements_text(coalesce(p_opportunity->'remote_country_codes','[]'::jsonb)) value),'{}'),
        minimum_experience_years=coalesce((p_opportunity->>'minimum_experience_years')::numeric,0),
        minimum_qualification_level_id=v_qualification_level_id,
        positions_available=coalesce((p_opportunity->>'positions_available')::integer,1),
        application_deadline=nullif(p_opportunity->>'application_deadline','')::date,
        updated_at=now()
    where id=p_opportunity_id and employer_id=p_employer_id and created_by=p_user_id
    returning id into v_id;
  end if;

  if v_id is null then
    raise exception 'Opportunity could not be found' using errcode='P0002';
  end if;

  insert into public.career_hub_opportunity_compensation(
    opportunity_id,minimum_amount,maximum_amount,currency_code,compensation_period_id,
    pay_basis,amount_basis,is_negotiable,benefits_summary,policy_id,policy_acknowledged_at
  )
  values(
    v_id,(p_compensation->>'minimum_amount')::numeric,
    (p_compensation->>'maximum_amount')::numeric,upper(p_compensation->>'currency_code'),
    (p_compensation->>'compensation_period_id')::uuid,p_compensation->>'pay_basis',
    p_compensation->>'amount_basis',coalesce((p_compensation->>'is_negotiable')::boolean,false),
    nullif(btrim(p_compensation->>'benefits_summary'),''),v_policy_id,now()
  )
  on conflict(opportunity_id) do update set
    minimum_amount=excluded.minimum_amount,
    maximum_amount=excluded.maximum_amount,
    currency_code=excluded.currency_code,
    compensation_period_id=excluded.compensation_period_id,
    pay_basis=excluded.pay_basis,
    amount_basis=excluded.amount_basis,
    is_negotiable=excluded.is_negotiable,
    benefits_summary=excluded.benefits_summary,
    policy_id=excluded.policy_id,
    policy_acknowledged_at=excluded.policy_acknowledged_at,
    updated_at=now();

  delete from public.career_hub_opportunity_qualifications where opportunity_id=v_id;
  delete from public.career_hub_opportunity_credentials where opportunity_id=v_id;
  delete from public.career_hub_opportunity_skills where opportunity_id=v_id;

  for v_item in select value from jsonb_array_elements(p_qualifications)
  loop
    insert into public.career_hub_opportunity_qualifications(opportunity_id,qualification_id,is_mandatory,minimum_level_id)
    values(v_id,(v_item->>'qualification_id')::uuid,coalesce((v_item->>'is_mandatory')::boolean,true),nullif(v_item->>'minimum_level_id','')::uuid);
  end loop;

  for v_item in select value from jsonb_array_elements(p_credentials)
  loop
    insert into public.career_hub_opportunity_credentials(opportunity_id,credential_id,is_mandatory)
    values(v_id,(v_item->>'credential_id')::uuid,coalesce((v_item->>'is_mandatory')::boolean,true));
  end loop;

  for v_item in select value from jsonb_array_elements(p_skills)
  loop
    insert into public.career_hub_opportunity_skills(opportunity_id,skill_id,is_mandatory,minimum_proficiency)
    values(v_id,(v_item->>'skill_id')::uuid,coalesce((v_item->>'is_mandatory')::boolean,false),nullif(v_item->>'minimum_proficiency',''));
  end loop;

  return jsonb_build_object('success',true,'opportunity_id',v_id,'status','draft');
end;
$function$;

create or replace function public.submit_career_hub_opportunity(
  p_user_id uuid,
  p_opportunity_id uuid
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $function$
declare
  v_opportunity public.career_hub_opportunities%rowtype;
  v_employer public.career_hub_employers%rowtype;
  v_member_role text;
  v_compensation public.career_hub_opportunity_compensation%rowtype;
  v_policy public.career_hub_compensation_policies%rowtype;
begin
  select o.* into v_opportunity
  from public.career_hub_opportunities o
  where o.id=p_opportunity_id
  for update;

  if not found then
    raise exception 'Opportunity could not be found' using errcode='P0002';
  end if;

  select m.member_role into v_member_role
  from public.career_hub_employer_members m
  where m.employer_id=v_opportunity.employer_id
    and m.user_id=p_user_id
    and m.membership_status='active';

  if v_member_role not in ('owner','administrator','recruiter') then
    raise exception 'Employer opportunity permission is required' using errcode='42501';
  end if;

  select * into v_employer from public.career_hub_employers where id=v_opportunity.employer_id;
  if v_employer.verification_status<>'verified' then
    raise exception 'Employer verification is required before publication' using errcode='42501';
  end if;

  if v_opportunity.status not in ('draft','rejected') then
    raise exception 'Opportunity is not eligible for submission' using errcode='22023';
  end if;

  select * into v_compensation from public.career_hub_opportunity_compensation where opportunity_id=p_opportunity_id;
  if not found then
    raise exception 'Compensation information is required' using errcode='22023';
  end if;

  select * into v_policy from public.career_hub_compensation_policies
  where id=v_compensation.policy_id
    and status='active'
    and effective_from<=now()
    and (effective_until is null or effective_until>now());

  if not found or v_policy.employment_type_id<>v_opportunity.employment_type_id then
    raise exception 'An active compensation policy acknowledgement is required' using errcode='22023';
  end if;

  if v_opportunity.application_deadline is not null and v_opportunity.application_deadline<=current_date then
    raise exception 'Application deadline must be in the future' using errcode='22023';
  end if;

  if not exists(select 1 from public.career_hub_opportunity_qualifications where opportunity_id=p_opportunity_id)
    and v_opportunity.minimum_qualification_level_id is null then
    raise exception 'At least one qualification requirement is required' using errcode='22023';
  end if;

  update public.career_hub_opportunities
  set status='pending_review',updated_at=now()
  where id=p_opportunity_id;

  insert into public.career_hub_opportunity_status_events(
    opportunity_id,actor_user_id,previous_status,next_status,reason
  ) values(p_opportunity_id,p_user_id,v_opportunity.status,'pending_review','Employer submitted opportunity for moderation');

  return jsonb_build_object('success',true,'opportunity_id',p_opportunity_id,'status','pending_review');
end;
$function$;

revoke all on function public.register_career_hub_employer(uuid,jsonb),
  public.get_career_hub_employer_workspace(uuid),
  public.save_career_hub_opportunity(uuid,uuid,uuid,jsonb,jsonb,jsonb,jsonb,jsonb),
  public.submit_career_hub_opportunity(uuid,uuid)
from public,anon,authenticated,authenticator;

grant execute on function public.register_career_hub_employer(uuid,jsonb),
  public.get_career_hub_employer_workspace(uuid),
  public.save_career_hub_opportunity(uuid,uuid,uuid,jsonb,jsonb,jsonb,jsonb,jsonb),
  public.submit_career_hub_opportunity(uuid,uuid)
to service_role;

commit;