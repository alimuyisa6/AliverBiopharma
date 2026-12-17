begin;
create table if not exists public.career_hub_organization_types(code text primary key,name text not null,display_order integer not null default 0,is_active boolean not null default true,created_at timestamptz not null default now());
create table if not exists public.career_hub_pay_bases(code text primary key,name text not null,display_order integer not null default 0,is_active boolean not null default true,created_at timestamptz not null default now());
create table if not exists public.career_hub_compensation_bases(code text primary key,name text not null,display_order integer not null default 0,is_active boolean not null default true,created_at timestamptz not null default now());
create table if not exists public.career_hub_skill_proficiency_levels(code text primary key,name text not null,rank_order integer not null unique,is_active boolean not null default true,created_at timestamptz not null default now());
alter table public.career_hub_organization_types enable row level security;
alter table public.career_hub_pay_bases enable row level security;
alter table public.career_hub_compensation_bases enable row level security;
alter table public.career_hub_skill_proficiency_levels enable row level security;
create policy career_hub_service_role_access on public.career_hub_organization_types for all to service_role using(true) with check(true);
create policy career_hub_service_role_access on public.career_hub_pay_bases for all to service_role using(true) with check(true);
create policy career_hub_service_role_access on public.career_hub_compensation_bases for all to service_role using(true) with check(true);
create policy career_hub_service_role_access on public.career_hub_skill_proficiency_levels for all to service_role using(true) with check(true);
grant all on public.career_hub_organization_types,public.career_hub_pay_bases,public.career_hub_compensation_bases,public.career_hub_skill_proficiency_levels to service_role;
revoke all on public.career_hub_organization_types,public.career_hub_pay_bases,public.career_hub_compensation_bases,public.career_hub_skill_proficiency_levels from public,anon,authenticated;
insert into public.career_hub_organization_types(code,name,display_order) values ('company','Company',1),('hospital','Hospital',2),('laboratory','Laboratory',3),('pharmacy','Pharmacy',4),('research_institution','Research institution',5),('government','Government agency',6),('ngo','Non-governmental organization',7),('education','Education institution',8),('other','Other organization',9) on conflict(code) do nothing;
insert into public.career_hub_pay_bases(code,name,display_order) values ('gross','Gross compensation',1),('net','Net compensation',2) on conflict(code) do nothing;
insert into public.career_hub_compensation_bases(code,name,display_order) values ('salary','Salary',1),('stipend','Stipend',2),('hourly','Hourly rate',3),('daily','Daily rate',4),('weekly','Weekly rate',5),('monthly','Monthly rate',6),('annual','Annual rate',7),('per_project','Per project',8) on conflict(code) do nothing;
insert into public.career_hub_skill_proficiency_levels(code,name,rank_order) values ('beginner','Beginner',1),('intermediate','Intermediate',2),('advanced','Advanced',3),('expert','Expert',4) on conflict(code) do nothing;
CREATE OR REPLACE FUNCTION public.get_career_hub_taxonomy()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select jsonb_build_object(
    'disciplines', coalesce((
      select jsonb_agg(to_jsonb(d) order by d.display_order, d.name)
      from public.career_hub_disciplines d
      where d.is_active = true
    ), '[]'::jsonb),
    'specialisations', coalesce((
      select jsonb_agg(to_jsonb(s) order by s.display_order, s.name)
      from public.career_hub_specialisations s
      join public.career_hub_disciplines d on d.id = s.discipline_id and d.is_active = true
      where s.is_active = true
    ), '[]'::jsonb),
    'qualification_levels', coalesce((
      select jsonb_agg(to_jsonb(q) order by q.rank_order, q.name)
      from public.career_hub_qualification_levels q
      where q.is_active = true
    ), '[]'::jsonb),
    'qualification_categories', coalesce((
      select jsonb_agg(to_jsonb(q) order by q.display_order, q.name)
      from public.career_hub_qualification_categories q
      where q.is_active = true
    ), '[]'::jsonb),
    'qualifications', coalesce((
      select jsonb_agg(to_jsonb(q) order by q.display_order, q.name)
      from public.career_hub_qualifications q
      where q.is_active = true
    ), '[]'::jsonb),
    'professional_credentials', coalesce((
      select jsonb_agg(to_jsonb(c) order by c.display_order, c.name)
      from public.career_hub_professional_credentials c
      where c.is_active = true
    ), '[]'::jsonb),
    'skill_categories', coalesce((
      select jsonb_agg(to_jsonb(c) order by c.display_order, c.name)
      from public.career_hub_skill_categories c
      where c.is_active = true
    ), '[]'::jsonb),
    'skills', coalesce((
      select jsonb_agg(to_jsonb(s) order by s.display_order, s.name)
      from public.career_hub_skills s
      join public.career_hub_skill_categories c on c.id = s.skill_category_id and c.is_active = true
      where s.is_active = true
    ), '[]'::jsonb),
    'employment_types', coalesce((
      select jsonb_agg(to_jsonb(e) order by e.display_order, e.name)
      from public.career_hub_employment_types e
      where e.is_active = true
    ), '[]'::jsonb),
    'work_arrangements', coalesce((
      select jsonb_agg(to_jsonb(w) order by w.display_order, w.name)
      from public.career_hub_work_arrangements w
      where w.is_active = true
    ), '[]'::jsonb),
    'compensation_periods', coalesce((
      select jsonb_agg(to_jsonb(p) order by p.display_order, p.name)
      from public.career_hub_compensation_periods p
      where p.is_active = true
    ), '[]'::jsonb),
    'organization_types', coalesce((select jsonb_agg(to_jsonb(x) order by x.display_order) from public.career_hub_organization_types x where x.is_active=true), '[]'::jsonb),
    'pay_bases', coalesce((select jsonb_agg(to_jsonb(x) order by x.display_order) from public.career_hub_pay_bases x where x.is_active=true), '[]'::jsonb),
    'compensation_bases', coalesce((select jsonb_agg(to_jsonb(x) order by x.display_order) from public.career_hub_compensation_bases x where x.is_active=true), '[]'::jsonb),
    'skill_proficiency_levels', coalesce((select jsonb_agg(to_jsonb(x) order by x.rank_order) from public.career_hub_skill_proficiency_levels x where x.is_active=true), '[]'::jsonb),
    'countries', coalesce((
      select jsonb_agg(to_jsonb(c) order by c.display_order,c.name)
      from public.career_hub_countries c
      where c.is_active=true
    ), '[]'::jsonb),
    'currencies', coalesce((
      select jsonb_agg(to_jsonb(c) order by c.code)
      from public.career_hub_currencies c
      where c.is_active = true
    ), '[]'::jsonb),
    'compensation_policies', coalesce((
      select jsonb_agg(to_jsonb(p) order by p.effective_from desc)
      from public.career_hub_compensation_policies p
      where p.status = 'active'
        and p.effective_from <= now()
        and (p.effective_until is null or p.effective_until > now())
    ), '[]'::jsonb),
    'consent_policies', coalesce((
      select jsonb_agg(to_jsonb(p) order by p.policy_key)
      from public.career_hub_consent_policies p
      where p.is_active=true and p.effective_from<=now()
         
    ), '[]'::jsonb)
  );
$function$;
revoke all on function public.get_career_hub_taxonomy() from public,anon,authenticated,authenticator;
grant execute on function public.get_career_hub_taxonomy() to service_role;
commit;