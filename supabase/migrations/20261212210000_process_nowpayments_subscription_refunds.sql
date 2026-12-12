create table if not exists public.referral_reward_recoveries (
  id uuid primary key default gen_random_uuid(),
  source_payment_id bigint not null,
  beneficiary_user_id uuid not null,
  currency text not null,
  reversed_amount numeric(18,6) not null check (reversed_amount > 0),
  paid_payout_amount numeric(18,6) not null default 0,
  open_payout_amount numeric(18,6) not null default 0,
  resolution_status text not null default 'review_required' check (resolution_status in ('review_required', 'resolved', 'written_off')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  unique (source_payment_id, beneficiary_user_id, currency)
);

create index if not exists referral_reward_recoveries_review_idx
  on public.referral_reward_recoveries (resolution_status, created_at desc);

create or replace function public.process_nowpayments_subscription_refund(
  p_payment_id bigint,
  p_provider_payment_id text,
  p_refund_details jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payment public.momo_donations%rowtype;
  v_provider_payment_id text := nullif(btrim(coalesce(p_provider_payment_id, '')), '');
  v_metadata jsonb;
  v_refund_count integer := 0;
  v_recovery_count integer := 0;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role'
     and session_user not in ('postgres', 'supabase_admin') then
    raise exception 'Not authorized';
  end if;

  if p_payment_id is null or v_provider_payment_id is null then
    raise exception 'Invalid refund reference';
  end if;

  if jsonb_typeof(coalesce(p_refund_details, '{}'::jsonb)) <> 'object' then
    raise exception 'Invalid refund details';
  end if;

  select *
  into v_payment
  from public.momo_donations
  where id = p_payment_id
    and payment_type = 'subscription'
    and payment_method = 'crypto'
    and provider = 'nowpayments'
  for update;

  if not found then
    raise exception 'Subscription payment not found';
  end if;

  v_metadata := coalesce(v_payment.metadata, '{}'::jsonb);

  if v_metadata->>'provider_payment_id' is distinct from v_provider_payment_id then
    raise exception 'Provider payment reference mismatch';
  end if;

  if v_metadata->>'invoice_status' = 'refunded' and v_payment.status = 'failed' then
    return jsonb_build_object('processed', true, 'already_refunded', true);
  end if;

  update public.momo_donations
  set status = 'failed',
      metadata = v_metadata || jsonb_build_object(
        'invoice_status', 'refunded',
        'refund_recorded_at', now(),
        'refund_provider', 'nowpayments',
        'refund_provider_payment_id', v_provider_payment_id,
        'refund_reference', p_refund_details->>'refund_id'
      )
  where id = p_payment_id;

  update public.user_subscriptions
  set status = 'cancelled',
      auto_renew = false,
      cancelled_at = coalesce(cancelled_at, now()),
      updated_at = now()
  where payment_id = p_payment_id
    and status in ('active', 'awaiting_verification', 'pending');

  with reversed as (
    update public.referral_reward_ledger
    set status = 'reversed',
        metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object(
          'reversal_reason', 'source_subscription_refunded',
          'reversed_at', now(),
          'provider', 'nowpayments',
          'provider_payment_id', v_provider_payment_id
        )
    where source_payment_id = p_payment_id
      and status in ('available', 'paid')
    returning beneficiary_user_id, currency, amount
  ),
  totals as (
    select beneficiary_user_id, currency, sum(amount)::numeric(18,6) as reversed_amount
    from reversed
    group by beneficiary_user_id, currency
  ),
  exposures as (
    select
      t.beneficiary_user_id,
      t.currency,
      t.reversed_amount,
      coalesce(sum(p.amount) filter (where p.status = 'paid'), 0)::numeric(18,6) as paid_payout_amount,
      coalesce(sum(p.amount) filter (where p.status in ('requested', 'under_review', 'approved')), 0)::numeric(18,6) as open_payout_amount
    from totals t
    left join public.referral_payout_requests p
      on p.user_id = t.beneficiary_user_id
     and p.currency = t.currency
    group by t.beneficiary_user_id, t.currency, t.reversed_amount
  ),
  inserted as (
    insert into public.referral_reward_recoveries (
      source_payment_id, beneficiary_user_id, currency, reversed_amount,
      paid_payout_amount, open_payout_amount, resolution_status
    )
    select
      p_payment_id, beneficiary_user_id, currency, reversed_amount,
      paid_payout_amount, open_payout_amount, 'review_required'
    from exposures
    on conflict (source_payment_id, beneficiary_user_id, currency) do nothing
    returning id
  )
  select
    (select count(*) from reversed),
    (select count(*) from inserted)
  into v_refund_count, v_recovery_count;

  return jsonb_build_object(
    'processed', true,
    'already_refunded', false,
    'reversed_reward_entries', v_refund_count,
    'recovery_reviews_created', v_recovery_count
  );
end;
$$;

revoke all on function public.process_nowpayments_subscription_refund(bigint, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.process_nowpayments_subscription_refund(bigint, text, jsonb)
  to service_role;
