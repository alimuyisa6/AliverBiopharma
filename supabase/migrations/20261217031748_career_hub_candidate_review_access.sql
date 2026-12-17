begin;

create or replace function public.get_career_hub_candidate_review_queue(
  p_actor_id uuid,
  p_status text default 'submitted',
  p_limit integer default 50
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $function$
declare
  v_allowed boolean;
  v_result jsonb;
begin
  select exists(
    select 1
    from public.admin_master a
    where a.admin_id=p_actor_id
      and a.is_active=true
      and coalesce(a.is_locked,false)=false
      and (
        a.admin_role='super_admin'
        or coalesce(a.permissions,'{}'::jsonb) @> '{"can_manage_career_hub":true}'::jsonb
      )
  ) into v_allowed;

  if not v_allowed then
    raise exception 'Career Hub review permission is required' using errcode='42501';
  end if;

  if p_status not in ('submitted','under_review') then
    raise exception 'Invalid review queue status' using errcode='22023';
  end if;

  with selected as (
    select
      p.user_id,
      p.professional_title,
      p.professional_summary,
      p.country_code,
      p.region,
      p.city,
      p.profile_status,
      p.completeness_score,
      p.submitted_at,
      p.updated_at,
      (select count(*) from public.career_hub_candidate_qualifications q where q.candidate_user_id=p.user_id) as qualification_count,
      (select count(*) from public.career_hub_candidate_credentials c where c.candidate_user_id=p.user_id) as credential_count,
      (select count(*) from public.career_hub_candidate_skills s where s.candidate_user_id=p.user_id) as skill_count,
      (select count(*) from public.career_hub_candidate_experience e where e.candidate_user_id=p.user_id) as experience_count,
      coalesce((
        select jsonb_agg(d.name order by d.name)
        from public.career_hub_candidate_disciplines cd
        join public.career_hub_disciplines d on d.id=cd.discipline_id
        where cd.candidate_user_id=p.user_id
      ),'[]'::jsonb) as disciplines
    from public.career_hub_candidate_profiles p
    where p.profile_status=p_status
    order by p.submitted_at asc nulls last,p.updated_at asc
    limit least(greatest(coalesce(p_limit,50),1),100)
  )
  select jsonb_build_object(
    'status',p_status,
    'candidates',coalesce(jsonb_agg(to_jsonb(selected)),'[]'::jsonb),
    'count',count(*)
  )
  into v_result
  from selected;

  return v_result;
end;
$function$;

create or replace function public.get_career_hub_candidate_review_detail(
  p_actor_id uuid,
  p_user_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $function$
declare
  v_allowed boolean;
  v_result jsonb;
begin
  select exists(
    select 1
    from public.admin_master a
    where a.admin_id=p_actor_id
      and a.is_active=true
      and coalesce(a.is_locked,false)=false
      and (
        a.admin_role='super_admin'
        or coalesce(a.permissions,'{}'::jsonb) @> '{"can_manage_career_hub":true}'::jsonb
      )
  ) into v_allowed;

  if not v_allowed then
    raise exception 'Career Hub review permission is required' using errcode='42501';
  end if;

  v_result := public.get_career_hub_candidate_profile_v2(p_user_id);

  if v_result is null or v_result->'profile' is null then
    raise exception 'Candidate profile does not exist' using errcode='P0002';
  end if;

  return v_result - 'compensation';
end;
$function$;

revoke all on function public.get_career_hub_candidate_review_queue(uuid,text,integer),
  public.get_career_hub_candidate_review_detail(uuid,uuid)
from public, anon, authenticated, authenticator;

grant execute on function public.get_career_hub_candidate_review_queue(uuid,text,integer),
  public.get_career_hub_candidate_review_detail(uuid,uuid)
to service_role;

commit;