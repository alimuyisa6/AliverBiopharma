begin;

create or replace function public.get_daily_learning_activity_counts(
  p_user_id uuid,
  p_timezone text
)
returns jsonb
language sql
stable
set search_path = public, pg_temp
as $function$
  with local_day as (
    select
      (now() at time zone p_timezone)::date::timestamp at time zone p_timezone as starts_at,
      ((now() at time zone p_timezone)::date + 1)::timestamp at time zone p_timezone as ends_at
  )
  select jsonb_build_object(
    'quizzes', (
      select count(*)::integer
      from public.quiz_attempts q, local_day d
      where q.user_id = p_user_id
        and q.status in ('passed', 'failed')
        and q.auto_submitted is not true
        and q.submitted_at >= d.starts_at
        and q.submitted_at < d.ends_at
    ),
    'recall', (
      select count(*)::integer
      from public.recall_sessions r, local_day d
      where r.user_id = p_user_id
        and r.is_active = false
        and r.completed_at >= d.starts_at
        and r.completed_at < d.ends_at
        and coalesce(array_length(r.all_question_ids, 1), array_length(r.question_ids, 1), 0) > 0
        and case
          when jsonb_typeof(r.user_answers) = 'array'
            then jsonb_array_length(r.user_answers)
          else 0
        end >= coalesce(array_length(r.all_question_ids, 1), array_length(r.question_ids, 1), 0)
    ),
    'flashcards', (
      select count(*)::integer
      from public.user_flashcard_sessions f, local_day d
      where f.user_id = p_user_id
        and f.is_complete = true
        and f.deck_complete = true
        and f.completed_at >= d.starts_at
        and f.completed_at < d.ends_at
    ),
    'readings', (
      select count(*)::integer
      from public.reading_progress n, local_day d
      where n.user_id = p_user_id
        and n.completed = true
        and n.completed_at >= d.starts_at
        and n.completed_at < d.ends_at
    )
  );
$function$;

revoke all on function public.get_daily_learning_activity_counts(uuid, text)
  from public, anon, authenticated;
grant execute on function public.get_daily_learning_activity_counts(uuid, text)
  to service_role;

commit;
