begin;

alter table public.career_hub_employer_verification_documents
  drop constraint career_hub_employer_verification_document_status_check;
alter table public.career_hub_employer_verification_documents
  add constraint career_hub_employer_verification_document_status_check
  check (status in ('pending_upload','uploaded','approved','rejected','deleted'));
alter table public.career_hub_employer_verification_documents
  add column if not exists scan_status text not null default 'pending';
alter table public.career_hub_employer_verification_documents
  add constraint career_hub_employer_verification_scan_check
  check (scan_status in ('pending','clean','infected','not_scanned'));

create or replace function public.create_career_hub_employer_document_upload(
  p_user_id uuid,p_employer_id uuid,p_document_type text,p_filename text,p_mime_type text,p_byte_size integer
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $function$
declare
  v_role text;
  v_status text;
  v_id uuid := gen_random_uuid();
  v_path text;
  v_safe_filename text;
begin
  select m.member_role into v_role
  from public.career_hub_employer_members m
  where m.employer_id=p_employer_id and m.user_id=p_user_id and m.membership_status='active';
  if coalesce(v_role,'') not in ('owner','administrator') then
    raise exception 'Employer document upload permission is required' using errcode='42501';
  end if;

  select verification_status into v_status from public.career_hub_employers where id=p_employer_id;
  if not found or v_status='suspended' then raise exception 'Employer is not eligible to upload verification documents' using errcode='42501'; end if;
  if p_document_type not in ('registration_certificate','operating_license','tax_registration','authorization_letter','other') then
    raise exception 'Invalid verification document type' using errcode='22023';
  end if;
  if p_filename is null or p_filename !~* '^[a-z0-9][a-z0-9 _().-]{0,179}\.(pdf|docx|jpg|jpeg|png)$' then
    raise exception 'Invalid filename' using errcode='22023';
  end if;
  if p_mime_type not in ('application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','image/jpeg','image/png')
    or p_byte_size is null or p_byte_size<1 or p_byte_size>15728640 then
    raise exception 'Invalid document type or size' using errcode='22023';
  end if;

  v_safe_filename := regexp_replace(p_filename,'[^a-zA-Z0-9_.-]','_','g');
  v_path := 'employers/'||p_employer_id::text||'/'||v_id::text||'_'||v_safe_filename;

  insert into public.career_hub_employer_verification_documents(
    id,employer_id,uploaded_by,document_type,storage_path,original_filename,mime_type,byte_size,status,scan_status
  ) values(
    v_id,p_employer_id,p_user_id,p_document_type,v_path,p_filename,p_mime_type,p_byte_size,'pending_upload','pending'
  );

  return jsonb_build_object('document_id',v_id,'storage_path',v_path,'status','pending_upload');
end;
$function$;

create or replace function public.get_career_hub_employer_document(p_user_id uuid,p_document_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $function$
declare
  v_document jsonb;
begin
  select jsonb_build_object(
    'id',d.id,'employer_id',d.employer_id,'document_type',d.document_type,
    'storage_path',d.storage_path,'original_filename',d.original_filename,
    'mime_type',d.mime_type,'byte_size',d.byte_size,'status',d.status,'scan_status',d.scan_status
  ) into v_document
  from public.career_hub_employer_verification_documents d
  join public.career_hub_employer_members m on m.employer_id=d.employer_id
  where d.id=p_document_id and m.user_id=p_user_id and m.membership_status='active'
    and m.member_role in ('owner','administrator');

  if v_document is null then raise exception 'Document not found' using errcode='P0002'; end if;
  return v_document;
end;
$function$;

create or replace function public.finalize_career_hub_employer_document_upload(
  p_user_id uuid,p_document_id uuid,p_actual_mime_type text,p_actual_byte_size integer,p_signature_valid boolean
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $function$
declare
  v_document public.career_hub_employer_verification_documents%rowtype;
  v_allowed boolean;
begin
  select exists(
    select 1 from public.career_hub_employer_members m
    where m.employer_id=(select employer_id from public.career_hub_employer_verification_documents where id=p_document_id)
      and m.user_id=p_user_id and m.membership_status='active' and m.member_role in ('owner','administrator')
  ) into v_allowed;
  if not v_allowed then raise exception 'Document upload permission is required' using errcode='42501'; end if;

  select * into v_document from public.career_hub_employer_verification_documents where id=p_document_id for update;
  if not found then raise exception 'Document not found' using errcode='P0002'; end if;
  if v_document.status<>'pending_upload' then raise exception 'Document is not awaiting upload confirmation' using errcode='22023'; end if;

  if not coalesce(p_signature_valid,false)
    or p_actual_mime_type is distinct from v_document.mime_type
    or p_actual_byte_size is distinct from v_document.byte_size then
    update public.career_hub_employer_verification_documents
    set status='rejected',scan_status='not_scanned',review_notes='Uploaded file failed server-side signature or size validation'
    where id=p_document_id;
    return jsonb_build_object('success',false,'status','rejected');
  end if;

  update public.career_hub_employer_verification_documents
  set status='uploaded',scan_status='pending'
  where id=p_document_id;

  return jsonb_build_object('success',true,'document_id',p_document_id,'status','uploaded','scan_status','pending');
end;
$function$;

create or replace function public.delete_career_hub_employer_document(p_user_id uuid,p_document_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $function$
declare
  v_document public.career_hub_employer_verification_documents%rowtype;
  v_allowed boolean;
begin
  select * into v_document from public.career_hub_employer_verification_documents where id=p_document_id for update;
  if not found then raise exception 'Document not found' using errcode='P0002'; end if;
  select exists(
    select 1 from public.career_hub_employer_members
    where employer_id=v_document.employer_id and user_id=p_user_id
      and membership_status='active' and member_role in ('owner','administrator')
  ) into v_allowed;
  if not v_allowed then raise exception 'Document deletion permission is required' using errcode='42501'; end if;
  if v_document.status='approved' then raise exception 'Approved verification evidence cannot be deleted' using errcode='23503'; end if;
  update public.career_hub_employer_verification_documents
  set status='deleted',updated_at=now()
  where id=p_document_id;
  return jsonb_build_object('success',true,'status','deleted','storage_path',v_document.storage_path);
end;
$function$;

create or replace function public.review_career_hub_employer_document(
  p_actor_id uuid,p_document_id uuid,p_next_status text,p_scan_status text,p_reason text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $function$
declare
  v_allowed boolean;
  v_document public.career_hub_employer_verification_documents%rowtype;
begin
  select exists(
    select 1 from public.admin_master a
    where a.admin_id=p_actor_id and a.is_active=true and coalesce(a.is_locked,false)=false
      and (a.admin_role='super_admin' or coalesce(a.permissions,'{}'::jsonb) @> '{"can_manage_career_hub":true}'::jsonb)
  ) into v_allowed;
  if not v_allowed then raise exception 'Career Hub review permission is required' using errcode='42501'; end if;
  if p_next_status not in ('approved','rejected') or p_scan_status not in ('clean','infected','not_scanned') then
    raise exception 'Invalid document review result' using errcode='22023';
  end if;
  if p_next_status='approved' and p_scan_status<>'clean' then
    raise exception 'A document must pass security scanning before approval' using errcode='22023';
  end if;
  if p_next_status='rejected' and nullif(btrim(p_reason),'') is null then
    raise exception 'A rejection reason is required' using errcode='22023';
  end if;
  if p_reason is not null and char_length(btrim(p_reason))>2000 then
    raise exception 'Review reason is too long' using errcode='22023';
  end if;

  select * into v_document from public.career_hub_employer_verification_documents where id=p_document_id for update;
  if not found then raise exception 'Document not found' using errcode='P0002'; end if;
  if v_document.status not in ('uploaded','approved','rejected') then
    raise exception 'Document is not ready for review' using errcode='22023';
  end if;

  update public.career_hub_employer_verification_documents
  set status=p_next_status,scan_status=p_scan_status,review_notes=nullif(btrim(p_reason),''),
      reviewed_by=p_actor_id,reviewed_at=now()
  where id=p_document_id;

  return jsonb_build_object('success',true,'document_id',p_document_id,'status',p_next_status,'scan_status',p_scan_status);
end;
$function$;

revoke all on function public.create_career_hub_employer_document_upload(uuid,uuid,text,text,text,integer),
  public.get_career_hub_employer_document(uuid,uuid),
  public.finalize_career_hub_employer_document_upload(uuid,uuid,text,integer,boolean),
  public.delete_career_hub_employer_document(uuid,uuid),
  public.review_career_hub_employer_document(uuid,uuid,text,text,text)
from public,anon,authenticated,authenticator;

grant execute on function public.create_career_hub_employer_document_upload(uuid,uuid,text,text,text,integer),
  public.get_career_hub_employer_document(uuid,uuid),
  public.finalize_career_hub_employer_document_upload(uuid,uuid,text,integer,boolean),
  public.delete_career_hub_employer_document(uuid,uuid),
  public.review_career_hub_employer_document(uuid,uuid,text,text,text)
to service_role;

commit;