begin;

update public.career_hub_registry_authorities
set registry_url='https://easybusiness.bi/',
    access_notes='The Burundi business-registration process is provided through the Easy Business platform. Use the official platform and retain the registry result; no authorised public verification API has been confirmed.',
    last_reviewed_at=now(),updated_at=now()
where country_code='BI';

update public.career_hub_registry_authorities
set authority_name='Ministry of National Economy – Guichet Unique de Création d’Entreprise',
    authority_url='https://ano.economie.gouv.cd/',
    registry_url='https://portal.commerce.gouv.cd/',
    access_mode='manual',
    access_notes='Official government business-formalisation and commercial-information portals. The RCCM, National Identification Number and NIF are key identifiers. Public automated registry access has not been confirmed; use the competent GUCE or commercial court registry and retain official evidence.',
    last_reviewed_at=now(),updated_at=now()
where country_code='CD';

update public.career_hub_registry_authorities
set registry_url='https://mcacdm.nic.in/company-master-details',
    access_notes='Official MCA Company and LLP Master Data search. The portal uses CAPTCHA and should not be automated by Aliver. India’s Open Government Data company dataset is a separate, periodic data product and is not sufficient on its own for a current legal-status decision.',
    last_reviewed_at=now(),updated_at=now()
where country_code='IN';

update public.career_hub_registry_authorities
set registry_url='https://brs.ecitizen.go.ke/',
    access_notes='Official BRS company searches are performed through eCitizen. An official search certificate (CR12 for private companies) may require an authenticated account and fee. Use authorised account access and retain the official search output.',
    last_reviewed_at=now(),updated_at=now()
where country_code='KE';

update public.career_hub_registry_authorities
set registry_url='https://bizportal.gov.za/',
    access_notes='CIPC enterprise searches are available through BizPortal and require login. CIPC also publishes a Companies API through its APIVerse Hub; that API requires OAuth 2.0 and subscription to the Companies API. Aliver must obtain its own authorised client credentials and confirm the current endpoint contract before enabling automated calls.',
    last_reviewed_at=now(),updated_at=now()
where country_code='ZA';

insert into public.career_hub_registry_requirements
  (country_code, organization_type, requirement_code, requirement_name, evidence_document_type, is_mandatory, condition_text, guidance, authority_url, display_order)
select 'CD', t.code, 'national_tax_identifier', 'National Tax Identification Number (NIF) evidence',
  'tax_registration', t.code <> 'government',
  case when t.code='government' then 'Provide only where the public body has a separate tax identifier under local rules.' else null end,
  'The DRC government business-formalisation guidance identifies the NIF as one of the legal business identifiers. Check the identifier against the current official record.',
  'https://ano.economie.gouv.cd/', 40
from public.career_hub_organization_types t
where t.is_active=true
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
select 'CD', t.code, 'constitutional_documents', 'Constitution, articles or statutes of the legal entity',
  'other', true,
  'Applies to incorporated companies and other legal persons for which the law requires constitutive documents.',
  'The DRC government guidance identifies company statutes as a registration document for legal persons. Confirm the applicable legal form and retain the official filed copy or certified extract.',
  'https://servicepublic.gouv.cd/service/734', 50
from public.career_hub_organization_types t
where t.code in ('company','ngo','education','research_institution')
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
values
  ('UG','ngo','ngo_operating_permit','Current NGO registration certificate and operating permit','operating_license',true,
   'Required for an organisation registered as an NGO in Uganda; verify the registration and current permit with the NGO Bureau.',
   'An NGO must provide its current permit and registration evidence. This is a separate check from URSB company or entity registration.',
   'https://www.ngobureau.go.ug/',50)
on conflict (country_code, organization_type, requirement_code) do update set
  requirement_name=excluded.requirement_name,
  evidence_document_type=excluded.evidence_document_type,
  is_mandatory=excluded.is_mandatory,
  condition_text=excluded.condition_text,
  guidance=excluded.guidance,
  authority_url=excluded.authority_url,
  is_active=true;

create or replace function public.register_career_hub_employer(p_user_id uuid, p_employer jsonb)
returns jsonb
language plpgsql
set search_path = public, pg_temp
as $function$
declare
  v_employer_id uuid;
  v_country_code char(2);
  v_organization_type text;
