begin;

create table if not exists public.career_hub_registry_authorities (
  country_code char(2) primary key references public.career_hub_countries(code) on update cascade on delete restrict,
  authority_name text not null,
  authority_url text not null,
  registry_url text not null,
  access_mode text not null check (access_mode in ('api','portal','manual','state_based')),
  api_provider text,
  access_notes text not null,
  last_reviewed_at timestamptz not null default now(),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (authority_url ~ '^https://'),
  check (registry_url ~ '^https://'),
  check ((access_mode = 'api' and api_provider is not null) or (access_mode <> 'api' and api_provider is null))
);

create table if not exists public.career_hub_registry_requirements (
  id uuid primary key default gen_random_uuid(),
  country_code char(2) not null references public.career_hub_countries(code) on update cascade on delete restrict,
  organization_type text not null references public.career_hub_organization_types(code) on update cascade on delete restrict,
  requirement_code text not null,
  requirement_name text not null,
  evidence_document_type text not null check (evidence_document_type in ('registration_certificate','operating_license','tax_registration','authorization_letter','other')),
  is_mandatory boolean not null default true,
  condition_text text,
  guidance text not null,
  authority_url text not null,
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique(country_code, organization_type, requirement_code),
  check (authority_url ~ '^https://')
);

create table if not exists public.career_hub_employer_registry_checks (
  id uuid primary key default gen_random_uuid(),
  employer_id uuid not null references public.career_hub_employers(id) on delete restrict,
  country_code char(2) not null references public.career_hub_countries(code) on update cascade on delete restrict,
  authority_code char(2) not null references public.career_hub_registry_authorities(country_code) on update cascade on delete restrict,
  method text not null check (method in ('api','manual')),
  result_status text not null check (result_status in ('manual_required','matched','mismatch','inactive','not_found','unavailable','inconclusive')),
  registry_reference text,
  checked_name text,
  checked_registration_number text,
  source_url text not null,
  evidence_document_id uuid references public.career_hub_employer_verification_documents(id) on delete restrict,
  provider_response_summary jsonb not null default '{}'::jsonb,
  notes text,
  checked_by uuid references public.admin_master(admin_id) on delete set null,
  checked_at timestamptz not null default now(),
  valid_until timestamptz,
  created_at timestamptz not null default now(),
  check (source_url ~ '^https://'),
  check (valid_until is null or valid_until > checked_at),
  check (jsonb_typeof(provider_response_summary) = 'object')
);

create index if not exists career_hub_registry_checks_employer_latest_idx
  on public.career_hub_employer_registry_checks(employer_id, checked_at desc);
create index if not exists career_hub_registry_requirements_country_type_idx
  on public.career_hub_registry_requirements(country_code, organization_type, display_order)
  where is_active = true;

insert into public.career_hub_registry_authorities
  (country_code, authority_name, authority_url, registry_url, access_mode, api_provider, access_notes)
