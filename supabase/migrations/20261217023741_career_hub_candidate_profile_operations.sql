begin;

create table public.career_hub_candidate_employment_types (
  candidate_user_id uuid not null references public.career_hub_candidate_profiles(user_id) on delete cascade,
  employment_type_id uuid not null references public.career_hub_employment_types(id) on delete restrict,
  created_at timestamptz not null default now(),
  primary key (candidate_user_id, employment_type_id)
);

create table public.career_hub_candidate_work_arrangements (
  candidate_user_id uuid not null references public.career_hub_candidate_profiles(user_id) on delete cascade,
  work_arrangement_id uuid not null references public.career_hub_work_arrangements(id) on delete restrict,
  created_at timestamptz not null default now(),
  primary key (candidate_user_id, work_arrangement_id)
);

create index career_hub_candidate_employment_type_idx
  on public.career_hub_candidate_employment_types(employment_type_id);
create index career_hub_candidate_work_arrangement_idx
  on public.career_hub_candidate_work_arrangements(work_arrangement_id);

alter table public.career_hub_candidate_preferences
  drop column employment_type_ids,
  drop column work_arrangement_ids;

alter table public.career_hub_candidate_employment_types enable row level security;
alter table public.career_hub_candidate_work_arrangements enable row level security;

revoke all on public.career_hub_candidate_employment_types,
  public.career_hub_candidate_work_arrangements
from public, anon, authenticated, authenticator;

grant all on public.career_hub_candidate_employment_types,
  public.career_hub_candidate_work_arrangements
to service_role;

