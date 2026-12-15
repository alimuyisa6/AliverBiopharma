begin;

alter table public.reading_progress
  add column if not exists completed_at timestamptz;

update public.reading_progress
set completed_at = last_accessed
where completed = true
  and completed_at is null
  and last_accessed is not null;

commit;
