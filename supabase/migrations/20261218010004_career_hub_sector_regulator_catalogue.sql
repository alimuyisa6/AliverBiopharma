begin;

create table if not exists public.career_hub_sector_regulators (
  id uuid primary key default gen_random_uuid(),
  country_code char(2) not null references public.career_hub_countries(code) on update cascade on delete restrict,
  scope_code text not null check (scope_code in ('pharmacy','health_facility','laboratory')),
  authority_name text not null,
  authority_url text not null,
  registry_url text not null,
  access_mode text not null check (access_mode in ('portal','manual','jurisdictional')),
  jurisdiction_required boolean not null default false,
  applies_to_types text[] not null default '{}',
  verification_notes text not null,
  is_active boolean not null default true,
  last_reviewed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(country_code,scope_code,authority_name),
  check (authority_url ~ '^https://'),
  check (registry_url ~ '^https://')
);

insert into public.career_hub_sector_regulators
(country_code,scope_code,authority_name,authority_url,registry_url,access_mode,jurisdiction_required,applies_to_types,verification_notes)
values
('BI','pharmacy','Autorité Burundaise de Régulation des Médicaments à usage humain et des Aliments (ABREMA)','https://www.abrema.gov.bi/','https://infocommerce.obr.bi/Contacts/129?l=en','manual',false,array['pharmacy'],'ABREMA is the national medicines regulator. Its public site describes the licensing and inspection remit; ABREMA-RIMS was still being finalised in the reviewed source. Obtain current premises suitability and operating licence evidence directly from ABREMA.'),
('CD','pharmacy','Autorité Congolaise de la Réglementation Pharmaceutique (ACOREP)','https://portal.commerce.gouv.cd/','https://portal.commerce.gouv.cd/procedure/258/step/198','manual',false,array['pharmacy'],'The DRC government trade portal identifies ACOREP as the authority for pharmaceutical-premises opening authorisation. Retain the ACOREP authorisation and verify with the competent directorate.'),
('ET','pharmacy','Ethiopian Food and Drug Authority','https://www.efda.gov.et/','https://www.efda.gov.et/','manual',false,array['pharmacy'],'Confirm the current pharmacy or pharmaceutical-establishment licence with EFDA. The portal is an authority contact/source, not a confirmed public verification API.'),
('GH','pharmacy','Pharmacy Council Ghana','https://pcghana.org/','https://pcghana.org/','portal',false,array['pharmacy'],'The Council maintains registers of pharmaceutical practitioners and facilities and provides a public search for pharmacies and OTC medicine sellers.'),
('GH','health_facility','Health Facilities Regulatory Agency (HeFRA)','https://hefra.gov.gh/','https://hefra.gov.gh/','portal',false,array['hospital','laboratory'],'HeFRA licenses public and private healthcare facilities. Confirm the facility category and current licence with HeFRA.'),
('IN','pharmacy','State Drugs Control Authority (coordinated by CDSCO)','https://cdsco.gov.in/','https://cdsco.gov.in/opencms/opencms/en/About-us/Functions/','jurisdictional',true,array['pharmacy'],'Drug sale and distribution licensing is primarily administered by State and Union Territory drug-control authorities. CDSCO coordinates these authorities; use the relevant state/UT licensing authority rather than treating CDSCO as the sole premises licensor.'),
('IN','health_facility','Clinical Establishments Division, Ministry of Health and Family Welfare','https://clinicalestablishments.mohfw.gov.in/','https://clinicalestablishments.mohfw.gov.in/faq','jurisdictional',true,array['hospital','laboratory'],'The Clinical Establishments Act applies in adopting States/UTs, not uniformly across all India. Check the organisation’s state/UT and the applicable State or District Registering Authority; other state laws may govern.'),
('IN','laboratory','Clinical Establishments Division, Ministry of Health and Family Welfare','https://clinicalestablishments.mohfw.gov.in/','https://clinicalestablishments.mohfw.gov.in/faq','jurisdictional',true,array['laboratory'],'The Act expressly includes diagnostic centres and laboratories, but applies only in adopting States/UTs. Confirm the state-specific authority and applicable law.'),
('KE','pharmacy','Pharmacy and Poisons Board','https://ppb.go.ke/','https://practice.pharmacyboardkenya.org/LicenseStatus?ftype=&register=facilities','portal',false,array['pharmacy'],'The PPB provides a public facilities register and licensing status for pharmacy-related facilities. Use its current register and premises licensing process.'),
('KE','health_facility','Kenya Medical Practitioners and Dentists Council','https://kmpdc.go.ke/','https://registers.kmpdc.go.ke/healthFacilities/getLicensedPrivateHealthFacilities/','portal',false,array['hospital'],'KMPDC registers and annually licenses private, community and faith-based health facilities. Its public registers show facility registration and status.'),
('NG','pharmacy','Pharmacists Council of Nigeria','https://pcn.gov.ng/','https://pcn.gov.ng/wp-content/uploads/2024/11/Registration-and-Licensing-Regulations-1.pdf','manual',false,array['pharmacy'],'Pharmaceutical premises must be registered with PCN. Its regulations specify company incorporation evidence, articles, superintendent pharmacist appointment and current practising licences. Confirm current premises status with PCN.'),
('NG','health_facility','Federal Ministry of Health and Social Welfare / State health authorities','https://www.health.gov.ng/','https://www.health.gov.ng/','jurisdictional',true,array['hospital','laboratory'],'Facility licensing and inspection are jurisdiction-specific. Identify the state health authority responsible for the facility and obtain its current licence; the federal ministry is a locator, not a single national facility register.'),
('RW','pharmacy','Rwanda Food and Drugs Authority','https://www.rwandafda.gov.rw/','https://www.rwandafda.gov.rw/','manual',false,array['pharmacy'],'Rwanda FDA licenses and inspects pharmaceutical premises. Verify the current premises licence and relevant category with Rwanda FDA.'),
('RW','health_facility','Rwanda Ministry of Health','https://www.moh.gov.rw/','https://www.moh.gov.rw/','manual',false,array['hospital','laboratory'],'Confirm facility registration and operating authorisation with the competent health authority and retain the current official evidence.'),
('ZA','pharmacy','South African Pharmacy Council','https://www.sapc.za.org/','https://www.sapc.za.org/','portal',false,array['pharmacy'],'The National Department of Health directs pharmacy premises licence applications to the SAPC online portal. Confirm current premises licence and ownership status.'),
('ZA','health_facility','Office of Health Standards Compliance','https://ohsc.org.za/','https://ohsc.org.za/','manual',false,array['hospital','laboratory'],'Use OHSC for health-establishment compliance and inspection context; confirm the relevant facility licence or authorisation with the applicable provincial and national health authorities.'),
('SS','pharmacy','Drug and Food Control Authority (DFCA)','https://dfcasouthsudan.org/','https://tradeinfohub.gov.ss/procedure/64/step/344','manual',false,array['pharmacy'],'The South Sudan government Trade Information Hub identifies DFCA as the licensing authority for pharmaceutical premises and requires a certificate of suitability and operating licence. The procedure is manual and includes inspection.'),
('TZ','pharmacy','Pharmacy Council Tanzania','https://www.pc.go.tz/','https://www.pc.go.tz/','portal',false,array['pharmacy'],'Retail business premises for human medicines are licensed by the Pharmacy Council. Confirm current premises registration and licence.'),
('TZ','health_facility','Ministry of Health – Health Facility Registry','https://hfrs.moh.go.tz/','https://hfrs.moh.go.tz/','portal',false,array['hospital','laboratory'],'The Health Facility Registry records public and private health facilities, including hospitals and laboratories, and tracks registration and permit/licence workflows.'),
('UG','pharmacy','National Drug and Health Products Authority','https://www.nda.or.ug/','https://www.nda.or.ug/','portal',false,array['pharmacy'],'The Authority maintains a Licensed Outlets register and issues suitability certificates and licences to operate pharmacies. Confirm the current premises licence and status.'),
('UG','health_facility','Ministry of Health – National Health Facility Registry','https://health.go.ug/','https://nhfr.health.go.ug/','portal',false,array['hospital','laboratory'],'The National Health Facility Registry lists public and private health facilities. Confirm current facility registration and the applicable operating licence with the Ministry of Health.'),
('AE','pharmacy','Ministry of Health and Prevention / Emirate health authority','https://mohap.gov.ae/','https://www.mohap.gov.ae/en/w/licensing-of-a-pharmaceutical-facility','jurisdictional',true,array['pharmacy'],'MOHAP licenses community and compounding pharmacies in its jurisdiction. Dubai and Abu Dhabi use their respective health authorities; confirm the emirate and competent licensor before accepting a licence.'),
('AE','health_facility','Emirate health authority (MOHAP, DHA or Department of Health Abu Dhabi)','https://mohap.gov.ae/','https://mohap.gov.ae/','jurisdictional',true,array['hospital','laboratory'],'Health-facility licensing depends on the emirate and free-zone jurisdiction. Select the relevant authority and verify the current facility licence.'),
('GB','pharmacy','General Pharmaceutical Council','https://www.pharmacyregulation.org/','https://www.pharmacyregulation.org/registers','portal',true,array['pharmacy'],'GPhC regulates pharmacy premises in England, Scotland and Wales. Northern Ireland pharmacy premises are regulated by the Pharmaceutical Society of Northern Ireland; use the correct UK nation.'),
('GB','pharmacy','Pharmaceutical Society of Northern Ireland','https://www.psni.org.uk/','https://www.psni.org.uk/','portal',true,array['pharmacy'],'Use PSNI for pharmacies located in Northern Ireland.'),
('GB','health_facility','Care Quality Commission','https://www.cqc.org.uk/','https://www.cqc.org.uk/','jurisdictional',true,array['hospital','laboratory'],'CQC registers health and care providers in England. Wales, Scotland and Northern Ireland have separate regulators; select the correct nation before verification.'),
('GB','health_facility','Healthcare Inspectorate Wales','https://www.hiw.org.uk/','https://www.hiw.org.uk/','jurisdictional',true,array['hospital','laboratory'],'Use for healthcare services and facilities in Wales.'),
('GB','health_facility','Healthcare Improvement Scotland','https://www.healthcareimprovementscotland.scot/','https://www.healthcareimprovementscotland.scot/','jurisdictional',true,array['hospital','laboratory'],'Use for independent healthcare services in Scotland.'),
('GB','health_facility','Regulation and Quality Improvement Authority','https://www.rqia.org.uk/','https://www.rqia.org.uk/','jurisdictional',true,array['hospital','laboratory'],'Use for regulated health and social care services in Northern Ireland.'),
('US','pharmacy','State Board of Pharmacy (jurisdiction-specific)','https://nabp.pharmacy/boards-of-pharmacy/','https://nabp.pharmacy/boards-of-pharmacy/','jurisdictional',true,array['pharmacy'],'There is no single national pharmacy-premises licensing register. Use the directory only to locate the relevant official state board, then verify directly with that board.'),
('US','health_facility','State health department / CMS certification authority','https://www.cms.gov/medicare/health-safety-standards/certification-compliance','https://www.cms.gov/medicare/health-safety-standards/certification-compliance','jurisdictional',true,array['hospital'],'Facility licensing and certification depend on state law and facility type. Verify with the state health department and CMS where Medicare certification applies.'),
('US','laboratory','Centers for Medicare & Medicaid Services – CLIA','https://www.cms.gov/medicare/quality/clinical-laboratory-improvement-amendments','https://www.cms.gov/medicare/quality/clinical-laboratory-improvement-amendments','jurisdictional',true,array['laboratory'],'CLIA certification applies to laboratories testing human specimens, subject to statutory exemptions and state-specific processes. Use the official QCOR CLIA lookup and the relevant State Survey Agency.')
on conflict (country_code,scope_code,authority_name) do update set
  authority_url=excluded.authority_url,
  registry_url=excluded.registry_url,
  access_mode=excluded.access_mode,
  jurisdiction_required=excluded.jurisdiction_required,
  applies_to_types=excluded.applies_to_types,
  verification_notes=excluded.verification_notes,
  is_active=true,
  last_reviewed_at=now(),
  updated_at=now();

