begin;

create index if not exists career_hub_candidate_compensation_period_fk_idx
  on public.career_hub_candidate_compensation(compensation_period_id);
create index if not exists career_hub_candidate_consent_events_policy_fk_idx
  on public.career_hub_candidate_consent_events(consent_key);
create index if not exists career_hub_candidate_credentials_owner_fk_idx
  on public.career_hub_candidate_credentials(candidate_user_id);
create index if not exists career_hub_candidate_credentials_verified_by_fk_idx
  on public.career_hub_candidate_credentials(verified_by);
create index if not exists career_hub_candidate_experience_employment_type_fk_idx
  on public.career_hub_candidate_experience(employment_type_id);
create index if not exists career_hub_candidate_profiles_reviewed_by_fk_idx
  on public.career_hub_candidate_profiles(reviewed_by);
create index if not exists career_hub_candidate_qualifications_owner_fk_idx
  on public.career_hub_candidate_qualifications(candidate_user_id);
create index if not exists career_hub_candidate_qualifications_verified_by_fk_idx
  on public.career_hub_candidate_qualifications(verified_by);

do $block$
declare
  v_table record;
  v_policy_name text := 'career_hub_service_role_access';
begin
  for v_table in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'r'
      and c.relname like 'career_hub_%'
      and c.relrowsecurity
  loop
    if not exists (
      select 1
      from pg_policies p
      where p.schemaname = 'public'
        and p.tablename = v_table.relname
        and p.policyname = v_policy_name
    ) then
      execute format(
        'create policy %I on public.%I for all to service_role using (true) with check (true)',
        v_policy_name,
        v_table.relname
      );
    end if;
  end loop;
end;
$block$;

commit;