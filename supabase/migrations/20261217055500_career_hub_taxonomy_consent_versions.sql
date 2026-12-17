begin;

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
        and (p.effective_until is null or p.effective_until>now())
    ), '[]'::jsonb)
  );
$function$;

revoke all on function public.get_career_hub_taxonomy() from public,anon,authenticated,authenticator;
grant execute on function public.get_career_hub_taxonomy() to service_role;
commit;