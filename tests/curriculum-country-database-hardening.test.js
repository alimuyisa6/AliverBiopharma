import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const migration = await readFile(new URL('../supabase/migrations/20261229033815_lock_curriculum_content_behind_country_scoped_api.sql', import.meta.url), 'utf8');

test('curriculum and learning content tables are server-only through the Data API', () => {
  const protectedTables = [
    'curriculum_catalogs', 'curriculum_catalog_groups', 'curriculum_period_allocations',
    'curriculum_levels', 'curriculum_groups', 'curriculum_units', 'curriculum_unit_blocks',
    'learning_content_links', 'notes', 'articles', 'videos', 'pdf_resources', 'past_papers',
    'quiz_questions', 'flashcard_decks', 'flashcard_cards', 'recall_questions_bank',
    'glossary_terms', 'classrooms', 'classroom_messages', 'classroom_participants'
  ];
  for (const table of protectedTables) assert.ok(migration.includes('public.' + table), table);
  assert.match(migration, /revoke all privileges on table[\s\S]*?from public, anon, authenticated;/i);
  assert.match(migration, /grant all privileges on table[\s\S]*?to service_role;/i);
});

test('classroom realtime membership requires an active participant in the selected country', () => {
  assert.match(migration, /create or replace function private\.is_classroom_member/i);
  assert.match(migration, /up\.learning_country_code = cc\.country_code/i);
  assert.match(migration, /cp\.left_at is null/i);
  assert.match(migration, /private\.is_classroom_member\(\(\(select auth\.jwt\(\) ->> 'room_id'\)\)::uuid\)/i);
});

test('curriculum navigation RPCs are executable only by the server role', () => {
  for (const fn of [
    'get_curriculum_breadcrumb', 'get_curriculum_children', 'get_curriculum_descendant_ids',
    'get_curriculum_node_by_path', 'get_curriculum_node', 'get_curriculum_tree'
  ]) {
    assert.match(migration, new RegExp('revoke execute on function public\\.' + fn + '\\('));
    assert.match(migration, new RegExp('grant execute on function public\\.' + fn + '\\('));
  }
});
