begin;

create policy career_hub_service_role_access
on public.career_hub_candidate_completeness_rules
for all to service_role
using (true)
with check (true);

create policy career_hub_service_role_access
on public.career_hub_candidate_status_events
for all to service_role
using (true)
with check (true);

create index if not exists career_hub_candidate_status_events_actor_idx
  on public.career_hub_candidate_status_events(actor_user_id);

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

  if tg_op='UPDATE'
    and tg_table_name in ('career_hub_candidate_qualifications','career_hub_candidate_credentials')
    and (to_jsonb(new) - array['verification_status','verified_at','verified_by','updated_at'])
      is not distinct from
      (to_jsonb(old) - array['verification_status','verified_at','verified_by','updated_at']) then
    return new;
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

create or replace function public.save_career_hub_candidate_profile_v2(
  p_user_id uuid,
  p_profile jsonb,
  p_preferences jsonb default null,
  p_compensation jsonb default null,
  p_consent_versions jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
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
    end if;
  end loop;

  return jsonb_build_object('success', true, 'user_id', p_user_id);
end;
$function$;

create or replace function public.save_career_hub_candidate_portfolio_v2(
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
  v_result jsonb;
begin
  if p_user_id is null then
    raise exception 'Candidate identity is required' using errcode = '22023';
  end if;

  perform set_config('app.career_hub_actor_id',p_user_id::text,true);
  perform set_config('app.career_hub_actor_type','candidate',true);
  perform set_config('app.career_hub_status_reason','Candidate updated professional portfolio',true);

  v_result := public.save_career_hub_candidate_portfolio(
    p_user_id,
    p_disciplines,
    p_qualifications,
    p_credentials,
    p_experience,
    p_skills
  );

  return v_result;
end;
$function$;

revoke all on function public.save_career_hub_candidate_portfolio_v2(uuid,jsonb,jsonb,jsonb,jsonb,jsonb)
from public, anon, authenticated, authenticator;

grant execute on function public.save_career_hub_candidate_portfolio_v2(uuid,jsonb,jsonb,jsonb,jsonb,jsonb)
to service_role;

commit;