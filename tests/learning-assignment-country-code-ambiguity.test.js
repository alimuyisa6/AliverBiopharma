import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const migration = await readFile(new URL('../supabase/migrations/20270101084500_fix_learning_assignment_country_code_ambiguity.sql', import.meta.url), 'utf8');

test('learning assignment uses an unambiguous country variable in catalogue validation', () => {
  assert.match(migration, /v_country_code\s+char\(2\)/);
  assert.match(migration, /catalog\.country_code\s*=\s*v_country_code/);
  assert.doesNotMatch(migration, /catalog\.country_code\s*=\s*country_code/);
});

test('learning assignment retains service-role-only execution', () => {
  assert.match(migration, /auth\.jwt\(\)\s*->>\s*'role'/);
  assert.match(migration, /revoke all on function public\.apply_self_service_learning_assignment[\s\S]*from public, anon, authenticated/);
  assert.match(migration, /grant execute on function public\.apply_self_service_learning_assignment[\s\S]*to service_role/);
});
