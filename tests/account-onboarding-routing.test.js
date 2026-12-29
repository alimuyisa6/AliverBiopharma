import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const [auth, onboarding, context, setup, migration] = await Promise.all([
  read('../lib/auth.js'),
  read('../lib/onboarding.js'),
  read('../src/contexts/AuthContext.jsx'),
  read('../src/features/learning/LearningSetup.jsx'),
  read('../supabase/migrations/20261229050000_add_account_pathway_and_active_study_unit.sql')
]);

test('existing accounts receive a durable account pathway without converting service accounts into learners', () => {
  assert.match(migration, /add column if not exists account_pathway text/i);
  assert.match(migration, /foreign key \(active_study_unit_id\)[\s\S]*references public\.curriculum_units\(id\)/i);
  assert.match(migration, /metadata ->> 'journey'/i);
  assert.match(migration, /career_hub_candidate_profiles/i);
  assert.match(migration, /career_hub_employer_members/i);
  assert.match(migration, /tutor_profiles/i);
  assert.match(migration, /ad_advertisers/i);
  assert.match(migration, /else 'learn'/i);
  assert.match(auth, /account_pathway: journey/);
  assert.match(auth, /account_pathway: 'learn'/);
  assert.match(auth, /account_pathway: role === 'teacher' \? 'teach' : 'learn'/);
});

test('learner completion requires country, active curriculum group, selected study unit and completed onboarding', () => {
  assert.match(auth, /active_study_unit_id/);
  assert.match(auth, /profile\.learning_country_code && profile\.active_level_id && profile\.active_group_id && profile\.active_study_unit_id && profile\.onboarding_completed/);
  assert.match(auth, /\.eq\('status', 'active'\)/);
  assert.match(auth, /\.eq\('is_active', true\)/);
  assert.match(onboarding, /active_study_unit_id: study\.id/);
});

test('incomplete learner setup is enforced on every protected route except the setup route itself', () => {
  assert.match(context, /location\.pathname !== '\/learning\/setup'/);
  assert.match(context, /user\.profile\?\.account_pathway === 'learn'/);
  assert.match(context, /Navigate to="\/learning\/setup"/);
});

test('saving learning setup refreshes the authenticated profile before navigating', () => {
  assert.match(setup, /await refresh\(\);\s*navigate\(result\.destination/);
  assert.match(setup, /navigate\('\/'/);
});