values
  ('BI','Office de la Registraire des Entreprises et des Associations','https://investburundi.bi/','https://investburundi.bi/','portal',null,'Official business-registration authority portal. No authorised public verification API has been confirmed; use the portal and retain the official search evidence.'),
  ('CD','Guichet Unique de Création d’Entreprise','https://guichetunique.cd/','https://guichetunique.cd/','manual',null,'Official business-creation one-stop service. Public automated registry access has not been confirmed; verify through the competent registry and retain documentary evidence.'),
  ('ET','Ministry of Trade and Regional Integration','https://etrade.gov.et/','https://etrade.gov.et/','portal',null,'Government eTrade portal. Confirm the entity record and current licence through the relevant authority; no authorised public API has been confirmed.'),
  ('GH','Office of the Registrar of Companies','https://orc.gov.gh/','https://orc.gov.gh/','portal',null,'Official company registrar. Use its authorised search services and retain the result; no public API has been confirmed.'),
  ('IN','Ministry of Corporate Affairs','https://www.mca.gov.in/','https://www.mca.gov.in/content/mca/global/en/mca/master-data/MDS.html','portal',null,'Company and LLP master-data services. Access and permitted automation must follow MCA terms and portal controls.'),
  ('KE','Business Registration Service','https://brs.go.ke/','https://brs.go.ke/','portal',null,'Official business registry. Searches may require an authenticated eCitizen account; use authorised account access and retain the official search output.'),
  ('NG','Corporate Affairs Commission','https://www.cac.gov.ng/','https://search.cac.gov.ng/home','portal',null,'Official CAC public entity search. Do not automate the portal unless CAC publishes or authorises an integration interface.'),
  ('RW','Rwanda Development Board – Office of the Registrar General','https://org.rdb.rw/','https://org.rdb.rw/','portal',null,'Official Office of the Registrar General portal. Confirm the entity status and retain the official record.'),
  ('ZA','Companies and Intellectual Property Commission','https://www.cipc.co.za/','https://www.bizportal.gov.za/','portal',null,'Official CIPC/BizPortal services. Use permitted search services; no public verification API has been confirmed.'),
  ('SS','Business Registration Service','https://brs.eservices.gov.ss/','https://brs.eservices.gov.ss/','portal',null,'Government business registration service. Access may require an account; retain official evidence and request authority confirmation where public search is unavailable.'),
  ('TZ','Business Registrations and Licensing Agency','https://www.brela.go.tz/','https://bos.brela.go.tz/','portal',null,'Official BRELA Online Services. Use permitted registry searches and retain the official result.'),
  ('UG','Uganda Registration Services Bureau','https://ursb.go.ug/','https://eregistry.ursb.go.ug/','portal',null,'URSB central non-individual register. Detailed record searches may require an OBRS account and payment; do not bypass CAPTCHA or payment controls.'),
  ('AE','UAE Ministry of Economy – National Economic Register','https://u.ae/en/information-and-services/business/important-digital-services/national-economic-register','https://ner.economy.ae/','portal',null,'National Economic Register for economic licences. Verify licence status with the issuing emirate or free-zone authority where the record is not centrally available.'),
  ('GB','Companies House','https://www.gov.uk/government/organisations/companies-house','https://find-and-update.company-information.service.gov.uk/','api','companies_house','Official public data REST API. Requires an API key and is subject to Companies House API terms, authentication and rate limits.'),
  ('US','State Secretary of State or equivalent business registry','https://www.sba.gov/business-guide/launch-your-business/register-your-business','https://www.sba.gov/business-guide/launch-your-business/register-your-business','state_based',null,'The United States has no single comprehensive federal company register. Verification must use the Secretary of State or equivalent registry for the entity’s formation state; record that state authority and its direct official search URL.')
on conflict (country_code) do update set
  authority_name=excluded.authority_name,
  authority_url=excluded.authority_url,
  registry_url=excluded.registry_url,
  access_mode=excluded.access_mode,
  api_provider=excluded.api_provider,
  access_notes=excluded.access_notes,
  last_reviewed_at=now(),
  updated_at=now();

insert into public.career_hub_registry_requirements
  (country_code, organization_type, requirement_code, requirement_name, evidence_document_type, is_mandatory, condition_text, guidance, authority_url, display_order)
select c.code, t.code, 'legal_registration_evidence', 'Official legal registration or establishment evidence',
  case when t.code='government' then 'other' else 'registration_certificate' end,
  true,
  case when t.code='government' then 'A government establishment instrument, enabling statute, gazette notice or official government directory record may be used instead of a company certificate.' else null end,
  case when t.code='government' then 'Provide an official instrument or government directory evidence establishing the public body.' else 'Provide the current certificate or official registry extract showing the exact legal name and registration identifier. A document uploaded by the organisation is evidence to review, not independent proof by itself.' end,
  a.authority_url,
  10
from public.career_hub_countries c
cross join public.career_hub_organization_types t
join public.career_hub_registry_authorities a on a.country_code=c.code
where c.is_active=true and t.is_active=true
on conflict (country_code, organization_type, requirement_code) do update set
  requirement_name=excluded.requirement_name,
  evidence_document_type=excluded.evidence_document_type,
  is_mandatory=excluded.is_mandatory,
  condition_text=excluded.condition_text,
  guidance=excluded.guidance,
  authority_url=excluded.authority_url,
  is_active=true;

insert into public.career_hub_registry_requirements
  (country_code, organization_type, requirement_code, requirement_name, evidence_document_type, is_mandatory, condition_text, guidance, authority_url, display_order)
select c.code, t.code, 'sector_operating_authorisation', 'Current sector operating licence or regulator authorisation',
  'operating_license', true,
  'Required for hospitals, laboratories and pharmacies; the issuing authority depends on the country and facility category.',
  'Provide the current operating licence or facility authorisation. The registry check for legal existence does not replace sector-regulator verification.',
  a.authority_url, 20
from public.career_hub_countries c
cross join public.career_hub_organization_types t
join public.career_hub_registry_authorities a on a.country_code=c.code
where c.is_active=true and t.code in ('hospital','laboratory','pharmacy')
on conflict (country_code, organization_type, requirement_code) do update set
  requirement_name=excluded.requirement_name,
  evidence_document_type=excluded.evidence_document_type,
  is_mandatory=excluded.is_mandatory,
  condition_text=excluded.condition_text,
  guidance=excluded.guidance,
  authority_url=excluded.authority_url,
  is_active=true;

