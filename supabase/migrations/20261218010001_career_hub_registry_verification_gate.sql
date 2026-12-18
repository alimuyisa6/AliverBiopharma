begin;

create or replace function public.record_career_hub_employer_registry_check(
  p_actor_id uuid,
  p_employer_id uuid,
  p_result_status text,
  p_method text,
  p_registry_reference text,
  p_checked_name text,
  p_checked_registration_number text,
  p_source_url text,
  p_evidence_document_id uuid default null,
  p_notes text default null,
  p_valid_until timestamptz default null,
  p_provider_response_summary jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_employer public.career_hub_employers%rowtype;
  v_authority public.career_hub_registry_authorities%rowtype;
  v_document public.career_hub_employer_verification_documents%rowtype;
  v_check_id uuid;
  v_admin_allowed boolean;
  v_name_matches boolean;
  v_number_matches boolean;
begin
  select exists(
    select 1 from public.admin_master a
    where a.admin_id=p_actor_id and a.is_active=true and coalesce(a.is_locked,false)=false
      and (a.admin_role='super_admin' or coalesce(a.permissions,'{}'::jsonb) @> '{"can_manage_career_hub":true}'::jsonb)
  ) into v_admin_allowed;
  if not v_admin_allowed then raise exception 'Career Hub verification permission is required' using errcode='42501'; end if;

  if p_result_status not in ('manual_required','matched','mismatch','inactive','not_found','unavailable','inconclusive')
    or p_method not in ('api','manual')
    or p_source_url is null or p_source_url !~ '^https://'
    or (p_notes is not null and char_length(p_notes)>4000)
    or coalesce(jsonb_typeof(p_provider_response_summary),'null') <> 'object' then
    raise exception 'Invalid registry verification record' using errcode='22023';
  end if;

  select * into v_employer from public.career_hub_employers where id=p_employer_id for update;
  if not found then raise exception 'Employer not found' using errcode='P0002'; end if;

  select * into v_authority from public.career_hub_registry_authorities
  where country_code=v_employer.country_code and is_active=true;
  if not found then raise exception 'No active registry authority is configured for this country' using errcode='22023'; end if;

  if p_result_status='matched' then
    v_name_matches := lower(regexp_replace(coalesce(p_checked_name,''),'[^a-z0-9]','','g')) =
      lower(regexp_replace(v_employer.legal_name,'[^a-z0-9]','','g'));
    v_number_matches := nullif(btrim(v_employer.registration_number),'') is not null
      and upper(regexp_replace(coalesce(p_checked_registration_number,''),'[^a-z0-9]','','g')) =
        upper(regexp_replace(v_employer.registration_number,'[^a-z0-9]','','g'));
    if not v_name_matches or not v_number_matches then
      raise exception 'A matched result requires an exact legal-name and registration-number match' using errcode='22023';
    end if;
    if p_method='manual' then
      if p_evidence_document_id is null then
        raise exception 'Manual registry verification requires approved official evidence' using errcode='22023';
      end if;
      select * into v_document from public.career_hub_employer_verification_documents
      where id=p_evidence_document_id and employer_id=p_employer_id for share;
      if not found or v_document.status<>'approved' or v_document.scan_status<>'clean'
        or not (v_document.document_type='registration_certificate'
          or (v_employer.organization_type='government' and v_document.document_type='other')) then
        raise exception 'Manual registry evidence must be approved, security-scanned and appropriate to the organisation' using errcode='22023';
      end if;
    elsif v_authority.access_mode<>'api' or v_authority.api_provider is null then
      raise exception 'This country does not have a configured automated registry provider' using errcode='22023';
    end if;
  end if;

  if p_method='api' and v_authority.access_mode<>'api' then
    raise exception 'Automated registry checks are not enabled for this authority' using errcode='22023';
  end if;

  insert into public.career_hub_employer_registry_checks(
    employer_id,country_code,authority_code,method,result_status,registry_reference,
    checked_name,checked_registration_number,source_url,evidence_document_id,
    provider_response_summary,notes,checked_by,valid_until
  ) values (
    p_employer_id,v_employer.country_code,v_authority.country_code,p_method,p_result_status,
    nullif(btrim(p_registry_reference),''),nullif(btrim(p_checked_name),''),
    nullif(btrim(p_checked_registration_number),''),p_source_url,p_evidence_document_id,
    coalesce(p_provider_response_summary,'{}'::jsonb),nullif(btrim(p_notes),''),p_actor_id,p_valid_until
  ) returning id into v_check_id;

  return jsonb_build_object('success',true,'check_id',v_check_id,'result_status',p_result_status);
end;
$function$;

create or replace function public.review_career_hub_employer(
  p_actor_id uuid,p_employer_id uuid,p_next_status text,p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_allowed boolean;
  v_employer public.career_hub_employers%rowtype;
  v_latest_check public.career_hub_employer_registry_checks%rowtype;
begin
  select exists(
    select 1 from public.admin_master a
    where a.admin_id=p_actor_id and a.is_active=true and coalesce(a.is_locked,false)=false
      and (a.admin_role='super_admin' or coalesce(a.permissions,'{}'::jsonb) @> '{"can_manage_career_hub":true}'::jsonb)
  ) into v_allowed;
  if not v_allowed then raise exception 'Career Hub review permission is required' using errcode='42501'; end if;
  if p_next_status not in ('under_review','verified','rejected','suspended') then
    raise exception 'Invalid employer verification transition' using errcode='22023';
  end if;
  if p_reason is not null and char_length(btrim(p_reason))>2000 then
    raise exception 'Review reason is too long' using errcode='22023';
  end if;

  select * into v_employer from public.career_hub_employers where id=p_employer_id for update;
  if not found then raise exception 'Employer not found' using errcode='P0002'; end if;
  if v_employer.verification_status in ('rejected','suspended') and p_next_status='verified' then
    raise exception 'This employer must complete a new verification review' using errcode='22023';
  end if;

  if p_next_status='verified' then
    if nullif(btrim(v_employer.registration_number),'') is null then
      raise exception 'A registration number or official establishment reference is required before verification' using errcode='22023';
    end if;

    if exists (
      select 1
      from public.career_hub_registry_requirements r
      where r.country_code=v_employer.country_code
        and r.organization_type=v_employer.organization_type
        and r.is_active=true
        and r.is_mandatory=true
        and not exists (
          select 1
          from public.career_hub_employer_verification_documents d
          where d.employer_id=p_employer_id
            and d.document_type=r.evidence_document_type
            and d.status='approved'
            and d.scan_status='clean'
        )
    ) then
      raise exception 'One or more mandatory country and organisation verification documents are missing or unapproved' using errcode='22023';
    end if;

    select * into v_latest_check
    from public.career_hub_employer_registry_checks
    where employer_id=p_employer_id
    order by checked_at desc, created_at desc
    limit 1;

    if not found
      or v_latest_check.result_status<>'matched'
      or v_latest_check.country_code<>v_employer.country_code
      or v_latest_check.checked_at<=now()-interval '30 days'
      or (v_latest_check.valid_until is not null and v_latest_check.valid_until<=now())
      or lower(regexp_replace(coalesce(v_latest_check.checked_name,''),'[^a-z0-9]','','g')) <>
        lower(regexp_replace(v_employer.legal_name,'[^a-z0-9]','','g'))
      or upper(regexp_replace(coalesce(v_latest_check.checked_registration_number,''),'[^a-z0-9]','','g')) <>
        upper(regexp_replace(coalesce(v_employer.registration_number,''),'[^a-z0-9]','','g')) then
      raise exception 'The latest official registry check must confirm the current legal name and registration number' using errcode='22023';
    end if;
  end if;

  update public.career_hub_employers
  set verification_status=p_next_status,
      verified_at=case when p_next_status='verified' then now() else null end,
      verified_by=p_actor_id,
      verification_notes=nullif(btrim(p_reason),''),
      updated_at=now()
  where id=p_employer_id;

  insert into public.career_hub_employer_status_events(employer_id,actor_admin_id,previous_status,next_status,reason)
  values(p_employer_id,p_actor_id,v_employer.verification_status,p_next_status,nullif(btrim(p_reason),''));

  return jsonb_build_object('success',true,'employer_id',p_employer_id,'verification_status',p_next_status);
end;
$function$;

revoke all on function public.record_career_hub_employer_registry_check(uuid,uuid,text,text,text,text,text,text,uuid,text,timestamptz,jsonb),
  public.review_career_hub_employer(uuid,uuid,text,text)
from public, anon, authenticated, authenticator;
grant execute on function public.record_career_hub_employer_registry_check(uuid,uuid,text,text,text,text,text,text,uuid,text,timestamptz,jsonb),
  public.review_career_hub_employer(uuid,uuid,text,text)
to service_role;

commit;
