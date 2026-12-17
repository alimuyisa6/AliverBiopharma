begin;

CREATE OR REPLACE FUNCTION public.save_career_hub_opportunity(p_user_id uuid, p_employer_id uuid, p_opportunity_id uuid, p_opportunity jsonb, p_compensation jsonb, p_qualifications jsonb, p_credentials jsonb, p_skills jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_role text;
  v_status text;
  v_id uuid;
  v_employment_type_id uuid;
  v_qualification_level_id uuid;
  v_policy_id uuid;
  v_policy_acknowledged boolean;
  v_period_code text;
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

  if coalesce(v_role,'') not in ('owner','administrator','recruiter') then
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
      and (v_qualification_level_id is null or p.qualification_level_id=v_qualification_level_id)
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

    if not found then
      raise exception 'Opportunity could not be found' using errcode='P0002';
    end if;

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

  if not exists(select 1 from public.career_hub_currencies where code=upper(p_compensation->>'currency_code') and is_active=true) then
    raise exception 'Compensation currency is not active' using errcode='22023';
  end if;
  select code into v_period_code from public.career_hub_compensation_periods
  where id=(p_compensation->>'compensation_period_id')::uuid and is_active=true;
  if v_period_code is null then raise exception 'Compensation period is not active' using errcode='22023'; end if;
  if p_compensation->>'amount_basis' in ('hourly','daily','weekly','monthly','annual')
    and p_compensation->>'amount_basis'<>v_period_code then
    raise exception 'Compensation period does not match its amount basis' using errcode='22023';
  end if;

  for v_item in select value from jsonb_array_elements(p_qualifications)
  loop
    if not exists(select 1 from public.career_hub_qualifications where id=(v_item->>'qualification_id')::uuid and is_active=true) then
      raise exception 'A selected qualification is not active' using errcode='22023';
    end if;
    if nullif(v_item->>'minimum_level_id','') is not null and not exists(
      select 1 from public.career_hub_qualification_levels where id=(v_item->>'minimum_level_id')::uuid and is_active=true
    ) then raise exception 'A selected qualification level is not active' using errcode='22023'; end if;
  end loop;

  for v_item in select value from jsonb_array_elements(p_credentials)
  loop
    if not exists(select 1 from public.career_hub_professional_credentials where id=(v_item->>'credential_id')::uuid and is_active=true) then
      raise exception 'A selected professional credential is not active' using errcode='22023';
    end if;
  end loop;

  for v_item in select value from jsonb_array_elements(p_skills)
  loop
    if not exists(select 1 from public.career_hub_skills where id=(v_item->>'skill_id')::uuid and is_active=true) then
      raise exception 'A selected skill is not active' using errcode='22023';
    end if;
  end loop;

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

CREATE OR REPLACE FUNCTION public.submit_career_hub_opportunity(p_user_id uuid, p_opportunity_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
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

  if coalesce(v_member_role,'') not in ('owner','administrator','recruiter') then
    raise exception 'Employer opportunity permission is required' using errcode='42501';
  end if;

  select * into v_employer from public.career_hub_employers where id=v_opportunity.employer_id;
  if not exists(
    select 1
    from public.career_hub_service_policies p
    join public.career_hub_policy_acceptances a on a.policy_id=p.id
    where p.policy_key='career_hub_terms'
      and p.status='active'
      and p.effective_from<=now()
      and (p.effective_until is null or p.effective_until>now())
      and a.user_id=p_user_id
      and a.employer_id=v_opportunity.employer_id
  ) then
    raise exception 'Current Career Hub terms must be accepted for this organization' using errcode='42501';
  end if;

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

CREATE OR REPLACE FUNCTION public.review_career_hub_opportunity(p_actor_id uuid, p_opportunity_id uuid, p_next_status text, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_allowed boolean;
  v_opportunity public.career_hub_opportunities%rowtype;
  v_employer public.career_hub_employers%rowtype;
  v_policy public.career_hub_compensation_policies%rowtype;
begin
  select exists(
    select 1 from public.admin_master a
    where a.admin_id=p_actor_id and a.is_active=true and coalesce(a.is_locked,false)=false
      and (a.admin_role='super_admin' or coalesce(a.permissions,'{}'::jsonb) @> '{"can_manage_career_hub":true}'::jsonb)
  ) into v_allowed;
  if not v_allowed then raise exception 'Career Hub review permission is required' using errcode='42501'; end if;
  if p_next_status not in ('published','rejected') then raise exception 'Invalid opportunity review transition' using errcode='22023'; end if;
  if p_reason is not null and char_length(btrim(p_reason))>2000 then raise exception 'Review reason is too long' using errcode='22023'; end if;

  select * into v_opportunity from public.career_hub_opportunities where id=p_opportunity_id for update;
  if not found then raise exception 'Opportunity not found' using errcode='P0002'; end if;
  if v_opportunity.status<>'pending_review' then raise exception 'Opportunity is not awaiting moderation' using errcode='22023'; end if;

  if p_next_status='published' then
    select * into v_employer from public.career_hub_employers where id=v_opportunity.employer_id;
    if v_employer.verification_status<>'verified' then raise exception 'Employer verification is required' using errcode='42501'; end if;
    select p.* into v_policy
    from public.career_hub_opportunity_compensation c
    join public.career_hub_compensation_policies p on p.id=c.policy_id
    where c.opportunity_id=p_opportunity_id
      and p.employment_type_id=v_opportunity.employment_type_id
      and (v_opportunity.minimum_qualification_level_id is null or p.qualification_level_id=v_opportunity.minimum_qualification_level_id)
      and p.status='active'
      and p.effective_from<=now()
      and (p.effective_until is null or p.effective_until>now());
    if not found then raise exception 'An active compensation policy is required' using errcode='22023'; end if;
    if v_opportunity.application_deadline is not null and v_opportunity.application_deadline<=current_date then
      raise exception 'Application deadline has passed' using errcode='22023';
    end if;
  end if;

  update public.career_hub_opportunities
  set status=p_next_status,
      moderation_reason=nullif(btrim(p_reason),''),
      moderated_by=p_actor_id,
      moderated_at=now(),
      published_at=case when p_next_status='published' then now() else null end,
      updated_at=now()
  where id=p_opportunity_id;

  insert into public.career_hub_opportunity_status_events(
    opportunity_id,actor_admin_id,previous_status,next_status,reason
  ) values(p_opportunity_id,p_actor_id,v_opportunity.status,p_next_status,nullif(btrim(p_reason),''));

  return jsonb_build_object('success',true,'opportunity_id',p_opportunity_id,'status',p_next_status);
end;
$function$;

revoke all on function public.save_career_hub_opportunity(uuid,uuid,uuid,jsonb,jsonb,jsonb,jsonb,jsonb),public.submit_career_hub_opportunity(uuid,uuid),public.review_career_hub_opportunity(uuid,uuid,text,text) from public,anon,authenticated,authenticator;
grant execute on function public.save_career_hub_opportunity(uuid,uuid,uuid,jsonb,jsonb,jsonb,jsonb,jsonb),public.submit_career_hub_opportunity(uuid,uuid),public.review_career_hub_opportunity(uuid,uuid,text,text) to service_role;
commit;