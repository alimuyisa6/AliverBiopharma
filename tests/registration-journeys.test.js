import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const migration = await readFile(new URL('../supabase/migrations/20261231143000_configure_registration_journeys.sql', import.meta.url), 'utf8');
const resolver = await readFile(new URL('../lib/registration-journeys.js', import.meta.url), 'utf8');
const auth = await readFile(new URL('../lib/auth.js', import.meta.url), 'utf8');
const onboarding = await readFile(new URL('../lib/onboarding.js', import.meta.url), 'utf8');
const profile = await readFile(new URL('../lib/profile.js', import.meta.url), 'utf8');
const authPage = await readFile(new URL('../src/pages/Auth.jsx', import.meta.url), 'utf8');
const servicePage = await readFile(new URL('../src/features/onboarding/PlatformServiceSelection.jsx', import.meta.url), 'utf8');
const layout = await readFile(new URL('../src/components/Layout/Layout.jsx', import.meta.url), 'utf8');
const app = await readFile(new URL('../src/App.jsx', import.meta.url), 'utf8');
const authContext = await readFile(new URL('../src/contexts/AuthContext.jsx', import.meta.url), 'utf8');
const optionHook = await readFile(new URL('../src/features/onboarding/usePlatformOptions.js', import.meta.url), 'utf8');
const apiClient = await readFile(new URL('../src/api/client.js', import.meta.url), 'utf8');

test('registration journeys and service memberships are database-controlled', () => {
  assert.match(migration, /create table if not exists public\.platform_registration_journeys/i);
  assert.match(migration, /journey_mode in \('learning', 'service'\)/i);
  assert.match(migration, /required_role = 'student'/i);
  assert.match(migration, /is_default boolean not null default false/i);
  assert.match(migration, /active_option_idx/i);
  assert.match(migration, /from public\.tutor_profiles[\s\S]*from public\.tutor_applications/i);
  assert.match(migration, /create table if not exists public\.user_service_memberships/i);
  assert.match(migration, /on conflict \(user_id, service_key\) do nothing/i);
  assert.match(migration, /membership\.service_key = 'learn'/i);
  assert.match(migration, /revoke all on public\.platform_registration_journeys from anon, authenticated/i);
  assert.match(migration, /revoke all on public\.user_service_memberships from anon, authenticated/i);
  assert.match(migration, /grant select, insert, update, delete on public\.platform_registration_journeys to service_role/i);
  assert.match(migration, /grant select, insert, update, delete on public\.user_service_memberships to service_role/i);
  assert.match(migration, /where option_key = 'teach'/i);
  assert.doesNotMatch(migration, /teacher_profile|journey_mode in \([^)]*teacher/i);
});

test('journey resolver validates active options and resolves the configured default', () => {
  assert.match(resolver, /\.from\('platform_registration_journeys'\)/);
  assert.match(resolver, /\.eq\('is_active', true\)/);
  assert.match(resolver, /\.from\(journey\.option_table\)/);
  assert.match(resolver, /query\.eq\('is_default', true\)/);
  assert.match(resolver, /option_title: option\.title/);
});

test('signup derives role, pathway, track and destination from backend configuration', () => {
  assert.match(auth, /getRegistrationJourney\(journey\)/);
  assert.match(auth, /const accountRole = registrationJourney\.required_role/);
  assert.match(auth, /registrationJourney\.account_pathway/);
  assert.match(auth, /registrationJourney\.destination/);
  assert.match(auth, /user_service_memberships/);
  assert.match(auth, /service_key: registrationJourney\.journey_key/);
  assert.doesNotMatch(auth, /trackByLevelId/);
  assert.doesNotMatch(auth, /role === 'teacher' \? 'teach'/);
  assert.doesNotMatch(auth, /let nextPath =/);
  assert.doesNotMatch(auth, /update\(\{ account_pathway:/);
});

test('learning permissions use service membership rather than the legacy primary pathway', () => {
  assert.match(onboarding, /user_service_memberships/);
  assert.match(profile, /hasActiveServiceMembership/);
  assert.match(resolver, /export async function hasActiveServiceMembership/);
  assert.doesNotMatch(onboarding, /account_pathway !== 'learn'/);
  assert.doesNotMatch(profile, /account_pathway !== 'learn'/);
  assert.match(auth, /hasLearningMembership/);
  assert.match(onboarding, /hasActiveServiceMembership/);
  assert.match(app, /user\.profile\?\.learning_setup_required/);
  assert.doesNotMatch(app, /account_pathway === 'learn'/);
  assert.doesNotMatch(authContext, /account_pathway === 'learn'/);
});

test('registration context and authenticated service enrollment use backend configuration', () => {
  assert.match(onboarding, /getRegistrationJourney\(journey\)/);
  assert.match(onboarding, /configuration\.journey_mode/);
  assert.match(onboarding, /configuration\.option_title/);
  assert.match(onboarding, /configuration\.option_description/);
  assert.match(onboarding, /configuration\.destination/);
  assert.match(onboarding, /select_registration_journey/);
  assert.match(onboarding, /journeyByOption\.get\(option\.option_key\)/);
  assert.match(optionHook, /selectPlatformRegistrationJourney/);
  assert.match(apiClient, /selectPlatformRegistrationJourney/);
  assert.doesNotMatch(onboarding, /teacher_profile/);
  assert.doesNotMatch(onboarding, /const contexts = \{/);
});

test('registration interface does not expose a separate teacher pathway', () => {
  assert.doesNotMatch(authPage, /isTeacherJourney|setRole\('teacher'\)/);
  assert.doesNotMatch(authPage, /default_role|setRole|EMAIL_PATTERN|validateFullNameRules|getCurriculumLevels|levelsLoading|levelsError/);
  assert.match(authPage, /registrationContext\?\.option_title/);
  assert.match(authPage, /getPlatformRegistrationContext\(registrationContext\.journey,/);
  assert.doesNotMatch(servicePage, /you can teach/i);
  assert.match(servicePage, /support learners one to one/i);
  assert.match(migration, /Create a profile, list the subjects you support/i);
  assert.match(layout, /!hideHeader && <Suspense fallback=\{null\}><AdminLauncher \/><\/Suspense>/);
});
