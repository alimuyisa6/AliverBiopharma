revoke insert, update, delete on public.chat_rooms from anon, authenticated;
revoke insert, update, delete on public.chat_messages from anon, authenticated;
revoke insert, update, delete on public.user_presence from anon, authenticated;

revoke insert, update, delete on public.classroom_participants from anon, authenticated;
revoke insert, update, delete on public.classroom_messages from anon, authenticated;

revoke insert, update, delete on public.ad_campaigns from anon, authenticated;
revoke insert, update, delete on public.ad_creatives from anon, authenticated;
revoke insert, update, delete on public.ad_campaign_placements from anon, authenticated;


create or replace function public.record_ad_impression_atomically(
  p_campaign_placement_id uuid,
  p_user_id uuid,
  p_session_fingerprint text,
  p_page_context text,
  p_is_anonymous boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_placement_id uuid;
  v_recent_count integer;
  v_impression_id uuid;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'Backend authorization required' using errcode = '42501';
  end if;

  if p_campaign_placement_id is null
    or p_session_fingerprint is null
    or length(p_session_fingerprint) < 32
    or length(p_session_fingerprint) > 128
    or p_is_anonymous is null
    or length(coalesce(p_page_context, '')) > 160
    or (p_is_anonymous and p_user_id is not null)
    or (not p_is_anonymous and p_user_id is null) then
    raise exception 'Invalid impression data' using errcode = '22023';
  end if;

  select placement_id into v_placement_id
  from public.ad_campaign_placements
  where id = p_campaign_placement_id;

  if v_placement_id is null then
    raise exception 'Invalid campaign placement' using errcode = 'P0002';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_session_fingerprint || ':' || v_placement_id::text, 0));

  select count(*)::integer into v_recent_count
  from public.ad_impressions ai
  join public.ad_campaign_placements cp on cp.id = ai.campaign_placement_id
  where ai.session_fingerprint = p_session_fingerprint
    and cp.placement_id = v_placement_id
    and ai.created_at >= now() - interval '1 minute';

  if v_recent_count >= 5 then
    return null;
  end if;

  insert into public.ad_impressions (
    campaign_placement_id, user_id, session_fingerprint, is_anonymous, page_context
  ) values (
    p_campaign_placement_id, p_user_id, p_session_fingerprint, p_is_anonymous, nullif(btrim(p_page_context), '')
  )
  returning id into v_impression_id;

  return v_impression_id;
end;
$$;

revoke all on function public.record_ad_impression_atomically(uuid, uuid, text, text, boolean) from public, anon, authenticated;
grant execute on function public.record_ad_impression_atomically(uuid, uuid, text, text, boolean) to service_role;

drop function if exists public.fn_submit_ad_campaign_placement(uuid, uuid, uuid, uuid, uuid, date, text, text);