begin
  if p_user_id is null or jsonb_typeof(p_employer)<>'object' then
    raise exception 'Invalid employer registration' using errcode='22023';
  end if;

  if not (p_employer ?& array['legal_name','display_name','registration_number','organization_type','country_code','contact_email']) then
    raise exception 'Required employer details are missing' using errcode='22023';
  end if;

  if char_length(btrim(p_employer->>'legal_name')) not between 2 and 200
    or char_length(btrim(p_employer->>'display_name')) not between 2 and 160
    or char_length(btrim(p_employer->>'registration_number')) not between 2 and 120
    or char_length(btrim(p_employer->>'contact_email')) not between 5 and 254 then
    raise exception 'Employer details are invalid' using errcode='22023';
  end if;

  v_country_code := upper(p_employer->>'country_code');
  v_organization_type := p_employer->>'organization_type';

  if not exists (
    select 1 from public.career_hub_countries
    where code=v_country_code and is_active=true
  ) then
    raise exception 'The selected country is not currently supported' using errcode='22023';
  end if;

  if not exists (
    select 1 from public.career_hub_organization_types
    where code=v_organization_type and is_active=true
  ) then
    raise exception 'The selected organization type is not available' using errcode='22023';
  end if;

  if v_country_code in ('US','AE') and nullif(btrim(p_employer->>'region'),'') is null then
    raise exception 'A state or emirate is required for registry routing in this country' using errcode='22023';
  end if;

  insert into public.career_hub_employers(
    legal_name,display_name,registration_number,organization_type,country_code,
    region,city,website_url,description,contact_email,contact_phone,created_by
  )
  values(
    btrim(p_employer->>'legal_name'),
    btrim(p_employer->>'display_name'),
    btrim(p_employer->>'registration_number'),
    v_organization_type,
    v_country_code,
    nullif(btrim(p_employer->>'region'),''),
    nullif(btrim(p_employer->>'city'),''),
    nullif(btrim(p_employer->>'website_url'),''),
    nullif(btrim(p_employer->>'description'),''),
    lower(btrim(p_employer->>'contact_email')),
    nullif(btrim(p_employer->>'contact_phone'),''),
    p_user_id
  )
  returning id into v_employer_id;

  insert into public.career_hub_employer_members(employer_id,user_id,member_role,membership_status)
  values(v_employer_id,p_user_id,'owner','active');

  return jsonb_build_object('success',true,'employer_id',v_employer_id,'verification_status','pending_review');
exception
  when unique_violation then
    raise exception 'An organization with these registration details is already registered' using errcode='23505';
end;
$function$;

create or replace function public.invalidate_employer_verification_on_registry_result()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_employer public.career_hub_employers%rowtype;
begin
  if new.result_status not in ('mismatch','inactive','not_found') then
    return new;
  end if;

  select * into v_employer
  from public.career_hub_employers
  where id=new.employer_id
  for update;

  if found and v_employer.verification_status='verified' then
    update public.career_hub_employers
    set verification_status='under_review',
        verified_at=null,
        verified_by=new.checked_by,
        verification_notes='A subsequent official registry check returned '||new.result_status||'.',
        updated_at=now()
    where id=new.employer_id;

    insert into public.career_hub_employer_status_events(
      employer_id,actor_admin_id,previous_status,next_status,reason
    ) values (
      new.employer_id,new.checked_by,'verified','under_review',
      'Automatic verification hold after an official registry check returned '||new.result_status||'.'
    );
  end if;

  return new;
end;
$function$;

drop trigger if exists career_hub_employer_registry_result_invalidation on public.career_hub_employer_registry_checks;
create trigger career_hub_employer_registry_result_invalidation
after insert on public.career_hub_employer_registry_checks
for each row execute function public.invalidate_employer_verification_on_registry_result();

revoke all on function public.register_career_hub_employer(uuid,jsonb) from public, anon, authenticated, authenticator;
grant execute on function public.register_career_hub_employer(uuid,jsonb) to service_role;
revoke all on function public.invalidate_employer_verification_on_registry_result() from public, anon, authenticated, authenticator;

commit;
