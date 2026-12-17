begin;

CREATE OR REPLACE FUNCTION public.get_career_hub_candidate_profile(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY INVOKER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
    'terms_accepted', exists(
      select 1
      from public.career_hub_service_policies p
      join public.career_hub_policy_acceptances a on a.policy_id=p.id
      where p.policy_key='career_hub_terms' and p.status='active'
        and p.effective_from<=now() and (p.effective_until is null or p.effective_until>now())
        and a.user_id=p_user_id and a.employer_id is null
    ),
    'consents', coalesce((select jsonb_agg(jsonb_build_object('consent_key',p.policy_key,'version',p.version,'title',p.title,'policy_text',p.policy_text,'granted',case p.policy_key when 'candidate_match_processing' then cp.allow_match_processing when 'candidate_employer_discovery' then cp.allow_employer_discovery when 'candidate_introduction_requests' then cp.allow_introduction_requests else false end) order by p.policy_key) from public.career_hub_consent_policies p cross join public.career_hub_candidate_profiles cp where cp.user_id=p_user_id and p.is_active), '[]'::jsonb)
  );
$function$;

revoke all on function public.get_career_hub_candidate_profile(uuid) from public,anon,authenticated,authenticator;
grant execute on function public.get_career_hub_candidate_profile(uuid) to service_role;
commit;