begin;

CREATE OR REPLACE FUNCTION public.save_career_hub_candidate_profile_v2(p_user_id uuid, p_profile jsonb, p_preferences jsonb DEFAULT NULL::jsonb, p_compensation jsonb DEFAULT NULL::jsonb, p_consent_versions jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_profile public.career_hub_candidate_profiles%rowtype;
  v_policy record;
  v_consent_key text;
  v_consent_granted boolean;
  v_allowed text[] := array[
    'candidate_match_processing',
    'candidate_employer_discovery',
    'candidate_introduction_requests'
  ];
  v_consent_keys text[];
  v_submitted_version integer;
begin
  if exists(select 1 from public.career_hub_candidate_profiles where user_id=p_user_id and profile_status='suspended') then
    raise exception 'Suspended candidate profiles cannot be edited' using errcode='42501';
  end if;

  if p_user_id is null
    or jsonb_typeof(coalesce(p_profile, '{}'::jsonb)) is distinct from 'object'
    or jsonb_typeof(coalesce(p_consent_versions, '{}'::jsonb)) is distinct from 'object' then
    raise exception 'Invalid profile submission' using errcode = '22023';
  end if;

  select array_agg(k)
  into v_consent_keys
  from jsonb_object_keys(coalesce(p_consent_versions, '{}'::jsonb)) k;

  if exists (
    select 1
    from unnest(coalesce(v_consent_keys, '{}'::text[])) k
    where not (k = any(v_allowed))
  ) then
    raise exception 'Invalid consent acknowledgement' using errcode = '22023';
  end if;

  perform set_config('app.career_hub_actor_id',p_user_id::text,true);
  perform set_config('app.career_hub_actor_type','candidate',true);
  perform set_config('app.career_hub_status_reason','Candidate updated profile details',true);

  perform public.save_career_hub_candidate_profile(
    p_user_id,
    p_profile,
    p_preferences,
    p_compensation
  );

  select *
  into strict v_profile
  from public.career_hub_candidate_profiles
  where user_id = p_user_id;

  for v_consent_key in select unnest(v_allowed)
  loop
    v_consent_granted := case v_consent_key
      when 'candidate_match_processing' then v_profile.allow_match_processing
      when 'candidate_employer_discovery' then v_profile.allow_employer_discovery
      when 'candidate_introduction_requests' then v_profile.allow_introduction_requests
      else false
    end;

    if v_consent_granted then
      select policy_key, version
      into v_policy
      from public.career_hub_consent_policies
      where policy_key = v_consent_key
        and is_active
        and effective_from <= now();

      if not found then
        raise exception 'Current consent acknowledgement is required' using errcode = '22023';
      end if;

      if jsonb_typeof(p_consent_versions->v_consent_key) is distinct from 'number' then
        raise exception 'Current consent acknowledgement is required' using errcode = '22023';
      end if;

      v_submitted_version := (p_consent_versions->>v_consent_key)::integer;

      if v_submitted_version is distinct from v_policy.version then
        raise exception 'Current consent acknowledgement is required' using errcode = '22023';
      end if;

      if not exists (
        select 1
        from (
          select e.policy_version,e.granted
          from public.career_hub_candidate_consent_events e
          where e.candidate_user_id=p_user_id
            and e.consent_key=v_consent_key
          order by e.created_at desc,e.id desc
          limit 1
        ) latest
        where latest.policy_version=v_policy.version
          and latest.granted=true
      ) then
        insert into public.career_hub_candidate_consent_events(
          candidate_user_id,consent_key,policy_version,granted
        ) values (
          p_user_id,v_consent_key,v_policy.version,true
        );
      end if;
    end if;
  end loop;

  return jsonb_build_object('success', true, 'user_id', p_user_id);
end;
$function$;

CREATE OR REPLACE FUNCTION public.submit_career_hub_candidate_profile(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_profile public.career_hub_candidate_profiles%rowtype;
  v_completeness jsonb;
  v_consent_current boolean;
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

revoke all on function public.save_career_hub_candidate_profile_v2(uuid,jsonb,jsonb,jsonb,jsonb),
  public.submit_career_hub_candidate_profile(uuid)
from public, anon, authenticated, authenticator;

grant execute on function public.save_career_hub_candidate_profile_v2(uuid,jsonb,jsonb,jsonb,jsonb),
  public.submit_career_hub_candidate_profile(uuid)
to service_role;

commit;