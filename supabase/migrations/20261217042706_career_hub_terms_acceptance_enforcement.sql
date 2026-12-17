begin;

CREATE OR REPLACE FUNCTION public.submit_career_hub_candidate_profile(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_profile public.career_hub_candidate_profiles%rowtype;
  v_completeness jsonb;
  v_consent_current boolean;
  v_terms_current boolean;
begin
  select *
  into v_profile
  from public.career_hub_candidate_profiles
  where user_id=p_user_id
  for update;

  if not found then
    raise exception 'Candidate profile does not exist' using errcode='P0002';
  end if;

  if v_profile.profile_status='suspended' then
    raise exception 'This profile cannot be submitted' using errcode='42501';
  end if;

  if v_profile.profile_status in ('submitted','under_review','verified') then
    return jsonb_build_object(
      'success',true,
      'status',v_profile.profile_status,
      'completeness',public.calculate_career_hub_candidate_completeness(p_user_id)
    );
  end if;

  v_completeness := public.calculate_career_hub_candidate_completeness(p_user_id);

  update public.career_hub_candidate_profiles
  set completeness_score=(v_completeness->>'score')::smallint,
      updated_at=now()
  where user_id=p_user_id;

  if not coalesce((v_completeness->>'is_complete')::boolean,false) then
    return jsonb_build_object(
      'success',false,
      'status','draft',
      'completeness',v_completeness
    );
  end if;

  select exists(
    select 1
    from public.career_hub_service_policies p
    join public.career_hub_policy_acceptances a on a.policy_id=p.id
    where p.policy_key='career_hub_terms'
      and p.status='active'
      and p.effective_from<=now()
      and (p.effective_until is null or p.effective_until>now())
      and a.user_id=p_user_id
      and a.employer_id is null
  ) into v_terms_current;

  if not v_terms_current then
    return jsonb_build_object(
      'success',false,
      'status','draft',
      'reason','current_service_terms_acceptance_required',
      'completeness',v_completeness
    );
  end if;

  select exists(
    select 1
    from public.career_hub_consent_policies p
    where p.policy_key='candidate_match_processing'
      and p.is_active
      and p.effective_from<=now()
      and exists(
        select 1
        from public.career_hub_candidate_consent_events e
        where e.candidate_user_id=p_user_id
          and e.consent_key=p.policy_key
          and e.policy_version=p.version
          and e.granted=true
          and e.id=(
            select e2.id
            from public.career_hub_candidate_consent_events e2
            where e2.candidate_user_id=p_user_id
              and e2.consent_key=p.policy_key
            order by e2.created_at desc,e2.id desc
            limit 1
          )
      )
  ) into v_consent_current;

  if not v_profile.allow_match_processing or not v_consent_current then
    return jsonb_build_object(
      'success',false,
      'status','draft',
      'reason','current_match_processing_consent_required',
      'completeness',v_completeness
    );
  end if;

  perform set_config('app.career_hub_actor_id',p_user_id::text,true);
  perform set_config('app.career_hub_actor_type','candidate',true);
  perform set_config('app.career_hub_status_reason','Candidate submitted profile for review',true);

  update public.career_hub_candidate_profiles
  set profile_status='submitted',
      submitted_at=now(),
      reviewed_at=null,
      reviewed_by=null,
      review_notes=null,
      completeness_score=(v_completeness->>'score')::smallint,
      updated_at=now()
  where user_id=p_user_id;

  return jsonb_build_object(
    'success',true,
    'status','submitted',
    'completeness',v_completeness
  );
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

revoke all on function public.submit_career_hub_candidate_profile(uuid),public.submit_career_hub_opportunity(uuid,uuid) from public,anon,authenticated,authenticator;
grant execute on function public.submit_career_hub_candidate_profile(uuid),public.submit_career_hub_opportunity(uuid,uuid) to service_role;
commit;