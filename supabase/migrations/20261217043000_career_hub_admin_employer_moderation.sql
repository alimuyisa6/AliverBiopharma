begin;

create table if not exists public.career_hub_employer_status_events (
  id uuid primary key default gen_random_uuid(),
  employer_id uuid not null references public.career_hub_employers(id) on delete cascade,
  actor_admin_id uuid references public.admin_master(admin_id) on delete set null,
  previous_status text,
  next_status text not null,
  reason text,
  created_at timestamptz not null default now()
);

create index if not exists career_hub_employer_status_events_employer_idx
on public.career_hub_employer_status_events(employer_id,created_at desc);

alter table public.career_hub_employer_status_events enable row level security;
create policy career_hub_service_role_access on public.career_hub_employer_status_events for all to service_role using (true) with check (true);
grant all on public.career_hub_employer_status_events to service_role;
revoke all on public.career_hub_employer_status_events from public,anon,authenticated;

create or replace function public.get_career_hub_employer_review_queue(p_actor_id uuid,p_status text default 'pending_review',p_limit integer default 50)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $function$
declare
  v_allowed boolean;
  v_rows jsonb;
  v_count integer;
begin
  select exists(
    select 1 from public.admin_master a
    where a.admin_id=p_actor_id and a.is_active=true and coalesce(a.is_locked,false)=false
      and (a.admin_role='super_admin' or coalesce(a.permissions,'{}'::jsonb) @> '{"can_manage_career_hub":true}'::jsonb)
  ) into v_allowed;
  if not v_allowed then raise exception 'Career Hub review permission is required' using errcode='42501'; end if;
  if p_status not in ('pending_review','under_review') then raise exception 'Invalid employer review filter' using errcode='22023'; end if;

  select count(*) into v_count from public.career_hub_employers e where e.verification_status=p_status;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',e.id,'legal_name',e.legal_name,'display_name',e.display_name,
    'registration_number',e.registration_number,'organization_type',e.organization_type,
    'country_code',e.country_code,'region',e.region,'city',e.city,
    'website_url',e.website_url,'description',e.description,
    'contact_email',e.contact_email,'contact_phone',e.contact_phone,
    'verification_status',e.verification_status,'created_at',e.created_at,
    'documents',coalesce((select jsonb_agg(jsonb_build_object(
      'id',d.id,'document_type',d.document_type,'status',d.status,
      'original_filename',d.original_filename,'mime_type',d.mime_type,'byte_size',d.byte_size,
      'created_at',d.created_at
    ) order by d.created_at desc) from public.career_hub_employer_verification_documents d
      where d.employer_id=e.id and d.status<>'deleted'),'[]'::jsonb)
  ) order by e.created_at),'[]'::jsonb)
  into v_rows
  from (
    select * from public.career_hub_employers
    where verification_status=p_status
    order by created_at
    limit least(greatest(coalesce(p_limit,50),1),100)
  ) e;
  return jsonb_build_object('employers',v_rows,'count',v_count,'status',p_status);
end;
$function$;

create or replace function public.review_career_hub_employer(
  p_actor_id uuid,p_employer_id uuid,p_next_status text,p_reason text default null
)
returns jsonb
language plpgsql
security invoker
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
  if p_next_status='verified' and not exists(
    select 1 from public.career_hub_employer_verification_documents
    where employer_id=p_employer_id and status='approved'
  ) then
    raise exception 'At least one verification document must be approved' using errcode='22023';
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

create or replace function public.get_career_hub_opportunity_review_queue(p_actor_id uuid,p_limit integer default 50)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $function$
declare
  v_allowed boolean;
  v_rows jsonb;
  v_count integer;
