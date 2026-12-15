begin;

alter table public.user_daily_activity
  add column if not exists daily_learning_goal_version smallint;

alter table public.user_flashcard_sessions
  add column if not exists deck_complete boolean;

update public.user_flashcard_sessions s
set deck_complete = (
  coalesce(jsonb_array_length(s.cards_seen), 0) >= (
    select count(*) from public.flashcard_cards c where c.deck_id = s.deck_id
  )
)
where s.is_complete = true
  and s.deck_complete is null;

commit;
