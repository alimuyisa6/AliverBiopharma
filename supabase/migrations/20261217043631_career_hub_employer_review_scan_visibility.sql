begin;

CREATE OR REPLACE FUNCTION public.get_career_hub_employer_review_queue(p_actor_id uuid, p_status text DEFAULT 'pending_review'::text, p_limit integer DEFAULT 50)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_allowed boolean;
  v_rows jsonb;
  v_count integer;
begin
  select exists(
    select 1 from public.admin_master a
    where a.admin_id=p_actor_id and a.is_active=true and coalesce(a.is_locked,false)=false
      and (a.admin_role='super_admin' or coalesce(a.permissions,'{}'::jsonb) @> '{"can_manage_career_hub":true}'::jsonb)
  ) into v_allowed;
  if not v_allowed then raise exception 'Career Hub review permission is required' using errcode='42501'; end if;
  if p_status not in ('pending_review','under_review') then raise exception 'Invalid employer review filter' using errcode='22023'; end if;

  select count(*) into v_count from public.career_hub_employers e where e.verification_status=p_status;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',e.id,'legal_name',e.legal_name,'display_name',e.display_name,
    'registration_number',e.registration_number,'organization_type',e.organization_type,
    'country_code',e.country_code,'region',e.region,'city',e.city,
    'website_url',e.website_url,'description',e.description,
    'contact_email',e.contact_email,'contact_phone',e.contact_phone,
    'verification_status',e.verification_status,'created_at',e.created_at,
    'documents',coalesce((select jsonb_agg(jsonb_build_object(
      'id',d.id,'document_type',d.document_type,'status',d.status,'scan_status',d.scan_status,
      'original_filename',d.original_filename,'mime_type',d.mime_type,'byte_size',d.byte_size,
      'created_at',d.created_at
    ) order by d.created_at desc) from public.career_hub_employer_verification_documents d
      where d.employer_id=e.id and d.status<>'deleted'),'[]'::jsonb)
  ) order by e.created_at),'[]'::jsonb)
  into v_rows
  from (
    select * from public.career_hub_employers
    where verification_status=p_status
    order by created_at
    limit least(greatest(coalesce(p_limit,50),1),100)
  ) e;
  return jsonb_build_object('employers',v_rows,'count',v_count,'status',p_status);
end;
$function$;

revoke all on function public.get_career_hub_employer_review_queue(uuid,text,integer) from public,anon,authenticated,authenticator;
grant execute on function public.get_career_hub_employer_review_queue(uuid,text,integer) to service_role;
commit;