begin
  select exists(
    select 1 from public.admin_master a
    where a.admin_id=p_actor_id and a.is_active=true and coalesce(a.is_locked,false)=false
      and (a.admin_role='super_admin' or coalesce(a.permissions,'{}'::jsonb) @> '{"can_manage_career_hub":true}'::jsonb)
  ) into v_allowed;
  if not v_allowed then raise exception 'Career Hub review permission is required' using errcode='42501'; end if;

  select count(*) into v_count from public.career_hub_opportunities where status='pending_review';
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',o.id,'employer_id',o.employer_id,'employer_name',e.display_name,
    'title',o.title,'summary',o.summary,'responsibilities',o.responsibilities,
    'discipline_id',o.discipline_id,'specialisation_id',o.specialisation_id,
    'employment_type_id',o.employment_type_id,'work_arrangement_id',o.work_arrangement_id,
    'country_code',o.country_code,'region',o.region,'city',o.city,
    'minimum_experience_years',o.minimum_experience_years,
    'minimum_qualification_level_id',o.minimum_qualification_level_id,
    'application_deadline',o.application_deadline,'created_at',o.created_at,
    'compensation',(
      select jsonb_build_object('minimum_amount',c.minimum_amount,'maximum_amount',c.maximum_amount,
        'currency_code',c.currency_code,'compensation_period_id',c.compensation_period_id,
        'pay_basis',c.pay_basis,'amount_basis',c.amount_basis,'is_negotiable',c.is_negotiable,
        'policy_id',c.policy_id,'policy_acknowledged_at',c.policy_acknowledged_at)
      from public.career_hub_opportunity_compensation c where c.opportunity_id=o.id
    ),
    'qualifications',coalesce((select jsonb_agg(jsonb_build_object('qualification_id',q.qualification_id,'is_mandatory',q.is_mandatory,'minimum_level_id',q.minimum_level_id)) from public.career_hub_opportunity_qualifications q where q.opportunity_id=o.id),'[]'::jsonb),
    'credentials',coalesce((select jsonb_agg(jsonb_build_object('credential_id',c.credential_id,'is_mandatory',c.is_mandatory)) from public.career_hub_opportunity_credentials c where c.opportunity_id=o.id),'[]'::jsonb),
    'skills',coalesce((select jsonb_agg(jsonb_build_object('skill_id',s.skill_id,'is_mandatory',s.is_mandatory,'minimum_proficiency',s.minimum_proficiency)) from public.career_hub_opportunity_skills s where s.opportunity_id=o.id),'[]'::jsonb)
  ) order by o.created_at),'[]'::jsonb)
  into v_rows
  from (
    select * from public.career_hub_opportunities
    where status='pending_review'
    order by created_at
    limit least(greatest(coalesce(p_limit,50),1),100)
  ) o
  join public.career_hub_employers e on e.id=o.employer_id;

  return jsonb_build_object('opportunities',v_rows,'count',v_count);
end;
$function$;

create or replace function public.review_career_hub_opportunity(
  p_actor_id uuid,p_opportunity_id uuid,p_next_status text,p_reason text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $function$
declare
  v_allowed boolean;
  v_opportunity public.career_hub_opportunities%rowtype;
  v_employer public.career_hub_employers%rowtype;
  v_policy public.career_hub_compensation_policies%rowtype;
begin
  select exists(
    select 1 from public.admin_master a
    where a.admin_id=p_actor_id and a.is_active=true and coalesce(a.is_locked,false)=false
      and (a.admin_role='super_admin' or coalesce(a.permissions,'{}'::jsonb) @> '{"can_manage_career_hub":true}'::jsonb)
  ) into v_allowed;
  if not v_allowed then raise exception 'Career Hub review permission is required' using errcode='42501'; end if;
  if p_next_status not in ('published','rejected') then raise exception 'Invalid opportunity review transition' using errcode='22023'; end if;
  if p_reason is not null and char_length(btrim(p_reason))>2000 then raise exception 'Review reason is too long' using errcode='22023'; end if;

  select * into v_opportunity from public.career_hub_opportunities where id=p_opportunity_id for update;
  if not found then raise exception 'Opportunity not found' using errcode='P0002'; end if;
  if v_opportunity.status<>'pending_review' then raise exception 'Opportunity is not awaiting moderation' using errcode='22023'; end if;

  if p_next_status='published' then
    select * into v_employer from public.career_hub_employers where id=v_opportunity.employer_id;
    if v_employer.verification_status<>'verified' then raise exception 'Employer verification is required' using errcode='42501'; end if;
    select p.* into v_policy
    from public.career_hub_opportunity_compensation c
    join public.career_hub_compensation_policies p on p.id=c.policy_id
    where c.opportunity_id=p_opportunity_id
      and p.status='active'
      and p.effective_from<=now()
      and (p.effective_until is null or p.effective_until>now());
    if not found then raise exception 'An active compensation policy is required' using errcode='22023'; end if;
    if v_opportunity.application_deadline is not null and v_opportunity.application_deadline<=current_date then
      raise exception 'Application deadline has passed' using errcode='22023';
    end if;
  end if;

  update public.career_hub_opportunities
  set status=p_next_status,
      moderation_reason=nullif(btrim(p_reason),''),
      moderated_by=p_actor_id,
      moderated_at=now(),
      published_at=case when p_next_status='published' then now() else null end,
      updated_at=now()
  where id=p_opportunity_id;

  insert into public.career_hub_opportunity_status_events(
    opportunity_id,actor_admin_id,previous_status,next_status,reason
  ) values(p_opportunity_id,p_actor_id,v_opportunity.status,p_next_status,nullif(btrim(p_reason),''));

  return jsonb_build_object('success',true,'opportunity_id',p_opportunity_id,'status',p_next_status);
end;
$function$;

revoke all on function public.get_career_hub_employer_review_queue(uuid,text,integer),
  public.review_career_hub_employer(uuid,uuid,text,text),
  public.get_career_hub_opportunity_review_queue(uuid,integer),
  public.review_career_hub_opportunity(uuid,uuid,text,text)
from public,anon,authenticated,authenticator;

grant execute on function public.get_career_hub_employer_review_queue(uuid,text,integer),
  public.review_career_hub_employer(uuid,uuid,text,text),
  public.get_career_hub_opportunity_review_queue(uuid,integer),
  public.review_career_hub_opportunity(uuid,uuid,text,text)
to service_role;

commit;