alter table public.career_hub_sector_regulators enable row level security;
drop policy if exists career_hub_service_role_access on public.career_hub_sector_regulators;
create policy career_hub_service_role_access on public.career_hub_sector_regulators
  for all to service_role using (true) with check (true);
revoke all on public.career_hub_sector_regulators from public,anon,authenticated;
grant select,insert,update,delete on public.career_hub_sector_regulators to service_role;

update public.career_hub_registry_requirements r
set authority_url=s.authority_url
from (
  select distinct on (country_code,scope_code) country_code,scope_code,authority_url
  from public.career_hub_sector_regulators
  where is_active=true
  order by country_code,scope_code,jurisdiction_required,authority_name
) s
where r.country_code=s.country_code
  and r.requirement_code='sector_operating_authorisation'
  and (
    (r.organization_type='pharmacy' and s.scope_code='pharmacy')
    or (r.organization_type='hospital' and s.scope_code='health_facility')
    or (r.organization_type='laboratory' and s.scope_code in ('laboratory','health_facility'))
  );

insert into public.career_hub_registry_requirements
(country_code,organization_type,requirement_code,requirement_name,evidence_document_type,is_mandatory,condition_text,guidance,authority_url,display_order)
values
('NG','pharmacy','superintendent_pharmacist_authorisation','Superintendent pharmacist appointment and current practising licence','other',true,
 'The PCN premises-registration regulations require a superintendent pharmacist and current professional licensing evidence.',
 'Provide the appointment/acceptance evidence and current annual practising licence for the superintendent pharmacist. This is an organisation premises requirement; individual credential checks remain separate.',
 'https://pcn.gov.ng/wp-content/uploads/2024/11/Registration-and-Licensing-Regulations-1.pdf',30),
