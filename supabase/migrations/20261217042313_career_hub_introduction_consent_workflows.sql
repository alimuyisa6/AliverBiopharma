begin;

create or replace function public.get_career_hub_employer_matches(p_user_id uuid,p_employer_id uuid,p_opportunity_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $function$
declare
  v_role text;
  v_rows jsonb;
begin
  select member_role into v_role
  from public.career_hub_employer_members
  where employer_id=p_employer_id and user_id=p_user_id and membership_status='active';
  if coalesce(v_role,'') not in ('owner','administrator','recruiter','viewer') then
    raise exception 'Employer match access is required' using errcode='42501';
  end if;
  if not exists(select 1 from public.career_hub_opportunities where id=p_opportunity_id and employer_id=p_employer_id) then
    raise exception 'Opportunity not found' using errcode='P0002';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'match_id',m.id,
    'compatibility_status',m.compatibility_status,
    'match_score',m.match_score,
    'evaluated_at',m.evaluated_at,
    'candidate',jsonb_build_object(
      'professional_title',p.professional_title,
      'professional_summary',p.professional_summary,
      'years_experience',p.years_experience,
      'country_code',p.country_code,
      'region',p.region,
      'disciplines',coalesce((select jsonb_agg(jsonb_build_object('discipline_id',d.discipline_id,'specialisation_id',d.specialisation_id,'years_experience',d.years_experience)) from public.career_hub_candidate_disciplines d where d.candidate_user_id=p.user_id),'[]'::jsonb),
      'verified_qualification_count',(select count(*) from public.career_hub_candidate_qualifications q where q.candidate_user_id=p.user_id and q.verification_status='verified'),
      'verified_credential_count',(select count(*) from public.career_hub_candidate_credentials c where c.candidate_user_id=p.user_id and c.verification_status='verified' and (c.expires_at is null or c.expires_at>=current_date)),
      'skills',coalesce((select jsonb_agg(jsonb_build_object('skill_id',s.skill_id,'proficiency_level',s.proficiency_level,'years_experience',s.years_experience)) from public.career_hub_candidate_skills s where s.candidate_user_id=p.user_id),'[]'::jsonb)
    ),
    'introduction_status',(select r.status from public.career_hub_introduction_requests r where r.match_id=m.id and r.status in ('awaiting_candidate_consent','approved','declined','completed') order by r.created_at desc limit 1)
  ) order by m.match_score desc),'[]'::jsonb)
  into v_rows
  from public.career_hub_matches m
  join public.career_hub_candidate_profiles p on p.user_id=m.candidate_user_id
  where m.opportunity_id=p_opportunity_id
    and m.eligibility_status='eligible'
    and m.compatibility_status in ('strong','partial','negotiable')
    and p.allow_match_processing=true
    and p.allow_employer_discovery=true
    and p.profile_status='verified';

  return jsonb_build_object('matches',v_rows);
end;
$function$;

