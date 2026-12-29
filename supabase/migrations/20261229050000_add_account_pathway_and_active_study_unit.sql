alter table public.user_profiles
  add column if not exists account_pathway text,
  add column if not exists active_study_unit_id uuid;

update public.user_profiles up
set account_pathway = case
  when up.role = 'teacher' then 'teach'
  else coalesce(
    (
      select al.metadata ->> 'journey'
      from public.audit_log al
      where al.actor_id = up.user_id
        and al.action = 'service_account_created'
        and al.metadata ->> 'journey' in ('candidate', 'employer', 'advertiser', 'tutor')
      order by al.created_at desc
      limit 1
    ),
    case
      when exists (select 1 from public.career_hub_candidate_profiles cp where cp.user_id = up.user_id) then 'candidate'
      when exists (select 1 from public.career_hub_employer_members em where em.user_id = up.user_id) then 'employer'
      when exists (select 1 from public.tutor_profiles tp where tp.user_id = up.user_id) then 'tutor'
      when exists (select 1 from public.ad_advertisers aa where aa.created_by = up.user_id) then 'advertiser'
      else 'learn'
    end
  )
end
where up.account_pathway is null;

alter table public.user_profiles
  alter column account_pathway set default 'learn',
  alter column account_pathway set not null;

alter table public.user_profiles
  add constraint user_profiles_account_pathway_check
  check (account_pathway in ('learn', 'teach', 'candidate', 'employer', 'advertiser', 'tutor'));

create index if not exists user_profiles_account_pathway_idx
  on public.user_profiles (account_pathway, role);

alter table public.user_profiles
  add constraint user_profiles_active_study_unit_id_fkey
  foreign key (active_study_unit_id)
  references public.curriculum_units(id)
  on delete set null;
