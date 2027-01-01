import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const migration = await readFile(new URL('../supabase/migrations/20270101080000_fix_learning_assignment_service_role_claim.sql', import.meta.url), 'utf8');

test('learning assignment authorization reads the verified JWT role from consolidated claims', () => {
  assert.match(migration, /auth\.jwt\(\)\s*->>\s*'role'/);
  assert.match(migration, /request\.jwt\.claim\.role/);
  assert.match(migration, /if request_role <> 'service_role' then/);
});

test('learning assignment remains unavailable to public and signed-in client roles', () => {
  assert.match(migration, /revoke all on function public\.apply_self_service_learning_assignment[\s\S]*from public, anon, authenticated/);
  assert.match(migration, /grant execute on function public\.apply_self_service_learning_assignment[\s\S]*to service_role/);
});

test('learning assignment retains student, membership, country and curriculum validation', () => {
  assert.match(migration, /profile_row\.role <> 'student'/);
  assert.match(migration, /service_key = 'learn'[\s\S]*membership_status = 'active'/);
  assert.match(migration, /catalog\.country_code = country_code/);
  assert.match(migration, /catalog_group\.curriculum_group_id = p_group_id/);
  assert.match(migration, /node_type = 'unit'[\s\S]*is_active = true/);
});
