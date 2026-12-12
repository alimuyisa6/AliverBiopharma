with ranked_rewards as (
  select
    id,
    row_number() over (
      partition by beneficiary_user_id, source_payment_id, reward_type
      order by created_at asc, id asc
    ) as duplicate_rank
  from public.referral_reward_ledger
  where source_payment_id is not null
)
delete from public.referral_reward_ledger ledger
using ranked_rewards ranked
where ledger.id = ranked.id
  and ranked.duplicate_rank > 1;

create unique index if not exists referral_reward_ledger_payment_reward_unique
  on public.referral_reward_ledger (beneficiary_user_id, source_payment_id, reward_type)
  where source_payment_id is not null;

revoke all on function public.process_referral_subscription_payment(bigint)
  from public, anon, authenticated;
grant execute on function public.process_referral_subscription_payment(bigint)
  to service_role;
