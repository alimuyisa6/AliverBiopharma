revoke insert, update, delete on public.chat_rooms from anon, authenticated;
revoke insert, update, delete on public.chat_messages from anon, authenticated;
revoke insert, update, delete on public.user_presence from anon, authenticated;

revoke insert, update, delete on public.classroom_participants from anon, authenticated;
revoke insert, update, delete on public.classroom_messages from anon, authenticated;

revoke insert, update, delete on public.ad_campaigns from anon, authenticated;
revoke insert, update, delete on public.ad_creatives from anon, authenticated;
revoke insert, update, delete on public.ad_campaign_placements from anon, authenticated;

