begin;

CREATE OR REPLACE FUNCTION public.create_career_hub_candidate_document_upload(p_user_id uuid, p_document_type text, p_filename text, p_mime_type text, p_byte_size integer, p_qualification_id uuid DEFAULT NULL::uuid, p_credential_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_extension text;
  v_document_id uuid;
  v_storage_path text;
begin
  if p_user_id is null then
    raise exception 'Candidate identity is required' using errcode='22023';
  end if;

  if p_document_type not in ('cv','qualification_evidence','credential_evidence','supporting_document') then
    raise exception 'Invalid document type' using errcode='22023';
  end if;

  if p_mime_type not in (
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'image/jpeg',
    'image/png'
  ) then
    raise exception 'Unsupported document format' using errcode='22023';
  end if;

  if p_byte_size is null or p_byte_size not between 1 and 15728640 then
    raise exception 'Document exceeds the allowed size' using errcode='22023';
  end if;

  if p_filename is null
    or p_filename !~* '^[a-z0-9][a-z0-9 _().-]{0,179}\.(pdf|docx|jpg|jpeg|png)$' then
    raise exception 'Invalid document filename' using errcode='22023';
  end if;

  if not (
    (p_mime_type='application/pdf' and p_filename ~* '\.pdf$')
    or (p_mime_type='application/vnd.openxmlformats-officedocument.wordprocessingml.document' and p_filename ~* '\.docx$')
    or (p_mime_type='image/jpeg' and p_filename ~* '\.(jpg|jpeg)$')
    or (p_mime_type='image/png' and p_filename ~* '\.png$')
  ) then
    raise exception 'Document extension does not match its format' using errcode='22023';
  end if;

  if p_document_type='qualification_evidence' then
    if p_qualification_id is null or p_credential_id is not null
      or not exists(
        select 1 from public.career_hub_candidate_qualifications q
        where q.id=p_qualification_id and q.candidate_user_id=p_user_id
      ) then
      raise exception 'Qualification evidence must belong to this candidate' using errcode='22023';
    end if;
  elsif p_document_type='credential_evidence' then
    if p_credential_id is null or p_qualification_id is not null
      or not exists(
        select 1 from public.career_hub_candidate_credentials c
        where c.id=p_credential_id and c.candidate_user_id=p_user_id
      ) then
      raise exception 'Credential evidence must belong to this candidate' using errcode='22023';
    end if;
  elsif p_qualification_id is not null or p_credential_id is not null then
    raise exception 'Document relationship is not valid for this type' using errcode='22023';
  end if;

  perform set_config('app.career_hub_actor_id',p_user_id::text,true);
  perform set_config('app.career_hub_actor_type','candidate',true);
  perform set_config('app.career_hub_status_reason','Candidate created a private document upload',true);

  insert into public.career_hub_candidate_profiles(user_id)
  values (p_user_id)
  on conflict (user_id) do nothing;

  if exists(select 1 from public.career_hub_candidate_profiles where user_id=p_user_id and profile_status='suspended') then
    raise exception 'Suspended candidate profiles cannot upload documents' using errcode='42501';
  end if;

  v_extension := lower(substring(p_filename from '\.([^.]+)$'));
  v_document_id := gen_random_uuid();
  v_storage_path := p_user_id::text || '/' || v_document_id::text || '.' || v_extension;

  insert into public.career_hub_candidate_documents(
    id,candidate_user_id,document_type,qualification_id,credential_id,
    storage_path,original_filename,mime_type,byte_size
  ) values (
    v_document_id,p_user_id,p_document_type,p_qualification_id,p_credential_id,
    v_storage_path,btrim(p_filename),p_mime_type,p_byte_size
  );

  return jsonb_build_object(
    'document_id',v_document_id,
    'storage_path',v_storage_path,
    'filename',btrim(p_filename),
    'mime_type',p_mime_type,
    'byte_size',p_byte_size,
    'bucket','career-hub-private'
  );
end;
$function$;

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

  perform set_config('app.career_hub_actor_id',p_user_id::text,true);
  perform set_config('app.career_hub_actor_type','candidate',true);
  perform set_config('app.career_hub_status_reason','Candidate completed a private document upload',true);

  update public.career_hub_candidate_documents
  set status='uploaded',
      scan_status='pending',
      uploaded_at=now(),
      updated_at=now()
  where id=p_document_id;

  return jsonb_build_object('success',true,'status','uploaded','scan_status','pending');
end;
$function$;

CREATE OR REPLACE FUNCTION public.delete_career_hub_candidate_document(p_user_id uuid, p_document_id uuid)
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

  if v_document.status='deleted' then
    return jsonb_build_object('success',true,'status','deleted');
  end if;

  perform set_config('app.career_hub_actor_id',p_user_id::text,true);
  perform set_config('app.career_hub_actor_type','candidate',true);
  perform set_config('app.career_hub_status_reason','Candidate removed a private document',true);

  update public.career_hub_candidate_documents
  set status='deleted',
      updated_at=now()
  where id=p_document_id;

  return jsonb_build_object('success',true,'status','deleted');
end;
$function$;

revoke all on function public.create_career_hub_candidate_document_upload(uuid,text,text,text,integer,uuid,uuid),
  public.finalize_career_hub_candidate_document_upload(uuid,uuid,text,integer,boolean),
  public.delete_career_hub_candidate_document(uuid,uuid)
from public, anon, authenticated, authenticator;

grant execute on function public.create_career_hub_candidate_document_upload(uuid,text,text,text,integer,uuid,uuid),
  public.finalize_career_hub_candidate_document_upload(uuid,uuid,text,integer,boolean),
  public.delete_career_hub_candidate_document(uuid,uuid)
to service_role;

commit;