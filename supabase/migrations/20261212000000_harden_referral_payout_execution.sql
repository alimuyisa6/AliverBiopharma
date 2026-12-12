create or replace function public.request_referral_payout(
  p_user_id uuid,
  p_amount numeric,
  p_currency text,
  p_payout_method text,
  p_payout_details jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_settings public.ambassador_program_settings%rowtype;
  v_referral_count integer;
  v_balance numeric(18,6);
  v_payout public.referral_payout_requests%rowtype;
  v_method text := lower(btrim(coalesce(p_payout_method, '')));
  v_currency text := upper(btrim(coalesce(p_currency, '')));
  v_details jsonb := coalesce(p_payout_details, '{}'::jsonb);
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role'
     and session_user not in ('postgres', 'supabase_admin') then
    raise exception 'Not authorized';
  end if;

  if p_user_id is null then
    raise exception 'Invalid payout account';
  end if;

  if p_amount is null or p_amount <= 0 or p_amount > 1000000000000
     or v_currency !~ '^[A-Z0-9]{3,12}$' then
    raise exception 'Invalid payout amount or currency';
  end if;

  if v_method not in ('mobile_money', 'bank_transfer', 'crypto') then
    raise exception 'Unsupported payout method';
  end if;

  if jsonb_typeof(v_details) <> 'object' then
    raise exception 'Payout details must be an object';
  end if;

  if exists (
    select 1
    from jsonb_object_keys(v_details) as supplied(key)
    where supplied.key not in (
      'provider', 'account_name', 'account_number',
      'phone_number', 'network', 'wallet_address', 'country'
    )
  ) then
    raise exception 'Unsupported payout detail field';
  end if;

  if exists (
    select 1
    from jsonb_each(v_details) as supplied(key, value)
    where jsonb_typeof(supplied.value) <> 'string'
       or length(btrim(supplied.value #>> '{}')) > 180
  ) then
    raise exception 'Invalid payout detail value';
  end if;

  if v_method = 'mobile_money'
     and (nullif(btrim(v_details->>'phone_number'), '') is null
       or nullif(btrim(v_details->>'provider'), '') is null
       or nullif(btrim(v_details->>'network'), '') is null) then
    raise exception 'Mobile money payouts require a phone number, provider and network';
  end if;

  if v_method = 'bank_transfer'
     and (nullif(btrim(v_details->>'account_name'), '') is null
       or nullif(btrim(v_details->>'account_number'), '') is null
       or nullif(btrim(v_details->>'provider'), '') is null) then
    raise exception 'Bank transfers require an account name, account number and bank';
  end if;

  if v_method = 'crypto'
     and (nullif(btrim(v_details->>'wallet_address'), '') is null
       or nullif(btrim(v_details->>'network'), '') is null) then
    raise exception 'Crypto payouts require a wallet address and network';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text || ':' || v_currency, 0));

  select *
  into v_settings
  from public.ambassador_program_settings
  where id = 1 and is_active = true;

  if not found then
    raise exception 'Ambassador programme is not active';
  end if;

  select count(distinct referred_user_id)::integer
  into v_referral_count
  from public.referral_reward_ledger
  where beneficiary_user_id = p_user_id
    and reward_type = 'premium_referral_reward'
    and status in ('available', 'paid');

  if v_referral_count < v_settings.withdrawal_eligibility_referrals then
    raise exception 'You need % successful premium referrals before requesting a payout',
      v_settings.withdrawal_eligibility_referrals;
  end if;

  select coalesce(sum(amount), 0)
  into v_balance
  from public.referral_reward_ledger
  where beneficiary_user_id = p_user_id
    and currency = v_currency
    and status in ('available', 'paid');

  select v_balance - coalesce(sum(amount), 0)
  into v_balance
  from public.referral_payout_requests
  where user_id = p_user_id
    and currency = v_currency
    and status in ('requested', 'under_review', 'approved', 'paid');

  if p_amount > greatest(coalesce(v_balance, 0), 0) then
    raise exception 'Requested payout exceeds available balance';
  end if;

  insert into public.referral_payout_requests (
    user_id, amount, currency, payout_method, payout_details, status
  )
  values (
    p_user_id, p_amount, v_currency, v_method, v_details, 'requested'
  )
  returning * into v_payout;

  return jsonb_build_object(
    'id', v_payout.id,
    'amount', v_payout.amount,
    'currency', v_payout.currency,
    'status', v_payout.status,
    'created_at', v_payout.created_at
  );
end;
$$;

revoke all on function public.request_referral_payout(uuid, numeric, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.request_referral_payout(uuid, numeric, text, text, jsonb)
  to service_role;
