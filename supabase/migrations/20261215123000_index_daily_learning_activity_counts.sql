begin;

create index if not exists idx_quiz_attempts_daily_goal
  on public.quiz_attempts (user_id, submitted_at desc)
  where status in ('passed', 'failed') and auto_submitted is not true;

create index if not exists idx_recall_sessions_daily_goal
  on public.recall_sessions (user_id, completed_at desc)
  where is_active = false and completed_at is not null;

create index if not exists idx_flashcard_sessions_daily_goal
  on public.user_flashcard_sessions (user_id, completed_at desc)
  where is_complete = true and deck_complete = true and completed_at is not null;

create index if not exists idx_reading_progress_daily_goal
  on public.reading_progress (user_id, completed_at desc)
  where completed = true and completed_at is not null;

commit;