('AE','pharmacy','responsible_pharmacist_licence','Responsible pharmacist professional licence','other',true,
 'Required for community and compounding pharmacy facility licensing.',
 'Provide the current licence of the pharmacist responsible for the pharmaceutical facility.',
 'https://www.mohap.gov.ae/en/w/licensing-of-a-pharmaceutical-facility',30),
('AE','pharmacy','civil_defence_safety_certificate','Civil Defence safety compliance certificate','other',true,
 'Required under the MOHAP pharmacy-facility licensing process.',
 'Provide the current certificate of conformity with preventive safety requirements issued by Civil Defence.',
 'https://www.mohap.gov.ae/en/w/licensing-of-a-pharmaceutical-facility',40),
('AE','pharmacy','pharmacy_partners_list','Pharmacy ownership and partners list','other',true,
 'Required under the MOHAP pharmacy-facility licensing process.',
 'Provide the current ownership/partners list submitted to the competent licensing authority.',
 'https://www.mohap.gov.ae/en/w/licensing-of-a-pharmaceutical-facility',50),
('IN','hospital','clinical_establishment_registration','Clinical establishment registration or state-equivalent authorisation','operating_license',false,
 'The Clinical Establishments Act applies only in adopting States/UTs; other states may have separate laws and authorities.',
 'Confirm the state/UT and applicable law. Where the Act applies, obtain the registration certificate from the competent District Registering Authority.',
 'https://clinicalestablishments.mohfw.gov.in/',30),
