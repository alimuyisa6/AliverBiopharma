begin;

create or replace function public.review_career_hub_candidate_document(
  p_actor_id uuid,
  p_document_id uuid,
  p_next_status text,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_allowed boolean;
  v_document public.career_hub_candidate_documents%rowtype;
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

  if p_next_status not in ('approved','rejected') then
    raise exception 'Invalid document review status' using errcode='22023';
  end if;

  if p_reason is not null and char_length(btrim(p_reason))>2000 then
    raise exception 'Document review reason is too long' using errcode='22023';
  end if;

  if p_next_status='rejected' and nullif(btrim(p_reason),'') is null then
    raise exception 'A rejection reason is required' using errcode='22023';
  end if;

  select *
  into v_document
  from public.career_hub_candidate_documents
  where id=p_document_id
  for update;

  if not found then
    raise exception 'Candidate document does not exist' using errcode='P0002';
  end if;

  if v_document.status not in ('uploaded','approved','rejected') then
    raise exception 'Document is not ready for review' using errcode='22023';
  end if;

  if v_document.status='deleted' then
    raise exception 'Deleted documents cannot be reviewed' using errcode='22023';
  end if;

  perform set_config('app.career_hub_actor_id',p_actor_id::text,true);
  perform set_config('app.career_hub_actor_type','admin',true);
  perform set_config('app.career_hub_status_reason',nullif(btrim(p_reason),''),true);

  update public.career_hub_candidate_documents
  set status=p_next_status,
      reviewed_at=now(),
      reviewed_by=p_actor_id,
      review_notes=nullif(btrim(p_reason),''),
      updated_at=now()
  where id=p_document_id;

  if p_next_status='rejected' then
    update public.career_hub_candidate_profiles
    set profile_status='needs_changes',
        reviewed_at=now(),
        reviewed_by=p_actor_id,
        review_notes=nullif(btrim(p_reason),''),
        updated_at=now()
    where user_id=v_document.candidate_user_id
      and profile_status in ('submitted','under_review','verified');
  end if;

  return jsonb_build_object(
    'success',true,
    'document_id',p_document_id,
    'status',p_next_status,
    'scan_status',v_document.scan_status
  );
end;
$function$;

revoke all on function public.review_career_hub_candidate_document(uuid,uuid,text,text)
from public, anon, authenticated, authenticator;

grant execute on function public.review_career_hub_candidate_document(uuid,uuid,text,text)
to service_role;

commit;