begin;

create or replace function public.get_career_hub_opportunity_catalogue(p_filters jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $function$
declare
  v_limit integer := least(greatest(coalesce((p_filters->>'limit')::integer,20),1),50);
  v_offset integer := greatest(coalesce((p_filters->>'offset')::integer,0),0);
  v_total integer;
  v_rows jsonb;
  v_discipline uuid := nullif(p_filters->>'discipline_id','')::uuid;
  v_employment_type uuid := nullif(p_filters->>'employment_type_id','')::uuid;
  v_work_arrangement uuid := nullif(p_filters->>'work_arrangement_id','')::uuid;
  v_country text := nullif(upper(p_filters->>'country_code'),'');
  v_search text := nullif(btrim(p_filters->>'search'),'');
begin
  if jsonb_typeof(p_filters)<>'object' then
    raise exception 'Invalid opportunity filters' using errcode='22023';
  end if;

  if v_search is not null and char_length(v_search)>100 then
    raise exception 'Search query is too long' using errcode='22023';
  end if;

  select count(*) into v_total
  from public.career_hub_opportunities o
  join public.career_hub_employers e on e.id=o.employer_id
  where o.status='published'
    and e.verification_status='verified'
    and (o.application_deadline is null or o.application_deadline>=current_date)
    and (v_discipline is null or o.discipline_id=v_discipline)
    and (v_employment_type is null or o.employment_type_id=v_employment_type)
    and (v_work_arrangement is null or o.work_arrangement_id=v_work_arrangement)
    and (v_country is null or o.country_code=v_country or v_country=any(o.remote_country_codes))
    and (v_search is null or o.title ilike '%'||v_search||'%' or o.summary ilike '%'||v_search||'%' or e.display_name ilike '%'||v_search||'%');

  select coalesce(jsonb_agg(item order by published_at desc),'[]'::jsonb)
  into v_rows
  from (
    select o.published_at,
      jsonb_build_object(
        'id',o.id,
        'employer_id',o.employer_id,
        'employer_name',e.display_name,
        'discipline_id',o.discipline_id,
        'specialisation_id',o.specialisation_id,
        'title',o.title,
        'summary',o.summary,
        'responsibilities',o.responsibilities,
        'employment_type_id',o.employment_type_id,
        'work_arrangement_id',o.work_arrangement_id,
        'country_code',o.country_code,
        'region',o.region,
        'city',o.city,
        'remote_country_codes',o.remote_country_codes,
        'minimum_experience_years',o.minimum_experience_years,
        'minimum_qualification_level_id',o.minimum_qualification_level_id,
        'positions_available',o.positions_available,
        'application_deadline',o.application_deadline,
        'published_at',o.published_at,
        'compensation',(
          select jsonb_build_object(
            'minimum_amount',c.minimum_amount,
            'maximum_amount',c.maximum_amount,
            'currency_code',c.currency_code,
            'compensation_period_id',c.compensation_period_id,
            'pay_basis',c.pay_basis,
            'amount_basis',c.amount_basis,
            'is_negotiable',c.is_negotiable,
            'benefits_summary',c.benefits_summary
          ) from public.career_hub_opportunity_compensation c where c.opportunity_id=o.id
        )
      ) as item
    from public.career_hub_opportunities o
    join public.career_hub_employers e on e.id=o.employer_id
    where o.status='published'
      and e.verification_status='verified'
      and (o.application_deadline is null or o.application_deadline>=current_date)
      and (v_discipline is null or o.discipline_id=v_discipline)
      and (v_employment_type is null or o.employment_type_id=v_employment_type)
      and (v_work_arrangement is null or o.work_arrangement_id=v_work_arrangement)
      and (v_country is null or o.country_code=v_country or v_country=any(o.remote_country_codes))
      and (v_search is null or o.title ilike '%'||v_search||'%' or o.summary ilike '%'||v_search||'%' or e.display_name ilike '%'||v_search||'%')
    order by o.published_at desc
    limit v_limit offset v_offset
  ) results;

  return jsonb_build_object('opportunities',v_rows,'count',v_total,'limit',v_limit,'offset',v_offset);
end;
$function$;

create or replace function public.get_career_hub_opportunity_detail(p_opportunity_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $function$
declare
  v_result jsonb;
begin
  select jsonb_build_object(
    'id',o.id,
    'employer_name',e.display_name,
    'employer_type',e.organization_type,
    'discipline_id',o.discipline_id,
    'specialisation_id',o.specialisation_id,
    'title',o.title,
    'summary',o.summary,
    'responsibilities',o.responsibilities,
    'employment_type_id',o.employment_type_id,
    'work_arrangement_id',o.work_arrangement_id,
    'country_code',o.country_code,
    'region',o.region,
    'city',o.city,
    'remote_country_codes',o.remote_country_codes,
    'minimum_experience_years',o.minimum_experience_years,
    'minimum_qualification_level_id',o.minimum_qualification_level_id,
    'positions_available',o.positions_available,
    'application_deadline',o.application_deadline,
    'published_at',o.published_at,
    'qualifications',coalesce((select jsonb_agg(jsonb_build_object('qualification_id',q.qualification_id,'is_mandatory',q.is_mandatory,'minimum_level_id',q.minimum_level_id)) from public.career_hub_opportunity_qualifications q where q.opportunity_id=o.id),'[]'::jsonb),
    'credentials',coalesce((select jsonb_agg(jsonb_build_object('credential_id',c.credential_id,'is_mandatory',c.is_mandatory)) from public.career_hub_opportunity_credentials c where c.opportunity_id=o.id),'[]'::jsonb),
    'skills',coalesce((select jsonb_agg(jsonb_build_object('skill_id',s.skill_id,'is_mandatory',s.is_mandatory,'minimum_proficiency',s.minimum_proficiency)) from public.career_hub_opportunity_skills s where s.opportunity_id=o.id),'[]'::jsonb),
    'compensation',(select jsonb_build_object('minimum_amount',c.minimum_amount,'maximum_amount',c.maximum_amount,'currency_code',c.currency_code,'compensation_period_id',c.compensation_period_id,'pay_basis',c.pay_basis,'amount_basis',c.amount_basis,'is_negotiable',c.is_negotiable,'benefits_summary',c.benefits_summary) from public.career_hub_opportunity_compensation c where c.opportunity_id=o.id)
  ) into v_result
  from public.career_hub_opportunities o
  join public.career_hub_employers e on e.id=o.employer_id
  where o.id=p_opportunity_id
    and o.status='published'
    and e.verification_status='verified'
    and (o.application_deadline is null or o.application_deadline>=current_date);

  if v_result is null then
    raise exception 'Opportunity could not be found' using errcode='P0002';
  end if;

  return v_result;
end;
$function$;

revoke all on function public.get_career_hub_opportunity_catalogue(jsonb),public.get_career_hub_opportunity_detail(uuid) from public,anon,authenticated,authenticator;
grant execute on function public.get_career_hub_opportunity_catalogue(jsonb),public.get_career_hub_opportunity_detail(uuid) to service_role;

commit;