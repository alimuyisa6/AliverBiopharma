begin;

create table if not exists public.career_hub_countries (
  code char(2) primary key,
  name text not null unique,
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint career_hub_country_code check(code ~ '^[A-Z]{2}$'),
  constraint career_hub_country_name check(char_length(btrim(name)) between 2 and 100)
);

alter table public.career_hub_countries enable row level security;
create policy career_hub_service_role_access on public.career_hub_countries for all to service_role using(true) with check(true);
grant all on public.career_hub_countries to service_role;
revoke all on public.career_hub_countries from public,anon,authenticated;

insert into public.career_hub_countries(code,name,display_order) values
('UG','Uganda',1),('KE','Kenya',2),('TZ','Tanzania',3),('RW','Rwanda',4),
('BI','Burundi',5),('SS','South Sudan',6),('CD','Democratic Republic of the Congo',7),
('ET','Ethiopia',8),('ZA','South Africa',9),('NG','Nigeria',10),('GH','Ghana',11),
('US','United States',12),('GB','United Kingdom',13),('IN','India',14),('AE','United Arab Emirates',15)
on conflict(code) do nothing;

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