create or replace function public.request_career_hub_introduction(
  p_user_id uuid,p_match_id uuid,p_employer_message text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $function$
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

create or replace function public.respond_career_hub_introduction(
  p_user_id uuid,p_request_id uuid,p_granted boolean,p_response text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $function$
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
  if v_request.status<>'awaiting_candidate_consent' then
    raise exception 'This introduction request is no longer awaiting a response' using errcode='22023';
  end if;
  if v_request.expires_at<=now() then
    update public.career_hub_introduction_requests set status='expired',updated_at=now() where id=p_request_id;
    raise exception 'This introduction request has expired' using errcode='22023';
  end if;

  if p_granted then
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

create or replace function public.get_career_hub_candidate_introductions(p_user_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $function$
declare
  v_rows jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object(
    'request_id',r.id,'status',r.status,'employer_name',e.display_name,
    'opportunity_id',o.id,'opportunity_title',o.title,
    'employer_message',r.employer_message,'candidate_response',r.candidate_response,
    'requested_at',r.requested_at,'expires_at',r.expires_at,
    'candidate_responded_at',r.candidate_responded_at
  ) order by r.requested_at desc),'[]'::jsonb)
  into v_rows
  from public.career_hub_introduction_requests r
  join public.career_hub_matches m on m.id=r.match_id
  join public.career_hub_opportunities o on o.id=m.opportunity_id
  join public.career_hub_employers e on e.id=r.employer_id
  where m.candidate_user_id=p_user_id;

  return jsonb_build_object('introductions',v_rows);
end;
$function$;

create or replace function public.get_career_hub_employer_introductions(p_user_id uuid,p_employer_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $function$
declare
  v_role text;
  v_rows jsonb;
begin
  select member_role into v_role from public.career_hub_employer_members
  where employer_id=p_employer_id and user_id=p_user_id and membership_status='active';
  if coalesce(v_role,'') not in ('owner','administrator','recruiter','viewer') then
    raise exception 'Employer introduction access is required' using errcode='42501';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'request_id',r.id,'status',r.status,'requested_at',r.requested_at,
    'candidate_responded_at',r.candidate_responded_at,'expires_at',r.expires_at,
    'opportunity_id',o.id,'opportunity_title',o.title,
    'compatibility_status',m.compatibility_status,
    'candidate',case when r.status in ('approved','completed') then jsonb_build_object(
      'professional_title',p.professional_title,
      'professional_summary',p.professional_summary,
      'years_experience',p.years_experience,
      'country_code',p.country_code,'region',p.region,'city',p.city,
      'disciplines',coalesce((select jsonb_agg(jsonb_build_object('discipline_id',d.discipline_id,'specialisation_id',d.specialisation_id,'years_experience',d.years_experience)) from public.career_hub_candidate_disciplines d where d.candidate_user_id=p.user_id),'[]'::jsonb),
      'qualifications',coalesce((select jsonb_agg(jsonb_build_object('qualification_id',q.qualification_id,'award_title',q.award_title,'institution_name',q.institution_name,'completion_date',q.completion_date)) from public.career_hub_candidate_qualifications q where q.candidate_user_id=p.user_id and q.verification_status='verified'),'[]'::jsonb),
      'credentials',coalesce((select jsonb_agg(jsonb_build_object('credential_id',c.credential_id,'issuing_country_code',c.issuing_country_code,'expires_at',c.expires_at)) from public.career_hub_candidate_credentials c where c.candidate_user_id=p.user_id and c.verification_status='verified' and (c.expires_at is null or c.expires_at>=current_date)),'[]'::jsonb),
      'skills',coalesce((select jsonb_agg(jsonb_build_object('skill_id',s.skill_id,'proficiency_level',s.proficiency_level,'years_experience',s.years_experience)) from public.career_hub_candidate_skills s where s.candidate_user_id=p.user_id),'[]'::jsonb)
    ) else null end
  ) order by r.requested_at desc),'[]'::jsonb)
  into v_rows
  from public.career_hub_introduction_requests r
  join public.career_hub_matches m on m.id=r.match_id
  join public.career_hub_opportunities o on o.id=m.opportunity_id
  join public.career_hub_candidate_profiles p on p.user_id=m.candidate_user_id
  where r.employer_id=p_employer_id;

  return jsonb_build_object('introductions',v_rows);
end;
$function$;

revoke all on function public.get_career_hub_employer_matches(uuid,uuid,uuid),
  public.request_career_hub_introduction(uuid,uuid,text),
  public.respond_career_hub_introduction(uuid,uuid,boolean,text),
  public.get_career_hub_candidate_introductions(uuid),
  public.get_career_hub_employer_introductions(uuid,uuid)
from public,anon,authenticated,authenticator;

grant execute on function public.get_career_hub_employer_matches(uuid,uuid,uuid),
  public.request_career_hub_introduction(uuid,uuid,text),
  public.respond_career_hub_introduction(uuid,uuid,boolean,text),
  public.get_career_hub_candidate_introductions(uuid),
  public.get_career_hub_employer_introductions(uuid,uuid)
to service_role;

commit;