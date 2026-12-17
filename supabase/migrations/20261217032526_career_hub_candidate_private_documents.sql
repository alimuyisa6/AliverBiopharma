begin;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values (
  'career-hub-private',
  'career-hub-private',
  false,
  15728640,
  array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'image/jpeg',
    'image/png'
  ]
)
on conflict (id) do update
set name=excluded.name,
    public=false,
    file_size_limit=excluded.file_size_limit,
    allowed_mime_types=excluded.allowed_mime_types;

create policy career_hub_private_service_role_access
on storage.objects
for all to service_role
using (bucket_id='career-hub-private')
with check (bucket_id='career-hub-private');

alter table public.career_hub_candidate_qualifications
  add constraint career_hub_candidate_qualifications_owner_id_unique
  unique (candidate_user_id,id);

alter table public.career_hub_candidate_credentials
  add constraint career_hub_candidate_credentials_owner_id_unique
  unique (candidate_user_id,id);

create table public.career_hub_candidate_documents (
  id uuid primary key default gen_random_uuid(),
  candidate_user_id uuid not null references public.career_hub_candidate_profiles(user_id) on delete cascade,
  document_type text not null,
  qualification_id uuid,
  credential_id uuid,
  storage_path text not null unique,
  original_filename text not null,
  mime_type text not null,
  byte_size integer not null,
  status text not null default 'pending_upload',
  scan_status text not null default 'pending',
  uploaded_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null,
  review_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint career_hub_candidate_document_type check (
    document_type in ('cv','qualification_evidence','credential_evidence','supporting_document')
  ),
  constraint career_hub_candidate_document_relation check (
    (document_type='qualification_evidence' and qualification_id is not null and credential_id is null)
    or (document_type='credential_evidence' and credential_id is not null and qualification_id is null)
    or (document_type in ('cv','supporting_document') and qualification_id is null and credential_id is null)
  ),
  constraint career_hub_candidate_document_mime check (
    mime_type in (
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'image/jpeg',
      'image/png'
    )
  ),
  constraint career_hub_candidate_document_size check (byte_size between 1 and 15728640),
  constraint career_hub_candidate_document_filename check (
    original_filename ~* '^[a-z0-9][a-z0-9 _().-]{0,179}\.(pdf|docx|jpg|jpeg|png)$'
  ),
  constraint career_hub_candidate_document_status check (
    status in ('pending_upload','uploaded','approved','rejected','deleted')
  ),
  constraint career_hub_candidate_document_scan_status check (
    scan_status in ('pending','clean','infected','not_scanned')
  ),
  constraint career_hub_candidate_document_review_notes check (
    review_notes is null or char_length(review_notes)<=2000
  ),
  constraint career_hub_candidate_document_qualification_owner_fk
    foreign key (candidate_user_id,qualification_id)
    references public.career_hub_candidate_qualifications(candidate_user_id,id)
    on delete cascade,
  constraint career_hub_candidate_document_credential_owner_fk
    foreign key (candidate_user_id,credential_id)
    references public.career_hub_candidate_credentials(candidate_user_id,id)
    on delete cascade
);

create index career_hub_candidate_documents_user_created_idx
  on public.career_hub_candidate_documents(candidate_user_id,created_at desc);

create index career_hub_candidate_documents_status_idx
  on public.career_hub_candidate_documents(status,scan_status,created_at desc);

create unique index career_hub_candidate_documents_one_active_cv_idx
  on public.career_hub_candidate_documents(candidate_user_id)
  where document_type='cv' and status<>'deleted';

alter table public.career_hub_candidate_documents enable row level security;

revoke all on public.career_hub_candidate_documents
from public, anon, authenticated, authenticator;

grant all on public.career_hub_candidate_documents to service_role;

create policy career_hub_service_role_access
on public.career_hub_candidate_documents
for all to service_role
using (true)
with check (true);

create or replace function public.create_career_hub_candidate_document_upload(
  p_user_id uuid,
  p_document_type text,
  p_filename text,
  p_mime_type text,
  p_byte_size integer,
  p_qualification_id uuid default null,
  p_credential_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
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

  insert into public.career_hub_candidate_profiles(user_id)
  values (p_user_id)
  on conflict (user_id) do nothing;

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

create or replace function public.finalize_career_hub_candidate_document_upload(
  p_user_id uuid,
  p_document_id uuid,
  p_actual_mime_type text,
  p_actual_byte_size integer,
  p_signature_valid boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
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

create or replace function public.delete_career_hub_candidate_document(
  p_user_id uuid,
  p_document_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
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

  update public.career_hub_candidate_documents
  set status='deleted',
      updated_at=now()
  where id=p_document_id;

  return jsonb_build_object('success',true,'status','deleted');
end;
$function$;

create or replace function public.invalidate_career_hub_candidate_document_review()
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

create trigger career_hub_candidate_documents_review_invalidation
after insert or delete or update of document_type,qualification_id,credential_id,original_filename,byte_size
on public.career_hub_candidate_documents
for each row execute function public.invalidate_career_hub_candidate_document_review();

create or replace function public.get_career_hub_candidate_profile_v3(p_user_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $function$
  select coalesce(public.get_career_hub_candidate_profile_v2(p_user_id),'{}'::jsonb)
    || jsonb_build_object(
      'documents',coalesce((
        select jsonb_agg(jsonb_build_object(
          'id',d.id,
          'document_type',d.document_type,
          'qualification_id',d.qualification_id,
          'credential_id',d.credential_id,
          'original_filename',d.original_filename,
          'mime_type',d.mime_type,
          'byte_size',d.byte_size,
          'status',d.status,
          'scan_status',d.scan_status,
          'uploaded_at',d.uploaded_at,
          'created_at',d.created_at
        ) order by d.created_at desc)
        from public.career_hub_candidate_documents d
        where d.candidate_user_id=p_user_id and d.status<>'deleted'
      ),'[]'::jsonb)
    );
$function$;

revoke all on function public.create_career_hub_candidate_document_upload(uuid,text,text,text,integer,uuid,uuid),
  public.finalize_career_hub_candidate_document_upload(uuid,uuid,text,integer,boolean),
  public.delete_career_hub_candidate_document(uuid,uuid),
  public.get_career_hub_candidate_profile_v3(uuid),
  public.invalidate_career_hub_candidate_document_review()
from public, anon, authenticated, authenticator;

grant execute on function public.create_career_hub_candidate_document_upload(uuid,text,text,text,integer,uuid,uuid),
  public.finalize_career_hub_candidate_document_upload(uuid,uuid,text,integer,boolean),
  public.delete_career_hub_candidate_document(uuid,uuid),
  public.get_career_hub_candidate_profile_v3(uuid)
to service_role;

commit;