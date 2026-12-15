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
