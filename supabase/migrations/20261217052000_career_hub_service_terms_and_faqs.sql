begin;

create table if not exists public.career_hub_service_policies (
  id uuid primary key default gen_random_uuid(),
  policy_key text not null,
  version integer not null,
  title text not null,
  policy_text text not null,
  status text not null default 'draft',
  effective_from timestamptz,
  effective_until timestamptz,
  created_by uuid references public.admin_master(admin_id) on delete set null,
  approved_by uuid references public.admin_master(admin_id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint career_hub_service_policy_version_unique unique(policy_key,version),
  constraint career_hub_service_policy_status check(status in ('draft','active','retired')),
  constraint career_hub_service_policy_text_length check(char_length(btrim(policy_text)) between 200 and 30000),
  constraint career_hub_service_policy_dates check(effective_until is null or effective_from is null or effective_until>effective_from)
);

create unique index if not exists career_hub_service_policy_one_active_idx
on public.career_hub_service_policies(policy_key) where status='active';

create table if not exists public.career_hub_policy_acceptances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  policy_id uuid not null references public.career_hub_service_policies(id) on delete restrict,
  employer_id uuid references public.career_hub_employers(id) on delete cascade,
  accepted_at timestamptz not null default now(),
  acceptance_source text not null default 'web',
  constraint career_hub_policy_acceptance_source check(acceptance_source in ('web','mobile','admin_assisted'))
);

create unique index if not exists career_hub_policy_candidate_acceptance_unique
on public.career_hub_policy_acceptances(user_id,policy_id) where employer_id is null;
create unique index if not exists career_hub_policy_employer_acceptance_unique
on public.career_hub_policy_acceptances(user_id,policy_id,employer_id) where employer_id is not null;
create index if not exists career_hub_policy_acceptance_employer_idx
on public.career_hub_policy_acceptances(employer_id,policy_id);

