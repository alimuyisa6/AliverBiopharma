create table if not exists public.ai_tutor_usage_windows (
  user_id uuid not null references auth.users(id) on delete cascade,
  window_start timestamptz not null,
  request_count integer not null default 0 check (request_count >= 0),
  primary key (user_id, window_start)
);

alter table public.ai_tutor_usage_windows enable row level security;
revoke all on table public.ai_tutor_usage_windows from public, anon, authenticated;
grant all on table public.ai_tutor_usage_windows to service_role;

create or replace function public.consume_ai_tutor_quota(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
  v_window timestamptz := date_trunc('hour', now());
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'Backend authorization required' using errcode = '42501';
  end if;

  if p_user_id is null then
    raise exception 'User is required' using errcode = '22023';
  end if;

  insert into public.ai_tutor_usage_windows (user_id, window_start, request_count)
  values (p_user_id, v_window, 1)
  on conflict (user_id, window_start)
  do update set request_count = public.ai_tutor_usage_windows.request_count + 1
  returning request_count into v_count;

  return v_count <= 30;
end;
$$;

revoke all on function public.consume_ai_tutor_quota(uuid) from public, anon, authenticated;
grant execute on function public.consume_ai_tutor_quota(uuid) to service_role;

create or replace function public.prevent_classroom_participant_privilege_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    if new.room_id is distinct from old.room_id
      or new.user_id is distinct from old.user_id
      or new.role is distinct from old.role
      or new.is_muted is distinct from old.is_muted
      or new.joined_at is distinct from old.joined_at
      or new.left_at is distinct from old.left_at then
      raise exception 'Participant membership and privilege fields are backend controlled' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists classroom_participant_privilege_guard on public.classroom_participants;
create trigger classroom_participant_privilege_guard
before update on public.classroom_participants
for each row execute function public.prevent_classroom_participant_privilege_changes();

revoke all on function public.prevent_classroom_participant_privilege_changes() from public, anon, authenticated;
grant execute on function public.prevent_classroom_participant_privilege_changes() to service_role;

create unique index if not exists chat_rooms_one_open_room_per_user
on public.chat_rooms (user_id)
where status in ('requested', 'active');

