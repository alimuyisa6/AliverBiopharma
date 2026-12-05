create or replace function public.assign_user_referral_code()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text;
begin
  if nullif(btrim(new.referral_code), '') is null then
    loop
      v_code := 'ALV-' || upper(substr(replace(pg_catalog.gen_random_uuid()::text, '-', ''), 1, 8));
      exit when not exists (
        select 1 from public.user_profiles p where p.referral_code = v_code
      );
    end loop;
    new.referral_code := v_code;
  else
    new.referral_code := upper(btrim(new.referral_code));
  end if;
  return new;
end;
$$;

drop trigger if exists trg_assign_user_referral_code on public.user_profiles;
create trigger trg_assign_user_referral_code
before insert or update of referral_code on public.user_profiles
for each row execute function public.assign_user_referral_code();

update public.user_profiles
set referral_code = null
where referral_code is null or btrim(referral_code) = '';

create or replace function public.record_user_referral(
  p_referred_user_id uuid,
  p_referral_code text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_referrer_id uuid;
  v_code text := upper(btrim(coalesce(p_referral_code, '')));
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role'
     and session_user not in ('postgres', 'supabase_admin') then
    raise exception 'Not authorized';
  end if;

  if p_referred_user_id is null or v_code = '' then
    return jsonb_build_object('recorded', false, 'reason', 'missing_referral_details');
  end if;

  select user_id into v_referrer_id
  from public.user_profiles
  where referral_code = v_code
  limit 1;

  if v_referrer_id is null then
    return jsonb_build_object('recorded', false, 'reason', 'invalid_referral_code');
  end if;

  if v_referrer_id = p_referred_user_id then
    return jsonb_build_object('recorded', false, 'reason', 'self_referral');
  end if;

  update public.user_profiles
  set referred_by = v_referrer_id,
      updated_at = now()
  where user_id = p_referred_user_id
    and referred_by is null;

  if not found then
    return jsonb_build_object('recorded', false, 'reason', 'referral_already_set');
  end if;

  insert into public.user_referrals (
    referrer_id,
    referred_user_id,
    referral_code,
    status,
    xp_awarded
  )
  values (
    v_referrer_id,
    p_referred_user_id,
    v_code,
    'joined',
    0
  )
  on conflict (referred_user_id) do nothing;

  if not found then
    update public.user_profiles
    set referred_by = null
    where user_id = p_referred_user_id
      and referred_by = v_referrer_id;
    return jsonb_build_object('recorded', false, 'reason', 'referral_already_recorded');
  end if;

  return jsonb_build_object('recorded', true, 'referrer_id', v_referrer_id);
end;
$$;

revoke all on function public.record_user_referral(uuid, text) from public, anon, authenticated;
grant execute on function public.record_user_referral(uuid, text) to service_role;
revoke all on function public.assign_user_referral_code() from public, anon, authenticated;