create function public.fn_submit_ad_campaign_placement(
  p_campaign_id uuid,
  p_placement_id uuid,
  p_scope_id uuid,
  p_duration_tier_id uuid,
  p_creative_id uuid,
  p_start_date date,
  p_level_id text,
  p_class_name text,
  p_user_id uuid,
  p_is_admin boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_scope_type text;
  v_duration_days integer;
  v_price record;
  v_new_id uuid;
  v_max_concurrent integer;
  v_active_count integer;
  v_creative_ok boolean;
  v_class_ok boolean;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'Backend authorization required' using errcode = '42501';
  end if;

  if p_user_id is null then
    raise exception 'Authenticated user required' using errcode = '42501';
  end if;

  select a.created_by into v_owner
  from public.ad_campaigns c join public.ad_advertisers a on a.id = c.advertiser_id
  where c.id = p_campaign_id;

  if v_owner is null then
    raise exception 'Campaign not found' using errcode = 'P0002';
  end if;

  if v_owner <> p_user_id and not coalesce(p_is_admin, false) then
    raise exception 'Not authorized to submit placements for this campaign' using errcode = '42501';
  end if;

  select exists(
    select 1 from public.ad_creatives
    where id = p_creative_id and campaign_id = p_campaign_id and is_active = true
  ) into v_creative_ok;

  if not v_creative_ok then
    raise exception 'Creative not found for this campaign' using errcode = 'P0001';
  end if;

  select scope_type into v_scope_type from public.ad_targeting_scopes where id = p_scope_id;

  if v_scope_type = 'specific_level' and p_level_id is null then
    raise exception 'A specific-level campaign requires a level_id' using errcode = 'P0001';
  end if;

  if v_scope_type = 'specific_class' and (p_level_id is null or p_class_name is null) then
    raise exception 'A specific-class campaign requires level_id and class_name' using errcode = 'P0001';
  end if;

  if v_scope_type = 'all_levels' and (p_level_id is not null or p_class_name is not null) then
    raise exception 'all_levels targeting cannot include a specific level or class' using errcode = 'P0001';
  end if;

  if p_level_id is not null and p_class_name is not null then
    select exists(
      select 1 from public.curriculum_groups
      where level_id = p_level_id and name = p_class_name and is_active = true
    ) into v_class_ok;

    if not v_class_ok then
      raise exception 'class_name does not belong to the selected level' using errcode = 'P0001';
    end if;
  end if;

  select duration_days into v_duration_days
  from public.ad_pricing_duration_tiers where id = p_duration_tier_id;

  if v_duration_days is null then
    raise exception 'Invalid duration tier' using errcode = 'P0001';
  end if;

  select * into v_price
  from public.fn_calculate_ad_price(p_placement_id, p_scope_id, p_duration_tier_id);

  perform 1 from public.ad_placements where id = p_placement_id for update;

  select max_concurrent_ads into v_max_concurrent
  from public.ad_placements where id = p_placement_id;

  if v_max_concurrent is null then
    raise exception 'Invalid ad placement' using errcode = 'P0001';
  end if;

  select count(*) into v_active_count
  from public.ad_campaign_placements
  where placement_id = p_placement_id
    and lifecycle_status in ('active', 'scheduled')
    and daterange(start_date, end_date, '[]')
        && daterange(p_start_date, p_start_date + v_duration_days, '[]');

  if v_active_count >= v_max_concurrent then
    raise exception 'Placement is fully booked for the requested dates' using errcode = 'P0003';
  end if;

  insert into public.ad_campaign_placements (
    campaign_id, placement_id, scope_id, duration_tier_id, creative_id, start_date, end_date,
    base_price_snapshot, multiplier_snapshot, duration_factor_snapshot, final_price, currency
  ) values (
    p_campaign_id, p_placement_id, p_scope_id, p_duration_tier_id, p_creative_id,
    p_start_date, p_start_date + v_duration_days,
    v_price.base_price, v_price.multiplier, v_price.duration_factor, v_price.final_price, v_price.currency
  ) returning id into v_new_id;

  if p_level_id is not null or p_class_name is not null then
    insert into public.ad_campaign_targets (campaign_placement_id, level_id, class_name)
    values (v_new_id, p_level_id, p_class_name);
  end if;

  insert into public.ad_audit_log (entity_type, entity_id, action, actor_id, metadata)
  values ('ad_campaign_placement', v_new_id, 'submitted', p_user_id,
          jsonb_build_object('price', v_price.final_price, 'currency', v_price.currency));

  return v_new_id;
end;
$$;

revoke all on function public.fn_submit_ad_campaign_placement(uuid, uuid, uuid, uuid, uuid, date, text, text, uuid, boolean) from public, anon, authenticated;
grant execute on function public.fn_submit_ad_campaign_placement(uuid, uuid, uuid, uuid, uuid, date, text, text, uuid, boolean) to service_role;

revoke all on function public.fn_calculate_ad_price(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.fn_calculate_ad_price(uuid, uuid, uuid) to service_role;
revoke insert, update, delete on public.ad_advertisers from anon, authenticated;
revoke insert, update, delete on public.ad_campaign_targets from anon, authenticated;
revoke insert, update, delete on public.ad_clicks from anon, authenticated;


create or replace function public.send_support_chat_message_atomically(
  p_room_id uuid,
  p_user_id uuid,
  p_sender_type text,
  p_admin_id uuid,
  p_content text
)
returns public.chat_messages
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.chat_rooms%rowtype;
  v_message public.chat_messages%rowtype;
  v_admin_assignment_id uuid := coalesce(p_admin_id, p_user_id);
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'Backend authorization required' using errcode = '42501';
  end if;

  if p_room_id is null or p_user_id is null
    or p_sender_type is null or p_sender_type not in ('user', 'admin')
    or p_content is null or length(btrim(p_content)) = 0 or length(p_content) > 4000 then
    raise exception 'Invalid chat message' using errcode = '22023';
  end if;

  select * into v_room from public.chat_rooms where id = p_room_id for update;
  if not found then
    raise exception 'Chat room not found' using errcode = 'P0002';
  end if;
  if v_room.status <> 'active' then
    raise exception 'Chat room is not active' using errcode = '55000';
  end if;

  if p_sender_type = 'user' and v_room.user_id is distinct from p_user_id then
    raise exception 'Not authorized to send to this chat' using errcode = '42501';
  end if;

  if p_sender_type = 'admin' then
    if v_room.assigned_admin is not null
      and v_room.assigned_admin is distinct from v_admin_assignment_id
      and v_room.assigned_admin is distinct from p_user_id then
      raise exception 'Chat is assigned to another administrator' using errcode = '42501';
    end if;
    if v_room.assigned_admin is null then
      update public.chat_rooms set assigned_admin = v_admin_assignment_id where id = p_room_id;
    end if;
  end if;

  insert into public.chat_messages (room_id, sender_type, content, deleted_by_user, created_at)
  values (p_room_id, p_sender_type, btrim(p_content), false, now())
  returning * into v_message;

  return v_message;
end;
$$;

create or replace function public.delete_support_chat_message_atomically(
  p_message_id uuid,
  p_user_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room_id uuid;
  v_sender_type text;
  v_owner uuid;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'Backend authorization required' using errcode = '42501';
  end if;

  select m.room_id, m.sender_type, r.user_id
  into v_room_id, v_sender_type, v_owner
  from public.chat_messages m
  join public.chat_rooms r on r.id = m.room_id
  where m.id = p_message_id
  for update of m;

  if v_room_id is null then
    raise exception 'Chat message not found' using errcode = 'P0002';
  end if;

  if v_owner is distinct from p_user_id or v_sender_type <> 'user' then
    raise exception 'Not authorized to delete this message' using errcode = '42501';
  end if;

  update public.chat_messages set deleted_by_user = true where id = p_message_id;
  return true;
end;
$$;

create or replace function public.send_classroom_message_atomically(
  p_room_id uuid,
  p_user_id uuid,
  p_content text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.classrooms%rowtype;
  v_participant public.classroom_participants%rowtype;
  v_message_id uuid;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'Backend authorization required' using errcode = '42501';
  end if;

  if p_room_id is null or p_user_id is null
    or p_content is null or length(btrim(p_content)) = 0 or length(p_content) > 2000 then
    raise exception 'Invalid classroom message' using errcode = '22023';
  end if;

  select * into v_room from public.classrooms where id = p_room_id for share;
  if not found or v_room.status not in ('live', 'open_floor', 'upcoming') then
    raise exception 'Classroom is not available for chat' using errcode = '55000';
  end if;

  select * into v_participant
  from public.classroom_participants
  where room_id = p_room_id and user_id = p_user_id
  for update;

  if not found or v_participant.left_at is not null then
    raise exception 'Active classroom membership required' using errcode = '42501';
  end if;

  insert into public.classroom_messages (room_id, user_id, content, message_type)
  values (p_room_id, p_user_id, btrim(p_content), 'chat')
  returning id into v_message_id;

  return v_message_id;
end;
$$;

revoke all on function public.send_support_chat_message_atomically(uuid, uuid, text, uuid, text) from public, anon, authenticated;
revoke all on function public.delete_support_chat_message_atomically(uuid, uuid) from public, anon, authenticated;
revoke all on function public.send_classroom_message_atomically(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.send_support_chat_message_atomically(uuid, uuid, text, uuid, text) to service_role;
grant execute on function public.delete_support_chat_message_atomically(uuid, uuid) to service_role;
grant execute on function public.send_classroom_message_atomically(uuid, uuid, text) to service_role;
revoke insert, update, delete on public.classrooms from anon, authenticated;
revoke insert, update, delete on public.admin_master from anon, authenticated;


create or replace function public.submit_ad_payment_reference_atomically(
  p_campaign_placement_id uuid,
  p_user_id uuid,
  p_transaction_reference text,
  p_payment_method text
)
returns table(payment_id bigint, payment_status text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_amount numeric;
  v_currency text;
  v_current_status text;
  v_existing_payment_id bigint;
  v_payment_id bigint;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'Backend authorization required' using errcode = '42501';
  end if;

  if p_campaign_placement_id is null or p_user_id is null
    or p_transaction_reference is null
    or length(btrim(p_transaction_reference)) = 0
    or length(p_transaction_reference) > 180
    or p_payment_method is null or p_payment_method not in ('mtn_momo', 'airtel_money', 'bank_transfer', 'cash', 'other') then
    raise exception 'Invalid payment reference details' using errcode = '22023';
  end if;

  select a.created_by, cp.final_price, cp.currency, cp.payment_status, cp.payment_id
  into v_owner, v_amount, v_currency, v_current_status, v_existing_payment_id
  from public.ad_campaign_placements cp
  join public.ad_campaigns c on c.id = cp.campaign_id
  join public.ad_advertisers a on a.id = c.advertiser_id
  where cp.id = p_campaign_placement_id
  for update of cp;

  if v_owner is null then
    raise exception 'Campaign placement not found' using errcode = 'P0002';
  end if;

  if v_owner is distinct from p_user_id then
    raise exception 'Campaign placement not found or not owned by you' using errcode = '42501';
  end if;

  if v_current_status = 'paid' then
    raise exception 'Campaign has already been paid' using errcode = 'P0004';
  end if;

  if v_existing_payment_id is not null then
    raise exception 'A payment reference has already been submitted' using errcode = 'P0005';
  end if;

  insert into public.momo_donations (
    user_id, name, amount, txid, status, payment_type, payment_method, provider, metadata
  ) values (
    p_user_id,
    'Advertising campaign',
    v_amount::text,
    btrim(p_transaction_reference),
    'pending',
    'one_time_purchase',
    p_payment_method,
    p_payment_method,
    jsonb_build_object(
      'purpose', 'advertising',
      'campaign_placement_id', p_campaign_placement_id,
      'currency', v_currency,
      'transaction_reference', btrim(p_transaction_reference)
    )
  )
  returning id into v_payment_id;

  update public.ad_campaign_placements
  set payment_id = v_payment_id, updated_at = now()
  where id = p_campaign_placement_id
    and payment_status = 'pending_payment'
    and payment_id is null;

  if not found then
    raise exception 'Payment reference could not be attached to campaign' using errcode = 'P0005';
  end if;

  return query select v_payment_id, v_current_status;
end;
$$;

revoke all on function public.submit_ad_payment_reference_atomically(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.submit_ad_payment_reference_atomically(uuid, uuid, text, text) to service_role;

create or replace function public.is_classroom_member(p_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.classroom_participants
    where room_id = p_room_id
      and user_id = auth.uid()
      and left_at is null
  );
$$;

revoke all on function public.is_classroom_member(uuid) from public, anon;
grant execute on function public.is_classroom_member(uuid) to authenticated, service_role;