create table if not exists public.career_hub_faq_versions (
  id uuid primary key default gen_random_uuid(),
  version integer not null unique,
  status text not null default 'draft',
  effective_from timestamptz,
  effective_until timestamptz,
  created_by uuid references public.admin_master(admin_id) on delete set null,
  approved_by uuid references public.admin_master(admin_id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  constraint career_hub_faq_version_status check(status in ('draft','active','retired'))
);

create unique index if not exists career_hub_faq_one_active_idx
on public.career_hub_faq_versions(status) where status='active';

create table if not exists public.career_hub_faq_items (
  id uuid primary key default gen_random_uuid(),
  faq_version_id uuid not null references public.career_hub_faq_versions(id) on delete cascade,
  category text not null,
  question text not null,
  answer text not null,
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint career_hub_faq_item_question_length check(char_length(btrim(question)) between 8 and 300),
  constraint career_hub_faq_item_answer_length check(char_length(btrim(answer)) between 20 and 4000)
);

create index if not exists career_hub_faq_items_version_order_idx
on public.career_hub_faq_items(faq_version_id,is_active,display_order);

alter table public.career_hub_service_policies enable row level security;
alter table public.career_hub_policy_acceptances enable row level security;
alter table public.career_hub_faq_versions enable row level security;
alter table public.career_hub_faq_items enable row level security;

create policy career_hub_service_role_access on public.career_hub_service_policies for all to service_role using(true) with check(true);
create policy career_hub_service_role_access on public.career_hub_policy_acceptances for all to service_role using(true) with check(true);
create policy career_hub_service_role_access on public.career_hub_faq_versions for all to service_role using(true) with check(true);
create policy career_hub_service_role_access on public.career_hub_faq_items for all to service_role using(true) with check(true);

grant all on public.career_hub_service_policies,public.career_hub_policy_acceptances,public.career_hub_faq_versions,public.career_hub_faq_items to service_role;
revoke all on public.career_hub_service_policies,public.career_hub_policy_acceptances,public.career_hub_faq_versions,public.career_hub_faq_items from public,anon,authenticated;

insert into public.career_hub_service_policies(policy_key,version,title,policy_text,status)
values('career_hub_terms',1,'Career Hub Terms and Conditions',"CAREER HUB TERMS AND CONDITIONS\nDraft version 1 — requires legal and administrative approval before activation.\n\n1. Service role\nAliverBiopharm provides a digital platform that helps scientific professionals and employers discover opportunities, assess structured compatibility, and request professional introductions. AliverBiopharm is not the employer, recruitment decision-maker, employment agency, or guarantor of any vacancy, applicant, offer, salary, or employment outcome.\n\n2. Candidate responsibilities\nCandidates must provide accurate, current, and complete information about qualifications, licences, experience, skills, location, availability, and compensation expectations. Candidates must not submit forged, misleading, expired, or unlawfully obtained documents. Candidates are responsible for updating material changes and maintaining any professional registration required for a role.\n\n3. Employer responsibilities\nEmployers must provide accurate organization details, maintain lawful authority to recruit, and submit genuine opportunities with clear responsibilities, mandatory qualifications, licences, working arrangements, location, employment type, and compensation ranges. Employers must not publish discriminatory, deceptive, unlawful, or misleading opportunities, request prohibited payments from candidates, or misuse candidate information.\n\n4. Verification\nAliverBiopharm may review organization records, candidate credentials, supporting documents, and opportunity details. Verification describes the checks completed by the platform at the time of review; it is not a guarantee of identity, professional competence, legal compliance, document authenticity beyond the checks performed, or future conduct.\n\n5. Opportunity moderation\nOpportunities may be reviewed, rejected, paused, removed, or closed. Publication is subject to employer verification, policy acknowledgement, and moderation. Employers remain responsible for the accuracy and legality of their opportunities and hiring processes.\n\n6. Compensation policy\nThe platform may publish versioned compensation benchmarks. The current platform benchmark of UGX 500,000 per month applies as a starting benchmark for full-time certificate-level employment only. It is not a universal salary, salary ceiling, qualification-only pay rule, or representation of statutory minimum wage. Actual compensation should reflect relevant experience, professional qualifications and licences, competence, responsibilities, specialisation, and skills. Part-time, internship, contract, volunteer, hourly, and other arrangements must be evaluated under their applicable terms. A displayed range or compatibility result is not an offer or agreement.\n\n7. Matching\nCompatibility results are decision-support indicators generated from structured requirements and candidate preferences. They do not guarantee qualification, selection, interview, offer, or employment. Employers remain responsible for fair and lawful selection decisions. Candidates remain responsible for evaluating opportunities and offers.\n\n8. Introductions and consent\nA match or employer interest does not authorize disclosure of a candidate's identity or confidential information. A professional introduction occurs only after the candidate gives explicit consent to the specific request. Consent may be declined. CVs and confidential documents are not automatically shared by a match or introduction request.\n\n9. Privacy and information use\nInformation is processed to operate candidate profiles, verify records, manage opportunities, calculate compatibility, administer introductions, protect the service, and meet legal obligations. Private salary expectations and confidential documents are not disclosed to employers before the relevant permission is granted. Access is limited by role and recorded where applicable. Users should not upload information they are not authorized to share.\n\n10. Prohibited conduct\nUsers must not impersonate another person or organization, falsify qualifications, misuse personal information, circumvent consent controls, scrape or redistribute restricted information, harass other users, submit fraudulent opportunities, or use the service for unlawful discrimination or deception.\n\n11. Reports and disputes\nUsers should report suspicious organizations, misleading opportunities, document concerns, privacy incidents, or inappropriate conduct through the platform's designated support channels. AliverBiopharm may investigate, restrict access, preserve relevant records, or refer matters to appropriate authorities where required.\n\n12. No employment guarantee\nThe platform does not promise that a candidate will receive an interview, offer, placement, salary, or continuing employment. Employers and candidates independently decide whether to proceed and must document any employment agreement directly between themselves.\n\n13. Suspension and termination\nAliverBiopharm may restrict, suspend, or terminate access where information is false, consent is abused, a user violates these terms, or continued access creates a security, legal, or safety risk. Users may stop using the service and request account or data actions through the platform's applicable privacy process.\n\n14. Changes\nTerms may be updated through versioned publications. Users may be required to review and accept a new version before continuing with affected Career Hub functions.\n\nThis draft is not active until approved and published by an authorized AliverBiopharm administrator. Legal review is required before activation.",'draft')
on conflict(policy_key,version) do nothing;

insert into public.career_hub_faq_versions(version,status,effective_from)
values(1,'active',now())
on conflict(version) do nothing;

insert into public.career_hub_faq_items(faq_version_id,category,question,answer,display_order)
select v.id,x.category,x.question,x.answer,x.display_order
from public.career_hub_faq_versions v
cross join (values
('Candidates','Who can create a Career Hub profile?','Professionals with relevant scientific, pharmaceutical, laboratory, biomedical, public-health, environmental, agricultural, biotechnology, or science-education qualifications and experience may create a profile. Eligibility for a particular role depends on its requirements.',1),
('Candidates','Do I need to pay to create a candidate profile?','Candidate profile creation and compatibility review are separate from any employment agreement. Any future paid service must be clearly disclosed before you choose to purchase it.',2),
('Employers','Who can register as an employer?','Organizations with a legitimate need to recruit scientific or science-related professionals may register. The organization must provide accurate legal and contact information and complete verification before publishing opportunities.',3),
('Employers','Why must an employer be verified?','Verification helps the platform review organization identity and supporting records. Verification is not a guarantee of an employer’s future conduct or of any vacancy.',4),
('Matching','How are candidates matched to opportunities?','The backend evaluates mandatory qualifications and professional credentials first, then considers experience, specialisation, skills, location, work arrangement, employment type, availability, and compensation compatibility.',5),
('Matching','Does a match guarantee an interview or job?','No. Compatibility is a decision-support indicator. Employers make their own lawful hiring decisions and candidates decide whether to proceed.',6),
('Compensation','How is salary compatibility calculated?','The platform compares compensation ranges only after normalizing payment periods, currency where an approved exchange rate is available, and gross or net basis. If values cannot be compared reliably, the result is not treated as a strong match.',7),
('Compensation','What does the UGX 500,000 benchmark mean?','It is the platform starting benchmark for full-time certificate-level employment per month. It is not a universal salary, a salary ceiling, or a statement of statutory minimum wage. Experience, licences, competence, responsibilities, specialisation, and skills also matter.',8),
('Privacy','Can employers see my salary expectations or CV before I agree?','No. Private salary expectations are used for backend compatibility assessment and are not disclosed as exact figures. A match does not authorize sharing your identity or confidential documents. An introduction requires your explicit consent.',9),
('Introductions','What happens when an employer requests an introduction?','You receive a request describing the opportunity. Your profile is shared for that introduction only after you explicitly approve it. You may decline without being required to explain.',10),
('Documents','Are uploaded documents public?','No. Career Hub documents are stored in a private bucket and accessed through short-lived signed links after authorization. File type and size are checked by the backend.',11),
('Support','How do I report a suspicious employer or opportunity?','Use the Career Hub reporting or support channel and provide the organization or opportunity reference plus a concise description of the concern. Do not send sensitive documents through public comments.',12)
) as x(category,question,answer,display_order)
where v.version=1
on conflict do nothing;

create or replace function public.get_career_hub_public_information()
returns jsonb
language plpgsql
security invoker
set search_path = public,pg_temp
as $function$
declare
  v_terms jsonb;
  v_faqs jsonb;
begin
  select jsonb_build_object('id',id,'version',version,'title',title,'policy_text',policy_text,'effective_from',effective_from)
  into v_terms
  from public.career_hub_service_policies
  where policy_key='career_hub_terms' and status='active'
    and effective_from<=now() and (effective_until is null or effective_until>now())
  order by version desc limit 1;

  select jsonb_build_object('version',v.version,'items',coalesce(jsonb_agg(jsonb_build_object(
    'id',i.id,'category',i.category,'question',i.question,'answer',i.answer,'display_order',i.display_order
  ) order by i.display_order),'[]'::jsonb))
  into v_faqs
  from public.career_hub_faq_versions v
  left join public.career_hub_faq_items i on i.faq_version_id=v.id and i.is_active=true
  where v.status='active' and v.effective_from<=now()
    and (v.effective_until is null or v.effective_until>now())
  group by v.id;

  return jsonb_build_object('terms',v_terms,'faqs',coalesce(v_faqs,jsonb_build_object('version',null,'items','[]'::jsonb)));
end;
$function$;

create or replace function public.accept_career_hub_service_terms(p_user_id uuid,p_policy_id uuid,p_employer_id uuid default null)
returns jsonb
language plpgsql
security invoker
set search_path = public,pg_temp
as $function$
declare
  v_policy public.career_hub_service_policies%rowtype;
  v_role text;
begin
  select * into v_policy from public.career_hub_service_policies
  where id=p_policy_id and policy_key='career_hub_terms' and status='active'
    and effective_from<=now() and (effective_until is null or effective_until>now());
  if not found then raise exception 'Current Career Hub terms are not available' using errcode='22023'; end if;

  if p_employer_id is not null then
    select member_role into v_role from public.career_hub_employer_members
    where employer_id=p_employer_id and user_id=p_user_id and membership_status='active';
    if coalesce(v_role,'') not in ('owner','administrator','recruiter') then
      raise exception 'Employer terms acceptance permission is required' using errcode='42501';
    end if;
  end if;

  insert into public.career_hub_policy_acceptances(user_id,policy_id,employer_id)
  values(p_user_id,p_policy_id,p_employer_id)
  on conflict do nothing;

  return jsonb_build_object('success',true,'policy_id',p_policy_id,'version',v_policy.version,'accepted_at',now());
end;
$function$;

create or replace function public.save_career_hub_service_policy(
  p_actor_id uuid,p_policy_id uuid,p_title text,p_policy_text text
)
returns jsonb
language plpgsql
security invoker
set search_path = public,pg_temp
as $function$
declare
  v_allowed boolean;
  v_id uuid;
  v_version integer;
begin
  select exists(select 1 from public.admin_master a
    where a.admin_id=p_actor_id and a.is_active=true and coalesce(a.is_locked,false)=false
      and (a.admin_role='super_admin' or coalesce(a.permissions,'{}'::jsonb) @> '{"can_manage_career_hub":true}'::jsonb))
  into v_allowed;
  if not v_allowed then raise exception 'Career Hub administration permission is required' using errcode='42501'; end if;
  if char_length(btrim(p_title)) not between 8 and 200 or char_length(btrim(p_policy_text)) not between 200 and 30000 then
    raise exception 'Policy content is invalid' using errcode='22023';
  end if;

  if p_policy_id is null then
    select coalesce(max(version),0)+1 into v_version from public.career_hub_service_policies where policy_key='career_hub_terms';
    insert into public.career_hub_service_policies(policy_key,version,title,policy_text,status,created_by)
    values('career_hub_terms',v_version,btrim(p_title),btrim(p_policy_text),'draft',p_actor_id)
    returning id into v_id;
  else
    update public.career_hub_service_policies
    set title=btrim(p_title),policy_text=btrim(p_policy_text),updated_at=now()
    where id=p_policy_id and status='draft'
    returning id into v_id;
    if v_id is null then raise exception 'Only draft policy versions can be edited' using errcode='42501'; end if;
  end if;

  return jsonb_build_object('success',true,'policy_id',v_id);
end;
$function$;

create or replace function public.activate_career_hub_service_policy(p_actor_id uuid,p_policy_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public,pg_temp
as $function$
declare
  v_allowed boolean;
  v_policy public.career_hub_service_policies%rowtype;
begin
  select exists(select 1 from public.admin_master a
    where a.admin_id=p_actor_id and a.is_active=true and coalesce(a.is_locked,false)=false
      and (a.admin_role='super_admin' or coalesce(a.permissions,'{}'::jsonb) @> '{"can_manage_career_hub":true}'::jsonb))
  into v_allowed;
  if not v_allowed then raise exception 'Career Hub administration permission is required' using errcode='42501'; end if;
  select * into v_policy from public.career_hub_service_policies where id=p_policy_id and status='draft' for update;
  if not found then raise exception 'Draft policy not found' using errcode='P0002'; end if;

  update public.career_hub_service_policies
  set status='retired',effective_until=now(),updated_at=now()
  where policy_key=v_policy.policy_key and status='active';

  update public.career_hub_service_policies
  set status='active',effective_from=now(),effective_until=null,approved_by=p_actor_id,approved_at=now(),updated_at=now()
  where id=p_policy_id;

  return jsonb_build_object('success',true,'policy_id',p_policy_id,'version',v_policy.version,'status','active');
end;
$function$;

revoke all on function public.get_career_hub_public_information(),
  public.accept_career_hub_service_terms(uuid,uuid,uuid),
  public.save_career_hub_service_policy(uuid,uuid,text,text),
  public.activate_career_hub_service_policy(uuid,uuid)
from public,anon,authenticated,authenticator;

grant execute on function public.get_career_hub_public_information(),
  public.accept_career_hub_service_terms(uuid,uuid,uuid),
  public.save_career_hub_service_policy(uuid,uuid,text,text),
  public.activate_career_hub_service_policy(uuid,uuid)
to service_role;

commit;