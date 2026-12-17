begin;

create table if not exists public.career_hub_match_refresh_state (
  candidate_user_id uuid primary key references public.career_hub_candidate_profiles(user_id) on delete cascade,
  candidate_updated_at timestamptz,
  opportunities_updated_at timestamptz,
  exchange_rates_updated_at timestamptz,
  matching_policy_id uuid references public.career_hub_matching_policies(id) on delete set null,
  last_refreshed_at timestamptz not null default now()
);
create index if not exists career_hub_match_refresh_state_age_idx on public.career_hub_match_refresh_state(last_refreshed_at);
alter table public.career_hub_match_refresh_state enable row level security;
create policy career_hub_service_role_access on public.career_hub_match_refresh_state for all to service_role using(true) with check(true);
grant all on public.career_hub_match_refresh_state to service_role;
revoke all on public.career_hub_match_refresh_state from public,anon,authenticated;

CREATE OR REPLACE FUNCTION public.refresh_career_hub_candidate_matches(p_candidate_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_candidate public.career_hub_candidate_profiles%rowtype;
  v_candidate_comp public.career_hub_candidate_compensation%rowtype;
  v_policy public.career_hub_matching_policies%rowtype;
  v_op record;
  v_hard_gate boolean;
  v_qualification_score numeric;
  v_credential_score numeric;
  v_experience_score numeric;
  v_discipline_score numeric;
  v_skill_score numeric;
  v_location_score numeric;
  v_employment_score numeric;
  v_work_score numeric;
  v_availability_score numeric;
  v_salary_score numeric;
  v_score numeric;
  v_salary_status text;
  v_compatibility text;
  v_candidate_min numeric;
  v_candidate_preferred numeric;
  v_candidate_max numeric;
  v_employer_min numeric;
  v_employer_max numeric;
  v_overlap_min numeric;
  v_overlap_max numeric;
  v_matched_skills integer;
  v_total_skills integer;
  v_candidate_level integer;
  v_required_level integer;
  v_exchange_snapshot jsonb;
  v_candidate_fx_rate numeric;
  v_employer_fx_rate numeric;
  v_candidate_fx_id uuid;
  v_employer_fx_id uuid;
  v_salary_snapshot jsonb;
  v_count integer := 0;
  v_weights jsonb;
  v_has_mandatory_qualification boolean;
  v_has_mandatory_credential boolean;
  v_opportunities_updated_at timestamptz;
  v_exchange_rates_updated_at timestamptz;
begin
  if p_candidate_user_id is null then raise exception 'Candidate is required' using errcode='22023'; end if;

  select * into v_candidate
  from public.career_hub_candidate_profiles
  where user_id=p_candidate_user_id;

  if not found then
    return jsonb_build_object('success',true,'evaluated',0,'reason','profile_missing');
  end if;

  select max(updated_at) into v_opportunities_updated_at from public.career_hub_opportunities where status='published';
  select max(created_at) into v_exchange_rates_updated_at from public.career_hub_exchange_rates where status='active';

  if v_candidate.profile_status<>'verified'
    or not v_candidate.allow_match_processing
    or not v_candidate.allow_employer_discovery
    or not v_candidate.allow_introduction_requests then
    update public.career_hub_matches
    set eligibility_status='ineligible',compatibility_status='no_salary_match',
        match_score=0,dimension_scores='{}'::jsonb,updated_at=now(),evaluated_at=now()
    where candidate_user_id=p_candidate_user_id;
    insert into public.career_hub_match_refresh_state(candidate_user_id,candidate_updated_at,opportunities_updated_at,exchange_rates_updated_at,matching_policy_id,last_refreshed_at)
    values(p_candidate_user_id,v_candidate.updated_at,v_opportunities_updated_at,v_exchange_rates_updated_at,null,now())
    on conflict(candidate_user_id) do update set candidate_updated_at=excluded.candidate_updated_at,opportunities_updated_at=excluded.opportunities_updated_at,exchange_rates_updated_at=excluded.exchange_rates_updated_at,matching_policy_id=null,last_refreshed_at=now();
    return jsonb_build_object('success',true,'evaluated',0,'reason','candidate_consent_or_verification_required');
  end if;

  select * into v_candidate_comp
  from public.career_hub_candidate_compensation
  where candidate_user_id=p_candidate_user_id;

  select * into v_policy
  from public.career_hub_matching_policies
  where status='active' and effective_from<=now()
    and (effective_until is null or effective_until>now())
  order by version desc limit 1;

  if not found then raise exception 'An active matching policy is required' using errcode='P0002'; end if;
  v_weights := v_policy.dimension_weights;

  for v_op in
    select o.*,e.display_name employer_name,c.minimum_amount employer_minimum,
      c.maximum_amount employer_maximum,c.currency_code employer_currency,
      c.compensation_period_id employer_period,c.pay_basis employer_pay_basis,
      c.is_negotiable employer_negotiable
    from public.career_hub_opportunities o
    join public.career_hub_employers e on e.id=o.employer_id
    join public.career_hub_opportunity_compensation c on c.opportunity_id=o.id
    where o.status='published'
      and e.verification_status='verified'
      and (o.application_deadline is null or o.application_deadline>=current_date)
  loop
    v_hard_gate := true;

    select max(ql.rank_order) into v_candidate_level
    from public.career_hub_candidate_qualifications cq
    join public.career_hub_qualifications q on q.id=cq.qualification_id
    join public.career_hub_qualification_levels ql on ql.id=q.qualification_level_id
    where cq.candidate_user_id=p_candidate_user_id
      and cq.verification_status='verified'
      and (cq.is_in_progress=false);

    v_required_level := null;
    if v_op.minimum_qualification_level_id is not null then
      select rank_order into v_required_level from public.career_hub_qualification_levels where id=v_op.minimum_qualification_level_id;
      if coalesce(v_candidate_level,-1)<coalesce(v_required_level,999999) then v_hard_gate := false; end if;
    end if;

    if exists(
      select 1 from public.career_hub_opportunity_qualifications oq
      where oq.opportunity_id=v_op.id and oq.is_mandatory=true
        and not exists(
          select 1 from public.career_hub_candidate_qualifications cq
          where cq.candidate_user_id=p_candidate_user_id
            and cq.qualification_id=oq.qualification_id
            and cq.verification_status='verified'
            and cq.is_in_progress=false
            and (oq.minimum_level_id is null or exists(
              select 1 from public.career_hub_qualifications q
              join public.career_hub_qualification_levels ql on ql.id=q.qualification_level_id
              join public.career_hub_qualification_levels req on req.id=oq.minimum_level_id
              where q.id=cq.qualification_id and ql.rank_order>=req.rank_order
            ))
        )
    ) then v_hard_gate := false; end if;

    if exists(
      select 1 from public.career_hub_opportunity_credentials oc
      where oc.opportunity_id=v_op.id and oc.is_mandatory=true
        and not exists(
          select 1 from public.career_hub_candidate_credentials cc
          where cc.candidate_user_id=p_candidate_user_id
            and cc.credential_id=oc.credential_id
            and cc.verification_status='verified'
            and (cc.expires_at is null or cc.expires_at>=current_date)
        )
    ) then v_hard_gate := false; end if;

    if v_candidate.years_experience<v_op.minimum_experience_years then v_hard_gate := false; end if;

    v_qualification_score := case
      when v_op.minimum_qualification_level_id is null then 1
      when coalesce(v_candidate_level,0)>=coalesce(v_required_level,999999) then 1
      else 0
    end;
    v_credential_score := 1;

    v_experience_score := case when v_op.minimum_experience_years<=0 then 1
      else least(v_candidate.years_experience/v_op.minimum_experience_years,1) end;

    select case
      when exists(select 1 from public.career_hub_candidate_disciplines cd
        where cd.candidate_user_id=p_candidate_user_id and cd.discipline_id=v_op.discipline_id
          and (v_op.specialisation_id is null or cd.specialisation_id=v_op.specialisation_id)) then 1
      when exists(select 1 from public.career_hub_candidate_disciplines cd
        where cd.candidate_user_id=p_candidate_user_id and cd.discipline_id=v_op.discipline_id) then 0.8
      else 0.2 end into v_discipline_score;

    select count(*) into v_total_skills
    from public.career_hub_opportunity_skills where opportunity_id=v_op.id;
    select count(*) into v_matched_skills
    from public.career_hub_opportunity_skills os
    join public.career_hub_candidate_skills cs
      on cs.skill_id=os.skill_id and cs.candidate_user_id=p_candidate_user_id
    where os.opportunity_id=v_op.id
      and (os.minimum_proficiency is null or
        case cs.proficiency_level
          when 'beginner' then 1 when 'intermediate' then 2 when 'advanced' then 3 when 'expert' then 4 else 0 end
        >= case os.minimum_proficiency
          when 'beginner' then 1 when 'intermediate' then 2 when 'advanced' then 3 when 'expert' then 4 else 0 end);
    v_skill_score := case when v_total_skills=0 then 1 else v_matched_skills::numeric/v_total_skills end;

    v_location_score := case
      when exists(select 1 from public.career_hub_work_arrangements where id=v_op.work_arrangement_id and code in ('remote','fully_remote')) then 1
      when v_candidate.country_code=v_op.country_code then 1
      when v_op.country_code=any(coalesce((select preferred_country_codes from public.career_hub_candidate_preferences where candidate_user_id=p_candidate_user_id),'{}'::char(2)[])) then 1
      when coalesce((select willing_to_relocate from public.career_hub_candidate_preferences where candidate_user_id=p_candidate_user_id),false) then 0.8
      else 0.3 end;

    v_employment_score := case
      when exists(select 1 from public.career_hub_candidate_employment_types cet
        where cet.candidate_user_id=p_candidate_user_id and cet.employment_type_id=v_op.employment_type_id) then 1
      when not exists(select 1 from public.career_hub_candidate_employment_types cet where cet.candidate_user_id=p_candidate_user_id) then 0.5
      else 0.1 end;

    v_work_score := case
      when exists(select 1 from public.career_hub_candidate_work_arrangements cwa
        where cwa.candidate_user_id=p_candidate_user_id and cwa.work_arrangement_id=v_op.work_arrangement_id) then 1
      when not exists(select 1 from public.career_hub_candidate_work_arrangements cwa where cwa.candidate_user_id=p_candidate_user_id) then 0.5
      else 0.1 end;

    v_availability_score := case
      when (select available_from from public.career_hub_candidate_preferences where candidate_user_id=p_candidate_user_id) is null then 0.5
      when (select available_from from public.career_hub_candidate_preferences where candidate_user_id=p_candidate_user_id)<=current_date then 1
      when (select available_from from public.career_hub_candidate_preferences where candidate_user_id=p_candidate_user_id)<=current_date+30 then 0.8
      else 0.3 end;

    v_candidate_min := public.career_hub_annual_ugx(v_candidate_comp.minimum_acceptable,v_candidate_comp.currency_code,v_candidate_comp.compensation_period_id);
    v_candidate_preferred := public.career_hub_annual_ugx(coalesce(v_candidate_comp.preferred_amount,v_candidate_comp.minimum_acceptable),v_candidate_comp.currency_code,v_candidate_comp.compensation_period_id);
    v_candidate_max := case when v_candidate_comp.maximum_expected is null then 1000000000000000000::numeric else public.career_hub_annual_ugx(v_candidate_comp.maximum_expected,v_candidate_comp.currency_code,v_candidate_comp.compensation_period_id) end;
    v_employer_min := public.career_hub_annual_ugx(v_op.employer_minimum,v_op.employer_currency,v_op.employer_period);
    v_employer_max := public.career_hub_annual_ugx(v_op.employer_maximum,v_op.employer_currency,v_op.employer_period);

    v_candidate_fx_rate := null;
    v_candidate_fx_id := null;
    if v_candidate_comp.currency_code='UGX' then
      v_candidate_fx_rate := 1;
    elsif v_candidate_comp.currency_code is not null then
      select r.id,r.rate into v_candidate_fx_id,v_candidate_fx_rate
      from public.career_hub_exchange_rates r
      where r.base_currency_code=v_candidate_comp.currency_code and r.quote_currency_code='UGX'
        and r.status='active' and r.effective_from<=now() and (r.effective_until is null or r.effective_until>now())
      order by r.effective_from desc limit 1;
      if v_candidate_fx_rate is null then
        select r.id,1/r.rate into v_candidate_fx_id,v_candidate_fx_rate
        from public.career_hub_exchange_rates r
        where r.base_currency_code='UGX' and r.quote_currency_code=v_candidate_comp.currency_code
          and r.status='active' and r.effective_from<=now() and (r.effective_until is null or r.effective_until>now())
        order by r.effective_from desc limit 1;
      end if;
    end if;

    v_employer_fx_rate := null;
    v_employer_fx_id := null;
    if v_op.employer_currency='UGX' then
      v_employer_fx_rate := 1;
    else
      select r.id,r.rate into v_employer_fx_id,v_employer_fx_rate
      from public.career_hub_exchange_rates r
      where r.base_currency_code=v_op.employer_currency and r.quote_currency_code='UGX'
        and r.status='active' and r.effective_from<=now() and (r.effective_until is null or r.effective_until>now())
      order by r.effective_from desc limit 1;
      if v_employer_fx_rate is null then
        select r.id,1/r.rate into v_employer_fx_id,v_employer_fx_rate
        from public.career_hub_exchange_rates r
        where r.base_currency_code='UGX' and r.quote_currency_code=v_op.employer_currency
          and r.status='active' and r.effective_from<=now() and (r.effective_until is null or r.effective_until>now())
        order by r.effective_from desc limit 1;
      end if;
    end if;

    v_salary_status := 'no_salary_match';
    v_overlap_min := null;
    v_overlap_max := null;

    if v_candidate_comp.candidate_user_id is not null
      and v_candidate_comp.pay_basis=v_op.employer_pay_basis
      and v_candidate_min is not null and v_candidate_preferred is not null and v_candidate_max is not null
      and v_employer_min is not null and v_employer_max is not null then
      v_overlap_min := greatest(v_candidate_min,v_employer_min);
      v_overlap_max := least(v_candidate_max,v_employer_max);
      if v_overlap_min<=v_overlap_max then
        if v_candidate_preferred between v_employer_min and v_employer_max then
          v_salary_status := 'strong';
        else
          v_salary_status := 'partial';
        end if;
      elsif v_candidate_comp.is_negotiable or v_op.employer_negotiable then
        v_salary_status := 'negotiable';
      end if;
    elsif coalesce(v_candidate_comp.is_negotiable,false) or v_op.employer_negotiable then
      v_salary_status := 'negotiable';
    end if;

    v_salary_score := case v_salary_status
      when 'strong' then 1
      when 'partial' then 0.75
      when 'negotiable' then 0.5
      else 0 end;

    v_score := round(100*(
      (v_qualification_score*coalesce((v_weights->>'qualification')::numeric,0))+
      (v_credential_score*coalesce((v_weights->>'credentials')::numeric,0))+
      (v_experience_score*coalesce((v_weights->>'experience')::numeric,0))+
      (v_discipline_score*coalesce((v_weights->>'discipline')::numeric,0))+
      (v_skill_score*coalesce((v_weights->>'skills')::numeric,0))+
      (v_location_score*coalesce((v_weights->>'location')::numeric,0))+
      (v_employment_score*coalesce((v_weights->>'employment_type')::numeric,0))+
      (v_work_score*coalesce((v_weights->>'work_arrangement')::numeric,0))+
      (v_availability_score*coalesce((v_weights->>'availability')::numeric,0))+
      (v_salary_score*coalesce((v_weights->>'salary')::numeric,0))
    )/nullif((
      coalesce((v_weights->>'qualification')::numeric,0)+
      coalesce((v_weights->>'credentials')::numeric,0)+
      coalesce((v_weights->>'experience')::numeric,0)+
      coalesce((v_weights->>'discipline')::numeric,0)+
      coalesce((v_weights->>'skills')::numeric,0)+
      coalesce((v_weights->>'location')::numeric,0)+
      coalesce((v_weights->>'employment_type')::numeric,0)+
      coalesce((v_weights->>'work_arrangement')::numeric,0)+
      coalesce((v_weights->>'availability')::numeric,0)+
      coalesce((v_weights->>'salary')::numeric,0)
    ),0),2);

    if not v_hard_gate then
      v_compatibility := 'not_eligible';
      v_score := 0;
    elsif v_salary_status='no_salary_match' then
      v_compatibility := 'no_salary_match';
    elsif v_salary_status='negotiable' then
      v_compatibility := 'negotiable';
    elsif v_salary_status='strong' and v_score>=80 then
      v_compatibility := 'strong';
    else
      v_compatibility := 'partial';
    end if;

    v_salary_snapshot := jsonb_build_object(
      'candidate_minimum_annual_ugx',v_candidate_min,
      'candidate_preferred_annual_ugx',v_candidate_preferred,
      'candidate_maximum_annual_ugx',v_candidate_max,
      'employer_minimum_annual_ugx',v_employer_min,
      'employer_maximum_annual_ugx',v_employer_max,
      'overlap_minimum_annual_ugx',v_overlap_min,
      'overlap_maximum_annual_ugx',v_overlap_max,
      'candidate_currency',v_candidate_comp.currency_code,
      'employer_currency',v_op.employer_currency,
      'candidate_period_id',v_candidate_comp.compensation_period_id,
      'employer_period_id',v_op.employer_period,
      'candidate_pay_basis',v_candidate_comp.pay_basis,
      'employer_pay_basis',v_op.employer_pay_basis,
      'candidate_to_ugx_rate',v_candidate_fx_rate,
      'candidate_exchange_rate_id',v_candidate_fx_id,
      'employer_to_ugx_rate',v_employer_fx_rate,
      'employer_exchange_rate_id',v_employer_fx_id,
      'rate_snapshot_at',now()
    );

    insert into public.career_hub_matches(
      candidate_user_id,opportunity_id,matching_policy_id,eligibility_status,
      compatibility_status,salary_match_status,match_score,dimension_scores,salary_snapshot,evaluated_at,updated_at
    ) values(
      p_candidate_user_id,v_op.id,v_policy.id,
      case when v_hard_gate then 'eligible' else 'ineligible' end,
      v_compatibility,v_salary_status,v_score,
      jsonb_build_object(
        'qualification',v_qualification_score,
        'credentials',v_credential_score,
        'experience',v_experience_score,
        'discipline',v_discipline_score,
        'skills',v_skill_score,
        'location',v_location_score,
        'employment_type',v_employment_score,
        'work_arrangement',v_work_score,
        'availability',v_availability_score,
        'salary',v_salary_score
      ),
      v_salary_snapshot,now(),now()
    )
    on conflict(candidate_user_id,opportunity_id) do update set
      matching_policy_id=excluded.matching_policy_id,
      eligibility_status=excluded.eligibility_status,
      compatibility_status=excluded.compatibility_status,
      salary_match_status=excluded.salary_match_status,
      match_score=excluded.match_score,
      dimension_scores=excluded.dimension_scores,
      salary_snapshot=excluded.salary_snapshot,
      evaluated_at=now(),
      updated_at=now();

    v_count := v_count+1;
  end loop;

  update public.career_hub_matches m
  set eligibility_status='ineligible',compatibility_status='no_salary_match',match_score=0,
      updated_at=now(),evaluated_at=now()
  where m.candidate_user_id=p_candidate_user_id
    and not exists(select 1 from public.career_hub_opportunities o where o.id=m.opportunity_id and o.status='published');

  insert into public.career_hub_match_refresh_state(candidate_user_id,candidate_updated_at,opportunities_updated_at,exchange_rates_updated_at,matching_policy_id,last_refreshed_at)
  values(p_candidate_user_id,v_candidate.updated_at,v_opportunities_updated_at,v_exchange_rates_updated_at,v_policy.id,now())
  on conflict(candidate_user_id) do update set candidate_updated_at=excluded.candidate_updated_at,opportunities_updated_at=excluded.opportunities_updated_at,exchange_rates_updated_at=excluded.exchange_rates_updated_at,matching_policy_id=excluded.matching_policy_id,last_refreshed_at=now();

  return jsonb_build_object('success',true,'evaluated',v_count);
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_career_hub_candidate_matches(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_rows jsonb;
  v_profile_updated_at timestamptz;
  v_opportunities_updated_at timestamptz;
  v_exchange_rates_updated_at timestamptz;
  v_matching_policy_id uuid;
  v_state public.career_hub_match_refresh_state%rowtype;
begin
  select updated_at into v_profile_updated_at from public.career_hub_candidate_profiles where user_id=p_user_id;
  select max(updated_at) into v_opportunities_updated_at from public.career_hub_opportunities where status='published';
  select max(created_at) into v_exchange_rates_updated_at from public.career_hub_exchange_rates where status='active';
  select id into v_matching_policy_id from public.career_hub_matching_policies where status='active' and effective_from<=now() and (effective_until is null or effective_until>now()) order by version desc limit 1;
  select * into v_state from public.career_hub_match_refresh_state where candidate_user_id=p_user_id;
  if not found or v_state.last_refreshed_at<now()-interval '10 minutes'
    or v_state.candidate_updated_at is distinct from v_profile_updated_at
    or v_state.opportunities_updated_at is distinct from v_opportunities_updated_at
    or v_state.exchange_rates_updated_at is distinct from v_exchange_rates_updated_at
    or v_state.matching_policy_id is distinct from v_matching_policy_id then
    perform public.refresh_career_hub_candidate_matches(p_user_id);
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'match_id',m.id,'opportunity_id',o.id,'employer_name',e.display_name,
    'title',o.title,'summary',o.summary,'country_code',o.country_code,
    'region',o.region,'city',o.city,'employment_type_id',o.employment_type_id,
    'work_arrangement_id',o.work_arrangement_id,'match_score',m.match_score,
    'compatibility_status',m.compatibility_status,'salary_match_status',m.salary_match_status,
    'evaluated_at',m.evaluated_at
  ) order by m.match_score desc,m.evaluated_at desc),'[]'::jsonb)
  into v_rows
  from public.career_hub_matches m
  join public.career_hub_opportunities o on o.id=m.opportunity_id
  join public.career_hub_employers e on e.id=o.employer_id
  where m.candidate_user_id=p_user_id
    and m.eligibility_status='eligible'
    and m.compatibility_status<>'no_salary_match'
    and o.status='published'
    and e.verification_status='verified';

  return jsonb_build_object('matches',v_rows);
