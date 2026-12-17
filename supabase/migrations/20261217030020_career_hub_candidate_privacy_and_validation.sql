begin;

create table public.career_hub_consent_policies (
  policy_key text primary key,
  version integer not null,
  title text not null,
  policy_text text not null,
  is_active boolean not null default true,
  effective_from timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint career_hub_consent_policy_version check (version > 0)
);

create table public.career_hub_candidate_consent_events (
  id uuid primary key default gen_random_uuid(),
  candidate_user_id uuid not null references public.career_hub_candidate_profiles(user_id) on delete cascade,
  consent_key text not null references public.career_hub_consent_policies(policy_key) on delete restrict,
  policy_version integer not null,
  granted boolean not null,
  created_at timestamptz not null default now()
);

create index career_hub_candidate_consent_events_user_idx
  on public.career_hub_candidate_consent_events(candidate_user_id, created_at desc);

alter table public.career_hub_consent_policies enable row level security;
alter table public.career_hub_candidate_consent_events enable row level security;

revoke all on public.career_hub_consent_policies,
  public.career_hub_candidate_consent_events
from public, anon, authenticated, authenticator;

grant all on public.career_hub_consent_policies,
  public.career_hub_candidate_consent_events
to service_role;

insert into public.career_hub_consent_policies(policy_key,version,title,policy_text)
values
  ('candidate_match_processing',1,'Career Hub matching and profile processing','I consent to AliverBiopharm processing my Career Hub profile and preferences to assess eligibility and compatibility for relevant opportunities.'),
  ('candidate_employer_discovery',1,'Employer discovery','I consent to my eligible professional profile being discoverable by verified Career Hub employers. My private contact details and exact compensation expectations remain confidential.'),
  ('candidate_introduction_requests',1,'Introduction requests','I consent to verified employers requesting an introduction. A request does not disclose my identity or contact details until I separately approve the introduction.')
on conflict (policy_key) do nothing;

create or replace function public.record_career_hub_candidate_consents()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_policy record;
  v_old boolean;
  v_new boolean;
begin
  for v_policy in
    select policy_key, version
    from public.career_hub_consent_policies
    where is_active
  loop
    if v_policy.policy_key = 'candidate_match_processing' then
      v_new := new.allow_match_processing;
      v_old := case when tg_op = 'INSERT' then false else old.allow_match_processing end;
    elsif v_policy.policy_key = 'candidate_employer_discovery' then
      v_new := new.allow_employer_discovery;
      v_old := case when tg_op = 'INSERT' then false else old.allow_employer_discovery end;
    elsif v_policy.policy_key = 'candidate_introduction_requests' then
      v_new := new.allow_introduction_requests;
      v_old := case when tg_op = 'INSERT' then false else old.allow_introduction_requests end;
    else
      continue;
    end if;

    if v_new is distinct from v_old then
      insert into public.career_hub_candidate_consent_events(
        candidate_user_id, consent_key, policy_version, granted
      ) values (
        new.user_id, v_policy.policy_key, v_policy.version, v_new
      );
    end if;
  end loop;

  return new;
end;
$function$;

create trigger career_hub_candidate_consent_audit
after insert or update of allow_match_processing, allow_employer_discovery, allow_introduction_requests
on public.career_hub_candidate_profiles
for each row execute function public.record_career_hub_candidate_consents();

alter table public.career_hub_candidate_profiles
  add constraint career_hub_candidate_discovery_requires_processing
  check (not allow_employer_discovery or (allow_match_processing and profile_visibility = 'discoverable')),
  add constraint career_hub_candidate_intro_requires_discovery
  check (not allow_introduction_requests or allow_employer_discovery);

alter table public.career_hub_specialisations
  add constraint career_hub_specialisations_discipline_id_unique unique (discipline_id, id);

alter table public.career_hub_candidate_disciplines
  drop constraint career_hub_candidate_disciplines_specialisation_id_fkey,
  add constraint career_hub_candidate_discipline_specialisation_pair_fk
  foreign key (discipline_id, specialisation_id)
  references public.career_hub_specialisations(discipline_id, id)
  on delete restrict;

create or replace function public.get_career_hub_candidate_profile(p_user_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $function$
  select jsonb_build_object(
    'profile', (select to_jsonb(p) from public.career_hub_candidate_profiles p where p.user_id = p_user_id),
    'disciplines', coalesce((select jsonb_agg(to_jsonb(d) order by d.is_primary desc, d.created_at) from public.career_hub_candidate_disciplines d where d.candidate_user_id = p_user_id), '[]'::jsonb),
    'qualifications', coalesce((select jsonb_agg(to_jsonb(q) order by q.created_at desc) from public.career_hub_candidate_qualifications q where q.candidate_user_id = p_user_id), '[]'::jsonb),
    'credentials', coalesce((select jsonb_agg(to_jsonb(c) order by c.created_at desc) from public.career_hub_candidate_credentials c where c.candidate_user_id = p_user_id), '[]'::jsonb),
    'experience', coalesce((select jsonb_agg(to_jsonb(e) order by e.start_date desc) from public.career_hub_candidate_experience e where e.candidate_user_id = p_user_id), '[]'::jsonb),
    'skills', coalesce((select jsonb_agg(to_jsonb(s) order by s.created_at desc) from public.career_hub_candidate_skills s where s.candidate_user_id = p_user_id), '[]'::jsonb),
    'preferences', (select to_jsonb(p) from public.career_hub_candidate_preferences p where p.candidate_user_id = p_user_id),
    'employment_types', coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'code',e.code,'name',e.name) order by e.display_order) from public.career_hub_candidate_employment_types x join public.career_hub_employment_types e on e.id=x.employment_type_id where x.candidate_user_id=p_user_id), '[]'::jsonb),
    'work_arrangements', coalesce((select jsonb_agg(jsonb_build_object('id',w.id,'code',w.code,'name',w.name) order by w.display_order) from public.career_hub_candidate_work_arrangements x join public.career_hub_work_arrangements w on w.id=x.work_arrangement_id where x.candidate_user_id=p_user_id), '[]'::jsonb),
    'compensation', (select jsonb_build_object('minimum_acceptable',c.minimum_acceptable,'preferred_amount',c.preferred_amount,'maximum_expected',c.maximum_expected,'currency_code',c.currency_code,'compensation_period_id',c.compensation_period_id,'pay_basis',c.pay_basis,'is_negotiable',c.is_negotiable,'benefits_flexible',c.benefits_flexible) from public.career_hub_candidate_compensation c where c.candidate_user_id=p_user_id),
    'consents', coalesce((select jsonb_agg(jsonb_build_object('consent_key',p.policy_key,'version',p.version,'title',p.title,'policy_text',p.policy_text,'granted',case p.policy_key when 'candidate_match_processing' then cp.allow_match_processing when 'candidate_employer_discovery' then cp.allow_employer_discovery when 'candidate_introduction_requests' then cp.allow_introduction_requests else false end) order by p.policy_key) from public.career_hub_consent_policies p cross join public.career_hub_candidate_profiles cp where cp.user_id=p_user_id and p.is_active), '[]'::jsonb)
  );
$function$;

revoke all on function public.record_career_hub_candidate_consents() from public, anon, authenticated, authenticator;
revoke all on function public.get_career_hub_candidate_profile(uuid) from public, anon, authenticated, authenticator;
grant execute on function public.get_career_hub_candidate_profile(uuid) to service_role;

commit;