begin;

create or replace function public.get_career_hub_employer_opportunity_draft(p_user_id uuid,p_opportunity_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public,pg_temp
as $function$
declare
  v_opportunity public.career_hub_opportunities%rowtype;
  v_role text;
  v_compensation jsonb;
  v_qualifications jsonb;
  v_credentials jsonb;
  v_skills jsonb;
begin
  select m.member_role into v_role
  from public.career_hub_employer_members m
  join public.career_hub_opportunities o on o.employer_id=m.employer_id
  where o.id=p_opportunity_id and m.user_id=p_user_id and m.membership_status='active';

  if coalesce(v_role,'') not in ('owner','administrator','recruiter') then
    raise exception 'Employer opportunity access is required' using errcode='42501';
  end if;

  select * into v_opportunity
  from public.career_hub_opportunities
  where id=p_opportunity_id
    and status in ('draft','rejected');
  if not found then raise exception 'Editable opportunity draft not found' using errcode='P0002'; end if;

  select to_jsonb(c) into v_compensation
  from public.career_hub_opportunity_compensation c
  where c.opportunity_id=p_opportunity_id;

  select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at),'[]'::jsonb)
  into v_qualifications
  from public.career_hub_opportunity_qualifications q
  where q.opportunity_id=p_opportunity_id;

  select coalesce(jsonb_agg(to_jsonb(c) order by c.created_at),'[]'::jsonb)
  into v_credentials
  from public.career_hub_opportunity_credentials c
  where c.opportunity_id=p_opportunity_id;

  select coalesce(jsonb_agg(to_jsonb(s) order by s.created_at),'[]'::jsonb)
  into v_skills
  from public.career_hub_opportunity_skills s
  where s.opportunity_id=p_opportunity_id;

  return jsonb_build_object(
    'opportunity',to_jsonb(v_opportunity),
    'compensation',v_compensation,
    'qualifications',v_qualifications,
    'credentials',v_credentials,
    'skills',v_skills
  );
end;
$function$;

revoke all on function public.get_career_hub_employer_opportunity_draft(uuid,uuid) from public,anon,authenticated,authenticator;
grant execute on function public.get_career_hub_employer_opportunity_draft(uuid,uuid) to service_role;
commit;