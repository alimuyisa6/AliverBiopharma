create or replace function private.is_classroom_member(p_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $function$
  select exists (
    select 1
    from public.classroom_participants cp
    join public.classrooms c on c.id = cp.room_id
    join public.curriculum_units u on u.id = c.unit_id
    join public.curriculum_groups g on g.id = u.group_id and g.is_active = true
    join public.curriculum_catalog_groups cg on cg.curriculum_group_id = g.id
    join public.curriculum_catalogs cc on cc.id = cg.catalog_id and cc.status = 'active'
    join public.user_profiles up
      on up.user_id = auth.uid()
     and up.learning_country_code = cc.country_code
    where cp.room_id = p_room_id
      and cp.user_id = auth.uid()
      and cp.left_at is null
      and c.status in ('live', 'open_floor', 'upcoming')
      and u.is_active = true
  );
$function$;

revoke all on function private.is_classroom_member(uuid) from public, anon;
grant usage on schema private to authenticated, service_role;
grant execute on function private.is_classroom_member(uuid) to authenticated, service_role;

create or replace function public.is_classroom_member(p_room_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = pg_catalog
as $function$
  select private.is_classroom_member(p_room_id);
$function$;

revoke all on function public.is_classroom_member(uuid) from public, anon;
grant execute on function public.is_classroom_member(uuid) to authenticated, service_role;

drop policy if exists classroom_whiteboard_room_select on realtime.messages;
create policy classroom_whiteboard_room_select
on realtime.messages
for select
to authenticated
using (
  extension in ('broadcast', 'presence')
  and (select realtime.topic()) = 'classroom:whiteboard:' || (select auth.jwt() ->> 'room_id')
  and private.is_classroom_member(((select auth.jwt() ->> 'room_id'))::uuid)
);

drop policy if exists classroom_whiteboard_room_insert on realtime.messages;
create policy classroom_whiteboard_room_insert
on realtime.messages
for insert
to authenticated
with check (
  extension in ('broadcast', 'presence')
  and (select realtime.topic()) = 'classroom:whiteboard:' || (select auth.jwt() ->> 'room_id')
  and private.is_classroom_member(((select auth.jwt() ->> 'room_id'))::uuid)
);

revoke all privileges on table
  public.curriculum_catalogs,
  public.curriculum_catalog_groups,
  public.curriculum_period_allocations,
  public.curriculum_levels,
  public.curriculum_groups,
  public.curriculum_units,
  public.curriculum_unit_blocks,
  public.curriculum_unit_relationships,
  public.learning_content_links,
  public.notes,
  public.note_articles,
  public.note_flashcard_decks,
  public.note_links,
  public.note_quiz_questions,
  public.note_recall_questions,
  public.articles,
  public.article_content_links,
  public.videos,
  public.pdf_resources,
  public.past_papers,
  public.quiz_questions,
  public.quiz_question_revisions,
  public.flashcard_decks,
  public.flashcard_cards,
  public.recall_questions_bank,
  public.glossary_terms,
  public.glossary_term_mappings,
  public.classrooms,
  public.classroom_messages,
  public.classroom_participants,
  public.classroom_onboarding,
  public.classroom_premium_votes,
  public.classroom_recordings,
  public.classroom_tutor_ratings,
  public.classroom_complaints
from public, anon, authenticated;

grant all privileges on table
  public.curriculum_catalogs,
  public.curriculum_catalog_groups,
  public.curriculum_period_allocations,
  public.curriculum_levels,
  public.curriculum_groups,
  public.curriculum_units,
  public.curriculum_unit_blocks,
  public.curriculum_unit_relationships,
  public.learning_content_links,
  public.notes,
  public.note_articles,
  public.note_flashcard_decks,
  public.note_links,
  public.note_quiz_questions,
  public.note_recall_questions,
  public.articles,
  public.article_content_links,
  public.videos,
  public.pdf_resources,
  public.past_papers,
  public.quiz_questions,
  public.quiz_question_revisions,
  public.flashcard_decks,
  public.flashcard_cards,
  public.recall_questions_bank,
  public.glossary_terms,
  public.glossary_term_mappings,
  public.classrooms,
  public.classroom_messages,
  public.classroom_participants,
  public.classroom_onboarding,
  public.classroom_premium_votes,
  public.classroom_recordings,
  public.classroom_tutor_ratings,
  public.classroom_complaints
to service_role;

revoke execute on function public.get_curriculum_breadcrumb(uuid) from public, anon, authenticated;
revoke execute on function public.get_curriculum_children(uuid) from public, anon, authenticated;
revoke execute on function public.get_curriculum_descendant_ids(uuid) from public, anon, authenticated;
revoke execute on function public.get_curriculum_node_by_path(text, text) from public, anon, authenticated;
revoke execute on function public.get_curriculum_node(uuid) from public, anon, authenticated;
revoke execute on function public.get_curriculum_tree(text) from public, anon, authenticated;

grant execute on function public.get_curriculum_breadcrumb(uuid) to service_role;
grant execute on function public.get_curriculum_children(uuid) to service_role;
grant execute on function public.get_curriculum_descendant_ids(uuid) to service_role;
grant execute on function public.get_curriculum_node_by_path(text, text) to service_role;
grant execute on function public.get_curriculum_node(uuid) to service_role;
grant execute on function public.get_curriculum_tree(text) to service_role;
