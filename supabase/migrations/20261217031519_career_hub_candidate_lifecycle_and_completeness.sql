begin;

create table public.career_hub_candidate_completeness_rules (
  criterion_key text primary key,
  label text not null,
  weight smallint not null,
  is_required boolean not null default false,
  is_active boolean not null default true,
  display_order smallint not null,
  constraint career_hub_candidate_completeness_weight check (weight between 0 and 100),
  constraint career_hub_candidate_completeness_label check (char_length(btrim(label)) between 2 and 160)
);

create table public.career_hub_candidate_status_events (
  id uuid primary key default gen_random_uuid(),
  candidate_user_id uuid not null references public.career_hub_candidate_profiles(user_id) on delete cascade,
  previous_status text,
  next_status text not null,
  actor_user_id uuid references auth.users(id) on delete set null,
  actor_type text not null default 'system',
  reason text,
  created_at timestamptz not null default now(),
  constraint career_hub_candidate_status_actor_type check (actor_type in ('candidate','admin','system')),
  constraint career_hub_candidate_status_reason check (reason is null or char_length(reason) <= 2000)
);

create index career_hub_candidate_status_events_user_idx
  on public.career_hub_candidate_status_events(candidate_user_id, created_at desc);

alter table public.career_hub_candidate_completeness_rules enable row level security;
alter table public.career_hub_candidate_status_events enable row level security;

revoke all on public.career_hub_candidate_completeness_rules,
  public.career_hub_candidate_status_events
from public, anon, authenticated, authenticator;

grant all on public.career_hub_candidate_completeness_rules,
  public.career_hub_candidate_status_events
to service_role;

insert into public.career_hub_candidate_completeness_rules
  (criterion_key,label,weight,is_required,display_order)
values
  ('professional_title','Professional title',8,true,10),
  ('professional_summary','Professional summary',8,true,20),
  ('location','Professional location',8,true,30),
  ('discipline','Scientific discipline',14,true,40),
  ('qualification','Academic qualification',14,true,50),
  ('skills','Professional skills',10,true,60),
  ('employment_preferences','Employment preferences',10,true,70),
  ('availability','Availability',5,true,80),
  ('compensation','Compensation expectations',10,false,90),
  ('experience','Work experience',8,false,100),
  ('professional_credentials','Professional credentials',5,false,110)
on conflict (criterion_key) do nothing;

