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


create or replace function public.join_classroom_atomically(p_room_id uuid, p_user_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.classrooms%rowtype;
  v_existing public.classroom_participants%rowtype;
  v_count integer;
  v_existing_found boolean := false;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'Backend authorization required' using errcode = '42501';
  end if;

  if p_room_id is null or p_user_id is null then
    raise exception 'Room and user are required' using errcode = '22023';
  end if;

  select * into v_room from public.classrooms where id = p_room_id for update;
  if not found then
    raise exception 'Classroom not found' using errcode = 'P0002';
  end if;
  if v_room.status in ('ended', 'offline') then
    raise exception 'Classroom is not active' using errcode = '55000';
  end if;

  select * into v_existing
  from public.classroom_participants
  where room_id = p_room_id and user_id = p_user_id
  for update;
  v_existing_found := found;

  if v_existing_found and v_existing.left_at is null then
    return 'already_joined';
  end if;

  select count(*)::integer into v_count
  from public.classroom_participants
  where room_id = p_room_id and left_at is null and role = 'learner';

  if v_count >= v_room.max_participants then
    raise exception 'Classroom is full' using errcode = '54000';
  end if;

  if v_existing_found then
    update public.classroom_participants
    set left_at = null, is_muted = true, hand_raised = false, hand_raised_at = null, joined_at = now()
    where id = v_existing.id;
  else
    insert into public.classroom_participants (room_id, user_id, role, is_muted)
    values (p_room_id, p_user_id, 'learner', true);
  end if;

  update public.classrooms set participant_count = v_count + 1 where id = p_room_id;
  insert into public.classroom_messages (room_id, user_id, content, message_type)
  values (p_room_id, p_user_id, 'joined the classroom', 'system');

  return 'joined';
end;
$$;

create or replace function public.leave_classroom_atomically(p_room_id uuid, p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room_id uuid;
  v_changed integer;
  v_count integer;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'Backend authorization required' using errcode = '42501';
  end if;

  if p_room_id is null or p_user_id is null then
    raise exception 'Room and user are required' using errcode = '22023';
  end if;

  select id into v_room_id from public.classrooms where id = p_room_id for update;
  if v_room_id is null then
    raise exception 'Classroom not found' using errcode = 'P0002';
  end if;

  update public.classroom_participants
  set left_at = now(), hand_raised = false, hand_raised_at = null
  where room_id = p_room_id and user_id = p_user_id and left_at is null;

  get diagnostics v_changed = row_count;
  if v_changed = 0 then
    return false;
  end if;

  select count(*)::integer into v_count
  from public.classroom_participants
  where room_id = p_room_id and left_at is null and role = 'learner';

  update public.classrooms set participant_count = v_count where id = p_room_id;
  insert into public.classroom_messages (room_id, user_id, content, message_type)
  values (p_room_id, p_user_id, 'left the classroom', 'system');

  return true;
end;
$$;

revoke all on function public.join_classroom_atomically(uuid, uuid) from public, anon, authenticated;
revoke all on function public.leave_classroom_atomically(uuid, uuid) from public, anon, authenticated;
grant execute on function public.join_classroom_atomically(uuid, uuid) to service_role;
grant execute on function public.leave_classroom_atomically(uuid, uuid) to service_role;

create or replace function public.end_classroom_atomically(
  p_room_id uuid,
  p_user_id uuid,
  p_is_admin boolean
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.classrooms%rowtype;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'Backend authorization required' using errcode = '42501';
  end if;

  select * into v_room from public.classrooms where id = p_room_id for update;
  if not found then
    raise exception 'Classroom not found' using errcode = 'P0002';
  end if;

  if v_room.tutor_id is distinct from p_user_id and not coalesce(p_is_admin, false) then
    raise exception 'Only the room tutor or an authorized administrator may end this classroom' using errcode = '42501';
  end if;

  if v_room.status in ('ended', 'offline') then
    return false;
  end if;

  update public.classrooms
  set status = 'ended', ended_at = now(), participant_count = 0
  where id = p_room_id;

  update public.classroom_participants
  set left_at = now(), hand_raised = false, hand_raised_at = null
  where room_id = p_room_id and left_at is null;

  insert into public.classroom_messages (room_id, user_id, content, message_type)
  values (p_room_id, p_user_id, 'The session has ended', 'system');

  return true;
end;
$$;

revoke all on function public.end_classroom_atomically(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.end_classroom_atomically(uuid, uuid, boolean) to service_role;

create table if not exists public.ai_tutor_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  messages jsonb not null default '[]'::jsonb check (jsonb_typeof(messages) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists ai_tutor_conversations_user_updated_idx
on public.ai_tutor_conversations (user_id, updated_at desc);

alter table public.ai_tutor_conversations enable row level security;
revoke all on table public.ai_tutor_conversations from public, anon, authenticated;
grant all on table public.ai_tutor_conversations to service_role;

create or replace function public.append_ai_tutor_message(
  p_conversation_id uuid,
  p_user_id uuid,
  p_role text,
  p_content text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_messages jsonb;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'Backend authorization required' using errcode = '42501';
  end if;

  if p_conversation_id is null or p_user_id is null
    or p_role is null or p_role not in ('user', 'assistant')
    or p_content is null
    or length(btrim(p_content)) = 0
    or length(p_content) > 12000 then
    raise exception 'Invalid conversation message' using errcode = '22023';
  end if;

  select messages into v_messages
  from public.ai_tutor_conversations
  where id = p_conversation_id and user_id = p_user_id
  for update;

  if not found then
    raise exception 'AI Tutor conversation not found' using errcode = 'P0002';
  end if;

  v_messages := coalesce(v_messages, '[]'::jsonb) || jsonb_build_array(
    jsonb_build_object('role', p_role, 'content', p_content)
  );

  while jsonb_array_length(v_messages) > 12 loop
    v_messages := v_messages - 0;
  end loop;

  update public.ai_tutor_conversations
  set messages = v_messages, updated_at = now()
  where id = p_conversation_id and user_id = p_user_id;

  return v_messages;
end;
$$;

revoke all on function public.append_ai_tutor_message(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.append_ai_tutor_message(uuid, uuid, text, text) to service_role;

create or replace function public.create_classroom_with_tutor_atomically(
  p_title text,
  p_unit_id uuid,
  p_room_type text,
  p_scheduled_at timestamptz,
  p_tutor_id uuid
)
returns public.classrooms
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_started_at timestamptz;
  v_room public.classrooms%rowtype;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'Backend authorization required' using errcode = '42501';
  end if;

  if p_tutor_id is null or p_unit_id is null
    or p_title is null or length(btrim(p_title)) = 0 or length(p_title) > 160
    or p_room_type is null or p_room_type not in ('free', 'hard_topic', 'premium') then
    raise exception 'Invalid classroom details' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.curriculum_units
    where id = p_unit_id and is_active = true
  ) then
    raise exception 'Active curriculum unit required' using errcode = '22023';
  end if;

  v_status := case
    when p_room_type = 'free' then 'open_floor'
    when p_scheduled_at > now() then 'upcoming'
    else 'live'
  end;

  v_started_at := case when v_status in ('live', 'open_floor') then now() else null end;

  insert into public.classrooms (
    title, unit_id, room_type, tutor_id, status, scheduled_at,
    started_at, participant_count, created_at
  ) values (
    btrim(p_title), p_unit_id, p_room_type, p_tutor_id, v_status, p_scheduled_at,
    v_started_at, 0, now()
  )
  returning * into v_room;

  insert into public.classroom_participants (room_id, user_id, role, is_muted)
  values (v_room.id, p_tutor_id, 'tutor', false);

  return v_room;
end;
$$;

revoke all on function public.create_classroom_with_tutor_atomically(text, uuid, text, timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.create_classroom_with_tutor_atomically(text, uuid, text, timestamptz, uuid) to service_role;
