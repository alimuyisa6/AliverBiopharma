create unique index if not exists referral_reward_ledger_payment_reward_unique
  on public.referral_reward_ledger (source_payment_id, reward_type)
  where source_payment_id is not null;
