begin;

create table if not exists public.career_hub_exchange_rates (
  id uuid primary key default gen_random_uuid(),
  base_currency_code char(3) not null references public.career_hub_currencies(code) on delete restrict,
  quote_currency_code char(3) not null references public.career_hub_currencies(code) on delete restrict,
  rate numeric(24,12) not null,
  rate_source text not null,
  status text not null default 'draft',
  effective_from timestamptz not null,
  effective_until timestamptz,
  created_by uuid references public.admin_master(admin_id) on delete set null,
  approved_by uuid references public.admin_master(admin_id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  constraint career_hub_exchange_rate_positive check (rate>0),
  constraint career_hub_exchange_rate_pair check (base_currency_code<>quote_currency_code),
  constraint career_hub_exchange_rate_status check (status in ('draft','active','expired','revoked')),
  constraint career_hub_exchange_rate_dates check (effective_until is null or effective_until>effective_from),
  constraint career_hub_exchange_rate_source_length check (char_length(btrim(rate_source)) between 2 and 120)
);

create index if not exists career_hub_exchange_rates_pair_active_idx
on public.career_hub_exchange_rates(base_currency_code,quote_currency_code,status,effective_from desc);

create table if not exists public.career_hub_matching_policies (
  id uuid primary key default gen_random_uuid(),
  version integer not null unique,
  status text not null default 'draft',
  dimension_weights jsonb not null,
  effective_from timestamptz not null,
  effective_until timestamptz,
  created_by uuid references public.admin_master(admin_id) on delete set null,
  approved_by uuid references public.admin_master(admin_id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  constraint career_hub_matching_policy_status check (status in ('draft','active','retired')),
  constraint career_hub_matching_policy_dates check (effective_until is null or effective_until>effective_from),
  constraint career_hub_matching_policy_weights check (jsonb_typeof(dimension_weights)='object')
);

insert into public.career_hub_matching_policies(version,status,dimension_weights,effective_from)
values(1,'active','{"qualification":20,"credentials":20,"experience":15,"discipline":10,"skills":15,"location":5,"employment_type":5,"work_arrangement":5,"availability":2,"salary":3}'::jsonb,now())
on conflict(version) do nothing;

create table if not exists public.career_hub_matches (
  id uuid primary key default gen_random_uuid(),
  candidate_user_id uuid not null references public.career_hub_candidate_profiles(user_id) on delete cascade,
  opportunity_id uuid not null references public.career_hub_opportunities(id) on delete cascade,
  matching_policy_id uuid references public.career_hub_matching_policies(id) on delete set null,
  eligibility_status text not null,
  compatibility_status text not null,
  salary_match_status text not null,
  match_score numeric(5,2) not null default 0,
  dimension_scores jsonb not null default '{}'::jsonb,
  salary_snapshot jsonb not null default '{}'::jsonb,
  evaluated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint career_hub_matches_unique unique(candidate_user_id,opportunity_id),
  constraint career_hub_matches_eligibility check (eligibility_status in ('eligible','ineligible')),
  constraint career_hub_matches_compatibility check (compatibility_status in ('strong','partial','negotiable','no_salary_match')),
  constraint career_hub_matches_salary check (salary_match_status in ('strong','partial','negotiable','no_salary_match')),
  constraint career_hub_matches_score check (match_score between 0 and 100)
);

create index if not exists career_hub_matches_candidate_idx
on public.career_hub_matches(candidate_user_id,eligibility_status,compatibility_status,match_score desc);
create index if not exists career_hub_matches_opportunity_idx
on public.career_hub_matches(opportunity_id,eligibility_status,compatibility_status,match_score desc);

create table if not exists public.career_hub_introduction_requests (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.career_hub_matches(id) on delete cascade,
  employer_id uuid not null references public.career_hub_employers(id) on delete restrict,
  requested_by uuid not null references auth.users(id) on delete restrict,
  status text not null default 'awaiting_candidate_consent',
  employer_message text,
  candidate_response text,
  requested_at timestamptz not null default now(),
  candidate_responded_at timestamptz,
  expires_at timestamptz not null default (now()+interval '14 days'),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint career_hub_introduction_status check (status in ('awaiting_candidate_consent','approved','declined','withdrawn','expired','completed')),
  constraint career_hub_introduction_expiry check (expires_at>requested_at),
  constraint career_hub_introduction_message_length check (employer_message is null or char_length(employer_message)<=2000),
  constraint career_hub_introduction_response_length check (candidate_response is null or char_length(candidate_response)<=2000)
);

create unique index if not exists career_hub_introduction_one_pending_per_match_idx
on public.career_hub_introduction_requests(match_id)
where status in ('awaiting_candidate_consent','approved');

create index if not exists career_hub_introduction_employer_idx
on public.career_hub_introduction_requests(employer_id,status,requested_at desc);
create index if not exists career_hub_introduction_candidate_idx
on public.career_hub_introduction_requests(match_id,status,requested_at desc);

alter table public.career_hub_exchange_rates enable row level security;
alter table public.career_hub_matching_policies enable row level security;
alter table public.career_hub_matches enable row level security;
alter table public.career_hub_introduction_requests enable row level security;

create policy career_hub_service_role_access on public.career_hub_exchange_rates for all to service_role using (true) with check (true);
create policy career_hub_service_role_access on public.career_hub_matching_policies for all to service_role using (true) with check (true);
create policy career_hub_service_role_access on public.career_hub_matches for all to service_role using (true) with check (true);
create policy career_hub_service_role_access on public.career_hub_introduction_requests for all to service_role using (true) with check (true);

grant all on public.career_hub_exchange_rates,public.career_hub_matching_policies,public.career_hub_matches,public.career_hub_introduction_requests to service_role;
revoke all on public.career_hub_exchange_rates,public.career_hub_matching_policies,public.career_hub_matches,public.career_hub_introduction_requests from public,anon,authenticated;

create or replace function public.career_hub_annual_ugx(p_amount numeric,p_currency_code char(3),p_period_id uuid)
returns numeric
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $function$
declare
  v_periods numeric;
  v_rate numeric;
begin
  select periods_per_year into v_periods
  from public.career_hub_compensation_periods
  where id=p_period_id and is_active=true;
  if v_periods is null then return null; end if;

  if upper(p_currency_code)='UGX' then
    v_rate := 1;
  else
    select r.rate into v_rate
    from public.career_hub_exchange_rates r
    where r.base_currency_code=upper(p_currency_code)
      and r.quote_currency_code='UGX'
      and r.status='active'
      and r.effective_from<=now()
      and (r.effective_until is null or r.effective_until>now())
    order by r.effective_from desc
    limit 1;

    if v_rate is null then
      select 1/r.rate into v_rate
      from public.career_hub_exchange_rates r
      where r.base_currency_code='UGX'
        and r.quote_currency_code=upper(p_currency_code)
        and r.status='active'
        and r.effective_from<=now()
        and (r.effective_until is null or r.effective_until>now())
      order by r.effective_from desc
      limit 1;
    end if;
  end if;

  if v_rate is null then return null; end if;
  return p_amount*v_periods*v_rate;
end;
$function$;

create or replace function public.refresh_career_hub_candidate_matches(p_candidate_user_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $function$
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
  v_salary_snapshot jsonb;
  v_count integer := 0;
  v_weights jsonb;
  v_has_mandatory_qualification boolean;
  v_has_mandatory_credential boolean;
begin
  if p_candidate_user_id is null then raise exception 'Candidate is required' using errcode='22023'; end if;

  select * into v_candidate
  from public.career_hub_candidate_profiles
  where user_id=p_candidate_user_id;

  if not found then
    return jsonb_build_object('success',true,'evaluated',0,'reason','profile_missing');
  end if;

  if v_candidate.profile_status<>'verified'
    or not v_candidate.allow_match_processing
    or not v_candidate.allow_employer_discovery
    or not v_candidate.allow_introduction_requests then
    update public.career_hub_matches
    set eligibility_status='ineligible',compatibility_status='no_salary_match',
        match_score=0,dimension_scores='{}'::jsonb,updated_at=now(),evaluated_at=now()
    where candidate_user_id=p_candidate_user_id;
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
    select case when count(*)=0 then 1 else 1 end into v_credential_score
    from public.career_hub_opportunity_credentials
    where opportunity_id=v_op.id and is_mandatory=true;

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
      when v_op.work_arrangement_id in (select id from public.career_hub_work_arrangements where code in ('remote','fully_remote'))
        and (cardinality(v_candidate.country_code::text[])>=0) then 1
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
    v_candidate_max := public.career_hub_annual_ugx(coalesce(v_candidate_comp.maximum_expected,v_candidate_comp.minimum_acceptable),v_candidate_comp.currency_code,v_candidate_comp.compensation_period_id);
    v_employer_min := public.career_hub_annual_ugx(v_op.employer_minimum,v_op.employer_currency,v_op.employer_period);
    v_employer_max := public.career_hub_annual_ugx(v_op.employer_maximum,v_op.employer_currency,v_op.employer_period);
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
      v_compatibility := 'no_salary_match';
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
      'employer_pay_basis',v_op.employer_pay_basis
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

  return jsonb_build_object('success',true,'evaluated',v_count);
end;
$function$;

create or replace function public.get_career_hub_candidate_matches(p_user_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $function$
declare
  v_rows jsonb;
begin
  perform public.refresh_career_hub_candidate_matches(p_user_id);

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

revoke all on function public.career_hub_annual_ugx(numeric,char,uuid),
  public.refresh_career_hub_candidate_matches(uuid),
  public.get_career_hub_candidate_matches(uuid)
from public,anon,authenticated,authenticator;

grant execute on function public.career_hub_annual_ugx(numeric,char,uuid),
  public.refresh_career_hub_candidate_matches(uuid),
  public.get_career_hub_candidate_matches(uuid)
to service_role;

commit;