create or replace function public.calculate_career_hub_candidate_completeness(p_user_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $function$
declare
  v_profile public.career_hub_candidate_profiles%rowtype;
  v_score integer := 0;
  v_complete boolean := false;
  v_criteria jsonb := '[]'::jsonb;
  v_missing jsonb := '[]'::jsonb;
begin
  select *
  into v_profile
  from public.career_hub_candidate_profiles
  where user_id = p_user_id;

  if not found then
    select coalesce(jsonb_agg(jsonb_build_object(
      'key',r.criterion_key,
      'label',r.label,
      'weight',r.weight,
      'required',r.is_required,
      'complete',false
    ) order by r.display_order),'[]'::jsonb)
    into v_criteria
    from public.career_hub_candidate_completeness_rules r
    where r.is_active;

    select coalesce(jsonb_agg(r.label order by r.display_order),'[]'::jsonb)
    into v_missing
    from public.career_hub_candidate_completeness_rules r
    where r.is_active and r.is_required;

    return jsonb_build_object(
      'score',0,
      'is_complete',false,
      'criteria',v_criteria,
      'missing_required',v_missing
    );
  end if;

  with evaluated as (
    select
      r.criterion_key,
      r.label,
      r.weight,
      r.is_required,
      r.display_order,
      case r.criterion_key
        when 'professional_title' then coalesce(char_length(btrim(v_profile.professional_title)) >= 2,false)
        when 'professional_summary' then coalesce(char_length(btrim(v_profile.professional_summary)) >= 40,false)
        when 'location' then v_profile.country_code is not null
        when 'discipline' then exists(
          select 1 from public.career_hub_candidate_disciplines d
          where d.candidate_user_id=p_user_id
        )
        when 'qualification' then exists(
          select 1 from public.career_hub_candidate_qualifications q
          where q.candidate_user_id=p_user_id
        )
        when 'skills' then (
          select count(*) >= 3 from public.career_hub_candidate_skills s
          where s.candidate_user_id=p_user_id
        )
        when 'employment_preferences' then (
          exists(select 1 from public.career_hub_candidate_employment_types e where e.candidate_user_id=p_user_id)
          and exists(select 1 from public.career_hub_candidate_work_arrangements w where w.candidate_user_id=p_user_id)
        )
        when 'availability' then exists(
          select 1 from public.career_hub_candidate_preferences p
          where p.candidate_user_id=p_user_id
            and (p.available_from is not null or p.notice_period_days is not null)
        )
        when 'compensation' then exists(
          select 1 from public.career_hub_candidate_compensation c
          where c.candidate_user_id=p_user_id
            and c.minimum_acceptable > 0
            and c.currency_code is not null
            and c.compensation_period_id is not null
        )
        when 'experience' then exists(
          select 1 from public.career_hub_candidate_experience e
          where e.candidate_user_id=p_user_id
        )
        when 'professional_credentials' then exists(
          select 1 from public.career_hub_candidate_credentials c
          where c.candidate_user_id=p_user_id
        )
        else false
      end as is_complete
    from public.career_hub_candidate_completeness_rules r
    where r.is_active
  )
  select
    coalesce(sum(weight) filter(where is_complete),0)::integer,
    coalesce(bool_and(is_complete or not is_required),false),
    coalesce(jsonb_agg(jsonb_build_object(
      'key',criterion_key,
      'label',label,
      'weight',weight,
      'required',is_required,
      'complete',is_complete
    ) order by display_order),'[]'::jsonb),
    coalesce(jsonb_agg(label order by display_order) filter(where is_required and not is_complete),'[]'::jsonb)
  into v_score,v_complete,v_criteria,v_missing
  from evaluated;

  return jsonb_build_object(
    'score',v_score,
    'is_complete',v_complete,
    'criteria',v_criteria,
    'missing_required',v_missing
  );
end;
$function$;

create or replace function public.invalidate_career_hub_candidate_review()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
begin
  if row(
    new.professional_title,
    new.professional_summary,
    new.years_experience,
    new.country_code,
    new.region,
    new.city,
    new.location_visibility,
    new.profile_visibility,
    new.allow_match_processing,
    new.allow_employer_discovery,
    new.allow_introduction_requests
  ) is distinct from row(
    old.professional_title,
    old.professional_summary,
    old.years_experience,
    old.country_code,
    old.region,
    old.city,
    old.location_visibility,
    old.profile_visibility,
    old.allow_match_processing,
    old.allow_employer_discovery,
    old.allow_introduction_requests
  ) and old.profile_status in ('submitted','under_review','verified','needs_changes') then
    new.profile_status := 'draft';
    new.submitted_at := null;
    new.reviewed_at := null;
    new.reviewed_by := null;
    new.review_notes := null;
  end if;

  return new;
end;
$function$;

create trigger career_hub_candidate_profile_review_invalidation
before update on public.career_hub_candidate_profiles
for each row execute function public.invalidate_career_hub_candidate_review();

create or replace function public.invalidate_career_hub_candidate_child_review()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_user_id uuid;
begin
  if tg_op = 'DELETE' then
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

  return case when tg_op='DELETE' then old else new end;
end;
$function$;

create trigger career_hub_candidate_disciplines_review_invalidation
after insert or update or delete on public.career_hub_candidate_disciplines
for each row execute function public.invalidate_career_hub_candidate_child_review();

create trigger career_hub_candidate_qualifications_review_invalidation
after insert or update or delete on public.career_hub_candidate_qualifications
for each row execute function public.invalidate_career_hub_candidate_child_review();

create trigger career_hub_candidate_credentials_review_invalidation
after insert or update or delete on public.career_hub_candidate_credentials
for each row execute function public.invalidate_career_hub_candidate_child_review();

create trigger career_hub_candidate_experience_review_invalidation
after insert or update or delete on public.career_hub_candidate_experience
for each row execute function public.invalidate_career_hub_candidate_child_review();

create trigger career_hub_candidate_skills_review_invalidation
after insert or update or delete on public.career_hub_candidate_skills
for each row execute function public.invalidate_career_hub_candidate_child_review();

create trigger career_hub_candidate_preferences_review_invalidation
after insert or update or delete on public.career_hub_candidate_preferences
for each row execute function public.invalidate_career_hub_candidate_child_review();

create trigger career_hub_candidate_employment_types_review_invalidation
after insert or update or delete on public.career_hub_candidate_employment_types
for each row execute function public.invalidate_career_hub_candidate_child_review();

create trigger career_hub_candidate_work_arrangements_review_invalidation
after insert or update or delete on public.career_hub_candidate_work_arrangements
for each row execute function public.invalidate_career_hub_candidate_child_review();

create trigger career_hub_candidate_compensation_review_invalidation
after insert or update or delete on public.career_hub_candidate_compensation
for each row execute function public.invalidate_career_hub_candidate_child_review();

create or replace function public.record_career_hub_candidate_status_event()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_actor_id uuid;
  v_actor_type text;
  v_reason text;
begin
  if tg_op='INSERT' or new.profile_status is distinct from old.profile_status then
    v_actor_id := nullif(current_setting('app.career_hub_actor_id',true),'')::uuid;
    v_actor_type := coalesce(nullif(current_setting('app.career_hub_actor_type',true),''),'system');
    v_reason := nullif(current_setting('app.career_hub_status_reason',true),'');

    insert into public.career_hub_candidate_status_events(
      candidate_user_id,previous_status,next_status,actor_user_id,actor_type,reason
    ) values (
      new.user_id,
      case when tg_op='INSERT' then null else old.profile_status end,
      new.profile_status,
      v_actor_id,
      v_actor_type,
      v_reason
    );
  end if;

  return new;
end;
$function$;

create trigger career_hub_candidate_status_history
after insert or update of profile_status on public.career_hub_candidate_profiles
for each row execute function public.record_career_hub_candidate_status_event();

create or replace function public.submit_career_hub_candidate_profile(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_profile public.career_hub_candidate_profiles%rowtype;
  v_completeness jsonb;
  v_consent_current boolean;
begin
  select *
  into v_profile
  from public.career_hub_candidate_profiles
  where user_id=p_user_id
  for update;

  if not found then
    raise exception 'Candidate profile does not exist' using errcode='P0002';
  end if;

  if v_profile.profile_status='suspended' then
    raise exception 'This profile cannot be submitted' using errcode='42501';
  end if;

  if v_profile.profile_status in ('submitted','under_review','verified') then
    return jsonb_build_object(
      'success',true,
      'status',v_profile.profile_status,
      'completeness',public.calculate_career_hub_candidate_completeness(p_user_id)
    );
  end if;

  v_completeness := public.calculate_career_hub_candidate_completeness(p_user_id);

  update public.career_hub_candidate_profiles
  set completeness_score=(v_completeness->>'score')::smallint,
      updated_at=now()
  where user_id=p_user_id;

  if not coalesce((v_completeness->>'is_complete')::boolean,false) then
    return jsonb_build_object(
      'success',false,
      'status','draft',
      'completeness',v_completeness
    );
  end if;

  select exists(
    select 1
    from public.career_hub_consent_policies p
    where p.policy_key='candidate_match_processing'
      and p.is_active
      and p.effective_from<=now()
      and exists(
        select 1
        from public.career_hub_candidate_consent_events e
        where e.candidate_user_id=p_user_id
          and e.consent_key=p.policy_key
          and e.policy_version=p.version
          and e.granted=true
          and e.created_at=(
            select max(e2.created_at)
            from public.career_hub_candidate_consent_events e2
            where e2.candidate_user_id=p_user_id
              and e2.consent_key=p.policy_key
          )
      )
  ) into v_consent_current;

  if not v_profile.allow_match_processing or not v_consent_current then
    return jsonb_build_object(
      'success',false,
      'status','draft',
      'reason','current_match_processing_consent_required',
      'completeness',v_completeness
    );
  end if;

  perform set_config('app.career_hub_actor_id',p_user_id::text,true);
  perform set_config('app.career_hub_actor_type','candidate',true);
  perform set_config('app.career_hub_status_reason','Candidate submitted profile for review',true);

  update public.career_hub_candidate_profiles
  set profile_status='submitted',
      submitted_at=now(),
      reviewed_at=null,
      reviewed_by=null,
      review_notes=null,
      completeness_score=(v_completeness->>'score')::smallint,
      updated_at=now()
  where user_id=p_user_id;

  return jsonb_build_object(
    'success',true,
    'status','submitted',
    'completeness',v_completeness
  );
end;
$function$;

create or replace function public.review_career_hub_candidate_profile(
  p_actor_id uuid,
  p_user_id uuid,
  p_next_status text,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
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

  if p_next_status not in ('under_review','verified','needs_changes','suspended') then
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

create or replace function public.get_career_hub_candidate_profile_v2(p_user_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $function$
  select coalesce(public.get_career_hub_candidate_profile(p_user_id),'{}'::jsonb)
    || jsonb_build_object(
      'completeness',public.calculate_career_hub_candidate_completeness(p_user_id),
      'status_history',coalesce((
        select jsonb_agg(jsonb_build_object(
          'previous_status',e.previous_status,
          'next_status',e.next_status,
          'actor_type',e.actor_type,
          'reason',e.reason,
          'created_at',e.created_at
        ) order by e.created_at desc)
        from public.career_hub_candidate_status_events e
        where e.candidate_user_id=p_user_id
      ),'[]'::jsonb)
    );
$function$;

revoke all on function public.calculate_career_hub_candidate_completeness(uuid),
  public.submit_career_hub_candidate_profile(uuid),
  public.review_career_hub_candidate_profile(uuid,uuid,text,text),
  public.get_career_hub_candidate_profile_v2(uuid),
  public.invalidate_career_hub_candidate_review(),
  public.invalidate_career_hub_candidate_child_review(),
  public.record_career_hub_candidate_status_event()
from public, anon, authenticated, authenticator;

grant execute on function public.calculate_career_hub_candidate_completeness(uuid),
  public.submit_career_hub_candidate_profile(uuid),
  public.review_career_hub_candidate_profile(uuid,uuid,text,text),
  public.get_career_hub_candidate_profile_v2(uuid)
to service_role;

commit;