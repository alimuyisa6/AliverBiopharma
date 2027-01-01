import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const [auth, onboarding, context, setup, migration, learningMigration, assignmentMigration, app, registrationMigration] = await Promise.all([
  read('../lib/auth.js'),
  read('../lib/onboarding.js'),
  read('../src/contexts/AuthContext.jsx'),
  read('../src/features/learning/LearningSetup.jsx'),
  read('../supabase/migrations/20261229050000_add_account_pathway_and_active_study_unit.sql'),
  read('../supabase/migrations/20261230100000_separate_learning_setup_completion.sql'),
  read('../supabase/migrations/20270101054023_enable_self_service_learning_programme_changes.sql'),
  read('../src/App.jsx'),
  read('../supabase/migrations/20261231143000_configure_registration_journeys.sql')
]);

test('existing accounts keep their primary pathway while gaining independent service memberships', () => {
  assert.match(migration, /add column if not exists account_pathway text/i);
  assert.match(migration, /foreign key \(active_study_unit_id\)[\s\S]*references public\.curriculum_units\(id\)/i);
  assert.match(registrationMigration, /create table if not exists public\.user_service_memberships/i);
  assert.match(registrationMigration, /join public\.platform_registration_journeys journey[\s\S]*profile\.account_pathway/);
  assert.match(auth, /account_pathway: registrationJourney\.account_pathway/);
  assert.match(auth, /user_service_memberships/);
  assert.doesNotMatch(auth, /update\(\{[^}]*account_pathway/);
  assert.doesNotMatch(auth, /role === 'teacher' \? 'teach' : 'learn'/);
});

test('learning setup completion is persisted separately from account onboarding and verified against the selected country curriculum', () => {
  assert.match(auth, /active_study_unit_id/);
  assert.match(auth, /profile\.learning_country_code && profile\.active_level_id && profile\.active_group_id && profile\.active_study_unit_id && profile\.learning_setup_completed/);
  assert.doesNotMatch(auth, /profile\.learning_country_code && profile\.active_level_id && profile\.active_group_id && profile\.active_study_unit_id && profile\.onboarding_completed/);
  assert.match(learningMigration, /add column if not exists learning_setup_completed boolean not null default false/i);
  assert.match(learningMigration, /set learning_setup_completed = true[\s\S]*curriculum_catalog_groups[\s\S]*curriculum_units/i);
  assert.match(assignmentMigration, /learning_setup_completed = p_study_unit_id is not null/);
  const learningPathHandler = onboarding.slice(onboarding.indexOf('async function selectLearningPath'));
  assert.doesNotMatch(learningPathHandler, /onboarding_completed: true/);
  assert.match(auth, /\.eq\('status', 'active'\)/);
  assert.match(auth, /\.eq\('is_active', true\)/);
  assert.match(auth, /if \(catalogueError \|\| groupError \|\| studyError\)/);
  assert.match(assignmentMigration, /active_study_unit_id = p_study_unit_id/);
});

test('incomplete learning setup is enforced without blocking independent service routes', () => {
  assert.match(context, /location\.pathname === '\/dashboard'/);
  assert.doesNotMatch(context, /account_pathway === 'learn'/);
  assert.match(context, /Navigate to="\/learning\/setup"/);
  assert.match(context, /location\.pathname === '\/learning\/setup'[\s\S]*learning_setup_required === false[\s\S]*Navigate to="\/dashboard"/);
  assert.match(app, /function PlatformOnboardingEntry\(\)/);
  assert.match(app, /return <PlatformOnboarding \/>/);
  assert.match(app, /<Route path="\/onboarding" element=\{<PlatformOnboardingEntry \/>\} \/>/);
});

test('saving learning setup refreshes the authenticated profile before navigating', () => {
  assert.match(setup, /await refresh\(\);\s*navigate\(result\.destination/);
  assert.match(setup, /navigate\('\/'/);
  assert.match(setup, /user\?\.profile\?\.active_level_id/);
  assert.match(setup, /user\?\.profile\?\.active_group_id/);
  assert.match(setup, /catalog_id: selectedGroup\?\.catalog_id/);
  assert.match(onboarding, /getCountryCatalogAssignments\(country\.code\)/);
  assert.doesNotMatch(setup, /default_group_id/);
  assert.doesNotMatch(onboarding, /country\.code ===/);
  assert.match(onboarding, /default_group_id/);
});
