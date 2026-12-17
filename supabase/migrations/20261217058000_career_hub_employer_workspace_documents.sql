begin;

CREATE OR REPLACE FUNCTION public.get_career_hub_employer_workspace(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_result jsonb;
begin
  if p_user_id is null then
    raise exception 'User is required' using errcode='22023';
  end if;

  select jsonb_build_object(
    'employers',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',e.id,
        'legal_name',e.legal_name,
        'display_name',e.display_name,
        'organization_type',e.organization_type,
        'country_code',e.country_code,
        'region',e.region,
        'city',e.city,
        'verification_status',e.verification_status,
        'member_role',m.member_role,
        'membership_status',m.membership_status,
        'terms_accepted',exists(
          select 1 from public.career_hub_service_policies p
          join public.career_hub_policy_acceptances a on a.policy_id=p.id
          where p.policy_key='career_hub_terms' and p.status='active'
            and p.effective_from<=now() and (p.effective_until is null or p.effective_until>now())
            and a.user_id=p_user_id and a.employer_id=e.id
        ),
        'documents',coalesce((
          select jsonb_agg(jsonb_build_object(
            'id',d.id,'document_type',d.document_type,'original_filename',d.original_filename,
            'status',d.status,'scan_status',d.scan_status,'created_at',d.created_at
          ) order by d.created_at desc)
          from public.career_hub_employer_verification_documents d
          where d.employer_id=e.id and d.status<>'deleted'
        ),'[]'::jsonb),
        'created_at',e.created_at
      ) order by e.created_at desc)
      from public.career_hub_employer_members m
      join public.career_hub_employers e on e.id=m.employer_id
      where m.user_id=p_user_id and m.membership_status='active'
    ),'[]'::jsonb),
    'opportunities',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',o.id,
        'employer_id',o.employer_id,
        'employer_name',e.display_name,
        'title',o.title,
        'status',o.status,
        'country_code',o.country_code,
        'created_at',o.created_at,
        'published_at',o.published_at,
        'application_deadline',o.application_deadline
      ) order by o.updated_at desc)
      from public.career_hub_opportunities o
      join public.career_hub_employers e on e.id=o.employer_id
      join public.career_hub_employer_members m on m.employer_id=e.id
      where m.user_id=p_user_id and m.membership_status='active'
    ),'[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$function$;

revoke all on function public.get_career_hub_employer_workspace(uuid) from public,anon,authenticated,authenticator;
grant execute on function public.get_career_hub_employer_workspace(uuid) to service_role;
commit;