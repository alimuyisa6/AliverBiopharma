do $$
begin
  if exists (
    select 1
    from public.referral_reward_ledger
    where source_payment_id is not null
    group by beneficiary_user_id, source_payment_id, reward_type
    having count(*) > 1
  ) then
    raise exception 'Duplicate referral reward ledger entries require financial reconciliation before this migration can proceed';
  end if;
end;
$$;

create unique index if not exists referral_reward_ledger_payment_reward_unique
  on public.referral_reward_ledger (beneficiary_user_id, source_payment_id, reward_type)
  where source_payment_id is not null;

revoke all on function public.process_referral_subscription_payment(bigint)
  from public, anon, authenticated;
grant execute on function public.process_referral_subscription_payment(bigint)
  to service_role;