end;
$function$;

CREATE OR REPLACE FUNCTION public.request_career_hub_introduction(p_user_id uuid, p_match_id uuid, p_employer_message text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_match public.career_hub_matches%rowtype;
  v_opportunity public.career_hub_opportunities%rowtype;
  v_employer public.career_hub_employers%rowtype;
  v_role text;
  v_request_id uuid;
begin
  if p_employer_message is not null and char_length(btrim(p_employer_message))>2000 then
    raise exception 'Introduction message is too long' using errcode='22023';
  end if;

  select * into v_match from public.career_hub_matches where id=p_match_id;
  if not found then raise exception 'Match not found' using errcode='P0002'; end if;

  select * into v_opportunity from public.career_hub_opportunities
  where id=v_match.opportunity_id and status='published';
  if not found then raise exception 'Opportunity is no longer available' using errcode='P0002'; end if;

  select member_role into v_role from public.career_hub_employer_members
  where employer_id=v_opportunity.employer_id and user_id=p_user_id and membership_status='active';
  if coalesce(v_role,'') not in ('owner','administrator','recruiter') then
    raise exception 'Employer introduction permission is required' using errcode='42501';
  end if;

  select * into v_employer from public.career_hub_employers where id=v_opportunity.employer_id;
  if v_employer.verification_status<>'verified' then
    raise exception 'Verified employer status is required' using errcode='42501';
  end if;

  perform public.refresh_career_hub_candidate_matches(v_match.candidate_user_id);
  select * into v_match from public.career_hub_matches where id=p_match_id;

  if v_match.eligibility_status<>'eligible' or v_match.compatibility_status not in ('strong','partial','negotiable') then
    raise exception 'This candidate is not currently compatible with the opportunity' using errcode='22023';
  end if;

  if not exists(
    select 1 from public.career_hub_candidate_profiles p
    where p.user_id=v_match.candidate_user_id
      and p.profile_status='verified'
      and p.allow_match_processing=true
      and p.allow_employer_discovery=true
      and p.allow_introduction_requests=true
  ) then
    raise exception 'Candidate introduction consent is not available' using errcode='42501';
  end if;

  insert into public.career_hub_introduction_requests(match_id,employer_id,requested_by,employer_message)
  values(p_match_id,v_employer.id,p_user_id,nullif(btrim(p_employer_message),''))
  returning id into v_request_id;

  return jsonb_build_object(
    'success',true,
    'request_id',v_request_id,
    'status','awaiting_candidate_consent',
    'candidate_user_id',v_match.candidate_user_id,
    'employer_id',v_employer.id,
    'opportunity_id',v_opportunity.id,
    'opportunity_title',v_opportunity.title
  );
exception
  when unique_violation then
    raise exception 'An introduction request is already active for this match' using errcode='23505';
end;
$function$;

CREATE OR REPLACE FUNCTION public.respond_career_hub_introduction(p_user_id uuid, p_request_id uuid, p_granted boolean, p_response text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_request public.career_hub_introduction_requests%rowtype;
  v_match public.career_hub_matches%rowtype;
  v_next_status text;
begin
  if p_response is not null and char_length(btrim(p_response))>2000 then
    raise exception 'Introduction response is too long' using errcode='22023';
  end if;

  select r.* into v_request
  from public.career_hub_introduction_requests r
  join public.career_hub_matches m on m.id=r.match_id
  where r.id=p_request_id and m.candidate_user_id=p_user_id
  for update of r;

  if not found then raise exception 'Introduction request not found' using errcode='P0002'; end if;
  perform public.refresh_career_hub_candidate_matches((select candidate_user_id from public.career_hub_matches where id=v_request.match_id));
  select * into v_match from public.career_hub_matches where id=v_request.match_id;

  if v_request.status<>'awaiting_candidate_consent' then
    raise exception 'This introduction request is no longer awaiting a response' using errcode='22023';
  end if;
  if v_request.expires_at<=now() then
    update public.career_hub_introduction_requests set status='expired',updated_at=now() where id=p_request_id;
    raise exception 'This introduction request has expired' using errcode='22023';
  end if;

  if p_granted then
    if v_match.eligibility_status<>'eligible' or v_match.compatibility_status not in ('strong','partial','negotiable') then
      raise exception 'This opportunity is no longer compatible with your current profile' using errcode='22023';
    end if;
    if not exists(
      select 1 from public.career_hub_candidate_profiles
      where user_id=p_user_id and profile_status='verified'
        and allow_match_processing=true and allow_employer_discovery=true
        and allow_introduction_requests=true
    ) then
      raise exception 'Your current privacy settings do not permit this introduction' using errcode='42501';
    end if;
    v_next_status := 'approved';
  else
    v_next_status := 'declined';
  end if;

  update public.career_hub_introduction_requests
  set status=v_next_status,candidate_response=nullif(btrim(p_response),''),
      candidate_responded_at=now(),updated_at=now()
  where id=p_request_id;

  return jsonb_build_object(
    'success',true,'request_id',p_request_id,'status',v_next_status,
    'employer_id',v_request.employer_id,'match_id',v_request.match_id
  );
end;
$function$;

create or replace function public.withdraw_career_hub_introduction(p_user_id uuid,p_request_id uuid,p_reason text default null)
returns jsonb
language plpgsql
security invoker
set search_path = public,pg_temp
as $function$
declare
  v_match_id uuid;
begin
  if p_reason is not null and char_length(btrim(p_reason))>2000 then
    raise exception 'Withdrawal reason is too long' using errcode='22023';
  end if;
  update public.career_hub_introduction_requests r
  set status='withdrawn',candidate_response=nullif(btrim(p_reason),''),updated_at=now()
  where r.id=p_request_id
    and r.status='approved'
    and exists(select 1 from public.career_hub_matches m where m.id=r.match_id and m.candidate_user_id=p_user_id)
  returning r.match_id into v_match_id;
  if v_match_id is null then raise exception 'Active approved introduction not found' using errcode='P0002'; end if;
  return jsonb_build_object('success',true,'request_id',p_request_id,'status','withdrawn','match_id',v_match_id);
end;
$function$;


revoke all on function public.refresh_career_hub_candidate_matches(uuid),public.get_career_hub_candidate_matches(uuid),public.request_career_hub_introduction(uuid,uuid,text),public.respond_career_hub_introduction(uuid,uuid,boolean,text),public.withdraw_career_hub_introduction(uuid,uuid,text) from public,anon,authenticated,authenticator;
grant execute on function public.refresh_career_hub_candidate_matches(uuid),public.get_career_hub_candidate_matches(uuid),public.request_career_hub_introduction(uuid,uuid,text),public.respond_career_hub_introduction(uuid,uuid,boolean,text),public.withdraw_career_hub_introduction(uuid,uuid,text) to service_role;
commit;