insert into public.career_hub_registry_requirements
  (country_code, organization_type, requirement_code, requirement_name, evidence_document_type, is_mandatory, condition_text, guidance, authority_url, display_order)
select c.code, t.code, 'representative_authority', 'Evidence of the representative’s authority',
  'authorization_letter', false,
  'Required where the registering representative is not identifiable as an authorised officer or representative from the official record.',
  'Provide a board resolution, appointment letter, power of attorney or equivalent official authorisation where required.',
  a.authority_url, 30
from public.career_hub_countries c
cross join public.career_hub_organization_types t
join public.career_hub_registry_authorities a on a.country_code=c.code
where c.is_active=true and t.is_active=true
on conflict (country_code, organization_type, requirement_code) do update set
  requirement_name=excluded.requirement_name,
  evidence_document_type=excluded.evidence_document_type,
  is_mandatory=excluded.is_mandatory,
  condition_text=excluded.condition_text,
  guidance=excluded.guidance,
  authority_url=excluded.authority_url,
  is_active=true;

insert into public.career_hub_registry_requirements
  (country_code, organization_type, requirement_code, requirement_name, evidence_document_type, is_mandatory, condition_text, guidance, authority_url, display_order)
select c.code, t.code, 'tax_registration_evidence', 'Tax registration or tax-compliance evidence',
  'tax_registration', false,
  'Provide where required by local law, the organisation’s legal form, or the nature of the employment relationship.',
  'This is a supporting compliance check and is not a substitute for legal entity registration or a sector operating licence.',
  a.authority_url, 40
from public.career_hub_countries c
cross join public.career_hub_organization_types t
join public.career_hub_registry_authorities a on a.country_code=c.code
where c.is_active=true and t.is_active=true
on conflict (country_code, organization_type, requirement_code) do update set
  requirement_name=excluded.requirement_name,
  evidence_document_type=excluded.evidence_document_type,
  is_mandatory=excluded.is_mandatory,
  condition_text=excluded.condition_text,
  guidance=excluded.guidance,
  authority_url=excluded.authority_url,
  is_active=true;

alter table public.career_hub_registry_authorities enable row level security;
alter table public.career_hub_registry_requirements enable row level security;
alter table public.career_hub_employer_registry_checks enable row level security;

drop policy if exists career_hub_service_role_access on public.career_hub_registry_authorities;
create policy career_hub_service_role_access on public.career_hub_registry_authorities
  for all to service_role using (true) with check (true);
drop policy if exists career_hub_service_role_access on public.career_hub_registry_requirements;
create policy career_hub_service_role_access on public.career_hub_registry_requirements
  for all to service_role using (true) with check (true);
drop policy if exists career_hub_service_role_access on public.career_hub_employer_registry_checks;
create policy career_hub_service_role_access on public.career_hub_employer_registry_checks
  for all to service_role using (true) with check (true);

revoke all on public.career_hub_registry_authorities, public.career_hub_registry_requirements, public.career_hub_employer_registry_checks from public, anon, authenticated;
grant select, insert, update, delete on public.career_hub_registry_authorities, public.career_hub_registry_requirements, public.career_hub_employer_registry_checks to service_role;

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
      if not found or v_document.status<>'approved' or v_document.scan_status<>'clean' then
        raise exception 'Manual registry evidence must be approved and security-scanned' using errcode='22023';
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
      raise exception 'A registration number is required before verification' using errcode='22023';
    end if;
    if not exists (
      select 1 from public.career_hub_employer_verification_documents d
      where d.employer_id=p_employer_id
        and (d.document_type='registration_certificate' or (v_employer.organization_type='government' and d.document_type='other'))
        and d.status='approved' and d.scan_status='clean'
    ) then
      raise exception 'Approved legal registration evidence is required' using errcode='22023';
    end if;
    if v_employer.organization_type in ('hospital','laboratory','pharmacy') and not exists (
      select 1 from public.career_hub_employer_verification_documents d
      where d.employer_id=p_employer_id and d.document_type='operating_license'
        and d.status='approved' and d.scan_status='clean'
    ) then
      raise exception 'An approved sector operating licence is required' using errcode='22023';
    end if;
    if not exists (
      select 1 from public.career_hub_employer_registry_checks c
      where c.employer_id=p_employer_id and c.result_status='matched'
        and c.checked_at > now() - interval '30 days'
        and (c.valid_until is null or c.valid_until > now())
        and c.checked_name is not null and c.checked_registration_number is not null
    ) then
      raise exception 'A current successful official registry verification is required' using errcode='22023';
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