('IN','laboratory','clinical_establishment_registration','Clinical establishment or diagnostic laboratory registration','operating_license',false,
 'The Clinical Establishments Act includes laboratories and diagnostic centres but applies only in adopting States/UTs.',
 'Confirm the state/UT and applicable law. Where the Act applies, obtain the registration certificate from the competent District Registering Authority.',
 'https://clinicalestablishments.mohfw.gov.in/',30),
('US','laboratory','clia_certificate','CLIA certificate or applicable state laboratory authorisation','other',true,
 'Required for laboratories within CLIA scope; statutory exemptions and state-specific requirements must be checked.',
 'Provide the current CLIA certificate or documented applicable state/exemption authorisation. Verify the CLIA identifier using the official CMS lookup.',
 'https://www.cms.gov/medicare/quality/clinical-laboratory-improvement-amendments',30)
on conflict (country_code,organization_type,requirement_code) do update set
  requirement_name=excluded.requirement_name,
  evidence_document_type=excluded.evidence_document_type,
  is_mandatory=excluded.is_mandatory,
  condition_text=excluded.condition_text,
  guidance=excluded.guidance,
  authority_url=excluded.authority_url,
  is_active=true;

update public.career_hub_registry_authorities
set authority_name='Uganda Registration Services Bureau',
    access_notes='URSB non-individual entity searches are available through OBRS. Detailed searches and certified extracts may require an account and payment. Separately, healthcare facilities must be checked against the Ministry of Health National Health Facility Registry, pharmacies against the National Drug and Health Products Authority, and NGOs against the NGO Bureau.',
    last_reviewed_at=now(),updated_at=now()
where country_code='UG';

commit;
