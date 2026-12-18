begin;

create or replace function public.register_career_hub_employer(p_user_id uuid, p_employer jsonb)
returns jsonb
language plpgsql
set search_path = public, pg_temp
as $function$
declare
  v_employer_id uuid;
  v_country_code char(2);
  v_organization_type text;
begin
  if p_user_id is null or jsonb_typeof(p_employer)<>'object' then
    raise exception 'Invalid employer registration' using errcode='22023';
  end if;

  if not (p_employer ?& array['legal_name','display_name','registration_number','organization_type','country_code','contact_email']) then
    raise exception 'Required employer details are missing' using errcode='22023';
  end if;

  if char_length(btrim(p_employer->>'legal_name')) not between 2 and 200
    or char_length(btrim(p_employer->>'display_name')) not between 2 and 160
    or char_length(btrim(p_employer->>'registration_number')) not between 2 and 120
    or char_length(btrim(p_employer->>'contact_email')) not between 5 and 254 then
    raise exception 'Employer details are invalid' using errcode='22023';
  end if;

  v_country_code := upper(p_employer->>'country_code');
  v_organization_type := p_employer->>'organization_type';

  if not exists (
    select 1 from public.career_hub_countries
    where code=v_country_code and is_active=true
  ) then
    raise exception 'The selected country is not currently supported' using errcode='22023';
  end if;

  if not exists (
    select 1 from public.career_hub_organization_types
    where code=v_organization_type and is_active=true
  ) then
    raise exception 'The selected organization type is not available' using errcode='22023';
  end if;

  if (
    v_country_code in ('US','AE')
    or exists (
      select 1 from public.career_hub_sector_regulators s
      where s.country_code=v_country_code
        and s.is_active=true
        and s.jurisdiction_required=true
        and s.applies_to_types @> array[v_organization_type]
    )
  ) and nullif(btrim(p_employer->>'region'),'') is null then
    raise exception 'A state, territory, emirate or national jurisdiction is required for the selected registry or regulator' using errcode='22023';
  end if;

  insert into public.career_hub_employers(
    legal_name,display_name,registration_number,organization_type,country_code,
    region,city,website_url,description,contact_email,contact_phone,created_by
  )
  values(
    btrim(p_employer->>'legal_name'),
    btrim(p_employer->>'display_name'),
    btrim(p_employer->>'registration_number'),
    v_organization_type,
    v_country_code,
    nullif(btrim(p_employer->>'region'),''),
    nullif(btrim(p_employer->>'city'),''),
    nullif(btrim(p_employer->>'website_url'),''),
    nullif(btrim(p_employer->>'description'),''),
    lower(btrim(p_employer->>'contact_email')),
    nullif(btrim(p_employer->>'contact_phone'),''),
    p_user_id
  )
  returning id into v_employer_id;

  insert into public.career_hub_employer_members(employer_id,user_id,member_role,membership_status)
  values(v_employer_id,p_user_id,'owner','active');

  return jsonb_build_object('success',true,'employer_id',v_employer_id,'verification_status','pending_review');
exception
  when unique_violation then
    raise exception 'An organization with these registration details is already registered' using errcode='23505';
end;
$function$;

revoke all on function public.register_career_hub_employer(uuid,jsonb) from public, anon, authenticated, authenticator;
grant execute on function public.register_career_hub_employer(uuid,jsonb) to service_role;

commit;