create or replace function public.save_career_hub_candidate_profile(
  p_user_id uuid,
  p_profile jsonb,
  p_preferences jsonb default null,
  p_compensation jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_key text;
  v_allowed text[] := array[
    'professional_title',
    'professional_summary',
    'years_experience',
    'country_code',
    'region',
    'city',
    'location_visibility',
    'profile_visibility',
    'allow_match_processing',
    'allow_employer_discovery',
    'allow_introduction_requests'
  ];
  v_employment_id uuid;
  v_arrangement_id uuid;
  v_item text;
  v_preferences jsonb;
  v_compensation jsonb;
begin
  if p_user_id is null or jsonb_typeof(coalesce(p_profile, '{}'::jsonb)) <> 'object' then
    raise exception 'Invalid candidate profile payload' using errcode = '22023';
  end if;

  for v_key in select jsonb_object_keys(coalesce(p_profile, '{}'::jsonb))
  loop
    if not (v_key = any(v_allowed)) then
      raise exception 'Unsupported candidate profile field' using errcode = '22023';
    end if;
  end loop;

  if p_profile ? 'years_experience'
    and (jsonb_typeof(p_profile->'years_experience') <> 'number'
      or (p_profile->>'years_experience')::numeric < 0
      or (p_profile->>'years_experience')::numeric > 60) then
    raise exception 'Invalid years of experience' using errcode = '22023';
  end if;

  if p_profile ? 'allow_match_processing'
    and jsonb_typeof(p_profile->'allow_match_processing') <> 'boolean' then
    raise exception 'Invalid match-processing consent' using errcode = '22023';
  end if;

  if p_profile ? 'allow_employer_discovery'
    and jsonb_typeof(p_profile->'allow_employer_discovery') <> 'boolean' then
    raise exception 'Invalid employer-discovery consent' using errcode = '22023';
  end if;

  if p_profile ? 'allow_introduction_requests'
    and jsonb_typeof(p_profile->'allow_introduction_requests') <> 'boolean' then
    raise exception 'Invalid introduction consent' using errcode = '22023';
  end if;

  insert into public.career_hub_candidate_profiles (
    user_id,
    professional_title,
    professional_summary,
    years_experience,
    country_code,
    region,
    city,
    location_visibility,
    profile_visibility,
    allow_match_processing,
    allow_employer_discovery,
    allow_introduction_requests
  )
  values (
    p_user_id,
    nullif(btrim(p_profile->>'professional_title'), ''),
    nullif(btrim(p_profile->>'professional_summary'), ''),
    coalesce((p_profile->>'years_experience')::numeric, 0),
    nullif(upper(p_profile->>'country_code'), ''),
    nullif(btrim(p_profile->>'region'), ''),
    nullif(btrim(p_profile->>'city'), ''),
    coalesce(p_profile->>'location_visibility', 'employers_after_consent'),
    coalesce(p_profile->>'profile_visibility', 'private'),
    coalesce((p_profile->>'allow_match_processing')::boolean, false),
    coalesce((p_profile->>'allow_employer_discovery')::boolean, false),
    coalesce((p_profile->>'allow_introduction_requests')::boolean, false)
  )
  on conflict (user_id) do update set
    professional_title = excluded.professional_title,
    professional_summary = excluded.professional_summary,
    years_experience = excluded.years_experience,
    country_code = excluded.country_code,
    region = excluded.region,
    city = excluded.city,
    location_visibility = excluded.location_visibility,
    profile_visibility = excluded.profile_visibility,
    allow_match_processing = excluded.allow_match_processing,
    allow_employer_discovery = excluded.allow_employer_discovery,
    allow_introduction_requests = excluded.allow_introduction_requests,
    updated_at = now();

  if p_preferences is not null then
    if jsonb_typeof(p_preferences) <> 'object' then
      raise exception 'Invalid candidate preferences' using errcode = '22023';
    end if;

    insert into public.career_hub_candidate_preferences (
      candidate_user_id,
      preferred_country_codes,
      preferred_regions,
      willing_to_relocate,
      available_from,
      notice_period_days,
      preferred_hours_per_week,
      additional_preferences,
      updated_at
    )
    values (
      p_user_id,
      coalesce(array(select upper(x)::char(2) from jsonb_array_elements_text(coalesce(p_preferences->'preferred_country_codes','[]'::jsonb)) x), '{}'),
      coalesce(array(select btrim(x) from jsonb_array_elements_text(coalesce(p_preferences->'preferred_regions','[]'::jsonb)) x), '{}'),
      coalesce((p_preferences->>'willing_to_relocate')::boolean, false),
      nullif(p_preferences->>'available_from','')::date,
      nullif(p_preferences->>'notice_period_days','')::integer,
      nullif(p_preferences->>'preferred_hours_per_week','')::numeric,
      nullif(btrim(p_preferences->>'additional_preferences'),''),
      now()
    )
    on conflict (candidate_user_id) do update set
      preferred_country_codes = excluded.preferred_country_codes,
      preferred_regions = excluded.preferred_regions,
      willing_to_relocate = excluded.willing_to_relocate,
      available_from = excluded.available_from,
      notice_period_days = excluded.notice_period_days,
      preferred_hours_per_week = excluded.preferred_hours_per_week,
      additional_preferences = excluded.additional_preferences,
      updated_at = now();

    if p_preferences ? 'employment_type_ids' then
      if jsonb_typeof(p_preferences->'employment_type_ids') <> 'array' then
        raise exception 'Invalid employment type selections' using errcode = '22023';
      end if;
      delete from public.career_hub_candidate_employment_types where candidate_user_id = p_user_id;
      for v_item in select jsonb_array_elements_text(p_preferences->'employment_type_ids')
      loop
        select id into v_employment_id from public.career_hub_employment_types where id = v_item::uuid and is_active;
        if v_employment_id is null then
          raise exception 'Invalid employment type selection' using errcode = '22023';
        end if;
        insert into public.career_hub_candidate_employment_types(candidate_user_id, employment_type_id)
        values (p_user_id, v_employment_id);
        v_employment_id := null;
      end loop;
    end if;

    if p_preferences ? 'work_arrangement_ids' then
      if jsonb_typeof(p_preferences->'work_arrangement_ids') <> 'array' then
        raise exception 'Invalid work arrangement selections' using errcode = '22023';
      end if;
      delete from public.career_hub_candidate_work_arrangements where candidate_user_id = p_user_id;
      for v_item in select jsonb_array_elements_text(p_preferences->'work_arrangement_ids')
      loop
        select id into v_arrangement_id from public.career_hub_work_arrangements where id = v_item::uuid and is_active;
        if v_arrangement_id is null then
          raise exception 'Invalid work arrangement selection' using errcode = '22023';
        end if;
        insert into public.career_hub_candidate_work_arrangements(candidate_user_id, work_arrangement_id)
        values (p_user_id, v_arrangement_id);
        v_arrangement_id := null;
      end loop;
    end if;
  end if;

  if p_compensation is not null then
    if jsonb_typeof(p_compensation) <> 'object' then
      raise exception 'Invalid compensation expectations' using errcode = '22023';
    end if;

    insert into public.career_hub_candidate_compensation (
      candidate_user_id,
      minimum_acceptable,
      preferred_amount,
      maximum_expected,
      currency_code,
      compensation_period_id,
      pay_basis,
      is_negotiable,
      benefits_flexible,
      visibility,
      updated_at
    )
    values (
      p_user_id,
      (p_compensation->>'minimum_acceptable')::numeric,
      nullif(p_compensation->>'preferred_amount','')::numeric,
      nullif(p_compensation->>'maximum_expected','')::numeric,
      upper(p_compensation->>'currency_code'),
      (p_compensation->>'compensation_period_id')::uuid,
      p_compensation->>'pay_basis',
      coalesce((p_compensation->>'is_negotiable')::boolean, false),
      coalesce((p_compensation->>'benefits_flexible')::boolean, true),
      'private',
      now()
    )
    on conflict (candidate_user_id) do update set
      minimum_acceptable = excluded.minimum_acceptable,
      preferred_amount = excluded.preferred_amount,
      maximum_expected = excluded.maximum_expected,
      currency_code = excluded.currency_code,
      compensation_period_id = excluded.compensation_period_id,
      pay_basis = excluded.pay_basis,
      is_negotiable = excluded.is_negotiable,
      benefits_flexible = excluded.benefits_flexible,
      updated_at = now();
  end if;

  return jsonb_build_object('success', true, 'user_id', p_user_id);
end;
$function$;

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
    'compensation', (select jsonb_build_object('minimum_acceptable',c.minimum_acceptable,'preferred_amount',c.preferred_amount,'maximum_expected',c.maximum_expected,'currency_code',c.currency_code,'compensation_period_id',c.compensation_period_id,'pay_basis',c.pay_basis,'is_negotiable',c.is_negotiable,'benefits_flexible',c.benefits_flexible) from public.career_hub_candidate_compensation c where c.candidate_user_id=p_user_id)
  );
$function$;

revoke all on function public.save_career_hub_candidate_profile(uuid,jsonb,jsonb,jsonb) from public, anon, authenticated, authenticator;
revoke all on function public.get_career_hub_candidate_profile(uuid) from public, anon, authenticated, authenticator;
grant execute on function public.save_career_hub_candidate_profile(uuid,jsonb,jsonb,jsonb) to service_role;
grant execute on function public.get_career_hub_candidate_profile(uuid) to service_role;

commit;