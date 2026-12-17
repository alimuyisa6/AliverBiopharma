begin;

CREATE OR REPLACE FUNCTION public.finalize_career_hub_candidate_document_upload(p_user_id uuid, p_document_id uuid, p_actual_mime_type text, p_actual_byte_size integer, p_signature_valid boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_document public.career_hub_candidate_documents%rowtype;
begin
  select *
  into v_document
  from public.career_hub_candidate_documents
  where id=p_document_id and candidate_user_id=p_user_id
  for update;

  if not found then
    raise exception 'Document record does not exist' using errcode='P0002';
  end if;

  if v_document.status<>'pending_upload' then
    raise exception 'Document upload is no longer pending' using errcode='22023';
  end if;

  if exists(select 1 from public.career_hub_candidate_profiles where user_id=p_user_id and profile_status='suspended') then
    update public.career_hub_candidate_documents
    set status='rejected',scan_status='not_scanned',review_notes='Profile suspended during upload',updated_at=now()
    where id=p_document_id;
    return jsonb_build_object('success',false,'status','rejected');
  end if;

  if p_signature_valid is distinct from true
    or p_actual_mime_type is distinct from v_document.mime_type
    or p_actual_byte_size is distinct from v_document.byte_size then
    update public.career_hub_candidate_documents
    set status='rejected',
        scan_status='not_scanned',
        review_notes='Uploaded file failed server-side format validation',
        updated_at=now()
    where id=p_document_id;

    return jsonb_build_object('success',false,'status','rejected');
  end if;

  update public.career_hub_candidate_documents
  set status='uploaded',
      scan_status='pending',
      uploaded_at=now(),
      updated_at=now()
  where id=p_document_id;

  return jsonb_build_object('success',true,'status','uploaded','scan_status','pending');
end;
$function$;

CREATE OR REPLACE FUNCTION public.invalidate_career_hub_candidate_document_review()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_user_id uuid;
begin
  if tg_op='UPDATE' and new.status not in ('uploaded','deleted') then
    return new;
  end if;

  if tg_op='DELETE' then
    v_user_id := old.candidate_user_id;
  else
    v_user_id := new.candidate_user_id;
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

drop trigger if exists career_hub_candidate_documents_delete_review_invalidation on public.career_hub_candidate_documents;

create trigger career_hub_candidate_documents_upload_review_invalidation
after update of status on public.career_hub_candidate_documents
for each row
when (old.status is distinct from new.status and new.status in ('uploaded','deleted'))
execute function public.invalidate_career_hub_candidate_document_review();

revoke all on function public.finalize_career_hub_candidate_document_upload(uuid,uuid,text,integer,boolean),
  public.invalidate_career_hub_candidate_document_review()
from public, anon, authenticated, authenticator;

grant execute on function public.finalize_career_hub_candidate_document_upload(uuid,uuid,text,integer,boolean)
to service_role;

commit;