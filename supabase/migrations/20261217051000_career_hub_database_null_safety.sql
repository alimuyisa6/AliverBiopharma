begin;

CREATE OR REPLACE FUNCTION public.delete_career_hub_candidate_portfolio_item(p_user_id uuid, p_item_type text, p_item_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_deleted integer;
begin
  if p_user_id is null or p_item_id is null then
    raise exception 'Candidate and portfolio item are required' using errcode='22023';
  end if;

  if p_item_type is null or p_item_type not in ('discipline','qualification','credential','experience','skill') then
    raise exception 'Invalid portfolio item type' using errcode='22023';
  end if;

  perform set_config('app.career_hub_actor_id',p_user_id::text,true);
  perform set_config('app.career_hub_actor_type','candidate',true);
  perform set_config('app.career_hub_status_reason','Candidate removed a professional portfolio item',true);

  if p_item_type='qualification' then
    if exists(
      select 1 from public.career_hub_candidate_documents
      where candidate_user_id=p_user_id and qualification_id=p_item_id and status<>'deleted'
    ) then
      raise exception 'Remove linked qualification evidence before deleting this qualification' using errcode='23503';
    end if;
    delete from public.career_hub_candidate_qualifications
    where id=p_item_id and candidate_user_id=p_user_id;
  elsif p_item_type='credential' then
    if exists(
      select 1 from public.career_hub_candidate_documents
      where candidate_user_id=p_user_id and credential_id=p_item_id and status<>'deleted'
    ) then
      raise exception 'Remove linked credential evidence before deleting this credential' using errcode='23503';
    end if;
    delete from public.career_hub_candidate_credentials
    where id=p_item_id and candidate_user_id=p_user_id;
  elsif p_item_type='discipline' then
    delete from public.career_hub_candidate_disciplines
    where id=p_item_id and candidate_user_id=p_user_id;
  elsif p_item_type='experience' then
    delete from public.career_hub_candidate_experience
    where id=p_item_id and candidate_user_id=p_user_id;
  elsif p_item_type='skill' then
    delete from public.career_hub_candidate_skills
    where candidate_user_id=p_user_id and skill_id=p_item_id;
  end if;

  get diagnostics v_deleted = row_count;

  if v_deleted=0 then
    raise exception 'Portfolio item does not exist' using errcode='P0002';
  end if;

  update public.career_hub_candidate_profiles
  set updated_at=now()
  where user_id=p_user_id;

  return jsonb_build_object('success',true,'item_type',p_item_type);
end;
$function$;

CREATE OR REPLACE FUNCTION public.review_career_hub_candidate_record(p_actor_id uuid, p_user_id uuid, p_record_type text, p_record_id uuid, p_next_status text, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_allowed boolean;
  v_candidate_profile_status text;
begin
  select exists(
    select 1 from public.admin_master a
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

  if p_user_id is null or p_record_id is null
    or p_record_type is null or p_record_type not in ('qualification','credential')
    or p_next_status is null or p_next_status not in ('verified','rejected') then
    raise exception 'Invalid candidate verification request' using errcode='22023';
  end if;

  if p_reason is not null and char_length(btrim(p_reason))>2000 then
    raise exception 'Verification reason is too long' using errcode='22023';
  end if;

  if p_next_status='rejected' and nullif(btrim(p_reason),'') is null then
    raise exception 'A rejection reason is required' using errcode='22023';
  end if;

  perform set_config('app.career_hub_actor_id',p_actor_id::text,true);
  perform set_config('app.career_hub_actor_type','admin',true);
  perform set_config('app.career_hub_status_reason',nullif(btrim(p_reason),''),true);

  if p_record_type='qualification' then
    if not exists(
      select 1 from public.career_hub_candidate_qualifications q
      where q.id=p_record_id and q.candidate_user_id=p_user_id
    ) then
      raise exception 'Candidate qualification does not exist' using errcode='P0002';
    end if;

    if p_next_status='verified' and not exists(
      select 1 from public.career_hub_candidate_documents d
      where d.candidate_user_id=p_user_id
        and d.qualification_id=p_record_id
        and d.document_type='qualification_evidence'
        and d.status='approved'
        and d.scan_status<>'infected'
    ) then
      raise exception 'Approved qualification evidence is required before verification' using errcode='22023';
    end if;

    update public.career_hub_candidate_qualifications
    set verification_status=p_next_status,
        verified_at=case when p_next_status='verified' then now() else null end,
        verified_by=p_actor_id,
        verification_notes=nullif(btrim(p_reason),''),
        updated_at=now()
    where id=p_record_id and candidate_user_id=p_user_id;
  else
    if not exists(
      select 1 from public.career_hub_candidate_credentials c
      where c.id=p_record_id and c.candidate_user_id=p_user_id
    ) then
      raise exception 'Candidate credential does not exist' using errcode='P0002';
    end if;

    if p_next_status='verified' and not exists(
      select 1 from public.career_hub_candidate_documents d
      where d.candidate_user_id=p_user_id
        and d.credential_id=p_record_id
        and d.document_type='credential_evidence'
        and d.status='approved'
        and d.scan_status<>'infected'
    ) then
      raise exception 'Approved credential evidence is required before verification' using errcode='22023';
    end if;

    update public.career_hub_candidate_credentials
    set verification_status=p_next_status,
        verified_at=case when p_next_status='verified' then now() else null end,
        verified_by=p_actor_id,
        verification_notes=nullif(btrim(p_reason),''),
        updated_at=now()
    where id=p_record_id and candidate_user_id=p_user_id;
  end if;

  if p_next_status='rejected' then
    update public.career_hub_candidate_profiles
    set profile_status='needs_changes',
        reviewed_at=now(),
        reviewed_by=p_actor_id,
        review_notes=nullif(btrim(p_reason),''),
        updated_at=now()
    where user_id=p_user_id
      and profile_status in ('submitted','under_review','verified');
  end if;

  return jsonb_build_object(
    'success',true,
    'record_type',p_record_type,
    'record_id',p_record_id,
    'verification_status',p_next_status
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.review_career_hub_candidate_document(p_actor_id uuid, p_document_id uuid, p_next_status text, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_allowed boolean;
  v_document public.career_hub_candidate_documents%rowtype;
  v_linked_record_rejected boolean := false;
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

  if p_next_status is null or p_next_status not in ('approved','rejected') then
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
    if v_document.qualification_id is not null and not exists(
      select 1 from public.career_hub_candidate_documents d
      where d.candidate_user_id=v_document.candidate_user_id
        and d.qualification_id=v_document.qualification_id
        and d.id<>p_document_id
        and d.status='approved'
    ) then
      update public.career_hub_candidate_qualifications
      set verification_status='rejected',verified_at=null,verified_by=p_actor_id,
          verification_notes=nullif(btrim(p_reason),''),updated_at=now()
      where id=v_document.qualification_id and candidate_user_id=v_document.candidate_user_id;
      v_linked_record_rejected := true;
    elsif v_document.credential_id is not null and not exists(
      select 1 from public.career_hub_candidate_documents d
      where d.candidate_user_id=v_document.candidate_user_id
        and d.credential_id=v_document.credential_id
        and d.id<>p_document_id
        and d.status='approved'
    ) then
      update public.career_hub_candidate_credentials
      set verification_status='rejected',verified_at=null,verified_by=p_actor_id,
          verification_notes=nullif(btrim(p_reason),''),updated_at=now()
      where id=v_document.credential_id and candidate_user_id=v_document.candidate_user_id;
      v_linked_record_rejected := true;
    end if;

    if v_linked_record_rejected then
      update public.career_hub_candidate_profiles
    set profile_status='needs_changes',
        reviewed_at=now(),
        reviewed_by=p_actor_id,
        review_notes=nullif(btrim(p_reason),''),
        updated_at=now()
    where user_id=v_document.candidate_user_id
      and profile_status in ('submitted','under_review','verified');
    end if;
  end if;

  return jsonb_build_object(
    'success',true,
    'document_id',p_document_id,
    'status',p_next_status,
    'scan_status',v_document.scan_status
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.review_career_hub_candidate_profile(p_actor_id uuid, p_user_id uuid, p_next_status text, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_profile public.career_hub_candidate_profiles%rowtype;
  v_allowed boolean;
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

  if p_next_status is null or p_next_status not in ('under_review','verified','needs_changes','suspended') then
    raise exception 'Invalid review status' using errcode='22023';
  end if;

  if p_reason is not null and char_length(btrim(p_reason))>2000 then
    raise exception 'Review reason is too long' using errcode='22023';
  end if;

  select *
  into v_profile
  from public.career_hub_candidate_profiles
  where user_id=p_user_id
  for update;

  if not found then
    raise exception 'Candidate profile does not exist' using errcode='P0002';
  end if;

  if not (
    (v_profile.profile_status='submitted' and p_next_status='under_review')
    or (v_profile.profile_status='under_review' and p_next_status in ('verified','needs_changes','suspended'))
    or (v_profile.profile_status='verified' and p_next_status='suspended')
    or (v_profile.profile_status='suspended' and p_next_status='under_review')
  ) then
    raise exception 'Invalid candidate review transition' using errcode='22023';
  end if;

  if p_next_status in ('needs_changes','suspended') and nullif(btrim(p_reason),'') is null then
    raise exception 'A review reason is required for this status' using errcode='22023';
  end if;

  perform set_config('app.career_hub_actor_id',p_actor_id::text,true);
  perform set_config('app.career_hub_actor_type','admin',true);
  perform set_config('app.career_hub_status_reason',nullif(btrim(p_reason),''),true);

  update public.career_hub_candidate_profiles
  set profile_status=p_next_status,
      reviewed_at=now(),
      reviewed_by=p_actor_id,
      review_notes=nullif(btrim(p_reason),''),
      updated_at=now()
  where user_id=p_user_id;

  return jsonb_build_object('success',true,'status',p_next_status);
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_career_hub_candidate_review_queue(p_actor_id uuid, p_status text DEFAULT 'submitted'::text, p_limit integer DEFAULT 50)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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

  if p_status is null or p_status not in ('submitted','under_review') then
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

  if p_document_type is null or p_document_type not in ('cv','qualification_evidence','credential_evidence','supporting_document') then
    raise exception 'Invalid document type' using errcode='22023';
  end if;

  if p_mime_type is null or p_mime_type not in (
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

revoke all on function public.delete_career_hub_candidate_portfolio_item(uuid,text,uuid),
  public.review_career_hub_candidate_record(uuid,uuid,text,uuid,text,text),
  public.review_career_hub_candidate_document(uuid,uuid,text,text),
  public.review_career_hub_candidate_profile(uuid,uuid,text,text),
  public.get_career_hub_candidate_review_queue(uuid,text,integer),
  public.create_career_hub_candidate_document_upload(uuid,text,text,text,integer,uuid,uuid)
from public, anon, authenticated, authenticator;

grant execute on function public.delete_career_hub_candidate_portfolio_item(uuid,text,uuid),
  public.review_career_hub_candidate_record(uuid,uuid,text,uuid,text,text),
  public.review_career_hub_candidate_document(uuid,uuid,text,text),
  public.review_career_hub_candidate_profile(uuid,uuid,text,text),
  public.get_career_hub_candidate_review_queue(uuid,text,integer),
  public.create_career_hub_candidate_document_upload(uuid,text,text,text,integer,uuid,uuid)
to service_role;

commit;