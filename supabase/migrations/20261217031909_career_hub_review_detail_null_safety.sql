begin;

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

  if v_result is null
    or v_result->'profile' is null
    or v_result->'profile' = 'null'::jsonb then
    raise exception 'Candidate profile does not exist' using errcode='P0002';
  end if;

  return v_result - 'compensation';
end;
$function$;

revoke all on function public.get_career_hub_candidate_review_detail(uuid,uuid)
from public, anon, authenticated, authenticator;

grant execute on function public.get_career_hub_candidate_review_detail(uuid,uuid)
to service_role;

commit;